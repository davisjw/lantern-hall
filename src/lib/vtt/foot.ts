/** Where a walker may stand. The camera stays at eye height on this surface. */

import { buildElevation } from "./surfaces.ts";
import { outdoorTheme } from "./sky.ts";
import type { Theme, TileType } from "./types.ts";

export const EYE = 1.62;
export const BODY = 0.26;
const STEP = 0.9;

export type WalkScene = {
  width: number;
  height: number;
  grid: number;
  theme: Theme;
  tiles?: Record<string, TileType | undefined>;
};

type Block =
  | { kind: "box"; x: number; z: number; hx: number; hz: number }
  | { kind: "circle"; x: number; z: number; r: number };

const SOLID = new Set<TileType>(["wall", "secret", "door", "shut", "pit", "water", "falls", "lava"]);

function tileAt(tiles: Record<string, TileType | undefined>, x: number, z: number): TileType {
  return tiles[`${x},${z}`] ?? "floor";
}

function indoor(theme: Theme): boolean {
  return !outdoorTheme(theme) && theme !== "temple";
}

/** Dressing the walk builds for the taproom. Kept in step with those meshes. */
function props(theme: Theme): Block[] {
  if (theme !== "tavern") return [];
  return [
    { kind: "box", x: 14, z: 2.6, hx: 9, hz: 0.58 },
    { kind: "circle", x: 13, z: 12, r: 1.35 },
    { kind: "circle", x: 22, z: 15, r: 1.05 },
    { kind: "circle", x: 8, z: 17, r: 0.9 },
    { kind: "box", x: 2.2, z: 16.5, hx: 0.8, hz: 0.6 },
  ];
}

function wallCount(tiles: Record<string, TileType | undefined>): number {
  let count = 0;
  for (const tile of Object.values(tiles)) if (tile === "wall" || tile === "secret") count += 1;
  return count;
}

/** Indoor rooms with almost no drawn walls still have the ring the walk builds. */
function ring(theme: Theme, tiles: Record<string, TileType | undefined>, cols: number, rows: number, cx: number, cz: number): boolean {
  if (!indoor(theme) || theme === "parchment" || wallCount(tiles) >= 10) return false;
  const edge = cx === 0 || cz === 0 || cx === cols - 1 || cz === rows - 1;
  if (!edge) return false;
  if (cz === rows - 1 && Math.abs(cx - Math.floor(cols / 2)) <= 1) return false;
  return true;
}

function hitsProp(theme: Theme, x: number, z: number): boolean {
  for (const prop of props(theme)) {
    if (prop.kind === "circle") {
      if (Math.hypot(x - prop.x, z - prop.z) < prop.r + BODY) return true;
    } else if (Math.abs(x - prop.x) < prop.hx + BODY && Math.abs(z - prop.z) < prop.hz + BODY) return true;
  }
  return false;
}

export function blocked(scene: WalkScene, x: number, z: number): boolean {
  const cols = Math.max(1, Math.round(scene.width / scene.grid));
  const rows = Math.max(1, Math.round(scene.height / scene.grid));
  const tiles = scene.tiles ?? {};
  if (hitsProp(scene.theme, x, z)) return true;
  const x0 = Math.floor(x - BODY);
  const x1 = Math.floor(x + BODY);
  const z0 = Math.floor(z - BODY);
  const z1 = Math.floor(z + BODY);
  for (let cz = z0; cz <= z1; cz++) {
    for (let cx = x0; cx <= x1; cx++) {
      if (cx < 0 || cz < 0 || cx >= cols || cz >= rows) return true;
      const solid = SOLID.has(tileAt(tiles, cx, cz)) || ring(scene.theme, tiles, cols, rows, cx, cz);
      if (!solid) continue;
      const nearestX = Math.max(cx, Math.min(x, cx + 1));
      const nearestZ = Math.max(cz, Math.min(z, cz + 1));
      if (Math.hypot(x - nearestX, z - nearestZ) < BODY) return true;
    }
  }
  return false;
}

function stair(z: number, cz: number, base: number): number {
  const along = Math.min(1, Math.max(0, z - cz));
  return base + along * 0.64;
}

/** Floor underfoot, before eye height. Tavern and deck stay flat; wilds use the banks. */
export function feetAt(scene: WalkScene, x: number, z: number): number {
  const tiles = scene.tiles ?? {};
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  const tile = tileAt(tiles, cx, cz);
  if (scene.theme === "tavern" || scene.theme === "deck") return tile === "stairs" ? stair(z, cz, 0) : 0;
  if (indoor(scene.theme)) return tile === "stairs" ? stair(z, cz, 0) : 0;
  const ground = Math.max(0, buildElevation(tiles).groundAt(x, z));
  return tile === "stairs" ? stair(z, cz, ground) : ground;
}

function eye(scene: WalkScene, x: number, z: number): { x: number; y: number; z: number } {
  return { x, y: feetAt(scene, x, z) + EYE, z };
}

function inside(scene: WalkScene, x: number, z: number): boolean {
  const cols = Math.max(1, Math.round(scene.width / scene.grid));
  const rows = Math.max(1, Math.round(scene.height / scene.grid));
  return x >= BODY && z >= BODY && x <= cols - BODY && z <= rows - BODY;
}

/** Nearest free spot. Used when a framed view or a shove lands inside a wall. */
export function stand(scene: WalkScene, x: number, z: number): { x: number; y: number; z: number } {
  const cols = Math.max(1, Math.round(scene.width / scene.grid));
  const rows = Math.max(1, Math.round(scene.height / scene.grid));
  const clamp = (nx: number, nz: number) => ({
    x: Math.min(cols - BODY, Math.max(BODY, nx)),
    z: Math.min(rows - BODY, Math.max(BODY, nz)),
  });
  const origin = clamp(x, z);
  if (!blocked(scene, origin.x, origin.z)) return eye(scene, origin.x, origin.z);
  for (let radius = 1; radius <= 10; radius++) {
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
        const spot = clamp(origin.x + dx, origin.z + dz);
        if (!blocked(scene, spot.x, spot.z)) return eye(scene, spot.x, spot.z);
      }
    }
  }
  return eye(scene, cols / 2, rows / 2);
}

/**
 * Slide on the ground. Walls, water, lava, and a too-steep step refuse the move.
 * X and Z are tried on their own so a glancing hit keeps the free axis.
 */
export function walkStep(scene: WalkScene, x: number, z: number, dx: number, dz: number): { x: number; y: number; z: number } {
  if (blocked(scene, x, z) || !inside(scene, x, z)) return stand(scene, x, z);
  const foot = feetAt(scene, x, z);
  const attempt = (nx: number, nz: number) => {
    if (!inside(scene, nx, nz) || blocked(scene, nx, nz)) return null;
    if (Math.abs(feetAt(scene, nx, nz) - foot) > STEP) return null;
    return eye(scene, nx, nz);
  };
  return attempt(x + dx, z + dz) ?? attempt(x + dx, z) ?? attempt(x, z + dz) ?? eye(scene, x, z);
}
