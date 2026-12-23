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

export function Group({
  guest,
  invite,
  link,
  setLink,
  busy,
  run,
  hasItems,
}: {
  guest: () => Promise<string>;
  invite: string;
  link: string;
  setLink: (s: string) => void;
  busy: boolean;
  run: (fn: () => Promise<void>) => Promise<void>;
  hasItems: boolean;
}) {
  const [menu, setMenu] = useState<{
    city: string;
    items: { name: string; id: string; price: number }[];
  }>();
  const [note, setNote] = useState("");
  if (invite)
    return (
      <>
        <p>
          Choose a dish for the host’s cart. Your current diet and allergies
          also apply. Only the host can check out.
        </p>
        {!menu ? (
          <button
            className="primary wide"
            disabled={busy}
            onClick={() =>
              void run(async () =>
                setMenu(
                  await api("group/menu", await guest(), { key: invite }),
                ),
              )
            }
          >
            View group menu
          </button>
        ) : (
          <>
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
      <button
        disabled={busy || !hasItems}
        className="secondary wide"
        onClick={() =>
          void run(async () => {
            const result = await api<{ key: string }>(
              "group",
              await guest(),
              {},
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
