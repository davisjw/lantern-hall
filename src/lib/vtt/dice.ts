import { uid } from "./types.ts";

export interface DieFace {
  sides: number;
  value: number;
  kept: boolean;
}

export interface RollResult {
  id: string;
  label: string;
  formula: string;
  detail: string;
  dice: DieFace[];
  modifier: number;
  total: number;
  crit: boolean;
  fumble: boolean;
  at: number;
}

export type Die = 4 | 6 | 8 | 10 | 12 | 20 | 100;
export type RollMode = "normal" | "adv" | "dis";

export function rollDie(sides: number): number {
  return 1 + Math.floor(Math.random() * sides);
}

function finish(
  label: string,
  formula: string,
  dice: DieFace[],
  modifier: number,
  crit: boolean,
  fumble: boolean,
): RollResult {
  const kept = dice.filter((die) => die.kept);
  const sum = kept.reduce((total, die) => total + die.value, 0);
  const dropped = dice.filter((die) => !die.kept).map((die) => die.value);
  const parts = kept.map((die) => String(die.value));
  if (dropped.length) parts.push(`dropped ${dropped.join(", ")}`);
  if (modifier) parts.push(modifier > 0 ? `+${modifier}` : `${modifier}`);
  return {
    id: uid(),
    label,
    formula,
    detail: parts.join(" "),
    dice,
    modifier,
    total: sum + modifier,
    crit,
    fumble,
    at: Date.now(),
  };
}

/** Kept faces only. All ones is a washout. All maximum faces is a clean sweep. */
export function rollOmen(result: RollResult): "washout" | "sweep" | null {
  const kept = result.dice.filter((die) => die.kept);
  if (kept.length === 0) return null;
  if (kept.every((die) => die.value === 1)) return "washout";
  if (kept.every((die) => die.value === die.sides)) return "sweep";
  return null;
}

export function rollPool(opts: {
  count: number;
  sides: number;
  modifier: number;
  mode: RollMode;
  label?: string;
}): RollResult {
  const sides = Math.max(2, Math.min(100, Math.floor(opts.sides)));
  const count = Math.max(1, Math.min(12, Math.floor(opts.count)));
  const modifier = Math.max(-99, Math.min(99, Math.floor(opts.modifier)));
  const advantage = opts.mode !== "normal" && sides === 20 && count === 1;
  let dice: DieFace[];
  if (advantage) {
    const a = rollDie(20);
    const b = rollDie(20);
    const keepHigh = opts.mode === "adv";
    const keepA = keepHigh ? a >= b : a <= b;
    dice = [
      { sides: 20, value: a, kept: keepA },
      { sides: 20, value: b, kept: !keepA },
    ];
  } else {
    dice = Array.from({ length: count }, () => ({
      sides,
      value: rollDie(sides),
      kept: true,
    }));
  }
  const kept = dice.filter((die) => die.kept);
  const crit = sides === 20 && kept.length === 1 && kept[0]!.value === 20 && modifier >= 0;
  const fumble = sides === 20 && kept.length === 1 && kept[0]!.value === 1;
  const modeLabel = advantage ? (opts.mode === "adv" ? " adv" : " dis") : "";
  const modLabel = modifier === 0 ? "" : modifier > 0 ? `+${modifier}` : `${modifier}`;
  const formula = `${advantage ? "2d20" : `${count}d${sides}`}${modLabel}${modeLabel}`;
  return finish(opts.label ?? formula, formula, dice, modifier, crit, fumble);
}

type KeepMode = "kh" | "kl" | "dh" | "dl";

interface ParsedTerm {
  count: number;
  sides: number;
  keep?: { mode: KeepMode; n: number };
  explode?: { mode: "open" | "once"; maxDepth: number };
}

const TERM_SRC = "(\\d*)d(\\d+)(!\\d*)?((?:kh|kl|dh|dl)(\\d+))?";

export function parseDice(expr: string): { terms: ParsedTerm[]; modifier: number; normalized: string } | null {
  const cleaned = expr.trim().toLowerCase().replace(/\s+/g, "");
  if (!cleaned) return null;
  const terms: ParsedTerm[] = [];
  const term = new RegExp(TERM_SRC, "gi");
  let match: RegExpExecArray | null;
  while ((match = term.exec(cleaned))) {
    const count = Math.max(1, Math.min(40, Number(match[1] || 1)));
    const sides = Number(match[2]);
    if (!Number.isFinite(sides) || sides < 2 || sides > 1000) return null;
    let explode: ParsedTerm["explode"];
    if (match[3]) {
      if (match[3] === "!") explode = { mode: "open", maxDepth: 8 };
      else {
        const depth = Number(match[3].slice(1));
        if (!Number.isFinite(depth) || depth < 1) return null;
        explode = depth <= 1 ? { mode: "once", maxDepth: 2 } : { mode: "open", maxDepth: Math.min(8, depth) };
      }
    }
    let keep: ParsedTerm["keep"];
    if (match[4] && match[5]) {
      const n = Number(match[5]);
      if (n > 0) keep = { mode: match[4].slice(0, 2) as KeepMode, n };
    }
    terms.push({ count, sides, keep, explode });
  }
  if (terms.length === 0) return null;
  const rest = cleaned.replace(new RegExp(TERM_SRC, "gi"), "");
  if (rest.replace(/[+-]\d+/g, "") !== "") return null;
  const modifier = (rest.match(/[+-]\d+/g) ?? []).reduce((sum, part) => sum + Number(part), 0);
  return { terms, modifier, normalized: cleaned };
}

