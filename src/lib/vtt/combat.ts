import { rollExpression, rollPool, type RollResult } from "./dice.ts";
import {
  uid,
  type Gear,
  type Gender,
  type ObjectIcon,
  type PlayAction,
  type Race,
  type Token,
} from "./types.ts";
import { cleanIconFields } from "./icons.ts";

const RACES = new Set<Race>(["human", "elf", "dwarf", "orc", "beast", "horror"]);
const OBJECT_ICONS = new Set<ObjectIcon>(["cask", "knife", "chest", "lantern", "gear"]);

export function squaresBetween(a: Token, b: Token, grid: number): number {
  const ax = Math.floor(a.x / grid);
  const ay = Math.floor(a.y / grid);
  const bx = Math.floor(b.x / grid);
  const by = Math.floor(b.y / grid);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

export function isDestroyed(token: Token): boolean {
  return token.kind === "object" && (token.conditions.includes("Destroyed") || (token.maxHp > 0 && token.hp <= 0));
}

export function cleanGear(input: unknown): Gear[] {
  if (!Array.isArray(input)) return [];
  const out: Gear[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Partial<Gear>;
    if (typeof raw.name !== "string" || !raw.name.trim()) continue;
    const icon = OBJECT_ICONS.has(raw.objectIcon as ObjectIcon) ? (raw.objectIcon as ObjectIcon) : "gear";
    out.push({
      id: typeof raw.id === "string" && raw.id ? raw.id : uid(),
      name: raw.name.trim().slice(0, 40),
      qty: Math.max(1, Math.min(99, Math.round(Number(raw.qty) || 1))),
      note: typeof raw.note === "string" ? raw.note.slice(0, 120) : "",
      place: !!raw.place,
      hp: Math.round(Number(raw.hp) || 1),
      maxHp: Math.max(1, Math.round(Number(raw.maxHp) || Number(raw.hp) || 1)),
      ac: Math.max(0, Math.round(Number(raw.ac) || 10)),
      portable: raw.portable !== false,
      storage: !!raw.storage,
      objectIcon: icon,
    });
  }
  return out.slice(0, 24);
}

export function cleanRace(value: unknown): Race | undefined {
  return RACES.has(value as Race) ? (value as Race) : undefined;
}

export function cleanGender(value: unknown): Gender | undefined {
  return value === "female" || value === "male" ? value : undefined;
}

export function cleanObjectIcon(value: unknown): ObjectIcon {
  return OBJECT_ICONS.has(value as ObjectIcon) ? (value as ObjectIcon) : "gear";
}

function conditions(token: Token, add: string | null, remove: string[]): string[] {
  const next = token.conditions.filter((item) => !remove.includes(item));
  if (add && !next.includes(add)) next.push(add);
  return next;
}

/** A lightning strike can hurt this. Markers, vehicles, the dead, and scenery cannot. */
export function canStrike(token: Token): boolean {
  if (token.kind === "marker" || token.kind === "vehicle") return false;
  if (token.conditions.includes("Dead") || token.conditions.includes("Destroyed")) return false;
  if (token.kind === "object") return token.maxHp > 0 && token.hp > 0;
  if (token.hp <= -3) return false;
  return token.kind === "pc" || token.kind === "ally" || token.kind === "foe";
}

/** Damage. Creatures stun at 0 and die at -3. Objects are destroyed at 0. */
export function harm(token: Token, amount: number): { token: Token; line: string } {
  const hit = Math.max(0, Math.round(amount));
  if (hit <= 0) return { token, line: "" };
  if (token.kind === "object") {
    if (token.hp <= 0 || token.conditions.includes("Destroyed")) return { token, line: "" };
    const hp = Math.max(0, token.hp - hit);
    if (hp <= 0) {
      return {
        token: { ...token, hp: 0, conditions: conditions(token, "Destroyed", []) },
        line: `${token.name} is destroyed.`,
      };
    }
    return { token: { ...token, hp }, line: `${token.name} is at ${hp}.` };
  }
  if (token.conditions.includes("Dead") || token.hp <= -3) return { token, line: "" };
  const hp = token.hp - hit;
  if (hp <= -3) {
    return {
      token: { ...token, hp: -3, conditions: conditions(token, "Dead", ["Stunned", "Stable"]) },
      line: `${token.name} dies.`,
    };
  }
  if (hp <= 0) {
    return {
      token: { ...token, hp, conditions: conditions(token, "Stunned", ["Dead", "Stable"]) },
      line: `${token.name} is stunned at ${hp}.`,
    };
  }
  return { token: { ...token, hp }, line: `${token.name} is at ${hp}.` };
}

/** Healing. A keeper can lift someone back above 0, which clears stun and death. */
export function mend(token: Token, amount: number): { token: Token; line: string } {
  const gain = Math.max(0, Math.round(amount));
  if (gain <= 0 || token.kind === "marker" || token.kind === "vehicle") return { token, line: "" };
  if (token.kind === "object" && token.maxHp <= 0) return { token, line: "" };
  const cap = token.maxHp > 0 ? token.maxHp : token.hp + gain;
  const hp = Math.min(cap, token.hp + gain);
  const cleared = hp > 0 ? ["Stunned", "Dead", "Destroyed", "Stable"] : [];
  return {
    token: { ...token, hp, conditions: conditions(token, null, cleared) },
    line: `${token.name} is at ${hp}.`,
  };
}

export function bleedOne(token: Token, slip: boolean): { token: Token; line: string | null } {
  if (token.kind !== "pc" && token.kind !== "ally" && token.kind !== "foe") return { token, line: null };
  if (token.hp > 0 || token.conditions.includes("Dead")) return { token, line: null };
  if (!slip) return { token, line: `${token.name} holds on at ${token.hp}.` };
  const next = harm(token, 1);
  return { token: next.token, line: next.line || null };
}

function damageFormula(action: PlayAction, attacker: Token): string {
  if (!action.expr || action.expr === "@attack" || action.expr === "@damage") {
    return attacker.dmg && attacker.dmg !== "0" ? attacker.dmg : "1d6";
  }
  return action.expr;
}

function inArc(attacker: Token, target: Token, action: PlayAction): boolean {
  if (!action.shape || action.shape === "circle" || action.shape === "square") return true;
  const facing = ((attacker.rotation ?? 0) * Math.PI) / 180;
  const dx = target.x - attacker.x;
  const dy = target.y - attacker.y;
  const len = Math.hypot(dx, dy) || 1;
  const dot = (dx / len) * Math.sin(facing) + (dy / len) * -Math.cos(facing);
  if (action.shape === "line") return dot > 0.75;
  return dot > 0.35;
}

function canBeHit(attacker: Token, target: Token): boolean {
  if (target.id === attacker.id || isDestroyed(target)) return false;
  if (target.kind === "marker" || target.kind === "vehicle") return false;
  if (target.conditions.includes("Dead")) return false;
  if (target.kind === "object") return target.maxHp > 0 && target.hp > 0;
  if (attacker.kind === "foe") return target.kind === "pc" || target.kind === "ally";
  return target.kind === "foe";
}

export function strikeTargets(
  attacker: Token,
  tokens: Token[],
  grid: number,
  action: PlayAction,
  selectedId: string | null,
): Token[] {
  const reach = Math.max(action.reach || 1, 1);
  const pool = tokens.filter((token) => {
    if (!canBeHit(attacker, token)) return false;
    const dist = squaresBetween(attacker, token, grid);
    return dist > 0 && dist <= reach && inArc(attacker, token, action);
  });
  if (!action.shape && selectedId && selectedId !== attacker.id) {
    const chosen = pool.find((token) => token.id === selectedId);
    if (chosen) return [chosen];
  }
  if (action.shape) return pool;
  pool.sort((a, b) => {
    const rank = (token: Token) => (token.kind === "object" ? 1 : 0);
    return rank(a) - rank(b) || squaresBetween(attacker, a, grid) - squaresBetween(attacker, b, grid);
  });
  return pool.slice(0, 1);
}

export interface StrikeOutcome {
  tokens: Token[];
  lines: string[];
  roll: RollResult | null;
}

export function resolveStrike(
  attacker: Token,
  tokens: Token[],
  grid: number,
  action: PlayAction,
  selectedId: string | null,
): StrikeOutcome {
  if (action.cue === "heal") {
    const result = rollExpression(damageFormula(action, attacker), action.name);
    const amount = Math.max(0, result?.total ?? 0);
    let target = attacker;
    if ((action.reach ?? 0) > 0 && selectedId && selectedId !== attacker.id) {
      const chosen = tokens.find(
        (token) =>
          token.id === selectedId &&
          (token.kind === "pc" || token.kind === "ally" || token.kind === "foe") &&
          !token.conditions.includes("Dead") &&
          squaresBetween(attacker, token, grid) <= action.reach,
      );
      if (chosen) target = chosen;
    }
    const healed = mend(target, amount);
    return {
      tokens: tokens.map((token) => (token.id === target.id ? healed.token : token)),
      lines: [`${attacker.name} — ${action.name} heals ${amount}. ${healed.line}`.trim()],
      roll: result,
    };
  }
  if (action.kind !== "attack" && action.kind !== "spell") return { tokens, lines: [], roll: null };
  if (action.kind === "spell" && !action.expr) return { tokens, lines: [], roll: null };
  const targets = strikeTargets(attacker, tokens, grid, action, selectedId);
  if (targets.length === 0) {
    return { tokens, lines: [`${attacker.name} — ${action.name} finds nothing in reach.`], roll: null };
  }
  let next = tokens;
  const lines: string[] = [];
  let last: RollResult | null = null;
  for (const target of targets) {
    const attack = rollPool({
      count: 1,
      sides: 20,
      modifier: attacker.atk,
      mode: "normal",
      label: `${attacker.name} ${action.name}`,
    });
    last = attack;
    const natural = attack.dice.find((die) => die.kept)?.value ?? 0;
    const hit = natural === 20 || (natural !== 1 && attack.total >= target.ac);
    if (!hit) {
      lines.push(`${attacker.name} — ${action.name} misses ${target.name} (${attack.total} vs AC ${target.ac}).`);
      continue;
    }
    const damage = rollExpression(damageFormula(action, attacker), `${action.name} damage`);
    const amount = Math.max(0, damage?.total ?? 0);
    const wounded = harm(next.find((token) => token.id === target.id) ?? target, amount);
    next = next.map((token) => (token.id === target.id ? wounded.token : token));
    lines.push(
      `${attacker.name} — ${action.name} hits ${target.name} (${attack.total} vs AC ${target.ac}) for ${amount}. ${wounded.line}`,
    );
  }
  return { tokens: next, lines, roll: last };
}

export function cleanToken(token: Token): Token {
  const object = token.kind === "object";
  const base = object && !(token.maxHp > 0) ? { ...token, hp: 8, maxHp: 8, ac: token.ac || 10, storage: token.storage ?? true, objectIcon: token.objectIcon ?? "cask" } : token;
  return cleanIconFields({
    ...base,
    race: object ? undefined : cleanRace(base.race),
    gender: object ? undefined : cleanGender(base.gender),
    inventory: cleanGear(base.inventory),
    portable: object ? !!base.portable : undefined,
    storage: object ? !!base.storage : undefined,
    objectIcon: object ? cleanObjectIcon(base.objectIcon) : undefined,
    role: object ? undefined : base.role,
  });
}

export function gearFromToken(token: Token): Gear {
  return {
    id: uid(),
    name: token.name,
    qty: 1,
    note: token.note,
    place: true,
    hp: Math.max(1, token.hp),
    maxHp: Math.max(1, token.maxHp || token.hp || 1),
    ac: token.ac || 10,
    portable: true,
    storage: !!token.storage,
    objectIcon: cleanObjectIcon(token.objectIcon),
  };
}

export function tokenFromGear(gear: Gear, x: number, y: number): Token {
  return {
    id: uid(),
    name: gear.name,
    kind: "object",
    color: "ash",
    x,
    y,
    size: 1,
    hp: gear.hp,
    maxHp: gear.maxHp,
    ac: gear.ac,
    init: null,
    initMod: 0,
    atk: 0,
    dmg: "0",
    hidden: false,
    conditions: [],
    note: gear.note,
    inventory: [],
    portable: true,
    storage: gear.storage,
    objectIcon: gear.objectIcon,
  };
}
