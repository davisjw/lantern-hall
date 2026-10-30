/** Water and lava plans shared by the walk view and the tests. */

import { outdoorTheme } from "./sky.ts";
import type { Theme } from "./types.ts";

export const WATER_Y = 0.06;
export const LAVA_Y = 0.1;
export const FALL_TOP = 1.08;
const SHORE_BAND = 0.32;

export type FlowAxis = "x" | "z";

export type FallPlan = {
  axis: FlowAxis;
  /** Height on the low-x or low-z edge. */
  y0: number;
  /** Height on the high-x or high-z edge. */
  y1: number;
};

export type AimPose = { x: number; y: number; z: number; yaw: number; pitch: number };

type Tiles = Record<string, string | undefined>;

const NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

function tileAt(tiles: Tiles, x: number, z: number): string {
  return tiles[`${x},${z}`] ?? "floor";
}

function wet(tiles: Tiles, x: number, z: number): boolean {
  const tile = tileAt(tiles, x, z);
  return tile === "water" || tile === "falls";
}

function unit(x: number, z: number): { x: number; z: number } {
  const len = Math.hypot(x, z);
  if (len < 1e-5) return { x: 0, z: 1 };
  return { x: x / len, z: z / len };
}

/** Which way a fall runs, and how far it drops along that square. */
export function planFall(tiles: Tiles, x: number, z: number): FallPlan {
  const zScore = (wet(tiles, x, z - 1) ? 1 : 0) + (wet(tiles, x, z + 1) ? 1 : 0);
  const xScore = (wet(tiles, x - 1, z) ? 1 : 0) + (wet(tiles, x + 1, z) ? 1 : 0);
  const axis: FlowAxis = zScore >= xScore ? "z" : "x";
  const prev = axis === "z" ? tileAt(tiles, x, z - 1) : tileAt(tiles, x - 1, z);
  const next = axis === "z" ? tileAt(tiles, x, z + 1) : tileAt(tiles, x + 1, z);
  let dir: 1 | -1 = 1;
  if (next === "water" && prev !== "water") dir = 1;
  else if (prev === "water" && next !== "water") dir = -1;
  else if (next === "falls") dir = 1;
  else if (prev === "falls") dir = -1;

  const step = axis === "z" ? ([0, dir] as const) : ([dir, 0] as const);
  let behind = 0;
  for (let cx = x - step[0], cz = z - step[1]; tileAt(tiles, cx, cz) === "falls"; cx -= step[0], cz -= step[1]) behind += 1;
  let ahead = 0;
  for (let cx = x + step[0], cz = z + step[1]; tileAt(tiles, cx, cz) === "falls"; cx += step[0], cz += step[1]) ahead += 1;
  const length = behind + ahead + 1;
  const start = FALL_TOP - ((FALL_TOP - WATER_Y) * behind) / length;
  const end = FALL_TOP - ((FALL_TOP - WATER_Y) * (behind + 1)) / length;
  const y0 = dir === 1 ? start : end;
  const y1 = dir === 1 ? end : start;
  return { axis, y0, y1 };
}

export function centroid(tiles: Tiles, kind: "lava" | "water"): { x: number; z: number; n: number } | null {
  let x = 0;
  let z = 0;
  let n = 0;
  for (const [key, tile] of Object.entries(tiles)) {
    if (tile !== kind && !(kind === "water" && tile === "falls")) continue;
    const [cx, cz] = key.split(",").map(Number);
    if (cx === undefined || cz === undefined || Number.isNaN(cx) || Number.isNaN(cz)) continue;
    x += cx + 0.5;
    z += cz + 0.5;
    n += 1;
  }
  if (n === 0) return null;
  return { x: x / n, z: z / n, n };
}

/** 0 in open water, 1 where the square meets dry ground. */
export function shoreAt(tiles: Tiles, x: number, z: number): number {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  if (!wet(tiles, cx, cz)) return 1;
  const u = x - cx;
  const v = z - cz;
  let shore = 0;
  const touch = (nx: number, nz: number, dist: number) => {
    if (wet(tiles, nx, nz)) return;
    shore = Math.max(shore, 1 - dist / SHORE_BAND);
  };
  touch(cx - 1, cz, u);
  touch(cx + 1, cz, 1 - u);
  touch(cx, cz - 1, v);
  touch(cx, cz + 1, 1 - v);
  touch(cx - 1, cz - 1, Math.hypot(u, v));
  touch(cx + 1, cz - 1, Math.hypot(1 - u, v));
  touch(cx - 1, cz + 1, Math.hypot(u, 1 - v));
  touch(cx + 1, cz + 1, Math.hypot(1 - u, 1 - v));
  return Math.max(0, Math.min(1, shore));
}

