import { Tokenizer } from "@huggingface/tokenizers";
import * as ort from "onnxruntime-web/wasm";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
const revision = "751bff37182d3f1213fa05d7196b954e230abad9";
const files = {
  "tokenizer.json":
    "da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0",
  "tokenizer_config.json":
    "9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3",
  "onnx/model_quantized.onnx":
    "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
};
export async function setup() {
  mkdirSync(".local", { recursive: true });
  for (const [file, hash] of Object.entries(files)) {
    const path = ".local/" + file.split("/").pop();
    const data = existsSync(path)
      ? readFileSync(path)
      : Buffer.from(
          await (
            await fetch(
              "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/" +
                revision +
                "/" +
                file,
            )
          ).arrayBuffer(),
        );
    if (createHash("sha256").update(data).digest("hex") !== hash)
      throw Error("Model file failed verification: " + file);
    if (!existsSync(path)) writeFileSync(path, data);
  }
}
async function load() {
  ort.env.wasm.numThreads = 1;
  const json = (f: string) =>
    JSON.parse(readFileSync(".local/" + f + ".json", "utf8"));
  const tokenizer = new Tokenizer(json("tokenizer"), json("tokenizer_config"));
  const model = await ort.InferenceSession.create(
    readFileSync(".local/model_quantized.onnx"),
    { executionProviders: ["wasm"] },
  );
  return { tokenizer, model };
}
let runtime: ReturnType<typeof load> | undefined;
const cache = new Map<string, number[]>();
async function embed(text: string, publicLabel = false) {
  if (publicLabel && cache.has(text)) return cache.get(text)!;
  const { model, tokenizer } = await (runtime ??= load());
  const ids = tokenizer.encode(text).ids.slice(0, 80);
  const tensor = (values: number[]) =>
    new ort.Tensor("int64", BigInt64Array.from(values.map(BigInt)), [
      1,
      ids.length,
    ]);
  const out = await model.run({
    input_ids: tensor(ids),
    attention_mask: tensor(ids.map(() => 1)),
    token_type_ids: tensor(ids.map(() => 0)),
  });
  const tokens = out.last_hidden_state.data as Float32Array;
  const vector = Array<number>(384).fill(0);
  for (let i = 0; i < tokens.length; i++) vector[i % 384] += tokens[i];
  const norm = Math.hypot(...vector) || 1;
  const normalized = vector.map((v) => v / norm);
  if (publicLabel && cache.size < 512) cache.set(text, normalized);
  return normalized;
}
export async function rank<T>(
  text: string,
  choices: T[],
  label: (choice: T) => string,
) {
  const query = await embed(text);
  const scored = [];
  for (const choice of choices) {
    const vector = await embed(label(choice), true);
    scored.push({
      choice,
      score: vector.reduce((n, v, i) => n + v * query[i], 0),
    });
  }
  return scored.sort((a, b) => b.score - a.score);
}
