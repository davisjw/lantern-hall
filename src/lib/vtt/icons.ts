import type { Gender, IconId, IconMotion, ObjectIcon, PlayAction, Token } from "./types.ts";

export type ClipAction = "idle" | "strike" | "cast" | "mend" | "step";

export const ICONS: { id: IconId; label: string; actions: ClipAction[] }[] = [
  { id: "human-rogue", label: "Human rogue", actions: ["idle", "strike", "cast", "mend", "step"] },
  { id: "dwarf-fighter", label: "Dwarf fighter", actions: ["idle", "strike", "cast", "mend", "step"] },
  { id: "elf-mage", label: "Elf mage", actions: ["idle", "strike", "cast", "mend", "step"] },
  { id: "human-priest", label: "Human priest", actions: ["idle", "strike", "cast", "mend", "step"] },
  { id: "beast", label: "Beast", actions: ["idle", "strike", "step"] },
  { id: "horror", label: "Horror", actions: ["idle", "strike", "cast", "step"] },
  { id: "human-foe", label: "Foe", actions: ["idle", "strike", "step"] },
  { id: "human-traveler", label: "Traveler", actions: ["idle", "step"] },
];

const ICON_IDS = new Set<string>(ICONS.map((icon) => icon.id));

const LEGACY: Record<string, IconId> = {
  traveler: "human-traveler",
  fighter: "dwarf-fighter",
  rogue: "human-rogue",
  mage: "elf-mage",
  priest: "human-priest",
  beast: "beast",
  horror: "horror",
  foe: "human-foe",
};

export type IconPose = "idle" | "slash" | "cast" | "glow" | "stride" | "rear";

export function frameSrc(id: IconId, action: ClipAction, index: number): string {
  return `/icons/anim/${id}/${action}/${index}.png`;
}

export function iconSrc(id: IconId): string {
  return frameSrc(id, "idle", 0);
}

export function objectSrc(icon: ObjectIcon): string {
  return `/icons/objects/${icon === "gear" ? "chest" : icon}.png`;
}

export function clipActions(id: IconId): ClipAction[] {
  return ICONS.find((icon) => icon.id === id)?.actions ?? ["idle"];
}

export function clipActionForPose(pose: IconPose, id: IconId): ClipAction {
  const has = (action: ClipAction) => clipActions(id).includes(action);
  if ((pose === "slash" || pose === "rear") && has("strike")) return "strike";
  if (pose === "cast" && has("cast")) return "cast";
  if (pose === "glow" && has("mend")) return "mend";
  if (pose === "stride" && has("step")) return "step";
  if (pose === "slash" && has("cast")) return "cast";
  if ((pose === "slash" || pose === "rear" || pose === "stride") && has("step")) return "step";
  return "idle";
}

const LOOP = [0, 1, 2, 3, 2, 1] as const;
const IDLE_FRAME_MS = 240;
const ACTION_FRAME_MS = 150;
const EXIT_MS = 280;
const ACTION_LOOP_MS = ACTION_FRAME_MS * LOOP.length;
const ACTION_HOLD = ACTION_LOOP_MS + EXIT_MS;

/** Hold the pose, then glide into the next so the loop never pops. */
function easeHold(raw: number): number {
  if (raw < 0.42) return 0;
  const u = (raw - 0.42) / 0.58;
  return u * u * (3 - 2 * u);
}

export function frameIndex(now: number, action: ClipAction, still: boolean): number {
  return frameBlend(now, action, still).a;
}

/** Ping-pong so the clip leaves on the same pose it started on, blended so the steps are fluid. */
export function frameBlend(elapsed: number, action: ClipAction, still: boolean): { a: number; b: number; t: number } {
  if (still || !motionAllowed()) return { a: 0, b: 0, t: 0 };
  const frameMs = action === "idle" ? IDLE_FRAME_MS : ACTION_FRAME_MS;
  const pos = Math.max(0, elapsed) / frameMs;
  const wrapped = action === "idle" ? pos % LOOP.length : Math.min(pos, LOOP.length);
  if (action !== "idle" && pos >= LOOP.length) return { a: 0, b: 0, t: 0 };
  const i = Math.floor(wrapped) % LOOP.length;
  const raw = wrapped - Math.floor(wrapped);
  return { a: LOOP[i] ?? 0, b: LOOP[(i + 1) % LOOP.length] ?? 0, t: easeHold(raw) };
}

