export type Theme = "tavern" | "dungeon" | "wild" | "deck" | "crypt" | "parchment" | "shore" | "sewer" | "forge" | "snow" | "temple";

export type MapMotion = "still" | "moving";

/** Weather over an outdoor scene. Indoor floors ignore it. Unset means clear. */
export type Sky = "clear" | "moon" | "storm";

export type Kind = "pc" | "ally" | "foe" | "object" | "vehicle" | "marker";

export type TokenColor =
  | "copper"
  | "moss"
  | "tide"
  | "wine"
  | "gold"
  | "slate"
  | "rose"
  | "ash";

export type Tool = "select" | "pan" | "reveal" | "shroud" | "pen" | "measure" | "ping" | "paint" | "blast";

export type SystemId = "dnd5e" | "coc7e" | "generic";

export type TileType = "floor" | "wall" | "door" | "shut" | "secret" | "hall" | "chest" | "pit" | "water" | "falls" | "stairs" | "trap" | "lava" | "torch" | "empty";

export type BlastShape = "circle" | "cone" | "line" | "square";

export type Ability = "str" | "dex" | "con" | "int" | "wis" | "cha";

export type IconId =
  | "human-rogue"
  | "dwarf-fighter"
  | "elf-mage"
  | "human-priest"
  | "beast"
  | "horror"
  | "human-foe"
  | "human-traveler";

export type IconMotion = "still" | "animated";

export type Race = "human" | "elf" | "dwarf" | "orc" | "beast" | "horror";

export type Gender = "female" | "male";

export type ObjectIcon = "cask" | "knife" | "chest" | "lantern" | "gear";

export interface Gear {
  id: string;
  name: string;
  qty: number;
  note: string;
  /** When set, dropping it puts an object back on the map. */
  place: boolean;
  hp: number;
  maxHp: number;
  ac: number;
  portable: boolean;
  storage: boolean;
  objectIcon: ObjectIcon;
}

export type Cue = "slash" | "shot" | "spell" | "heal" | "thunder" | "door" | "step" | "roar" | "trap" | "coin" | "none";

export type Flourish = "slash" | "burst" | "glow" | "bolt" | "rise" | "none";

export interface PlayAction {
  id: string;
  name: string;
  kind: "attack" | "spell" | "move" | "event";
  /** Dice formula, or @attack / @damage to use the sheet. */
  expr: string;
  shape: BlastShape | "";
  cue: Cue;
  flourish: Flourish;
  /** How far a move or a template reaches, in squares. */
  reach: number;
}

