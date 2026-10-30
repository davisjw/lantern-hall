import { cellKey, type TileType } from "./types";

function mulberry(seed: number): () => number {
  let state = seed || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Carve 5–7 rooms, corridors, a door, a chest, a pit, and stairs. */
export function carveDungeon(seed = Date.now()): Record<string, TileType> {
  const rand = mulberry(seed);
  const cols = 32;
  const rows = 24;
  const tiles: Record<string, TileType> = {};
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) tiles[cellKey(x, y)] = "empty";
  }

  const rooms: { x: number; y: number; w: number; h: number }[] = [];
  for (let n = 0; n < 8 && rooms.length < 6; n++) {
    const w = 4 + Math.floor(rand() * 4);
    const h = 3 + Math.floor(rand() * 3);
    const x = 1 + Math.floor(rand() * (cols - w - 2));
    const y = 1 + Math.floor(rand() * (rows - h - 2));
    const hit = rooms.some((room) => x < room.x + room.w + 1 && x + w + 1 > room.x && y < room.y + room.h + 1 && y + h + 1 > room.y);
    if (hit) continue;
    rooms.push({ x, y, w, h });
    for (let cy = y; cy < y + h; cy++) {
      for (let cx = x; cx < x + w; cx++) tiles[cellKey(cx, cy)] = "floor";
    }
  }
  if (rooms.length === 0) {
    for (let y = 8; y < 14; y++) for (let x = 8; x < 14; x++) tiles[cellKey(x, y)] = "floor";
    rooms.push({ x: 8, y: 8, w: 6, h: 6 });
  }

  const stamp = (x0: number, y0: number, x1: number, y1: number) => {
    let x = x0;
    let y = y0;
    const step = (nx: number, ny: number) => {
      if (tiles[cellKey(nx, ny)] === "empty") tiles[cellKey(nx, ny)] = "hall";
      x = nx;
      y = ny;
    };
    while (x !== x1) step(x + Math.sign(x1 - x), y);
    while (y !== y1) step(x, y + Math.sign(y1 - y));
  };

  for (let i = 1; i < rooms.length; i++) {
    const a = rooms[i - 1]!;
    const b = rooms[i]!;
    stamp(a.x + Math.floor(a.w / 2), a.y + Math.floor(a.h / 2), b.x + Math.floor(b.w / 2), b.y + Math.floor(b.h / 2));
  }

  const first = rooms[0]!;
  const last = rooms[rooms.length - 1]!;
  tiles[cellKey(first.x + 1, first.y + 1)] = "chest";
  if (rooms[1]) tiles[cellKey(rooms[1].x + rooms[1].w - 2, rooms[1].y + 1)] = "door";
  if (rooms.length > 2) tiles[cellKey(rooms[2]!.x + 1, rooms[2]!.y + rooms[2]!.h - 2)] = "pit";
  tiles[cellKey(last.x + last.w - 2, last.y + last.h - 2)] = "stairs";
  return tiles;
}