function keptSum(faces: number[], keep?: ParsedTerm["keep"]): number {
  if (!keep) return faces.reduce((sum, face) => sum + face, 0);
  const sorted = [...faces].sort((a, b) => a - b);
  const n = Math.min(keep.n, sorted.length);
  const kept =
    keep.mode === "kh"
      ? sorted.slice(sorted.length - n)
      : keep.mode === "kl"
        ? sorted.slice(0, n)
        : keep.mode === "dh"
          ? sorted.slice(0, Math.max(0, sorted.length - n))
          : sorted.slice(n);
  return kept.reduce((sum, face) => sum + face, 0);
}

function explodeOnce(sides: number, explode: NonNullable<ParsedTerm["explode"]>, next: () => number): number {
  let total = 0;
  let depth = 0;
  while (true) {
    const face = next();
    total += face;
    depth += 1;
    if (face !== sides) break;
    if (explode.mode === "once" && depth >= 2) break;
    if (depth >= explode.maxDepth) break;
  }
  return total;
}

function rollGroups(term: ParsedTerm): DieFace[][] {
  const groups: DieFace[][] = [];
  for (let i = 0; i < term.count; i++) {
    const faces: DieFace[] = [];
    if (term.explode) {
      let depth = 0;
      let face = rollDie(term.sides);
      while (true) {
        faces.push({ sides: term.sides, value: face, kept: true });
        depth += 1;
        if (face !== term.sides) break;
        if (term.explode.mode === "once" && depth >= 2) break;
        if (depth >= term.explode.maxDepth) break;
        face = rollDie(term.sides);
      }
    } else {
      faces.push({ sides: term.sides, value: rollDie(term.sides), kept: true });
    }
    groups.push(faces);
  }
  if (term.keep) {
    const order = groups
      .map((faces, index) => ({ index, value: faces.reduce((sum, face) => sum + face.value, 0) }))
      .sort((a, b) => a.value - b.value || a.index - b.index);
    const drop = new Set<number>();
    const n = term.keep.n;
    if (term.keep.mode === "dl") order.slice(0, n).forEach((item) => drop.add(item.index));
    if (term.keep.mode === "dh") order.slice(Math.max(0, order.length - n)).forEach((item) => drop.add(item.index));
    if (term.keep.mode === "kh") order.slice(0, Math.max(0, order.length - n)).forEach((item) => drop.add(item.index));
    if (term.keep.mode === "kl") order.slice(n).forEach((item) => drop.add(item.index));
    for (const index of drop) groups[index]!.forEach((face) => {
      face.kept = false;
    });
  }
  return groups;
}

export function rollExpression(expr: string, label?: string): RollResult | null {
  const parsed = parseDice(expr);
  if (!parsed) return null;
  const dice = parsed.terms.flatMap((term) => rollGroups(term).flat());
  const kept = dice.filter((die) => die.kept);
  const crit = kept.length === 1 && kept[0]!.sides === 20 && kept[0]!.value === 20;
  const fumble = kept.length === 1 && kept[0]!.sides === 20 && kept[0]!.value === 1;
  return finish(label ?? expr.trim(), parsed.normalized, dice, parsed.modifier, crit, fumble);
}

export interface OddsReport {
  expression: string;
  exact: boolean;
  min: number;
  max: number;
  mean: number;
  meet: number | null;
  under: number | null;
  /** Approximate error on the mean, when the report is sampled. */
  band?: number;
  samples?: number;
}

const EXACT_BUDGET = 40_000;

function shift(pmf: Map<number, number>, amount: number): Map<number, number> {
  if (amount === 0) return pmf;
  const out = new Map<number, number>();
  for (const [value, weight] of pmf) out.set(value + amount, weight);
  return out;
}

function convolve(left: Map<number, number>, right: Map<number, number>): Map<number, number> | null {
  const out = new Map<number, number>();
  for (const [a, pa] of left) {
    for (const [b, pb] of right) {
      out.set(a + b, (out.get(a + b) ?? 0) + pa * pb);
      if (out.size > EXACT_BUDGET) return null;
    }
  }
  return out;
}

