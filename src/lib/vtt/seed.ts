import { cleanActions, WORLD_ACTIONS } from "./actions";
import { cleanToken } from "./combat";
import { MAP_PRESETS, sceneFromPreset } from "./mapshelf";
import { outdoorTheme } from "./sky";
import type { Ability, Blast, BlastShape, Campaign, Gear, Gender, Kind, MapMotion, Race, Scene, Sky, SystemId, Theme, TileType, Token, TokenColor } from "./types";
import { WORLD, cellCenter, cellKey, rectCells, uid } from "./types";

function token(partial: {
  name: string;
  kind: Kind;
  color: TokenColor;
  cx: number;
  cy: number;
  size?: 1 | 2 | 3;
  hp: number;
  maxHp: number;
  ac: number;
  init: number | null;
  initMod: number;
  atk: number;
  dmg: string;
  hidden?: boolean;
  conditions?: string[];
  note?: string;
  role?: string;
  race?: Race;
  gender?: Gender;
  speed?: number;
  abilities?: Partial<Record<Ability, number>>;
  inventory?: Gear[];
  portable?: boolean;
  storage?: boolean;
  objectIcon?: Token["objectIcon"];
  light?: number;
}): Token {
  const size = partial.size ?? 1;
  const center = size % 2 === 1 ? cellCenter(partial.cx, partial.cy) : { x: partial.cx * WORLD.grid, y: partial.cy * WORLD.grid };
  return {
    id: uid(),
    name: partial.name,
    kind: partial.kind,
    color: partial.color,
    x: center.x,
    y: center.y,
    size,
    hp: partial.hp,
    maxHp: partial.maxHp,
    ac: partial.ac,
    init: partial.init,
    initMod: partial.initMod,
    atk: partial.atk,
    dmg: partial.dmg,
    hidden: partial.hidden ?? false,
    conditions: partial.conditions ?? [],
    note: partial.note ?? "",
    role: partial.role,
    race: partial.race,
    gender: partial.gender,
    speed: partial.speed,
    abilities: partial.abilities,
    inventory: partial.inventory ?? [],
    portable: partial.portable,
    storage: partial.storage,
    objectIcon: partial.objectIcon,
    light: partial.light,
  };
}

function scene(partial: {
  name: string;
  theme: Theme;
  notes: string;
  camera: Scene["camera"];
  fog: boolean;
  revealed: string[];
  tokens: Token[];
  tiles?: Record<string, TileType>;
  vision?: number;
  handout?: string;
  motion?: MapMotion;
  sky?: Sky;
}): Scene {
  return {
    id: uid(),
    name: partial.name,
    theme: partial.theme,
    grid: WORLD.grid,
    showGrid: true,
    fog: partial.fog,
    revealed: partial.revealed,
    tiles: partial.tiles ?? {},
    vision: partial.vision ?? 0,
    width: WORLD.w,
    height: WORLD.h,
    tokens: partial.tokens,
    strokes: [],
    notes: partial.notes,
    handout: partial.handout ?? "",
    blasts: [],
    lights: true,
    motion: partial.motion ?? "moving",
    sky: partial.sky,
    camera: partial.camera,
  };
}