/** Downstream direction. Falls follow the drop. A plunge pool does not flow back up. */
export function flowDir(tiles: Tiles, x: number, z: number): { x: number; z: number } {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  if (tileAt(tiles, cx, cz) === "falls") {
    const plan = planFall(tiles, cx, cz);
    const towardHigh = plan.y1 <= plan.y0 ? 1 : -1;
    return plan.axis === "z" ? { x: 0, z: towardHigh } : { x: towardHigh, z: 0 };
  }
  const wetN: Array<[number, number]> = [];
  for (const [dx, dz] of NEIGHBORS) {
    const tile = tileAt(tiles, cx + dx, cz + dz);
    if (tile === "water" || tile === "falls") wetN.push([dx, dz]);
  }
  const belowFall = wetN.filter(([dx, dz]) => {
    if (tileAt(tiles, cx + dx, cz + dz) !== "falls") return false;
    const flow = flowDir(tiles, cx + dx, cz + dz);
    return flow.x * -dx + flow.z * -dz > 0.2;
  });
  if (belowFall.length) {
    const exits = wetN.filter(([dx, dz]) => tileAt(tiles, cx + dx, cz + dz) === "water");
    if (exits.length) {
      let best = exits[0]!;
      let score = -99;
      for (const [dx, dz] of exits) {
        const next = dx + dz;
        if (next > score) {
          score = next;
          best = [dx, dz];
        }
      }
      return unit(best[0], best[1]);
    }
  }
  const inlets = wetN.filter(([dx, dz]) => tileAt(tiles, cx + dx, cz + dz) === "falls" && !belowFall.some((item) => item[0] === dx && item[1] === dz));
  if (inlets.length) {
    let ax = 0;
    let az = 0;
    for (const [dx, dz] of inlets) {
      ax += dx;
      az += dz;
    }
    return unit(ax, az);
  }
  if (!wetN.length) return { x: 0, z: 1 };
  let best = wetN[0]!;
  let score = -99;
  for (const [dx, dz] of wetN) {
    const next = dx + dz;
    if (next > score) {
      score = next;
      best = [dx, dz];
    }
  }
  return unit(best[0], best[1]);
}

/** Where Walk the scene should open. A coal bed, a fall, or a creek beats the generic room pose. */
export function aimPose(scene: { width: number; height: number; grid: number; theme: Theme; tiles?: Tiles }): AimPose {
  const cols = scene.width / scene.grid;
  const rows = scene.height / scene.grid;
  const tiles = scene.tiles ?? {};
  const lava = centroid(tiles, "lava");
  if (lava && lava.n >= 4) return { x: lava.x + 2.2, y: 4.6, z: lava.z + 5.4, yaw: 0.38, pitch: -0.62 };
  const outdoor = outdoorTheme(scene.theme) || scene.theme === "temple";
  const lip = lipFocus(tiles);
  const water = centroid(tiles, "water");
  const sea = water !== null && water.n >= cols * rows * 0.25;
  if (lip && outdoor && lip.y > 0.75 && !sea) {
    return { x: lip.x + 3.4, y: lip.y + 4.2, z: lip.z + 6.8, yaw: 0.38, pitch: -0.46 };
  }
  if (water && outdoor && water.n >= 6 && !sea) {
    return { x: water.x + 1.6, y: 3.6, z: water.z + 4.4, yaw: 0.24, pitch: -0.5 };
  }
  if (outdoor) return { x: cols * 0.46, y: 8.4, z: rows * 0.86, yaw: -0.2, pitch: -0.5 };
  return { x: cols * 0.62, y: 6.2, z: rows * 0.72, yaw: 0.62, pitch: -0.46 };
}

const BANK_REACH = 3.4;
const BANK_LIP = 0.32;

export type Elevation = {
  /** Water or fall surface at this point. Null on dry ground. */
  surfaceAt(x: number, z: number): number | null;
  /** Ground height, including the bank that holds an upper pool up. */
  groundAt(x: number, z: number): number;
};