function termPmf(term: ParsedTerm): Map<number, number> | null {
  if (term.explode) return null;
  if (!term.keep) {
    let current = new Map<number, number>([[0, 1]]);
    for (let i = 0; i < term.count; i++) {
      const next = new Map<number, number>();
      for (const [sum, weight] of current) {
        const share = weight / term.sides;
        for (let face = 1; face <= term.sides; face++) {
          next.set(sum + face, (next.get(sum + face) ?? 0) + share);
        }
      }
      if (next.size > EXACT_BUDGET) return null;
      current = next;
    }
    return current;
  }
  if (term.sides ** term.count > EXACT_BUDGET) return null;
  const pmf = new Map<number, number>();
  const faces = new Array<number>(term.count).fill(1);
  const total = term.sides ** term.count;
  const walk = (index: number) => {
    if (index === term.count) {
      const sub = keptSum(faces, term.keep);
      pmf.set(sub, (pmf.get(sub) ?? 0) + 1 / total);
      return;
    }
    for (let face = 1; face <= term.sides; face++) {
      faces[index] = face;
      walk(index + 1);
    }
  };
  walk(0);
  return pmf;
}

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleTotal(terms: ParsedTerm[], modifier: number, rng: () => number): number {
  let total = modifier;
  for (const term of terms) {
    const faces: number[] = [];
    for (let i = 0; i < term.count; i++) {
      if (term.explode) {
        faces.push(explodeOnce(term.sides, term.explode, () => 1 + Math.floor(rng() * term.sides)));
      } else {
        faces.push(1 + Math.floor(rng() * term.sides));
      }
    }
    total += keptSum(faces, term.keep);
  }
  return total;
}

function monteCarlo(terms: ParsedTerm[], modifier: number, samples: number): Map<number, number> {
  const rng = mulberry32(42);
  const counts = new Map<number, number>();
  for (let i = 0; i < samples; i++) {
    const total = sampleTotal(terms, modifier, rng);
    counts.set(total, (counts.get(total) ?? 0) + 1);
  }
  const pmf = new Map<number, number>();
  for (const [value, count] of counts) pmf.set(value, count / samples);
  return pmf;
}

function reportFrom(expression: string, pmf: Map<number, number>, exact: boolean, target: number | null, samples?: number): OddsReport {
  let mean = 0;
  let min = Infinity;
  let max = -Infinity;
  let mass = 0;
  for (const [value, weight] of pmf) {
    mean += value * weight;
    mass += weight;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  const scale = mass || 1;
  let meet: number | null = null;
  let under: number | null = null;
  if (target != null) {
    let atLeast = 0;
    let atMost = 0;
    for (const [value, weight] of pmf) {
      if (value >= target) atLeast += weight;
      if (value <= target) atMost += weight;
    }
    meet = atLeast / scale;
    under = atMost / scale;
  }
  const meanValue = mean / scale;
  let variance = 0;
  for (const [value, weight] of pmf) variance += (weight / scale) * (value - meanValue) ** 2;
  const stdev = Math.sqrt(variance);
  return {
    expression,
    exact,
    min: min === Infinity ? 0 : min,
    max: max === -Infinity ? 0 : max,
    mean: meanValue,
    meet,
    under,
    band: exact || !samples ? undefined : stdev / Math.sqrt(samples),
    samples: exact ? undefined : samples,
  };
}

/** Exact odds when the pool is small. Exploding and huge pools use a seeded sample. */
export function analyzeDice(expr: string, target?: number): OddsReport | null {
  const parsed = parseDice(expr);
  if (!parsed) return null;
  const goal = target != null && Number.isFinite(target) ? Math.trunc(target) : null;
  const exploding = parsed.terms.some((term) => term.explode);
  if (!exploding) {
    let combined: Map<number, number> | null = new Map([[0, 1]]);
    for (const term of parsed.terms) {
      const part = termPmf(term);
      if (!part || !combined) {
        combined = null;
        break;
      }
      combined = convolve(combined, part);
    }
    if (combined) return reportFrom(parsed.normalized, shift(combined, parsed.modifier), true, goal);
  }
  const samples = 8000;
  return reportFrom(parsed.normalized, monteCarlo(parsed.terms, parsed.modifier, samples), false, goal, samples);
}

export function compareDice(a: string, b: string, target?: number): { left: OddsReport; right: OddsReport; meanDelta: number; meetDelta: number | null } | null {
  const left = analyzeDice(a, target);
  const right = analyzeDice(b, target);
  if (!left || !right) return null;
  return {
    left,
    right,
    meanDelta: right.mean - left.mean,
    meetDelta: left.meet != null && right.meet != null ? right.meet - left.meet : null,
  };
}

export function rollAbility(): RollResult {
  return rollExpression("4d6dl1", "Ability")!;
}
