import { useEffect, useRef, useState } from "react";
import { Mic, Square, Volume2, VolumeX, Copy, Plus } from "lucide-react";
import { api, money, type Order } from "./api";

export async function streamOrders(
  token: string,
  signal: AbortSignal,
  update: (orders: Order[]) => void,
  problem: (s: string) => void,
) {
  while (!signal.aborted) {
    try {
      const res = await fetch("/api/orders/events", {
        headers: {
          Authorization: "Bearer " + token,
          Accept: "text/event-stream",
        },
        signal,
        cache: "no-store",
      });
      if (res.status === 401) {
        problem("Session expired. Please sign in again.");
        return;
      }
      if (!res.ok || !res.body) throw Error();
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop()!;
        for (const block of blocks)
          if (block.startsWith("data:") && !signal.aborted) {
            update(JSON.parse(block.slice(5)));
            problem("");
          }
      }
    } catch {
      if (!signal.aborted) problem("Tracking interrupted. Reconnecting…");
    }
    if (!signal.aborted)
      await new Promise((resolve) => setTimeout(resolve, 1200));
  }
}

type Recognition = {
  lang: string;
  start: () => void;
  abort: () => void;
  onresult: (e: { results: { transcript: string }[][] }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
};
export function Voice({
  draft,
  write,
  notify,
  spoken,
  toggle,
  busy,
}: {
  draft: string;
  write: (s: string) => void;
  notify: (s: string) => void;
  spoken: boolean;
  toggle: (v: boolean) => void;
  busy: boolean;
}) {
  const [listening, set] = useState(false);
  const current = useRef<Recognition | null>(null);
  useEffect(
    () => () => {
      current.current?.abort();
      window.speechSynthesis?.cancel();
    },
    [],
  );
  function listen() {
    if (listening) {
      current.current?.abort();
      set(false);
      return;
    }
    const w = window as unknown as Record<string, new () => Recognition>;
    const Engine = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Engine) {
      notify(
        "Voice input is unavailable in this browser. Try Chrome or type your request.",
      );
      return;
    }
    notify("");
    window.speechSynthesis?.cancel();
    const r = new Engine();
    current.current = r;
    r.lang = "en-IN";
    r.onresult = (e) => {
      if (current.current === r)
        write((draft + " " + e.results[0][0].transcript).trim().slice(0, 600));
    };
    r.onend = () => {
      set(false);
      current.current = null;
    };
    r.onerror = (e) => {
      if (e.error !== "aborted")
        notify("Could not hear you. Check microphone access or type instead.");
      set(false);
    };
    try {
      r.start();
      set(true);
    } catch {
      notify("Voice input could not start. Please type instead.");
    }
  }
  return (
    <div className="voice">
      <button
        type="button"
        disabled={busy}
        className="icon"
        aria-label={listening ? "Stop listening" : "Dictate message"}
        title="Dictate and review before sending"
        onClick={listen}
      >
        {listening ? <Square /> : <Mic />}
      </button>
      <button
        type="button"
        className="icon"
        aria-label="Read replies aloud"
        aria-pressed={spoken}
        title="Read replies aloud"
        onClick={() => {
          if (!window.speechSynthesis)
            return notify("Speech playback unavailable.");
          window.speechSynthesis.cancel();
          toggle(!spoken);
        }}
      >
        {spoken ? <Volume2 /> : <VolumeX />}
      </button>
    </div>
  );
}