function parseCell(key: string): [number, number] | null {
  const [x, z] = key.split(",").map(Number);
  if (x === undefined || z === undefined || Number.isNaN(x) || Number.isNaN(z)) return null;
  return [x, z];
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const span = edge1 - edge0;
  if (span === 0) return value >= edge1 ? 1 : 0;
  const t = Math.min(1, Math.max(0, (value - edge0) / span));
  return t * t * (3 - 2 * t);
}

function distToCell(px: number, pz: number, cx: number, cz: number): number {
  const dx = Math.max(cx - px, 0, px - (cx + 1));
  const dz = Math.max(cz - pz, 0, pz - (cz + 1));
  return Math.hypot(dx, dz);
}

export function fallEase(t: number): number {
  const shaped = t * t * (3 - 2 * t);
  return shaped ** 0.7;
}

function fallSurface(tiles: Tiles, cx: number, cz: number, x: number, z: number): number {
  const plan = planFall(tiles, cx, cz);
  const px = Math.min(cx + 1, Math.max(cx, x));
  const pz = Math.min(cz + 1, Math.max(cz, z));
  const along = plan.axis === "z" ? pz - cz : px - cx;
  return plan.y0 + (plan.y1 - plan.y0) * fallEase(along);
}

function baseHeight(x: number, z: number): number {
  let n = Math.imul(Math.floor(x), 374761393) + Math.imul(Math.floor(z), 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  const hash = ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  return (hash - 0.5) * 0.14 + Math.sin(x * 0.35) * Math.cos(z * 0.28) * 0.05;
}

/** Highest lip on the map, if any fall rises off the plain. */
export function lipFocus(tiles: Tiles): { x: number; z: number; y: number } | null {
  let best: { x: number; z: number; y: number } | null = null;
  for (const [key, tile] of Object.entries(tiles)) {
    if (tile !== "falls") continue;
    const cell = parseCell(key);
    if (!cell) continue;
    const plan = planFall(tiles, cell[0], cell[1]);
    const y = Math.max(plan.y0, plan.y1);
    if (!best || y > best.y) best = { x: cell[0] + 0.5, z: cell[1] + 0.5, y };
  }
  return best;
}

/**
 * Height from the painted squares. A fall is a slope. Water touching its high
 * side sits on that lip and the height spreads along the upper pool. Water
 * the fall runs into stays in the bed. Dry ground beside a raised pool rises
 * into a bank, then eases back to the field. There is no image heightmap.
 */
export function buildElevation(tiles: Tiles): Elevation {
  const waters = new Set<string>();
  for (const [key, tile] of Object.entries(tiles)) {
    if (tile === "water") waters.add(key);
  }
  const level = new Map<string, number>();
  for (const key of waters) {
    const cell = parseCell(key);
    if (!cell) continue;
    const [x, z] = cell;
    let downstream = false;
    let lip = -1;
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      if (tileAt(tiles, x + dx, z + dz) !== "falls") continue;
      const flow = flowDir(tiles, x + dx, z + dz);
      if (flow.x * -dx + flow.z * -dz > 0.2) downstream = true;
      else {
        const plan = planFall(tiles, x + dx, z + dz);
        lip = Math.max(lip, plan.y0, plan.y1);
      }
    }
    if (downstream) level.set(key, WATER_Y);
    else if (lip >= 0) level.set(key, lip);
  }

  const flood = (seeds: string[]) => {
    const queue = [...seeds];
    let index = 0;
    while (index < queue.length) {
      const key = queue[index++]!;
      const height = level.get(key);
      const cell = parseCell(key);
      if (height === undefined || !cell) continue;
      for (const [dx, dz] of NEIGHBORS) {
        const next = `${cell[0] + dx},${cell[1] + dz}`;
        if (!waters.has(next) || level.has(next)) continue;
        level.set(next, height);
        queue.push(next);
      }
    }
  };
  flood([...level.keys()].filter((key) => (level.get(key) ?? 1) <= WATER_Y + 0.02));
  flood([...level.keys()].filter((key) => (level.get(key) ?? 0) > WATER_Y + 0.02));
  for (const key of waters) if (!level.has(key)) level.set(key, WATER_Y);

  const surfaceAt = (x: number, z: number): number | null => {
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    const tile = tileAt(tiles, cx, cz);
    if (tile === "falls") return fallSurface(tiles, cx, cz, x, z);
    if (tile === "water") return level.get(`${cx},${cz}`) ?? WATER_Y;
    return null;
  };

  const groundAt = (x: number, z: number): number => {
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    const tile = tileAt(tiles, cx, cz);
    if (tile === "pit") return -0.9;
    if (tile === "water" || tile === "falls") {
      const surface = surfaceAt(x, z) ?? WATER_Y;
      const shore = shoreAt(tiles, x, z);
      const bed = surface - (tile === "falls" ? 0.05 : 0.16);
      return bed + shore * shore * (BANK_LIP + 0.16);
    }
    const base = baseHeight(x, z);
    let bestDist = BANK_REACH;
    let bestSurface = 0;
    for (let dz = -4; dz <= 4; dz++) {
      for (let dx = -4; dx <= 4; dx++) {
        const nx = cx + dx;
        const nz = cz + dz;
        const neighbor = tileAt(tiles, nx, nz);
        if (neighbor !== "water" && neighbor !== "falls") continue;
        const surface = neighbor === "falls" ? fallSurface(tiles, nx, nz, x, z) : (level.get(`${nx},${nz}`) ?? WATER_Y);
        const dist = distToCell(x, z, nx, nz);
        if (dist < bestDist) {
          bestDist = dist;
          bestSurface = surface;
        }
      }
    }
    if (bestDist >= BANK_REACH) return base;
    const raise = Math.min(1, Math.max(0, (bestSurface - 0.15) / 0.55));
    if (raise <= 0) return base;
    const shoulder = bestSurface + BANK_LIP * (0.4 + 0.6 * raise);
    const blend = smoothstep(BANK_REACH, 0.2, bestDist) * raise;
    return base * (1 - blend) + Math.max(base, shoulder) * blend;
  };

  return { surfaceAt, groundAt };
}

