/** Tileable surface grain. Meshes stay the same; these only color and roughen a face. */

export type SurfaceImage = {
  albedo: Uint8Array;
  normal: Uint8Array;
  size: number;
};

export type SurfaceSet = {
  earth: SurfaceImage;
  stone: SurfaceImage;
  wood: SurfaceImage;
  snow: SurfaceImage;
};

export type SurfaceKind = "earth" | "stone" | "wood" | "snow";

export type SurfaceSample = { h: number; r: number; g: number; b: number };

function hash(ix: number, iy: number, period: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let n = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Value noise on a lattice that repeats every `period` cells. */
export function tileNoise(u: number, v: number, period: number): number {
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const fx = u - x0;
  const fy = v - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(x0, y0, period);
  const b = hash(x0 + 1, y0, period);
  const c = hash(x0, y0 + 1, period);
  const d = hash(x0 + 1, y0 + 1, period);
  return a * (1 - sx) * (1 - sy) + b * sx * (1 - sy) + c * (1 - sx) * sy + d * sx * sy;
}

function fbm(i: number, j: number, size: number): number {
  let height = 0;
  let weight = 0;
  let amp = 0.55;
  let freq = 3;
  for (let octave = 0; octave < 4; octave++) {
    height += amp * tileNoise((i / size) * freq, (j / size) * freq, freq);
    weight += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return height / weight;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const span = edge1 - edge0;
  if (span === 0) return value >= edge1 ? 1 : 0;
  const t = clamp01((value - edge0) / span);
  return t * t * (3 - 2 * t);
}

/** Soft disks that repeat with the tile. 1 at the center, 0 outside. */
function pebbles(u: number, v: number, cells: number, gate: number): number {
  const gx = u * cells;
  const gy = v * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  let cover = 0;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ix + ox;
      const cy = iy + oy;
      const roll = hash(cx, cy, cells);
      if (roll < gate) continue;
      const px = cx + 0.22 + hash(cx + 3, cy + 11, cells) * 0.56;
      const py = cy + 0.22 + hash(cx + 7, cy + 5, cells) * 0.56;
      const rad = 0.2 + roll * 0.22;
      const d = Math.hypot(gx - px, gy - py);
      cover = Math.max(cover, 1 - smoothstep(rad * 0.35, rad, d));
    }
  }
  return cover;
}

function sampleEarth(i: number, j: number, size: number): SurfaceSample {
  const u = i / size;
  const v = j / size;
  const broad = fbm(i, j, size);
  const grit = tileNoise(u * 8, v * 8, 8);
  let h = 0.84 + (broad - 0.5) * 0.28 + (grit - 0.5) * 0.16;
  const rock = pebbles(u, v, 4, 0.58);
  if (rock > 0) h = 0.4 + (1 - rock) * 0.22 + grit * 0.06;
  const crack = tileNoise(u * 3, v * 3, 3);
  if (rock === 0 && crack > 0.58 && crack < 0.66) h *= 0.52;
  const tuft = tileNoise(u * 5 + 1.7, v * 5 + 0.4, 5);
  if (rock === 0 && tuft > 0.72) h = Math.min(1, h + (tuft - 0.72) * 0.55);
  const soil = rock > 0 ? rock : crack > 0.58 && crack < 0.66 ? 0.6 : 0;
  const moss = tuft > 0.72 && rock === 0 ? tuft : 0;
  return {
    h,
    r: clamp01(h + soil * 0.1 - moss * 0.05),
    g: clamp01(h + moss * 0.1 - soil * 0.04),
    b: clamp01(h * 0.92 - soil * 0.1),
  };
}