export interface Blast {
  id: string;
  shape: BlastShape;
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export type Pen = "chalk" | "ember" | "moss" | "blood" | "tide";

export interface Token {
  id: string;
  name: string;
  kind: Kind;
  color: TokenColor;
  x: number;
  y: number;
  size: 1 | 2 | 3;
  hp: number;
  maxHp: number;
  ac: number;
  init: number | null;
  initMod: number;
  atk: number;
  dmg: string;
  hidden: boolean;
  conditions: string[];
  note: string;
  /** Death-save tally while at 0 hit points. */
  saves?: { ok: number; fail: number };
  /** Class, job, or nature. Shown on the sheet. */
  role?: string;
  /** Walking speed in feet. */
  speed?: number;
  abilities?: Partial<Record<Ability, number>>;
  /** Custom actions. Empty means the base set for this kind. */
  actions?: PlayAction[];
  /** Facing in degrees, clockwise from north. */
  rotation?: number;
  /** Sight radius in squares. Heroes also use the scene vision when this is unset. */
  light?: number;
  /** Built-in portrait. Unset uses race and role. */
  icon?: IconId;
  /** Still holds one frame. Animated plays the pose frames. */
  iconMotion?: IconMotion;
  race?: Race;
  /** Used with race and role to pick the full-body figure. */
  gender?: Gender;
  inventory?: Gear[];
  /** Object can be picked up. People ignore this. */
  portable?: boolean;
  /** Object keeps an inventory of its own. */
  storage?: boolean;
  objectIcon?: ObjectIcon;
  san?: number;
  sanMax?: number;
  mp?: number;
  mpMax?: number;
  stress?: number;
  stressMax?: number;
}

export interface Stroke {
  id: string;
  points: { x: number; y: number }[];
  pen: Pen;
  width: number;
}

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface Scene {
  id: string;
  name: string;
  theme: Theme;
  grid: number;
  showGrid: boolean;
  fog: boolean;
  revealed: string[];
  /** Painted cells. Floor means bare map. Walls and pits block sight. */
  tiles: Record<string, TileType>;
  /** Default sight radius, in squares, for heroes. 0 keeps manual fog only. */
  vision: number;
  width: number;
  height: number;
  tokens: Token[];
  strokes: Stroke[];
  /** Keeper-only. */
  notes: string;
  /** Read in the player view. */
  handout: string;
  blasts: Blast[];
  /** When false, carried lights are out. Scene sight still works. */
  lights: boolean;
  /** Still freezes water, falls, lava, and flames. Unset plays them. */
  motion?: MapMotion;
  /** Outdoor only. Clear, moon, or storm. Indoor scenes ignore this. */
  sky?: Sky;
  camera: Camera;
}

export interface LogEntry {
  id: string;
  text: string;
  tone: "roll" | "crit" | "fumble" | "turn" | "note" | "chat";
  at: number;
}

export type SessionStatus = "preparing" | "live" | "paused" | "ended";

export interface Campaign {
  version: 1;
  id: string;
  name: string;
  activeSceneId: string;
  round: number;
  turnIndex: number;
  systemId: SystemId;
  /** Who else may edit the shared table, by peer id. */
  helpers: string[];
  session: SessionStatus;
  /** Keeper events for this table. */
  worldActions: PlayAction[];
  scenes: Scene[];
  log: LogEntry[];
}

export const WORLD = { w: 2048, h: 1536, grid: 64 } as const;

export const CONDITIONS = [
  "Blinded",
  "Charmed",
  "Frightened",
  "Poisoned",
  "Prone",
  "Restrained",
  "Concentrating",
  "Blessed",
  "Marked",
  "Stunned",
  "Dead",
] as const;

export const FEET_PER_SQUARE = 5;

export function uid(): string {
  return crypto.randomUUID();
}

export function cellKey(cx: number, cy: number): string {
  return `${cx},${cy}`;
}

export function cellCenter(cx: number, cy: number, grid = WORLD.grid): { x: number; y: number } {
  return { x: (cx + 0.5) * grid, y: (cy + 0.5) * grid };
}

export function snapCenter(x: number, y: number, grid: number, size: number): { x: number; y: number } {
  const span = size * grid;
  const left = Math.round((x - span / 2) / grid) * grid;
  const top = Math.round((y - span / 2) / grid) * grid;
  return { x: left + span / 2, y: top + span / 2 };
}

export function rectCells(x0: number, y0: number, x1: number, y1: number): string[] {
  const out: string[] = [];
  const xa = Math.min(x0, x1);
  const xb = Math.max(x0, x1);
  const ya = Math.min(y0, y1);
  const yb = Math.max(y0, y1);
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) out.push(cellKey(x, y));
  }
  return out;
}

export function activeScene(campaign: Campaign): Scene {
  return (
    campaign.scenes.find((scene) => scene.id === campaign.activeSceneId) ?? campaign.scenes[0]!
  );
}

export function isCreature(token: Token): boolean {
  return token.kind === "pc" || token.kind === "ally" || token.kind === "foe";
}

export function turnOrder(scene: Scene): Token[] {
  return scene.tokens
    .filter(
      (token) =>
        isCreature(token) &&
        token.init !== null &&
        token.hp > 0 &&
        !token.conditions.includes("Dead") &&
        !token.conditions.includes("Stunned"),
    )
    .slice()
    .sort((a, b) => b.init! - a.init! || a.name.localeCompare(b.name));
}

export function clampTurn(campaign: Campaign): Campaign {
  const order = turnOrder(activeScene(campaign));
  if (order.length === 0) return { ...campaign, turnIndex: 0 };
  return { ...campaign, turnIndex: Math.min(campaign.turnIndex, order.length - 1) };
}