/**
 * Shallow water: small waves on the mesh, a finer normal from the ripple
 * slope in the fragment, Fresnel toward the sky when you look across it,
 * and a tight crest sparkle. Looking down shows the stones. Not a disc
 * painted on a flat square.
 */
export const waterVertex = `
  uniform float uTime;
  uniform float uStill;
  attribute float shore;
  attribute vec2 flow;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vShore;
  varying vec2 vFlow;
  float wave(vec2 p, vec2 dir, float t) {
    float along = dot(p, dir);
    float across = dot(p, vec2(-dir.y, dir.x));
    float h = sin(along * 4.5 - t * 1.35) * 0.012;
    h += sin(along * 9.0 - t * 2.1 + across * 2.0) * 0.004;
    return h;
  }
  void main() {
    float t = uStill > 0.5 ? 0.0 : uTime;
    vec2 dir = normalize(flow + vec2(0.0001, 0.0001));
    vec4 world = modelMatrix * vec4(position, 1.0);
    world.y += wave(world.xz, dir, t);
    float e = 0.12;
    float dx = wave(world.xz - vec2(e, 0.0), dir, t) - wave(world.xz + vec2(e, 0.0), dir, t);
    float dz = wave(world.xz - vec2(0.0, e), dir, t) - wave(world.xz + vec2(0.0, e), dir, t);
    vNormal = normalize(vec3(dx, e * 2.0, dz));
    vWorld = world.xyz;
    vShore = shore;
    vFlow = dir;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const waterFragment = `
  uniform float uTime;
  uniform float uStill;
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  uniform vec3 uSky;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vShore;
  varying vec2 vFlow;
  float rip(vec2 p, vec2 dir, float t) {
    float along = dot(p, dir);
    float across = dot(p, vec2(-dir.y, dir.x));
    float h = sin(along * 11.0 - t * 1.7) * 0.5;
    h += sin(along * 23.0 - t * 2.9 + across * 6.0) * 0.28;
    h += sin(across * 17.0 + along * 3.0 + t * 0.4) * 0.16;
    return h * 0.5 + 0.5;
  }
  void main() {
    float t = uStill > 0.5 ? 0.0 : uTime;
    vec2 dir = normalize(vFlow);
    float e = 0.03;
    float h = rip(vWorld.xz, dir, t);
    float hx = rip(vWorld.xz + vec2(e, 0.0), dir, t);
    float hz = rip(vWorld.xz + vec2(0.0, e), dir, t);
    vec3 micro = normalize(vec3((h - hx) * 1.8, 1.0, (h - hz) * 1.8));
    vec3 n = normalize(mix(normalize(vNormal), micro, 0.84));
    vec3 viewDir = normalize(cameraPosition - vWorld);
    vec3 lightDir = normalize(vec3(0.32, 0.88, 0.2));
    float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.2);
    vec3 halfDir = normalize(lightDir + viewDir);
    float spark = pow(max(dot(n, halfDir), 0.0), 240.0);
    spark *= smoothstep(0.68, 0.94, h);
    vec3 bed = mix(uDeep, vec3(0.29, 0.27, 0.22), 0.55);
    vec3 waterCol = mix(bed, uShallow, 0.28);
    vec3 col = mix(waterCol, uSky, fres * 0.55);
    col += vec3(0.9, 0.93, 0.9) * spark * 0.22;
    float foamNoise = sin(dot(vWorld.xz, vec2(8.0, 6.5)) - t * 1.3) * 0.5 + 0.5;
    float foam = smoothstep(0.55, 0.95, vShore) * (0.5 + 0.5 * foamNoise);
    col = mix(col, vec3(0.72, 0.78, 0.76), foam * 0.55);
    float alpha = mix(0.34, 0.78, fres);
    alpha = mix(alpha, 0.62, foam);
    gl_FragColor = vec4(col, alpha);
  }