export function seedCampaign(): Campaign {
  const tavern = scene({
    name: "The Amber Taproom",
    theme: "tavern",
    notes: "Last round is on the house if nobody dies. The cellar door is barred from this side. A whistle means the knife comes out.",
    handout: "Orange peel, wet wool, and a door at the back that will not open from this side.",
    camera: { x: 860, y: 840, zoom: 0.92 },
    fog: true,
    vision: 6,
    revealed: rectCells(2, 2, 29, 21),
    tiles: {
      [cellKey(8, 10)]: "torch",
      [cellKey(22, 14)]: "torch",
    },
    tokens: [
      token({
        name: "Mira Vale",
        kind: "pc",
        color: "copper",
        cx: 11,
        cy: 12,
        hp: 27,
        maxHp: 27,
        ac: 15,
        init: 18,
        initMod: 4,
        atk: 7,
        dmg: "1d6+4",
        role: "Rogue",
        race: "human",
        gender: "female",
        speed: 30,
        inventory: [
          { id: "picks", name: "Lockpicks", qty: 1, note: "Wrapped in cloth.", place: false, hp: 1, maxHp: 1, ac: 10, portable: true, storage: false, objectIcon: "gear" },
        ],
        abilities: { str: 10, dex: 18, con: 12, int: 12, wis: 14, cha: 14 },
        note: "Shortsword drawn, still smiling. Hiding by the cask if things turn.",
      }),
      token({
        name: "Torv",
        kind: "pc",
        color: "gold",
        cx: 13,
        cy: 11,
        hp: 22,
        maxHp: 41,
        ac: 18,
        init: 14,
        initMod: 2,
        atk: 6,
        dmg: "1d8+4",
        role: "Fighter",
        race: "dwarf",
        gender: "male",
        note: "Shield dented. Second wind still ready.",
      }),
      token({
        name: "Ash Fen",
        kind: "pc",
        color: "tide",
        cx: 12,
        cy: 14,
        hp: 18,
        maxHp: 22,
        ac: 12,
        init: 7,
        initMod: 3,
        atk: 5,
        dmg: "1d10",
        role: "Witch",
        race: "elf",
        gender: "female",
        conditions: ["Concentrating"],
        note: "Witch bolt humming on the cellar latch. Don't make them move.",
      }),
      token({
        name: "Brother Cal",
        kind: "pc",
        color: "moss",
        cx: 10,
        cy: 13,
        hp: 31,
        maxHp: 33,
        ac: 16,
        init: 9,
        initMod: 1,
        atk: 5,
        dmg: "1d8+3",
        role: "Priest",
        race: "human",
        gender: "male",
        note: "Spirit guardians is not up. He is watching the door, not the mugs.",
      }),
      token({
        name: "Hatch",
        kind: "foe",
        color: "wine",
        cx: 12,
        cy: 11,
        hp: 14,
        maxHp: 14,
        ac: 13,
        init: 15,
        initMod: 2,
        atk: 4,
        dmg: "1d6+2",
        role: "Bruiser",
        race: "human",
        gender: "male",
        speed: 30,
        inventory: [
          { id: "cup", name: "Tin cup", qty: 1, note: "Dented. Still his.", place: false, hp: 1, maxHp: 1, ac: 10, portable: true, storage: false, objectIcon: "gear" },
        ],
        note: "Standing over the chair. He has not drawn yet, but he is close enough to swing.",
      }),
      token({
        name: "Bar Knife",
        kind: "foe",
        color: "wine",
        cx: 27,
        cy: 9,
        hp: 11,
        maxHp: 11,
        ac: 12,
        init: 13,
        initMod: 2,
        atk: 3,
        dmg: "1d6+1",
        hidden: true,
        race: "human",
        gender: "male",
        inventory: [
          { id: "rag", name: "Bar rag", qty: 1, note: "The knife was under this.", place: false, hp: 1, maxHp: 1, ac: 10, portable: true, storage: false, objectIcon: "gear" },
        ],
        note: "Waiting on a whistle. Knife under the bar rag.",
      }),
      token({
        name: "Cask",
        kind: "object",
        color: "ash",
        cx: 6,
        cy: 17,
        hp: 10,
        maxHp: 10,
        ac: 12,
        init: null,
        initMod: 0,
        atk: 0,
        dmg: "0",
        storage: true,
        portable: false,
        objectIcon: "cask",
        inventory: [
          { id: "ale", name: "Ale", qty: 1, note: "Still good.", place: false, hp: 1, maxHp: 1, ac: 8, portable: true, storage: false, objectIcon: "gear" },
        ],
        note: "Half full. Too heavy to pocket. Good cover.",
      }),
      token({
        name: "Belt knife",
        kind: "object",
        color: "slate",
        cx: 10,
        cy: 11,
        hp: 3,
        maxHp: 3,
        ac: 12,
        init: null,
        initMod: 0,
        atk: 0,
        dmg: "1d4",
        portable: true,
        storage: false,
        objectIcon: "knife",
        note: "Left on a chair. Anyone beside it can pick it up.",
      }),
      token({
        name: "Hearth lantern",
        kind: "object",
        color: "gold",
        cx: 20,
        cy: 8,
        hp: 2,
        maxHp: 2,
        ac: 10,
        init: null,
        initMod: 0,
        atk: 0,
        dmg: "0",
        portable: true,
        objectIcon: "lantern",
        light: 4,
        note: "The flame leans when someone walks past. It can be carried.",
      }),
    ],
  });
  const cellar = scene({
    name: "Cellar Stairs",
    theme: "dungeon",
    notes: "The owlbear was not on the job posting. Pillars are load-bearing. The puddle is deeper than it looks.",
    handout: "The stairs are slick. Something large is breathing past the barred door.",
    camera: { x: 1024, y: 780, zoom: 0.78 },
    fog: true,
    tiles: cellarWalls(),
    revealed: [...rectCells(4, 3, 12, 8), ...rectCells(8, 8, 18, 14), ...rectCells(16, 6, 22, 10)],
    tokens: [
      token({
        name: "Owlbear",
        kind: "foe",
        color: "rose",
        cx: 16,
        cy: 12,
        size: 2,
        hp: 42,
        maxHp: 59,
        ac: 13,
        init: 6,
        initMod: 1,
        atk: 7,
        dmg: "2d8+5",
        role: "Beast",
        race: "beast",
        speed: 40,
        abilities: { str: 20, dex: 12, con: 17, int: 3, wis: 12, cha: 7 },
        note: "Bloodied and loud. It wants the stairs more than the party does.",
      }),
      token({
        name: "Goblin Cutpurse",
        kind: "foe",
        color: "moss",
        cx: 7,
        cy: 5,
        hp: 7,
        maxHp: 7,
        ac: 13,
        init: 15,
        initMod: 3,
        atk: 4,
        dmg: "1d6+2",
        hidden: true,
        note: "Already picked the lock. Will flee at half.",
      }),
    ],
  });
  const wild = scene({
    name: "Moonwell Path",
    theme: "wild",
    sky: "moon",
    notes: "Silver light on the water. The standing stone hums if you bring steel near it. Wolves keep to the tree line.",
    camera: { x: 1020, y: 760, zoom: 0.7 },
    fog: false,
    revealed: [],
    tiles: moonwellWater(),
    tokens: [
      token({
        name: "Wolf",
        kind: "foe",
        color: "slate",
        cx: 6,
        cy: 8,
        hp: 11,
        maxHp: 11,
        ac: 13,
        init: 12,
        initMod: 2,
        atk: 4,
        dmg: "2d4+2",
        race: "beast",
        note: "Pack of one, until it isn't.",
      }),
      token({
        name: "Moonwell",
        kind: "object",
        color: "tide",
        cx: 15,
        cy: 11,
        size: 2,
        hp: 0,
        maxHp: 0,
        ac: 0,
        init: null,
        initMod: 0,
        atk: 0,
        dmg: "0",
        note: "Drink is a blessing. Bottle it and the blessing leaves.",
      }),
    ],
  });

  return {
    version: 1,
    id: uid(),
    name: "The Lantern at Dusk",
    activeSceneId: tavern.id,
    round: 1,
    turnIndex: 0,
    scenes: [tavern, cellar, wild, ...MAP_PRESETS.map((preset) => sceneFromPreset(preset, uid()))],
    log: [
      {
        id: uid(),
        tone: "note",
        at: Date.now() - 1000 * 60 * 8,
        text: "The Amber Taproom. Lanterns low. The cellar door is barred.",
      },
      {
        id: uid(),
        tone: "turn",
        at: Date.now() - 1000 * 40,
        text: "Round 1. Mira Vale has the initiative.",
      },
    ],
    systemId: "dnd5e",
    helpers: [],
    session: "live",
    worldActions: WORLD_ACTIONS.map((action) => ({ ...action })),
  };
}

