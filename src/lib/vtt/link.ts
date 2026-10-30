import type { RollResult } from "./dice";
import type { Campaign } from "./types";

export type Ask =
  | { t: "chat"; text: string; who: string }
  | { t: "roll"; expr: string; who: string }
  | { t: "move"; id: string; x: number; y: number };

export type Wire =
  | { kind: "snap"; rev: number; campaign: Campaign }
  | { kind: "ask"; ask: Ask }
  | { kind: "toast"; result: RollResult }
  | { kind: "cursor"; x: number; y: number; name: string }
  | { kind: "ping"; x: number; y: number; name: string }
  | { kind: "host"; id: string; name: string };

type Seat = "local" | "host" | "player";

export interface CursorMark {
  id: string;
  x: number;
  y: number;
  name: string;
  t: number;
}

let seat: Seat = "local";
let selfId = "";
let display = "Traveler";
let hostId: string | null = null;
let lastHostRev = 0;
let rev = 1;
let mute = 0;
const helpers = new Set<string>();
const cursors = new Map<string, CursorMark>();
const pings: CursorMark[] = [];
const listeners = new Set<() => void>();
let sendImpl: ((msg: Wire, to?: string) => void) | null = null;
let broadcastImpl: ((msg: Wire) => void) | null = null;
let applyCampaign: ((campaign: Campaign) => void) | null = null;
let applyAsk: ((ask: Ask) => void) | null = null;
let applyToast: ((result: RollResult) => void) | null = null;
let lastPointer = 0;

function touch() {
  for (const fn of listeners) fn();
}

export function subscribeLink(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function linkLabel(): string {
  if (seat === "local") return "Solo";
  if (seat === "host") return "Hosting";
  if (!hostId) return "Waiting for a host";
  return helpers.has(selfId) ? "Helping" : "At the table";
}

export function seatOf(): Seat {
  return seat;
}

export function selfPeer(): string {
  return selfId;
}

export function isHelper(): boolean {
  return helpers.has(selfId);
}

export function canEdit(): boolean {
  return seat === "local" || seat === "host" || helpers.has(selfId);
}

export function myName(): string {
  return display;
}

export function cursorMarks(): CursorMark[] {
  const now = performance.now();
  return [...cursors.entries()]
    .filter(([, mark]) => now - mark.t < 2500)
    .map(([id, mark]) => ({ ...mark, id }));
}

export function pingMarks(): CursorMark[] {
  const now = performance.now();
  return pings.filter((mark) => now - mark.t < 1200);
}

export function bindLink(opts: {
  selfId: string;
  name: string;
  seat: Seat;
  send: (msg: Wire, to?: string) => void;
  broadcast: (msg: Wire) => void;
  applyCampaign: (campaign: Campaign) => void;
  applyAsk: (ask: Ask) => void;
  applyToast: (result: RollResult) => void;
}): void {
  selfId = opts.selfId;
  display = opts.name;
  seat = opts.seat;
  sendImpl = opts.send;
  broadcastImpl = opts.broadcast;
  applyCampaign = opts.applyCampaign;
  applyAsk = opts.applyAsk;
  applyToast = opts.applyToast;
  if (opts.seat === "host") hostId = opts.selfId;
  touch();
}

export function unbindLink(): void {
  seat = "local";
  sendImpl = null;
  broadcastImpl = null;
  applyCampaign = null;
  applyAsk = null;
  applyToast = null;
  hostId = null;
  helpers.clear();
  cursors.clear();
  touch();
}

export function muteLink(fn: () => void): void {
  mute += 1;
  try {
    fn();
  } finally {
    mute -= 1;
  }
}

export function isMuted(): boolean {
  return mute > 0;
}

export function syncHelpers(ids: string[] | undefined): void {
  helpers.clear();
  for (const id of ids ?? []) if (id) helpers.add(id);
  touch();
}

export function nextRev(): number {
  rev += 1;
  return rev;
}

export function claimHost(id: string, name: string): boolean {
  if (hostId && hostId !== id) return false;
  hostId = id;
  if (id === selfId) seat = "host";
  sendImpl?.({ kind: "host", id, name });
  touch();
  return true;
}

export function noteHostLeft(peerIds: string[]): void {
  if (hostId && hostId !== selfId && !peerIds.includes(hostId)) {
    hostId = null;
    touch();
  }
}

export function playerAsk(ask: Ask): boolean {
  if (canEdit() || !sendImpl) return false;
  sendImpl({ kind: "ask", ask });
  return true;
}

export function notePointer(x: number, y: number): void {
  if (!broadcastImpl || seat === "local") return;
  const now = performance.now();
  if (now - lastPointer < 90) return;
  lastPointer = now;
  broadcastImpl({ kind: "cursor", x, y, name: display });
}

export function sharePing(x: number, y: number): void {
  pings.push({ id: selfId, x, y, name: display, t: performance.now() });
  if (pings.length > 12) pings.shift();
  broadcastImpl?.({ kind: "ping", x, y, name: display });
}

/** Returns true when the host should republish a helper's table. */
export function ingest(from: string, msg: Wire): boolean {
  if (!msg || typeof msg !== "object" || !("kind" in msg)) return false;
  if (msg.kind === "cursor") {
    if (Number.isFinite(msg.x) && Number.isFinite(msg.y)) {
      cursors.set(from, { id: from, x: msg.x, y: msg.y, name: String(msg.name || "Guest").slice(0, 40), t: performance.now() });
    }
    return false;
  }
  if (msg.kind === "ping") {
    if (Number.isFinite(msg.x) && Number.isFinite(msg.y)) {
      pings.push({ id: from, x: msg.x, y: msg.y, name: String(msg.name || "Guest").slice(0, 40), t: performance.now() });
      if (pings.length > 12) pings.shift();
    }
    return false;
  }
  if (msg.kind === "host") {
    if (!hostId || msg.id < hostId) {
      hostId = msg.id;
      if (seat === "host" && hostId !== selfId) seat = "player";
    } else if (!hostId) hostId = msg.id;
    touch();
    return false;
  }
  if (msg.kind === "toast" && from === hostId) {
    applyToast?.(msg.result);
    return false;
  }
  if (msg.kind === "ask" && seat === "host") {
    applyAsk?.(msg.ask);
    return false;
  }
  if (msg.kind === "snap" && msg.campaign && typeof msg.campaign === "object") {
    if (seat === "host" && from !== selfId && helpers.has(from)) {
      muteLink(() => applyCampaign?.(msg.campaign));
      return true;
    }
    if (from === hostId && from !== selfId && msg.rev > lastHostRev) {
      lastHostRev = msg.rev;
      muteLink(() => applyCampaign?.(msg.campaign));
    }
  }
  return false;
}