export function defaultIcon(token: Pick<Token, "kind" | "role" | "name" | "abilities" | "race">): IconId {
  if (token.race === "beast") return "beast";
  if (token.race === "horror") return "horror";
  const hay = `${token.role ?? ""} ${token.name}`.toLowerCase();
  if (/beast|wolf|owlbear|bear|creature|hound|spider/.test(hay)) return "beast";
  if (/horror|cult|aberrat/.test(hay)) return "horror";
  if (/rogue|thief|scout|assassin|cutpurse/.test(hay)) return "human-rogue";
  if (/priest|cleric|chaplain|acolyte|brother|friar/.test(hay)) return "human-priest";
  if (/wizard|witch|scholar|mage|sorcer/.test(hay)) return "elf-mage";
  if (/fighter|warrior|knight|soldier|guard|barbarian/.test(hay)) return "dwarf-fighter";
  const abilities = token.abilities;
  if (abilities && token.kind !== "foe") {
    const ranked = (["str", "dex", "con", "int", "wis", "cha"] as const)
      .map((id) => ({ id, value: abilities[id] ?? 0 }))
      .sort((a, b) => b.value - a.value);
    const top = ranked[0];
    if (top && top.value > 0) {
      if (top.id === "dex") return "human-rogue";
      if (top.id === "str" || top.id === "con") return "dwarf-fighter";
      if (top.id === "int") return "elf-mage";
      if (top.id === "wis") return "human-priest";
    }
  }
  return token.kind === "foe" ? "human-foe" : "human-traveler";
}

export function resolvedIcon(token: Pick<Token, "kind" | "role" | "name" | "abilities" | "icon" | "race">): IconId {
  const stored = token.icon && (ICON_IDS.has(token.icon) ? token.icon : LEGACY[token.icon]);
  return stored ?? defaultIcon(token);
}

export function cleanIconFields<T extends { icon?: IconId; iconMotion?: IconMotion }>(token: T): T {
  const raw = token.icon as string | undefined;
  const icon = raw && ICON_IDS.has(raw) ? (raw as IconId) : raw && LEGACY[raw] ? LEGACY[raw] : undefined;
  const iconMotion = token.iconMotion === "still" || token.iconMotion === "animated" ? token.iconMotion : undefined;
  return { ...token, icon, iconMotion };
}

export function poseFor(action: Pick<PlayAction, "kind" | "cue" | "flourish">): IconPose {
  if (action.flourish === "slash" || action.cue === "slash") return "slash";
  if (action.cue === "roar") return "rear";
  if (action.flourish === "glow" || action.cue === "heal") return "glow";
  if (action.kind === "move" || action.cue === "step" || action.flourish === "rise") return "stride";
  if (action.flourish === "bolt" || action.cue === "shot" || action.cue === "spell") return "cast";
  return "idle";
}

const poses = new Map<string, { pose: IconPose; until: number; started: number }>();
const listeners = new Set<() => void>();

export function markPose(id: string, pose: IconPose): void {
  if (pose === "idle") return;
  const started = performance.now();
  poses.set(id, { pose, until: started + ACTION_HOLD, started });
  listeners.forEach((listener) => listener());
  window.setTimeout(() => listeners.forEach((listener) => listener()), ACTION_HOLD + 40);
}

export function currentPose(id: string, now: number): IconPose {
  const mark = poses.get(id);
  if (!mark || now > mark.until) return "idle";
  return mark.pose;
}

/** Idle loops on the clock. An action plays once from its own start and eases back into the idle pose. */
export function poseElapsed(id: string, now: number): { pose: IconPose; elapsed: number } {
  const mark = poses.get(id);
  if (!mark || now > mark.until) return { pose: "idle", elapsed: now };
  return { pose: mark.pose, elapsed: now - mark.started };
}

export type PortraitSample = {
  action: ClipAction;
  a: number;
  b: number;
  t: number;
  idleMix: number;
  idleA: number;
  idleB: number;
  idleT: number;
};

