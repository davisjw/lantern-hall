import type { Ability, BlastShape, Cue, Flourish, PlayAction, Token } from "./types";

export const ABILITY_FIELDS: { id: Ability; label: string }[] = [
  { id: "str", label: "Str" },
  { id: "dex", label: "Dex" },
  { id: "con", label: "Con" },
  { id: "int", label: "Int" },
  { id: "wis", label: "Wis" },
  { id: "cha", label: "Cha" },
];

export const CUES: { id: Cue; label: string }[] = [
  { id: "slash", label: "Slash" },
  { id: "shot", label: "Shot" },
  { id: "spell", label: "Spell" },
  { id: "heal", label: "Heal" },
  { id: "thunder", label: "Thunder" },
  { id: "door", label: "Door" },
  { id: "step", label: "Steps" },
  { id: "roar", label: "Roar" },
  { id: "trap", label: "Trap" },
  { id: "coin", label: "Coin" },
  { id: "none", label: "Quiet" },
];

export const FLOURISHES: { id: Flourish; label: string }[] = [
  { id: "slash", label: "Slash" },
  { id: "burst", label: "Burst" },
  { id: "glow", label: "Glow" },
  { id: "bolt", label: "Bolt" },
  { id: "rise", label: "Rise" },
  { id: "none", label: "Still" },
];

export const SHAPES: { id: BlastShape | ""; label: string }[] = [
  { id: "", label: "No template" },
  { id: "circle", label: "Circle" },
  { id: "cone", label: "Cone" },
  { id: "line", label: "Line" },
  { id: "square", label: "Square" },
];

const KINDS = new Set<PlayAction["kind"]>(["attack", "spell", "move", "event"]);
const CUE_IDS = new Set<Cue>(CUES.map((item) => item.id));
const FLOURISH_IDS = new Set<Flourish>(FLOURISHES.map((item) => item.id));
const SHAPE_IDS = new Set<BlastShape>(["circle", "cone", "line", "square"]);

function act(partial: PlayAction): PlayAction {
  return partial;
}

export const HERO_ACTIONS: PlayAction[] = [
  act({ id: "strike", name: "Strike", kind: "attack", expr: "@attack", shape: "", cue: "slash", flourish: "slash", reach: 1 }),
  act({ id: "shot", name: "Shot", kind: "attack", expr: "@attack", shape: "line", cue: "shot", flourish: "bolt", reach: 6 }),
  act({ id: "cantrip", name: "Cantrip", kind: "spell", expr: "1d10", shape: "cone", cue: "spell", flourish: "burst", reach: 4 }),
  act({ id: "mend", name: "Mend", kind: "spell", expr: "1d8", shape: "", cue: "heal", flourish: "glow", reach: 0 }),
  act({ id: "step", name: "Step", kind: "move", expr: "", shape: "", cue: "step", flourish: "none", reach: 1 }),
];

export const MONSTER_ACTIONS: PlayAction[] = [
  act({ id: "bite", name: "Bite", kind: "attack", expr: "@attack", shape: "", cue: "slash", flourish: "slash", reach: 1 }),
  act({ id: "rend", name: "Rend", kind: "attack", expr: "@damage", shape: "", cue: "slash", flourish: "slash", reach: 1 }),
  act({ id: "roar", name: "Roar", kind: "event", expr: "", shape: "", cue: "roar", flourish: "burst", reach: 2 }),
  act({ id: "lunge", name: "Lunge", kind: "move", expr: "", shape: "", cue: "step", flourish: "bolt", reach: 2 }),
];

export const WORLD_ACTIONS: PlayAction[] = [
  act({ id: "thunder", name: "Thunderclap", kind: "event", expr: "", shape: "", cue: "thunder", flourish: "burst", reach: 0 }),
  act({ id: "slam", name: "Door slams", kind: "event", expr: "", shape: "", cue: "door", flourish: "none", reach: 0 }),
  act({ id: "spring", name: "Trap springs", kind: "event", expr: "1d6", shape: "", cue: "trap", flourish: "rise", reach: 0 }),
  act({ id: "purse", name: "Coin on the bar", kind: "event", expr: "", shape: "", cue: "coin", flourish: "glow", reach: 0 }),
  act({ id: "shift", name: "The room shifts", kind: "event", expr: "", shape: "", cue: "thunder", flourish: "rise", reach: 0 }),
];

export function actionsFor(token: Token): PlayAction[] {
  if (Array.isArray(token.actions)) return cleanActions(token.actions);
  if (token.kind === "foe") return MONSTER_ACTIONS;
  if (token.kind === "pc" || token.kind === "ally") return HERO_ACTIONS;
  return [];
}

export function resolveExpr(action: PlayAction, token: Token | null): string {
  if (action.expr === "@attack") {
    const bonus = token?.atk ?? 0;
    return `1d20${bonus >= 0 ? "+" : ""}${bonus}`;
  }
  if (action.expr === "@damage") return token?.dmg && token.dmg !== "0" ? token.dmg : "1d6";
  return action.expr.trim();
}

export function cleanActions(input: unknown): PlayAction[] {
  if (!Array.isArray(input)) return [];
  const out: PlayAction[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Partial<PlayAction>;
    if (typeof raw.name !== "string" || !KINDS.has(raw.kind as PlayAction["kind"])) continue;
    const shape = SHAPE_IDS.has(raw.shape as BlastShape) ? (raw.shape as BlastShape) : "";
    out.push({
      id: typeof raw.id === "string" && raw.id ? raw.id : `act-${out.length}`,
      name: raw.name.trim().slice(0, 40) || "Action",
      kind: raw.kind as PlayAction["kind"],
      expr: typeof raw.expr === "string" ? raw.expr.trim().slice(0, 48) : "",
      shape,
      cue: CUE_IDS.has(raw.cue as Cue) ? (raw.cue as Cue) : "none",
      flourish: FLOURISH_IDS.has(raw.flourish as Flourish) ? (raw.flourish as Flourish) : "none",
      reach: Math.max(0, Math.min(12, Math.round(Number(raw.reach) || 0))),
    });
  }
  return out.slice(0, 12);
}

export function blankAction(): PlayAction {
  return { id: "", name: "New action", kind: "event", expr: "", shape: "", cue: "none", flourish: "burst", reach: 0 };
}

export interface FlourishMark {
  x: number;
  y: number;
  flourish: Flourish;
  facing: number;
  at: number;
}

const marks: FlourishMark[] = [];

export function pushFlourish(mark: Omit<FlourishMark, "at">): void {
  marks.push({ ...mark, at: performance.now() });
  if (marks.length > 16) marks.shift();
}

export function flourishMarks(now = performance.now()): FlourishMark[] {
  while (marks.length && now - marks[0]!.at > 1200) marks.shift();
  return marks;
}
