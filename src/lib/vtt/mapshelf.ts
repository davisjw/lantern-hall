import { outdoorTheme } from "./sky.ts";
import { cellKey, WORLD, type MapMotion, type Scene, type Sky, type Theme, type TileType } from "./types.ts";

export type MapPreset = {
  id: string;
  name: string;
  theme: Theme;
  motion: MapMotion;
  notes: string;
  handout: string;
  fog: boolean;
  vision: number;
  sky?: Sky;
  tiles: Record<string, TileType>;
};

function fill(tiles: Record<string, TileType>, tile: TileType, cells: Array<[number, number]>) {
  for (const [x, y] of cells) tiles[cellKey(x, y)] = tile;
}

function line(tiles: Record<string, TileType>, tile: TileType, x0: number, y0: number, x1: number, y1: number) {
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = Math.sign(x1 - x0);
  const sy = Math.sign(y1 - y0);
  let err = dx - dy;
  for (;;) {
    fill(tiles, tile, [[x, y]]);
    if (x === x1 && y === y1) break;
    const e2 = err * 2;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
}

function cloister(): Record<string, TileType> {
  const tiles: Record<string, TileType> = {};
  for (const x of [6, 10, 18, 22]) {
    for (const y of [6, 10, 14, 18]) fill(tiles, "wall", [[x, y]]);
  }
  fill(tiles, "door", [[14, 18]]);
  fill(tiles, "chest", [[14, 8]]);
  return tiles;
}

function snowfield(): Record<string, TileType> {
  const tiles: Record<string, TileType> = {};
  line(tiles, "hall", 4, 16, 26, 8);
  fill(tiles, "pit", [[12, 12], [20, 10]]);
  return tiles;
}

function chart(): Record<string, TileType> {
  return {};
}

function mill(): Record<string, TileType> {
  const tiles: Record<string, TileType> = {};
  line(tiles, "water", 2, 14, 28, 14);
  line(tiles, "falls", 14, 8, 14, 13);
  line(tiles, "water", 15, 14, 22, 18);
  return tiles;
}

function forge(): Record<string, TileType> {
  const tiles: Record<string, TileType> = {};
  for (let y = 8; y <= 12; y++) for (let x = 6; x <= 12; x++) tiles[cellKey(x, y)] = "lava";
  fill(tiles, "torch", [[4, 6], [14, 6], [4, 14], [18, 10], [24, 8]]);
  fill(tiles, "wall", [[20, 12], [21, 12], [22, 12]]);
  return tiles;
}

function sewer(): Record<string, TileType> {
  const tiles: Record<string, TileType> = {};
  line(tiles, "water", 1, 11, 30, 11);
  line(tiles, "water", 1, 12, 30, 12);
  line(tiles, "wall", 2, 8, 28, 8);
  line(tiles, "wall", 2, 16, 28, 16);
  fill(tiles, "door", [[14, 8]]);
  fill(tiles, "torch", [[6, 6], [24, 6]]);
  return tiles;
}

function shore(): Record<string, TileType> {
  const tiles: Record<string, TileType> = {};
  for (let y = 16; y <= 22; y++) for (let x = 0; x <= 31; x++) tiles[cellKey(x, y)] = "water";
  line(tiles, "falls", 8, 14, 8, 15);
  return tiles;
}

/** Ready maps. Still ones have no living tiles, or the keeper can freeze a moving one. */
export const MAP_PRESETS: MapPreset[] = [
  {
    id: "cloister",
    name: "Quiet Cloister",
    theme: "temple",
    motion: "still",
    fog: false,
    vision: 0,
    notes: "Columns, a locked chest on the dais, and no flame. Freeze stays on.",
    handout: "Pale stone. The air does not move.",
    tiles: cloister(),
  },
  {
    id: "snow",
    name: "Snowfield",
    theme: "snow",
    motion: "still",
    fog: false,
    vision: 6,
    sky: "moon",
    notes: "A trail and two crevasses. Moonlight, and the clouds do not move.",
    handout: "Snow to the tree line. The moon is up.",
    tiles: snowfield(),
  },
  {
    id: "chart",
    name: "Chart Room",
    theme: "parchment",
    motion: "still",
    fog: false,
    vision: 0,
    notes: "A blank sheet. Draw the coast, then decide if any of it moves.",
    handout: "A map, not a place. The ink is still wet.",
    tiles: chart(),
  },
  {
    id: "mill",
    name: "Mill Race",
    theme: "wild",
    motion: "moving",
    fog: false,
    vision: 6,
    sky: "clear",
    notes: "The race drops over a fall and runs east. Water and clouds move until you set the map to still.",
    handout: "The wheel is gone. The water is not.",
    tiles: mill(),
  },
  {
    id: "forge",
    name: "The Forge",
    theme: "forge",
    motion: "moving",
    fog: false,
    vision: 4,
    notes: "A coal bed and torches. Flames flicker unless the map is set to still.",
    handout: "Heat off the floor. The anvil is cold.",
    tiles: forge(),
  },
  {
    id: "sewer",
    name: "Low Sewer",
    theme: "sewer",
    motion: "moving",
    fog: true,
    vision: 4,
    notes: "A channel between two ledges. The water runs. Torches light the walk.",
    handout: "Brick, and something moving in the channel.",
    tiles: sewer(),
  },
  {
    id: "shore",
    name: "Shingle Shore",
    theme: "shore",
    motion: "moving",
    fog: false,
    vision: 8,
    sky: "storm",
    notes: "Surf across the south, and a short fall off the rocks. The sky is storming. Still freezes the tide and the clouds. A bolt hurts only where you aim it.",
    handout: "Stones, then water. The sky is black.",
    tiles: shore(),
  },
];

export function sceneFromPreset(preset: MapPreset, id: string): Scene {
  return {
    id,
    name: preset.name,
    theme: preset.theme,
    grid: WORLD.grid,
    showGrid: true,
    fog: preset.fog,
    revealed: [],
    tiles: preset.tiles,
    vision: preset.vision,
    width: WORLD.w,
    height: WORLD.h,
    tokens: [],
    strokes: [],
    notes: preset.notes,
    handout: preset.handout,
    blasts: [],
    lights: true,
    motion: preset.motion,
    sky: outdoorTheme(preset.theme) ? (preset.sky === "moon" || preset.sky === "storm" ? preset.sky : "clear") : undefined,
    camera: { x: WORLD.w / 2, y: WORLD.h / 2, zoom: 0.55 },
  };
}
