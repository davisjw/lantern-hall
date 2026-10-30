import { useEffect, useRef, useState } from "react";
import { useP2PRoom } from "@/lib/multiplayer/use-p2p-room";
import {
  bindLink,
  canEdit,
  claimHost,
  cursorMarks,
  ingest,
  isMuted,
  linkLabel,
  myName,
  nextRev,
  noteHostLeft,
  seatOf,
  subscribeLink,
  syncHelpers,
  unbindLink,
  type Ask,
  type Wire,
} from "@/lib/vtt/link";
import { sanitizeCampaign } from "@/lib/vtt/seed";
import { useTable } from "@/lib/vtt/store";
import { activeScene } from "@/lib/vtt/types";

function makeCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 4; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

export function TableLinkStatus() {
  const [label, setLabel] = useState(linkLabel);
  useEffect(() => subscribeLink(() => setLabel(linkLabel())), []);
  return <span className="hidden text-xs text-mist sm:inline">{label}</span>;
}

export function RoomDock({ onNote }: { onNote: (message: string) => void }) {
  const [name, setName] = useState("Traveler");
  const [code, setCode] = useState("");
  const [live, setLive] = useState<string | null>(null);
  const [asHost, setAsHost] = useState(true);

  useEffect(() => {
    const room = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("table");
    if (room) {
      setCode(room.toUpperCase());
      setAsHost(false);
    }
  }, []);

  return (
    <section>
      <h2 className="mb-2 font-display text-lg">Shared table</h2>
      {!live ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const next = (code.trim().toUpperCase() || makeCode()).replace(/[^A-Z0-9]/g, "").slice(0, 8);
            if (next.length < 4) {
              onNote("Use at least 4 letters.");
              return;
            }
            setCode(next);
            setLive(next);
            window.history.replaceState(null, "", `#table=${next}`);
          }}
        >
          <input
            value={name}
            aria-label="Your name at the table"
            onChange={(event) => setName(event.target.value.slice(0, 32))}
            className="h-10 rounded-md border border-line bg-walnut px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ember"
          />
          <input
            value={code}
            aria-label="Table code"
            placeholder="Code, or leave blank"
            onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))}
            className="h-10 rounded-md border border-line bg-walnut px-3 text-sm tracking-widest outline-none focus-visible:ring-2 focus-visible:ring-ember"
          />
          <label className="flex items-center gap-2 text-sm text-mist">
            <input type="checkbox" checked={asHost} onChange={(event) => setAsHost(event.target.checked)} />
            I run this table
          </label>
          <button type="submit" className="press h-10 rounded-md bg-ember text-sm font-medium text-ink">
            {asHost ? "Open the table" : "Sit down"}
          </button>
          <p className="text-xs text-pretty text-mist">Share the code. Everyone who sits down sees the host's map, dice, and chat. Voice is optional.</p>
        </form>
      ) : (
        <Mesh
          key={`${live}-${asHost}-${name}`}
          code={live}
          name={name.trim() || "Traveler"}
          asHost={asHost}
          onNote={onNote}
          onLeave={() => {
            setLive(null);
            window.history.replaceState(null, "", window.location.pathname);
          }}
        />
      )}
    </section>
  );
}