function cellarWalls(): Record<string, TileType> {
  const tiles: Record<string, TileType> = {};
  for (let y = 4; y <= 18; y++) tiles[cellKey(14, y)] = y === 11 ? "door" : "wall";
  for (let x = 15; x <= 22; x++) tiles[cellKey(x, 8)] = x === 18 ? "shut" : "wall";
  tiles[cellKey(20, 14)] = "pit";
  tiles[cellKey(6, 6)] = "chest";
  tiles[cellKey(10, 16)] = "secret";
  tiles[cellKey(22, 16)] = "lava";
  tiles[cellKey(21, 15)] = "torch";
  return tiles;
}

function moonwellWater(): Record<string, TileType> {
  const tiles: Record<string, TileType> = {};
  for (const [x, y] of [
    [16, 12],
    [16, 13],
    [17, 15],
    [18, 15],
    [19, 15],
    [20, 16],
    [21, 16],
    [22, 16],
  ] as const) {
    tiles[cellKey(x, y)] = "water";
  }
  tiles[cellKey(17, 13)] = "falls";
  tiles[cellKey(17, 14)] = "falls";
  return tiles;
}

export function blankCampaign(name: string, systemId: SystemId = "dnd5e"): Campaign {
  const table = scene({
    name: "The table",
    theme: "parchment",
    notes: "",
    camera: { x: 900, y: 700, zoom: 0.9 },
    fog: false,
    vision: 0,
    revealed: [],
    tokens: [],
  });
  const title = name.trim().slice(0, 60) || "Untitled table";
  return {
    version: 1,
    id: uid(),
    name: title,
    activeSceneId: table.id,
    round: 1,
    turnIndex: 0,
    scenes: [table],
    log: [
      {
        id: uid(),
        tone: "note",
        at: Date.now(),
        text: `${title} is set. Paint a room, set out miniatures, and roll.`,
      },
    ],
    systemId,
    helpers: [],
    session: "live",
    worldActions: WORLD_ACTIONS.map((action) => ({ ...action })),
  };
}