/** What to paint now. An action ping-pongs back to its first frame, then dissolves into idle. */
export function portraitSample(id: string, icon: IconId, now: number, still: boolean): PortraitSample {
  const idle = frameBlend(now, "idle", still);
  const rest: PortraitSample = {
    action: "idle",
    a: idle.a,
    b: idle.b,
    t: idle.t,
    idleMix: 1,
    idleA: idle.a,
    idleB: idle.b,
    idleT: idle.t,
  };
  if (still) return { ...rest, a: 0, b: 0, t: 0, idleA: 0, idleB: 0, idleT: 0 };
  const mark = poses.get(id);
  if (!mark || now > mark.until) return rest;
  const action = clipActionForPose(mark.pose, icon);
  if (action === "idle") return rest;
  const elapsed = Math.max(0, now - mark.started);
  const blend = frameBlend(elapsed, action, false);
  let idleMix = 0;
  if (elapsed >= ACTION_LOOP_MS) {
    const u = Math.min(1, (elapsed - ACTION_LOOP_MS) / EXIT_MS);
    idleMix = u * u * (3 - 2 * u);
  }
  return {
    action,
    a: blend.a,
    b: blend.b,
    t: blend.t,
    idleMix,
    idleA: idle.a,
    idleB: idle.b,
    idleT: idle.t,
  };
}

export function subscribePoses(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function motionAllowed(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const images = new Map<string, HTMLImageElement>();

export function frameImage(id: IconId, action: ClipAction, index: number): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  const key = `${id}/${action}/${index}`;
  let image = images.get(key);
  if (!image) {
    image = new Image();
    image.src = frameSrc(id, action, index);
    images.set(key, image);
  }
  return image.complete && image.naturalWidth > 0 ? image : null;
}

export function objectImage(icon: ObjectIcon): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  const key = `object/${icon}`;
  let image = images.get(key);
  if (!image) {
    image = new Image();
    image.src = objectSrc(icon);
    images.set(key, image);
  }
  return image.complete && image.naturalWidth > 0 ? image : null;
}

export type FigurePose = "idle" | "attack" | "sleep" | "dead";
export type FigureClass = "wizard" | "archer" | "paladin" | "fighter" | "rogue" | "priest" | "witch" | "bruiser" | "beast";

const SHIPPED = new Set([
  "beast",
  "dwarf-female-fighter",
  "dwarf-male-fighter",
  "elf-female-archer",
  "elf-female-witch",
  "elf-male-archer",
  "elf-male-witch",
  "human-female-bruiser",
  "human-female-paladin",
  "human-female-priest",
  "human-female-rogue",
  "human-female-wizard",
  "human-male-bruiser",
  "human-male-paladin",
  "human-male-priest",
  "human-male-rogue",
  "human-male-wizard",
]);

export function figureClass(token: Pick<Token, "role" | "kind" | "name">): FigureClass {
  const hay = `${token.role ?? ""} ${token.name}`.toLowerCase();
  if (token.kind !== "object" && /owlbear|wolf|hound|beast/.test(hay)) return "beast";
  if (/paladin/.test(hay)) return "paladin";
  if (/archer|ranger|bow/.test(hay)) return "archer";
  if (/witch/.test(hay)) return "witch";
  if (/wizard|mage|sorcer|scholar/.test(hay)) return "wizard";
  if (/priest|cleric|chaplain|friar|acolyte/.test(hay)) return "priest";
  if (/rogue|thief|scout|assassin|cutpurse/.test(hay)) return "rogue";
  if (/bruiser|thug|bandit|ruffian/.test(hay)) return "bruiser";
  if (/fighter|warrior|knight|soldier|guard|barbarian/.test(hay)) return "fighter";
  return token.kind === "foe" ? "bruiser" : "fighter";
}

export function figureKey(token: Pick<Token, "race" | "gender" | "role" | "kind" | "name">): string {
  const hay = `${token.role ?? ""} ${token.name}`.toLowerCase();
  if (token.race === "beast" || token.race === "horror" || /owlbear|wolf|hound|beast|horror/.test(hay)) return "beast";
  const gender: Gender = token.gender === "female" ? "female" : "male";
  const race = token.race === "elf" || token.race === "dwarf" ? token.race : "human";
  return `${race}-${gender}-${figureClass(token)}`;
}

