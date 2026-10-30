import { cellKey, type Scene, type TileType, type Token } from "./types.ts";

const BLOCKS = new Set<TileType>(["wall", "empty", "pit", "shut", "secret"]);

export function blocksSight(tile: TileType | undefined): boolean {
  return !!tile && tile !== "floor" && BLOCKS.has(tile);
}

/** Bresenham sight. Walls, closed doors, secret doors, pits, and empty cells stop the ray. */
export function hasLineOfSight(
  tiles: Record<string, TileType>,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): boolean {
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  while (x !== x1 || y !== y1) {
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
    if (x === x1 && y === y1) return true;
    if (blocksSight(tiles[cellKey(x, y)])) return false;
  }
  return true;
}

export function visionRadius(scene: Scene, token: Token): number {
  const ambient = token.kind === "pc" || token.kind === "ally" ? (scene.vision ?? 0) : 0;
  const carried = scene.lights !== false && typeof token.light === "number" ? token.light : 0;
  return Math.max(0, ambient, carried);
}

/** Squares of light from the map itself. Out when the room lights are doused. */
export function tileLightRadius(tile: TileType | undefined, lightsOn: boolean): number {
  if (!lightsOn) return 0;
  if (tile === "torch") return 4;
  if (tile === "lava") return 2;
  return 0;
}

type Source = { cx: number; cy: number; radius: number };

function lightSources(scene: Scene, tokens: Token[]): Source[] {
  const grid = scene.grid;
  const sources: Source[] = [];
  for (const token of tokens) {
    const radius = visionRadius(scene, token);
    if (radius <= 0) continue;
    sources.push({ cx: Math.floor(token.x / grid), cy: Math.floor(token.y / grid), radius });
  }
  const lightsOn = scene.lights !== false;
  for (const [key, tile] of Object.entries(scene.tiles ?? {})) {
    const radius = tileLightRadius(tile, lightsOn);
    if (radius <= 0) continue;
    const [xs, ys] = key.split(",");
    const cx = Number(xs);
    const cy = Number(ys);
    if (Number.isNaN(cx) || Number.isNaN(cy)) continue;
    sources.push({ cx, cy, radius });
  }
  return sources;
}

export function lightLevel(scene: Scene, cx: number, cy: number, tokens: Token[] = scene.tokens): number {
  const tiles = scene.tiles ?? {};
  let best = 0;
  for (const source of lightSources(scene, tokens)) {
    const dist = Math.hypot(cx - source.cx, cy - source.cy);
    if (dist > source.radius + 0.15) continue;
    if (!hasLineOfSight(tiles, source.cx, source.cy, cx, cy)) continue;
    best = Math.max(best, 1 - dist / (source.radius + 0.15));
  }
  return best;
}

/** Warm glow in squares. A lantern with no radius still reaches 3. Out when the room lights are doused. */
export function carriedGlow(token: Pick<Token, "light" | "objectIcon">, lightsOn: boolean): number {
  if (!lightsOn) return 0;
  return Math.max(token.light ?? 0, token.objectIcon === "lantern" ? 3 : 0);
}

export type FogKind = "open" | "sight" | "veil";

/** Which darkness the flat map paints. Player sight is used only when fog is on and some source actually reaches a cell. */
export function tableFog(scene: Scene, playerView: boolean, tokens: Token[] = scene.tokens): { kind: FogKind; visible: Set<string> | null } {
  if (!scene.fog) return { kind: "open", visible: null };
  const sight = (scene.vision ?? 0) > 0 || (scene.lights !== false && tokens.some((token) => (token.light ?? 0) > 0));
  const computed = sight ? visibleCells(scene, tokens) : null;
  const visible = computed && computed.size > 0 ? computed : null;
  if (playerView && visible) return { kind: "sight", visible };
  return { kind: "veil", visible: null };
}

/**
 * Alpha of the dark paint on one cell. 0 leaves the cell clear.
 * Sight: dim below 0.4, revealed-but-unseen 0.45, never revealed 0.93.
 * Veil: unrevealed only, at 0.5. Open: nothing.
 */
export function cellShade(kind: FogKind, inSight: boolean, level: number, revealed: boolean): number {
  if (kind === "open") return 0;
  if (kind === "veil") return revealed ? 0 : 0.5;
  if (inSight) return level < 0.4 ? 0.4 - level : 0;
  return revealed ? 0.45 : 0.93;
}

export function visibleCells(scene: Scene, tokens: Token[] = scene.tokens): Set<string> {
  const out = new Set<string>();
  const tiles = scene.tiles ?? {};
  for (const source of lightSources(scene, tokens)) {
    for (let y = source.cy - source.radius; y <= source.cy + source.radius; y++) {
      for (let x = source.cx - source.radius; x <= source.cx + source.radius; x++) {
        if (Math.hypot(x - source.cx, y - source.cy) > source.radius + 0.15) continue;
        if (hasLineOfSight(tiles, source.cx, source.cy, x, y)) out.add(cellKey(x, y));
      }
    }
  }
  return out;
}