type Shared = {
  city: string;
  version: number;
  total: number;
  budget: number;
  hard: boolean;
  host: boolean;
  conflicts: string[];
  excluded: number;
  people: {
    label: string;
    mine: boolean;
    amount: number;
    lines: { name: string; quantity: number; amount: number }[];
  }[];
  items: { id: string; name: string; price: number }[];
};
function Split({ data }: { data: Shared }) {
  const left = data.budget - data.total;
  return (
    <section className="splitBill" aria-label="Shared cart">
      <div className="between">
        <strong>Shared cart</strong>
        <b>{money(data.total)}</b>
      </div>
      <progress
        aria-label="Shared spending"
        value={Math.min(data.total, Math.max(1, data.budget))}
        max={Math.max(1, data.budget)}
      />
      <small>
        {money(Math.abs(left))} {left < 0 ? "over" : "left"} &middot;{" "}
        {money(data.budget)} {data.hard ? "hard limit" : "host target"}
      </small>
      {data.people.map((person) => (
        <div className="memberBill" key={person.label}>
          <div className="between">
            <strong>
              {person.label}
              {person.mine ? " (you)" : ""}
            </strong>
            <b>{money(person.amount)}</b>
          </div>
          {person.lines.map((line, i) => (
            <div className="between" key={i}>
              <span>
                {line.quantity} &times; {line.name}
              </span>
              <span>{money(line.amount)}</span>
            </div>
          ))}
        </div>
      ))}
      {!!data.conflicts.length && (
        <p role="alert">
          Outside your dietary preferences or allergen limits:{" "}
          {data.conflicts.join(", ")}. Avoid sharing these portions.
        </p>
      )}
      {data.excluded > 0 && (
        <small>
          {data.excluded} menu options hidden for your restrictions.
        </small>
      )}
    </section>
  );
}
export function Group({
  review,
  guest,
  invite,
  link,
  setLink,
  busy,
  run,
  hasItems,
}: {
  review: () => void;
  guest: () => Promise<string>;
  invite: string;
  link: string;
  setLink: (s: string) => void;
  busy: boolean;
  run: (fn: () => Promise<void>) => Promise<void>;
  hasItems: boolean;
}) {
  const [menu, setMenu] = useState<Shared>(),
    [joined, join] = useState(false),
    [cap, setCap] = useState(""),
    [connection, status] = useState("");
  const [note, setNote] = useState("");
  const key = invite ? (joined ? invite : "") : link.split("#group=")[1] || "";
  useEffect(() => {
    setMenu(undefined);
    if (!key) return;
    const ctrl = new AbortController(),
      signal = ctrl.signal;
    async function listen() {
      let version = -1;
      while (!signal.aborted) {
        try {
          status("Connecting...");
          const token = await guest();
          if (signal.aborted) return;
          const response = await fetch("/api/group/events", {
            method: "POST",
            headers: {
              Authorization: "Bearer " + token,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ key }),
            signal,
          });
          if (!response.ok || !response.body) throw Error();
          const reader = response.body
            .pipeThrough(new TextDecoderStream())
            .getReader();
          let buffer = "";
          for (;;) {
            const { value, done } = await reader.read();
            if (done || signal.aborted) break;
            buffer += value;
            const blocks = buffer.split(/\r?\n\r?\n/);
            buffer = blocks.pop()!;
            for (const block of blocks) {
              if (!block.startsWith("data:")) continue;
              const next = JSON.parse(block.slice(5));
              if (next === null) {
                setMenu(undefined);
                status("Sharing closed or expired.");
                return;
              }
              if (next !== version) {
                const fresh = await api<Shared>("group/menu", token, { key });
                if (signal.aborted) return;
                version = fresh.version;
                setMenu(fresh);
              }
              status("Live updates");
            }
          }
        } catch {
          if (!signal.aborted)
            status("Connection interrupted. Reconnecting...");
        }
        if (!signal.aborted)
          await new Promise((resolve) => setTimeout(resolve, 900));
      }
    }
    void listen();
    return () => ctrl.abort();
  }, [key]);
  if (invite)
    return (
      <>
        <p>
          Choose a dish for the host’s cart. Your current diet and allergies
          also apply. Only the host can check out.
        </p>
        {!joined && (
          <button
            className="primary wide"
            disabled={busy}
            onClick={() => join(true)}
          >
            View group menu
          </button>
        )}
        <small>{connection}</small>
        {menu && (
          <>
            <Split data={menu} />
            <h3>Group menu · {menu.city}</h3>
            <p role="status">{note}</p>
            {!menu.items.length && <p>No compatible items available.</p>}
            {menu.items.map((d) => (
              <button
                key={d.id}
                className="groupItem"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await api("group/menu", await guest(), {
                      key: invite,
                      dish_id: d.id,
                    });
                    setNote("Added " + d.name + " to the host’s cart.");
                  })
                }
              >
                {d.name} · {money(d.price)} <Plus />
              </button>
            ))}
          </>
        )}
      </>
    );
  return (
    <>
      <p>
        {hasItems
          ? "Invite friends to add dishes from your restaurant. Review the final cart before paying."
          : "Add a dish first to choose a restaurant."}{" "}
        Anyone with the link can add items for 30 minutes. Checkout closes the
        link.
      </p>
      {link && (
        <>
          <small>{connection}</small>
          {menu && (
            <>
              <Split data={menu} />
              <button className="primary wide" disabled={busy} onClick={review}>
                Review group checkout
              </button>
            </>
          )}
          <input
            aria-label="Group link"
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
          />
          <button
            className="primary wide"
            onClick={() =>
              void run(async () => {
                await navigator.clipboard.writeText(link);
                setNote("Link copied");
              })
            }
          >
            <Copy />
            Copy link
          </button>
        </>
      )}
      <label>
        Optional shared cart cap (INR)
        <input
          type="number"
          min="1"
          value={cap}
          placeholder="Use existing limits"
          onChange={(e) => setCap(e.target.value)}
        />
      </label>
      <small>
        Applies until checkout or cart reset. Replacing a link assigns existing
        portions to the host. People with the link see dishes and contribution
        totals.
      </small>
      <button
        disabled={busy || !hasItems}
        className="secondary wide"
        onClick={() =>
          void run(async () => {
            const result = await api<{ key: string }>(
              "group",
              await guest(),
              cap ? { cap: Number(cap) } : {},
            );
            setLink(location.origin + "/#group=" + result.key);
            setNote("Earlier links are closed.");
          })
        }
      >
        {link ? "Replace link" : "Create group link"}
      </button>
      <button
        className="link wide"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            await api("group", await guest(), undefined, "DELETE");
            setLink("");
            setNote("Sharing stopped.");
          })
        }
      >
        Stop sharing
      </button>
      <p role="status">{note}</p>
    </>
  );
}