/** Nearest shipped full-body figure for this race, class, and gender. */
export function shippedFigure(token: Pick<Token, "race" | "gender" | "role" | "kind" | "name">): string | null {
  const exact = figureKey(token);
  if (exact === "beast") return SHIPPED.has("beast") ? "beast" : null;
  const gender: Gender = token.gender === "female" ? "female" : "male";
  const other: Gender = gender === "female" ? "male" : "female";
  const race = token.race === "elf" || token.race === "dwarf" ? token.race : "human";
  const klass = figureClass(token);
  const keys = [
    exact,
    `${race}-${gender}-${klass}`,
    `${race}-${other}-${klass}`,
    `human-${gender}-${klass}`,
    `elf-${gender}-${klass}`,
    `dwarf-${gender}-${klass}`,
    `human-${other}-${klass}`,
    `elf-${other}-${klass}`,
    `dwarf-${other}-${klass}`,
  ];
  return keys.find((key) => SHIPPED.has(key)) ?? null;
}

export function figureSrc(key: string, pose: FigurePose, index: number): string {
  return `/icons/figures/${key}/${pose}/${index}.png`;
}

export function figurePoseFor(token: Pick<Token, "hp" | "conditions" | "kind">, action: IconPose): FigurePose {
  if (token.conditions.includes("Dead") || token.hp <= -3) return "dead";
  if (token.conditions.some((item) => /asleep|sleep|unconscious/i.test(item))) return "sleep";
  if (action === "slash" || action === "rear" || action === "cast") return "attack";
  return "idle";
}

export type FigureSample = {
  pose: FigurePose;
  a: number;
  b: number;
  t: number;
  restPose: FigurePose;
  restA: number;
  restB: number;
  restT: number;
  restMix: number;
};

/** Idle and sleep loop. An attack plays once and eases back into idle. Dead holds still. */
export function figureSample(id: string, status: FigurePose, now: number, still: boolean): FigureSample {
  const restPose: FigurePose = status === "sleep" ? "sleep" : status === "dead" ? "dead" : "idle";
  const rest = frameBlend(now, "idle", still || status === "dead");
  const held = status === "dead" || still;
  const resting: FigureSample = {
    pose: restPose,
    a: held ? 0 : rest.a,
    b: held ? 0 : rest.b,
    t: held ? 0 : rest.t,
    restPose,
    restA: held ? 0 : rest.a,
    restB: held ? 0 : rest.b,
    restT: held ? 0 : rest.t,
    restMix: 1,
  };
  if (status !== "attack" || still) return resting;
  const mark = poses.get(id);
  if (!mark || now > mark.until) return resting;
  const elapsed = Math.max(0, now - mark.started);
  const blend = frameBlend(elapsed, "strike", false);
  let restMix = 0;
  if (elapsed >= ACTION_LOOP_MS) {
    const u = Math.min(1, (elapsed - ACTION_LOOP_MS) / EXIT_MS);
    restMix = u * u * (3 - 2 * u);
  }
  return {
    pose: "attack",
    a: blend.a,
    b: blend.b,
    t: blend.t,
    restPose: "idle",
    restA: rest.a,
    restB: rest.b,
    restT: rest.t,
    restMix,
  };
}

function loadedImage(src: string): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  let image = images.get(src);
  if (!image) {
    image = new Image();
    image.src = src;
    images.set(src, image);
  }
  return image.complete && image.naturalWidth > 0 ? image : null;
}

export function figureImage(key: string, pose: FigurePose, index: number): HTMLImageElement | null {
  const poses: FigurePose[] = pose === "idle" ? ["idle"] : [pose, "idle"];
  for (const next of poses) {
    const image = loadedImage(figureSrc(key, next, index)) ?? (index === 0 ? null : loadedImage(figureSrc(key, next, 0)));
    if (image) return image;
  }
  return null;
}

export function figureLabel(token: Pick<Token, "race" | "gender" | "role" | "kind" | "name">): string {
  if (figureKey(token) === "beast") return "Beast";
  const gender = token.gender === "female" ? "Female" : "Male";
  const race = token.race === "elf" ? "elf" : token.race === "dwarf" ? "dwarf" : token.race === "orc" ? "orc" : "human";
  const klass = figureClass(token);
  return `${gender} ${race} ${klass}`;
}