/** One ashlar block. Mortar sits on the tile edge so a repeat lines the joints up. */
function sampleStone(i: number, j: number, size: number): SurfaceSample {
  const u = i / size;
  const v = j / size;
  const edge = Math.min(u, v, 1 - u, 1 - v);
  const grit = fbm(i + 8, j + 3, size);
  const pit = pebbles(u * 0.72 + 0.14, v * 0.72 + 0.14, 3, 0.62);
  let h: number;
  if (edge < 0.045) h = 0.2 + grit * 0.05;
  else if (edge < 0.09) h = 0.48 + grit * 0.06;
  else {
    h = 0.84 + (grit - 0.5) * 0.22;
    if (pit > 0.15) h = Math.min(h, 0.62 - pit * 0.28);
  }
  const mortar = edge < 0.045 ? 1 : 0;
  return {
    h,
    r: clamp01(h * (mortar ? 0.86 : 1.06)),
    g: clamp01(h * (mortar ? 0.9 : 0.98)),
    b: clamp01(h * (mortar ? 0.98 : 0.84)),
  };
}

/** One board. Grain runs with v; the seam is the u edge. */
function sampleWood(i: number, j: number, size: number): SurfaceSample {
  const u = i / size;
  const v = j / size;
  const warp = fbm(i, j, size);
  const grain = 0.5 + 0.5 * Math.sin((u * 7 + warp * 0.85) * Math.PI * 2);
  const fine = 0.5 + 0.5 * Math.sin((u * 28 + v * 2 + warp) * Math.PI * 2);
  const line = 1 - smoothstep(0.08, 0.28, grain);
  let h = 0.9 - line * 0.5 + (fine - 0.5) * 0.08 + (warp - 0.5) * 0.08;
  const seam = Math.min(u, 1 - u);
  if (seam < 0.02) h = 0.26;
  else if (seam < 0.05) h = Math.min(h, 0.5);
  const knot = pebbles(u * 0.7 + 0.15, v, 2, 0.78);
  if (knot > 0.2 && seam >= 0.05) h = Math.min(h, 0.58 - knot * 0.2);
  return {
    h,
    r: clamp01(h * 1.08 + 0.02),
    g: clamp01(h * 0.78),
    b: clamp01(h * 0.5),
  };
}

function sampleSnow(i: number, j: number, size: number): SurfaceSample {
  const u = i / size;
  const v = j / size;
  const ridge = Math.sin((u * 2 + v * 2 + fbm(i, j, size) * 0.6) * Math.PI * 2);
  let h = 0.94 + ridge * 0.045 + (tileNoise(u * 10, v * 10, 10) - 0.5) * 0.05;
  const rock = pebbles(u, v, 3, 0.86);
  if (rock > 0.2) h = 0.36 + (1 - rock) * 0.12;
  return {
    h,
    r: clamp01(h - (rock > 0 ? 0.02 : 0)),
    g: clamp01(h),
    b: clamp01(Math.min(1, h + 0.035)),
  };
}

export function surfaceSample(kind: SurfaceKind, i: number, j: number, size: number): SurfaceSample {
  if (kind === "stone") return sampleStone(i, j, size);
  if (kind === "wood") return sampleWood(i, j, size);
  if (kind === "snow") return sampleSnow(i, j, size);
  return sampleEarth(i, j, size);
}

function build(kind: SurfaceKind, size: number, strength: number): SurfaceImage {
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const sample = surfaceSample(kind, i, j, size);
      height[j * size + i] = sample.h;
      const p = (j * size + i) * 4;
      albedo[p] = Math.round(clamp01(sample.r) * 255);
      albedo[p + 1] = Math.round(clamp01(sample.g) * 255);
      albedo[p + 2] = Math.round(clamp01(sample.b) * 255);
      albedo[p + 3] = 255;
    }
  }
  const normal = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const left = height[j * size + ((i - 1 + size) % size)]!;
      const right = height[j * size + ((i + 1) % size)]!;
      const down = height[((j - 1 + size) % size) * size + i]!;
      const up = height[((j + 1) % size) * size + i]!;
      let nx = (left - right) * strength;
      let ny = (down - up) * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const p = (j * size + i) * 4;
      normal[p] = Math.round((nx * 0.5 + 0.5) * 255);
      normal[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normal[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normal[p + 3] = 255;
    }
  }
  return { albedo, normal, size };
}

export function terrainTextures(size = 128): SurfaceSet {
  return {
    earth: build("earth", size, 4.2),
    stone: build("stone", size, 5.4),
    wood: build("wood", size, 3.4),
    snow: build("snow", size, 2.4),
  };
}