function readBlasts(input: unknown): Blast[] {
  if (!Array.isArray(input)) return [];
  const shapes = new Set<BlastShape>(["circle", "cone", "line", "square"]);
  const out: Blast[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const blast = item as Blast;
    if (!shapes.has(blast.shape)) continue;
    if (![blast.ax, blast.ay, blast.bx, blast.by].every((n) => typeof n === "number" && Number.isFinite(n))) continue;
    out.push({
      id: typeof blast.id === "string" && blast.id ? blast.id : uid(),
      shape: blast.shape,
      ax: blast.ax,
      ay: blast.ay,
      bx: blast.bx,
      by: blast.by,
    });
  }
  return out.slice(0, 16);
}

const THEME_IDS: Theme[] = ["tavern", "dungeon", "wild", "deck", "crypt", "parchment", "shore", "sewer", "forge", "snow", "temple"];

function knownTheme(theme: Theme): Theme {
  return THEME_IDS.includes(theme) ? theme : "dungeon";
}

export function sanitizeCampaign(input: unknown): Campaign {
  if (!input || typeof input !== "object") return seedCampaign();
  const campaign = input as Campaign;
  if (campaign.version !== 1 || !Array.isArray(campaign.scenes) || campaign.scenes.length === 0) {
    return seedCampaign();
  }
  const systemId = campaign.systemId === "coc7e" || campaign.systemId === "generic" ? campaign.systemId : "dnd5e";
  const id = typeof campaign.id === "string" && campaign.id ? campaign.id : uid();
  const scenes = campaign.scenes.map((scene) => {
    const motion: MapMotion = scene.motion === "still" ? "still" : "moving";
    const theme = knownTheme(scene.theme);
    const sky: Sky | undefined = outdoorTheme(theme)
      ? scene.sky === "moon" || scene.sky === "storm"
        ? scene.sky
        : "clear"
      : undefined;
    return {
      ...scene,
      tiles: scene.tiles && typeof scene.tiles === "object" ? scene.tiles : {},
      vision: typeof scene.vision === "number" ? scene.vision : 0,
      handout: typeof scene.handout === "string" ? scene.handout : "",
      blasts: readBlasts(scene.blasts),
      lights: scene.lights !== false,
      motion,
      sky,
      theme,
      tokens: Array.isArray(scene.tokens) ? scene.tokens.map((token) => cleanToken(token)) : [],
    };
  });
  const activeSceneId = scenes.some((scene) => scene.id === campaign.activeSceneId)
    ? campaign.activeSceneId
    : scenes[0]!.id;
  const sessions = ["preparing", "live", "paused", "ended"] as const;
  const session = sessions.includes(campaign.session as (typeof sessions)[number]) ? campaign.session : "live";
  const helpers = Array.isArray(campaign.helpers) ? campaign.helpers.filter((item) => typeof item === "string").slice(0, 8) : [];
  const worldActions = cleanActions(campaign.worldActions);
  return {
    ...campaign,
    id,
    systemId,
    scenes,
    activeSceneId,
    session,
    helpers,
    worldActions: worldActions.length > 0 ? worldActions : WORLD_ACTIONS.map((action) => ({ ...action })),
  };
}