`;

export const lavaVertex = `
  uniform float uTime;
  uniform float uStill;
  varying vec3 vWorld;
  void main() {
    float t = uStill > 0.5 ? 0.0 : uTime;
    vec4 world = modelMatrix * vec4(position, 1.0);
    world.y += sin(world.x * 2.2 + t * 0.6) * 0.018 + cos(world.z * 1.8 - t * 0.45) * 0.012;
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const lavaFragment = `
  uniform float uTime;
  uniform float uStill;
  varying vec3 vWorld;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    float t = uStill > 0.5 ? 0.0 : uTime;
    vec2 p = vWorld.xz * 1.25 + vec2(t * 0.025, -t * 0.015);
    vec2 id = floor(p);
    vec2 gv = fract(p) - 0.5;
    float md = 8.0;
    float md2 = 8.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 o = vec2(float(i), float(j));
        vec2 rnd = vec2(hash(id + o), hash(id + o + vec2(19.1, 7.7))) - 0.5;
        float dist = length(gv - o - rnd * 0.7);
        if (dist < md) {
          md2 = md;
          md = dist;
        } else if (dist < md2) {
          md2 = dist;
        }
      }
    }
    float crack = smoothstep(0.075, 0.0, md2 - md);
    float heat = sin(vWorld.x * 1.8 + t * 0.45) * sin(vWorld.z * 1.5 - t * 0.32) * 0.5 + 0.5;
    vec3 crust = vec3(0.04, 0.012, 0.008);
    vec3 magma = vec3(0.62, 0.1, 0.015);
    vec3 hot = vec3(1.0, 0.58, 0.1);
    vec3 col = mix(crust, magma, heat * 0.28);
    col = mix(col, hot, crack * (0.72 + 0.28 * heat));
    gl_FragColor = vec4(col, 1.0);
  }
`;

export const fallsVertex = `
  attribute float ribbon;
  varying vec3 vWorld;
  varying float vRibbon;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vRibbon = ribbon;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const fallsFragment = `
  uniform float uTime;
  uniform float uStill;
  varying vec3 vWorld;
  varying float vRibbon;
  void main() {
    float t = uStill > 0.5 ? 0.0 : uTime;
    float across = vWorld.x * 12.0 + vWorld.z * 10.0;
    float lane = fract(sin(floor(across) * 12.989) * 43758.5453);
    float slide = fract(vWorld.y * 2.8 - t * (1.35 + lane * 1.1));
    float streak = smoothstep(0.5, 0.95, slide);
    float mist = smoothstep(0.45, 0.07, vWorld.y);
    float bank = smoothstep(0.0, 0.18, vRibbon) * smoothstep(1.0, 0.82, vRibbon);
    vec3 col = mix(vec3(0.1, 0.18, 0.2), vec3(0.8, 0.86, 0.84), streak * 0.75 + mist * 0.55);
    float alpha = (0.16 + streak * 0.48 + mist * 0.22) * bank;
    gl_FragColor = vec4(col, alpha);
  }
`;