function Mesh({
  code,
  name,
  asHost,
  onNote,
  onLeave,
}: {
  code: string;
  name: string;
  asHost: boolean;
  onNote: (message: string) => void;
  onLeave: () => void;
}) {
  const heard = useRef(new Map<string, { pan: StereoPannerNode; gain: GainNode }>());
  const audioCtx = useRef<AudioContext | null>(null);
  const seen = useRef(new Set<string>());
  const [micOn, setMicOn] = useState(false);
  const [tick, setTick] = useState(0);
  const p2p = useP2PRoom({
    room: `lh-${code}`.slice(0, 64),
    name,
    onTrack: (peerId, stream) => {
      const ctx = audioCtx.current ?? new AudioContext();
      audioCtx.current = ctx;
      void ctx.resume();
      const source = ctx.createMediaStreamSource(stream);
      const pan = ctx.createStereoPanner();
      const gain = ctx.createGain();
      source.connect(pan);
      pan.connect(gain);
      gain.connect(ctx.destination);
      heard.current.set(peerId, { pan, gain });
    },
  });

  useEffect(() => subscribeLink(() => setTick((n) => n + 1)), []);

  useEffect(() => {
    bindLink({
      selfId: p2p.selfId,
      name,
      seat: asHost ? "host" : "player",
      send: (msg, to) => p2p.send(msg, to),
      broadcast: (msg) => {
        if (msg.kind === "cursor" || msg.kind === "ping") p2p.broadcast(msg);
        else p2p.send(msg);
      },
      applyCampaign: (campaign) => {
        const clean = sanitizeCampaign(campaign);
        syncHelpers(clean.helpers);
        useTable.setState({
          campaign: clean,
          playerView: seatOf() === "player" && !clean.helpers.includes(p2p.selfId),
        });
      },
      applyAsk: (ask: Ask) => {
        if (ask.t === "chat") useTable.getState().postChat(ask.text, ask.who);
        else if (ask.t === "roll") useTable.getState().rollCustom(ask.expr, ask.who);
        else if (ask.t === "move") {
          const scene = activeScene(useTable.getState().campaign);
          const token = scene.tokens.find((item) => item.id === ask.id);
          if (!token || (token.kind !== "pc" && token.kind !== "ally")) return;
          useTable.getState().moveToken(token.id, ask.x, ask.y, { x: token.x, y: token.y });
        }
      },
      applyToast: (result) => useTable.setState({ activeRoll: result }),
    });
    if (asHost) {
      claimHost(p2p.selfId, name);
      useTable.setState({ playerView: false });
    } else {
      useTable.setState({ playerView: true });
    }
    return () => unbindLink();
  }, [asHost, name, p2p.broadcast, p2p.selfId, p2p.send]);

  useEffect(
    () =>
      p2p.onMessage((from, data) => {
        const republish = ingest(from, data as Wire);
        if (republish) p2p.send({ kind: "snap", rev: nextRev(), campaign: useTable.getState().campaign });
      }),
    [p2p.onMessage, p2p.send],
  );

  useEffect(() => {
    let timer = 0;
    const unsub = useTable.subscribe((state, prev) => {
      if (isMuted()) return;
      syncHelpers(state.campaign.helpers);
      if (state.campaign !== prev.campaign && canEdit() && seatOf() !== "local") {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          p2p.send({ kind: "snap", rev: nextRev(), campaign: useTable.getState().campaign });
        }, 80);
      }
      if (state.activeRoll && state.activeRoll !== prev.activeRoll && seatOf() === "host") {
        p2p.send({ kind: "toast", result: state.activeRoll });
      }
    });
    return () => {
      unsub();
      window.clearTimeout(timer);
    };
  }, [p2p.send]);

  useEffect(() => {
    noteHostLeft(p2p.peers.map((peer) => peer.id));
    if (seatOf() !== "host") return;
    for (const peer of p2p.peers) {
      if (peer.connectionState !== "connected" || seen.current.has(peer.id)) continue;
      seen.current.add(peer.id);
      p2p.send({ kind: "host", id: p2p.selfId, name: myName() }, peer.id);
      p2p.send({ kind: "snap", rev: nextRev(), campaign: useTable.getState().campaign }, peer.id);
    }
  }, [p2p.peers, p2p.selfId, p2p.send]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const marks = cursorMarks();
      for (const [id, node] of heard.current) {
        const mark = marks.find((item) => item.id === id);
        if (!mark) continue;
        node.pan.pan.value = Math.max(-1, Math.min(1, (mark.x - 1024) / 900));
        node.gain.gain.value = Math.max(0.2, 1 - Math.min(1, Math.hypot(mark.x - 1024, mark.y - 768) / 1600));
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, []);

  const helpers = useTable((state) => state.campaign.helpers);

  return (
    <div className="flex flex-col gap-2">
      <p className="font-display text-2xl tracking-widest">{code}</p>
      <p className="text-xs text-mist">
        {p2p.joined ? "The door is open." : "Lighting the connection…"} {linkLabel()}.
      </p>
      <ul className="flex flex-col gap-1">
        {p2p.peers.length === 0 && <li className="text-sm text-mist">No one else yet.</li>}
        {p2p.peers.map((peer) => (
          <li key={peer.id} className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate">
              {peer.name || "Guest"}
              <span className="ml-2 text-xs text-mist">{peer.connectionState === "connected" ? "here" : peer.connectionState}</span>
            </span>
            {seatOf() === "host" && peer.connectionState === "connected" && (
              <button
                type="button"
                className="press h-8 rounded-md border border-line px-2 text-xs text-mist"
                onClick={() => {
                  const next = new Set(useTable.getState().campaign.helpers);
                  if (next.has(peer.id)) next.delete(peer.id);
                  else next.add(peer.id);
                  useTable.getState().setHelpers([...next]);
                }}
              >
                {helpers.includes(peer.id) ? "Take back" : "Let them edit"}
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="flex gap-1">
        <button
          type="button"
          className="press h-10 flex-1 rounded-md border border-line text-sm"
          onClick={async () => {
            if (micOn) {
              p2p.setMic(null);
              setMicOn(false);
              return;
            }
            try {
              const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
              const ctx = audioCtx.current ?? new AudioContext();
              audioCtx.current = ctx;
              await ctx.resume();
              p2p.setMic(stream);
              setMicOn(true);
            } catch {
              onNote("The mic stayed shut.");
            }
          }}
        >
          {micOn ? "Close mic" : "Open mic"}
        </button>
        <button
          type="button"
          className="press h-10 rounded-md border border-line px-3 text-sm"
          onClick={async () => {
            const link = `${window.location.origin}${window.location.pathname}#table=${code}`;
            try {
              await navigator.clipboard.writeText(link);
              onNote("Table link copied.");
            } catch {
              onNote(`Table code ${code}.`);
            }
          }}
        >
          Copy link
        </button>
      </div>
      {seatOf() !== "host" && (
        <button
          type="button"
          className="press h-10 rounded-md border border-line text-sm text-mist"
          onClick={() => {
            if (!claimHost(p2p.selfId, name)) {
              onNote("Someone is already hosting.");
              return;
            }
            useTable.setState({ playerView: false });
            p2p.send({ kind: "snap", rev: nextRev(), campaign: useTable.getState().campaign });
          }}
        >
          Host this table
        </button>
      )}
      <button type="button" className="press h-10 rounded-md border border-line text-sm text-mist" onClick={onLeave}>
        Leave the table
      </button>
      <span className="sr-only">{tick}</span>
    </div>
  );
}
