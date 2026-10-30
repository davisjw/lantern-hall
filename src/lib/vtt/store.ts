import { create } from "zustand";
import { persist } from "zustand/middleware";
import { actionsFor, cleanActions, pushFlourish, resolveExpr, WORLD_ACTIONS } from "./actions";
import { playCue } from "./audio";
import { nextArrival } from "./arrivals";
import { parseDice, rollAbility, rollExpression, rollOmen, rollPool, type Die, type RollMode, type RollResult } from "./dice";
import { bleedOne, canStrike, gearFromToken, harm, isDestroyed, mend, resolveStrike, squaresBetween, tokenFromGear } from "./combat";
import { markPose, poseFor } from "./icons";
import { carveDungeon } from "./dungeon";
import { MAP_PRESETS, sceneFromPreset } from "./mapshelf";
import { outdoorTheme, sceneSky, type BoltAim, type BoltFlash } from "./sky";
import { canEdit, myName, playerAsk } from "./link";
import { blankCampaign, sanitizeCampaign, seedCampaign } from "./seed";
import { visibleCells } from "./vision";
import {
  activeScene,
  clampTurn,
  snapCenter,
  turnOrder,
  uid,
  type Campaign,
  type Kind,
  type Pen,
  type Scene,
  type SessionStatus,
  type Stroke,
  type Theme,
  type TileType,
  type MapMotion,
  type Sky,
  type Token,
  type TokenColor,
  type Tool,
  type Blast,
  type BlastShape,
  type PlayAction,
  type IconId,
  type IconMotion,
  type ObjectIcon,
  WORLD,
} from "./types";

export interface Preset {
  name: string;
  kind: Kind;
  color: TokenColor;
  size: 1 | 2 | 3;
  hp: number;
  ac: number;
  initMod: number;
  atk: number;
  dmg: string;
  note: string;
}

export const BESTIARY: Preset[] = [
  { name: "Fighter", kind: "pc", color: "gold", size: 1, hp: 36, ac: 18, initMod: 2, atk: 6, dmg: "1d8+4", note: "Sword and board." },
  { name: "Rogue", kind: "pc", color: "copper", size: 1, hp: 24, ac: 15, initMod: 4, atk: 7, dmg: "1d6+4", note: "Sneak attack ready." },
  { name: "Wizard", kind: "pc", color: "tide", size: 1, hp: 18, ac: 12, initMod: 3, atk: 5, dmg: "1d10", note: "Spellbook in the left hand." },
  { name: "Cleric", kind: "pc", color: "moss", size: 1, hp: 30, ac: 16, initMod: 1, atk: 5, dmg: "1d8+3", note: "Holy symbol warm." },
  { name: "Goblin", kind: "foe", color: "moss", size: 1, hp: 7, ac: 13, initMod: 2, atk: 4, dmg: "1d6+2", note: "Nimble. Flees at half." },
  { name: "Bandit", kind: "foe", color: "wine", size: 1, hp: 11, ac: 12, initMod: 1, atk: 3, dmg: "1d6+1", note: "Scimitar and a nervous laugh." },
  { name: "Wolf", kind: "foe", color: "slate", size: 1, hp: 11, ac: 13, initMod: 2, atk: 4, dmg: "2d4+2", note: "Pack tactics if another is close." },
  { name: "Cultist", kind: "foe", color: "wine", size: 1, hp: 9, ac: 12, initMod: 1, atk: 3, dmg: "1d6", note: "Whispers a name that isn't theirs." },
  { name: "Skeleton", kind: "foe", color: "ash", size: 1, hp: 13, ac: 13, initMod: 2, atk: 4, dmg: "1d6+2", note: "Vulnerable to bludgeoning." },
  { name: "Owlbear", kind: "foe", color: "rose", size: 2, hp: 59, ac: 13, initMod: 1, atk: 7, dmg: "2d8+5", note: "Huge and hungry." },
  { name: "Ghost", kind: "foe", color: "tide", size: 1, hp: 45, ac: 11, initMod: 3, atk: 5, dmg: "3d6", note: "Resistance to ordinary steel." },
  { name: "Chest", kind: "object", color: "gold", size: 1, hp: 0, ac: 0, initMod: 0, atk: 0, dmg: "0", note: "Locked. Maybe trapped." },
  { name: "Barrel", kind: "object", color: "ash", size: 1, hp: 0, ac: 0, initMod: 0, atk: 0, dmg: "0", note: "Cover. Or oil." },
  { name: "Wagon", kind: "vehicle", color: "ash", size: 2, hp: 0, ac: 0, initMod: 0, atk: 0, dmg: "0", note: "Cover on the road. Slow to turn." },
  { name: "Marker", kind: "marker", color: "gold", size: 1, hp: 0, ac: 0, initMod: 0, atk: 0, dmg: "0", note: "A pin for the thing you are talking about." },
];

type Undo =
  | { kind: "add-token"; sceneId: string; tokenId: string }
  | { kind: "delete-token"; sceneId: string; token: Token; index: number }
  | { kind: "move"; sceneId: string; tokenId: string; x: number; y: number }
  | { kind: "stroke"; sceneId: string; strokeId: string }
  | { kind: "strokes"; sceneId: string; strokes: Stroke[] }
  | { kind: "fog"; sceneId: string; revealed: string[] }
  | { kind: "tiles"; sceneId: string; tiles: Record<string, TileType> }
  | { kind: "blasts"; sceneId: string; blasts: Blast[] };

export interface SavedTable {
  id: string;
  name: string;
  systemId: Campaign["systemId"];
  campaign: Campaign;
}

interface TableState {
  campaign: Campaign;
  library: SavedTable[];
  tool: Tool;
  pen: Pen;
  tile: TileType;
  blast: BlastShape;
  playerView: boolean;
  muted: boolean;
  selectedId: string | null;
  drawer: "library" | "sheet" | null;
  diceCount: number;
  diceMod: number;
  diceMode: RollMode;
  activeRoll: RollResult | null;
  omen: Omen | null;
  aimingBolt: boolean;
  boltTarget: BoltAim | null;
  boltFlash: BoltFlash | null;
  undoStack: Undo[];
  setTool: (tool: Tool) => void;
  setPen: (pen: Pen) => void;
  setTile: (tile: TileType) => void;
  setBlast: (shape: BlastShape) => void;
  setHandout: (handout: string) => void;
  addBlast: (blast: Omit<Blast, "id">) => void;
  clearBlasts: () => void;
  toggleDoor: (cell: string) => void;
  arrive: () => void;
  markSave: (id: string, which: "ok" | "fail") => void;
  perform: (tokenId: string | null, actionId: string) => void;
  setTokenActions: (id: string, actions: PlayAction[] | null) => void;
  setTokenIcon: (id: string, icon: IconId | null, motion: IconMotion | null) => void;
  answerOmen: (sentence: string | null) => void;
  setWorldActions: (actions: PlayAction[]) => void;
  toggleLights: () => void;
  addPerson: (kind: "pc" | "foe") => void;
  addObject: (icon: ObjectIcon) => void;
  adjustHp: (id: string, delta: number) => void;
  takeObject: (actorId: string, objectId: string) => void;
  dropGear: (actorId: string, gearId: string) => void;
  stowGear: (actorId: string, containerId: string, gearId: string) => void;
  drawGear: (actorId: string, containerId: string, gearId: string) => void;
  setSystem: (systemId: Campaign["systemId"]) => void;
  setVision: (vision: number) => void;
  paintTiles: (cells: string[], tile: TileType) => void;
  postChat: (text: string, who?: string) => void;
  setPlayerView: (on: boolean) => void;
  setMuted: (on: boolean) => void;
  setDrawer: (drawer: "library" | "sheet" | null) => void;
  setDice: (patch: Partial<{ count: number; mod: number; mode: RollMode }>) => void;
  select: (id: string | null) => void;
  setScene: (id: string) => void;
  addScene: (name: string, theme: Theme, motion?: MapMotion) => void;
  addMap: (presetId: string) => void;
  setMotion: (motion: MapMotion) => void;
  setSky: (sky: Sky) => void;
  beginBolt: () => void;
  aimBolt: (target: BoltAim) => void;
  clearBoltTarget: () => void;
  cancelBolt: () => void;
  confirmBolt: (expr: string) => void;
  renameScene: (name: string) => void;
  removeScene: (id: string) => void;
  toggleGrid: () => void;
  toggleFog: () => void;
  setNotes: (notes: string) => void;
  setSession: (session: SessionStatus) => void;
  setHelpers: (ids: string[]) => void;
  generateDungeon: () => void;
  chronicle: (text: string) => void;
  setCamera: (camera: Scene["camera"]) => void;
  addPreset: (preset: Preset) => void;
  updateToken: (id: string, patch: Partial<Token>) => void;
  moveToken: (id: string, x: number, y: number, from: { x: number; y: number }) => void;
  deleteSelected: () => void;
  toggleCondition: (id: string, condition: string) => void;
  addStroke: (stroke: Stroke) => void;
  clearStrokes: () => void;
  paintFog: (cells: string[], mode: "reveal" | "shroud") => void;
  rollDie: (sides: Die) => void;
  rollCustom: (expr: string, who?: string) => boolean;
  rollToken: (id: string, which: "attack" | "damage" | "init") => void;
  rollAbility: () => void;
  dismissRoll: () => void;
  rollInitiative: () => void;
  nextTurn: () => void;
  endEncounter: () => void;
  renameCampaign: (name: string) => void;
  newTable: () => void;
  openTable: (id: string) => void;
  removeSaved: (id: string) => void;
  undo: () => void;
  resetDemo: () => void;
  loadCampaign: (input: unknown) => void;
}

function withScene(campaign: Campaign, sceneId: string, fn: (scene: Scene) => Scene): Campaign {
  return {
    ...campaign,
    scenes: campaign.scenes.map((scene) => (scene.id === sceneId ? fn(scene) : scene)),
  };
}

function logLine(campaign: Campaign, text: string, tone: Campaign["log"][number]["tone"]): Campaign {
  return {
    ...campaign,
    log: [...campaign.log, { id: uid(), text, tone, at: Date.now() }].slice(-80),
  };
}

export interface Omen {
  id: string;
  rollId: string;
  kind: "washout" | "sweep";
  formula: string;
  faces: string;
  who: string;
  logId: string | null;
}

function attachOmen(
  state: { playerView: boolean; omen: Omen | null },
  campaign: Campaign,
  result: RollResult,
  who: string,
): { campaign: Campaign; omen: Omen | null } {
  const kind = rollOmen(result);
  if (!kind) return { campaign, omen: state.omen };
  const faces = result.dice
    .filter((die) => die.kept)
    .map((die) => die.value)
    .join(", ");
  let next = campaign;
  let logId: string | null = null;
  if (state.playerView) {
    logId = uid();
    const tone: Campaign["log"][number]["tone"] = kind === "washout" ? "fumble" : "crit";
    next = {
      ...campaign,
      log: [
        ...campaign.log,
        {
          id: logId,
          text: `The keeper has a ${kind === "washout" ? "washout" : "clean sweep"} to answer (${who}: ${result.formula} ${faces}).`,
          tone,
          at: Date.now(),
        },
      ].slice(-80),
    };
  }
  return {
    campaign: next,
    omen: { id: uid(), rollId: result.id, kind, formula: result.formula, faces, who, logId },
  };
}

function pushUndo(undoStack: Undo[], item: Undo): Undo[] {
  return [...undoStack, item].slice(-40);
}

function snapshot(campaign: Campaign): SavedTable {
  return {
    id: campaign.id,
    name: campaign.name,
    systemId: campaign.systemId,
    campaign,
  };
}

function stash(library: SavedTable[], campaign: Campaign): SavedTable[] {
  return [snapshot(campaign), ...library.filter((item) => item.id !== campaign.id)].slice(0, 8);
}

function readLibrary(input: unknown): SavedTable[] {
  if (!Array.isArray(input)) return [];
  const tables: SavedTable[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") continue;
    const row = item as { campaign?: unknown };
    const raw = row.campaign;
    if (!raw || typeof raw !== "object" || (raw as Campaign).version !== 1) continue;
    const campaign = sanitizeCampaign(raw);
    tables.push(snapshot(campaign));
  }
  return tables.slice(0, 8);
}

export const useTable = create<TableState>()(
  persist(
    (set, get) => ({
      campaign: seedCampaign(),
      library: [],
      tool: "select",
      pen: "chalk",
      tile: "wall",
      blast: "circle",
      playerView: false,
      muted: false,
      selectedId: null,
      drawer: null,
      diceCount: 1,
      diceMod: 0,
      diceMode: "normal",
      activeRoll: null,
      omen: null,
      aimingBolt: false,
      boltTarget: null,
      boltFlash: null,
      undoStack: [],

      setTool: (tool) => set({ tool, aimingBolt: false, boltTarget: null }),
      setPen: (pen) => set({ pen }),
      setTile: (tile) => set({ tile }),
      setBlast: (blast) => set({ blast }),
      setSystem: (systemId) => set((state) => ({ campaign: { ...state.campaign, systemId } })),
      setVision: (vision) =>
        set((state) => {
          const id = state.campaign.activeSceneId;
          return {
            campaign: withScene(state.campaign, id, (scene) => ({
              ...scene,
              vision: Math.max(0, Math.min(24, vision)),
              fog: vision > 0 ? true : scene.fog,
            })),
          };
        }),
      postChat: (text, who) => {
        const body = text.trim().slice(0, 400);
        if (!body) return;
        if (body.length <= 48 && parseDice(body)) {
          if (!who && playerAsk({ t: "roll", expr: body, who: myName() })) return;
          const result = rollExpression(body);
          if (result) {
            set((state) => {
              const name = who ?? (state.playerView ? "Player" : "Table");
              const noted = attachOmen(
                state,
                logLine(
                  state.campaign,
                  `${name}: ${result.formula} → ${result.total}`,
                  result.crit ? "crit" : result.fumble ? "fumble" : "roll",
                ),
                result,
                name,
              );
              return { activeRoll: result, campaign: noted.campaign, omen: noted.omen };
            });
            return;
          }
        }
        if (!who && playerAsk({ t: "chat", text: body, who: myName() })) return;
        set((state) => {
          const name = who ?? (state.playerView ? "Player" : "Table");
          return { campaign: logLine(state.campaign, `${name}: ${body}`, "chat") };
        });
      },
      setPlayerView: (playerView) =>
        set(playerView ? { playerView, aimingBolt: false, boltTarget: null } : { playerView }),
      setMuted: (muted) => set({ muted }),
      setDrawer: (drawer) => set({ drawer }),
      setDice: (patch) =>
        set((state) => ({
          diceCount: patch.count ?? state.diceCount,
          diceMod: patch.mod ?? state.diceMod,
          diceMode: patch.mode ?? state.diceMode,
        })),
      select: (selectedId) => set({ selectedId }),

      setScene: (id) =>
        set((state) => ({
          selectedId: null,
          aimingBolt: false,
          boltTarget: null,
          campaign: { ...state.campaign, activeSceneId: id },
        })),

      addScene: (name, theme, motion = "moving") =>
        set((state) => {
          const next: Scene = {
            id: uid(),
            name: name.trim() || "Untitled scene",
            theme,
            grid: WORLD.grid,
            showGrid: true,
            fog: false,
            revealed: [],
            width: WORLD.w,
            height: WORLD.h,
            tokens: [],
            strokes: [],
            notes: "",
            handout: "",
            blasts: [],
            lights: true,
            tiles: {},
            vision: 0,
            motion,
            sky: outdoorTheme(theme) ? "clear" : undefined,
            camera: { x: WORLD.w / 2, y: WORLD.h / 2, zoom: 0.7 },
          };
          return {
            selectedId: null,
            aimingBolt: false,
            boltTarget: null,
            campaign: {
              ...state.campaign,
              activeSceneId: next.id,
              scenes: [...state.campaign.scenes, next],
            },
          };
        }),

      addMap: (presetId) =>
        set((state) => {
          const preset = MAP_PRESETS.find((item) => item.id === presetId);
          if (!preset) return state;
          const next = sceneFromPreset(preset, uid());
          return {
            selectedId: null,
            aimingBolt: false,
            boltTarget: null,
            campaign: {
              ...state.campaign,
              activeSceneId: next.id,
              scenes: [...state.campaign.scenes, next],
            },
          };
        }),

      setMotion: (motion) =>
        set((state) => {
          if (!canEdit() || state.playerView) return state;
          const scene = activeScene(state.campaign);
          if ((scene.motion ?? "moving") === motion) return state;
          return {
            campaign: withScene(state.campaign, scene.id, (current) => ({ ...current, motion })),
          };
        }),

      setSky: (sky) =>
        set((state) => {
          if (!canEdit() || state.playerView) return state;
          const scene = activeScene(state.campaign);
          if (!outdoorTheme(scene.theme)) return state;
          if ((scene.sky === "moon" || scene.sky === "storm" ? scene.sky : "clear") === sky) return state;
          const leaveStorm = sky !== "storm";
          return {
            aimingBolt: leaveStorm ? false : state.aimingBolt,
            boltTarget: leaveStorm ? null : state.boltTarget,
            campaign: withScene(state.campaign, scene.id, (current) => ({ ...current, sky })),
          };
        }),

      beginBolt: () =>
        set((state) => {
          if (!canEdit() || state.playerView) return state;
          const scene = activeScene(state.campaign);
          if (sceneSky(scene) !== "storm") return state;
          if (state.aimingBolt) return { aimingBolt: false, boltTarget: null };
          return { aimingBolt: true, boltTarget: null, tool: "select", drawer: null };
        }),

      aimBolt: (target) =>
        set((state) => {
          if (!state.aimingBolt || state.playerView || !canEdit()) return state;
          const scene = activeScene(state.campaign);
          if (sceneSky(scene) !== "storm") return state;
          return { boltTarget: target };
        }),

      clearBoltTarget: () => set({ boltTarget: null }),

      cancelBolt: () => set({ aimingBolt: false, boltTarget: null }),

      confirmBolt: (expr) =>
        set((state) => {
          if (!canEdit() || state.playerView) return state;
          const scene = activeScene(state.campaign);
          const target = state.boltTarget;
          if (!target || sceneSky(scene) !== "storm") return state;
          const result = rollExpression(expr, "Lightning");
          if (!result) return state;
          const amount = Math.max(0, result.total);
          let tokens = scene.tokens;
          const bits: string[] = [];
          if (target.tokenIds.length === 0) {
            bits.push(`${target.label} takes no harm.`);
          } else {
            for (const id of target.tokenIds) {
              const token = tokens.find((item) => item.id === id);
              if (!token || !canStrike(token)) {
                bits.push(`${token?.name ?? "That"} takes no harm.`);
                continue;
              }
              const hit = harm(token, amount);
              if (!hit.line) {
                bits.push(`${token.name} takes no harm.`);
                continue;
              }
              tokens = tokens.map((item) => (item.id === id ? hit.token : item));
              bits.push(hit.line);
            }
          }
          const text = `Lightning · ${result.formula} → ${amount}. ${bits.join(" ")}`;
          const died = bits.some((line) => line.includes("dies") || line.includes("destroyed"));
          const logged = logLine(
            withScene(state.campaign, scene.id, (current) => ({ ...current, tokens })),
            text,
            died ? "fumble" : "roll",
          );
          const noted = attachOmen(state, logged, result, "Lightning");
          playCue("thunder", state.muted);
          return {
            campaign: noted.campaign,
            omen: noted.omen,
            activeRoll: result,
            boltTarget: null,
            boltFlash: { sceneId: scene.id, x: target.x, y: target.y, at: performance.now() },
          };
        }),

      renameScene: (name) =>
        set((state) => {
          const id = state.campaign.activeSceneId;
          return {
            campaign: withScene(state.campaign, id, (scene) => ({
              ...scene,
              name: name.trim() || scene.name,
            })),
          };
        }),

      removeScene: (id) =>
        set((state) => {
          if (state.campaign.scenes.length < 2) return state;
          const scenes = state.campaign.scenes.filter((scene) => scene.id !== id);
          const activeSceneId =
            state.campaign.activeSceneId === id ? scenes[0]!.id : state.campaign.activeSceneId;
          return { selectedId: null, campaign: { ...state.campaign, scenes, activeSceneId } };
        }),

      toggleGrid: () =>
        set((state) => {
          const id = state.campaign.activeSceneId;
          return { campaign: withScene(state.campaign, id, (scene) => ({ ...scene, showGrid: !scene.showGrid })) };
        }),

      toggleFog: () =>
        set((state) => {
          const id = state.campaign.activeSceneId;
          return { campaign: withScene(state.campaign, id, (scene) => ({ ...scene, fog: !scene.fog })) };
        }),

      setNotes: (notes) =>
        set((state) => {
          const id = state.campaign.activeSceneId;
          return { campaign: withScene(state.campaign, id, (scene) => ({ ...scene, notes })) };
        }),
      setHandout: (handout) =>
        set((state) => {
          if (!canEdit()) return state;
          const id = state.campaign.activeSceneId;
          return { campaign: withScene(state.campaign, id, (scene) => ({ ...scene, handout: handout.slice(0, 800) })) };
        }),
      addBlast: (blast) =>
        set((state) => {
          if (!canEdit()) return state;
          const scene = activeScene(state.campaign);
          if (Math.hypot(blast.bx - blast.ax, blast.by - blast.ay) < scene.grid * 0.35) return state;
          const next: Blast = { ...blast, id: uid() };
          return {
            undoStack: pushUndo(state.undoStack, { kind: "blasts", sceneId: scene.id, blasts: scene.blasts ?? [] }),
            campaign: withScene(state.campaign, scene.id, (current) => ({
              ...current,
              blasts: [...(current.blasts ?? []), next].slice(-12),
            })),
          };
        }),
      clearBlasts: () =>
        set((state) => {
          if (!canEdit()) return state;
          const scene = activeScene(state.campaign);
          if ((scene.blasts ?? []).length === 0) return state;
          return {
            undoStack: pushUndo(state.undoStack, { kind: "blasts", sceneId: scene.id, blasts: scene.blasts ?? [] }),
            campaign: withScene(state.campaign, scene.id, (current) => ({ ...current, blasts: [] })),
          };
        }),
      toggleDoor: (cell) =>
        set((state) => {
          if (!canEdit() || state.playerView) return state;
          const scene = activeScene(state.campaign);
          const tile = scene.tiles?.[cell];
          if (tile !== "door" && tile !== "shut" && tile !== "secret") return state;
          const next: TileType = tile === "door" ? "shut" : "door";
          const tiles: Record<string, TileType> = { ...(scene.tiles ?? {}), [cell]: next };
          return {
            undoStack: pushUndo(state.undoStack, { kind: "tiles", sceneId: scene.id, tiles: scene.tiles ?? {} }),
            campaign: logLine(
              withScene(state.campaign, scene.id, (current) => ({ ...current, tiles })),
              next === "shut" ? "A door is barred." : "A door opens.",
              "note",
            ),
          };
        }),
      arrive: () =>
        set((state) => {
          if (!canEdit() || state.playerView) return state;
          const scene = activeScene(state.campaign);
          const pick = nextArrival(state.campaign.systemId);
          const spot = snapCenter(scene.camera.x, scene.camera.y, scene.grid, pick.size);
          let { x, y } = spot;
          const taken = (px: number, py: number) =>
            scene.tokens.some((token) => Math.hypot(token.x - px, token.y - py) < scene.grid * 0.6);
          if (taken(x, y)) {
            for (let i = 1; i < 12 && taken(x, y); i++) {
              const nudged = snapCenter(spot.x + i * scene.grid, spot.y, scene.grid, pick.size);
              x = nudged.x;
              y = nudged.y;
            }
          }
          const token: Token = {
            id: uid(),
            name: pick.name,
            kind: pick.kind,
            color: pick.color,
            x,
            y,
            size: pick.size,
            hp: pick.hp,
            maxHp: pick.hp,
            ac: pick.ac,
            init: null,
            initMod: pick.initMod,
            atk: pick.atk,
            dmg: pick.dmg,
            hidden: pick.hidden,
            conditions: [],
            note: pick.note,
          };
          return {
            selectedId: token.id,
            drawer: "sheet",
            undoStack: pushUndo(state.undoStack, { kind: "add-token", sceneId: scene.id, tokenId: token.id }),
            campaign: logLine(
              withScene(state.campaign, scene.id, (current) => ({ ...current, tokens: [...current.tokens, token] })),
              `${pick.name} arrives.`,
              "note",
            ),
          };
        }),
      markSave: (id, which) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          const token = scene.tokens.find((item) => item.id === id);
          if (!token) return state;
          const saves = { ok: token.saves?.ok ?? 0, fail: token.saves?.fail ?? 0 };
          saves[which] = Math.min(3, saves[which] + 1);
          let patch: Partial<Token> = { saves };
          let line = `${token.name} ${which === "ok" ? "succeeds" : "fails"} a death save (${saves.ok} / ${saves.fail}).`;
          if (saves.ok >= 3) {
            patch = {
              saves: { ok: 0, fail: 0 },
              conditions: [...token.conditions.filter((item) => item !== "Dead"), ...(token.conditions.includes("Stable") ? [] : ["Stable"])],
            };
            line = `${token.name} stabilizes.`;
          } else if (saves.fail >= 3) {
            patch = {
              saves,
              conditions: [...token.conditions.filter((item) => item !== "Stable"), ...(token.conditions.includes("Dead") ? [] : ["Dead"])],
            };
            line = `${token.name} dies.`;
          }
          return {
            campaign: logLine(
              withScene(state.campaign, scene.id, (current) => ({
                ...current,
                tokens: current.tokens.map((item) => (item.id === id ? { ...item, ...patch } : item)),
              })),
              line,
              "turn",
            ),
          };
        }),
      perform: (tokenId, actionId) => {
        const state = get();
        const scene = activeScene(state.campaign);
        const token = tokenId ? (scene.tokens.find((item) => item.id === tokenId) ?? null) : null;
        if (token && state.playerView && (token.kind === "foe" || token.hidden)) return;
        if (!token && (state.playerView || !canEdit())) return;
        const list = token ? actionsFor(token) : state.campaign.worldActions?.length ? state.campaign.worldActions : WORLD_ACTIONS;
        const action = list.find((item) => item.id === actionId);
        if (!action) return;
        if (token && (token.hp <= 0 || token.conditions.includes("Dead") || token.conditions.includes("Destroyed"))) return;
        const fighting = !!token && (action.kind === "attack" || action.cue === "heal" || (action.kind === "spell" && !!action.expr));
        const expr = fighting ? "" : resolveExpr(action, token);
        const result = expr ? rollExpression(expr, action.name) : null;
        let campaign = state.campaign;
        let undoStack = state.undoStack;
        let origin = token ? { x: token.x, y: token.y } : { x: scene.camera.x, y: scene.camera.y };
        if (token && action.kind === "move") {
          const facing = ((token.rotation ?? 0) * Math.PI) / 180;
          const dist = Math.max(1, action.reach || 1) * scene.grid;
          const snapped = snapCenter(token.x + Math.sin(facing) * dist, token.y - Math.cos(facing) * dist, scene.grid, token.size);
          const x = Math.max(scene.grid, Math.min(scene.width - scene.grid, snapped.x));
          const y = Math.max(scene.grid, Math.min(scene.height - scene.grid, snapped.y));
          undoStack = pushUndo(undoStack, { kind: "move", sceneId: scene.id, tokenId: token.id, x: token.x, y: token.y });
          campaign = withScene(campaign, scene.id, (current) => ({
            ...current,
            tokens: current.tokens.map((item) => (item.id === token.id ? { ...item, x, y } : item)),
          }));
          origin = { x, y };
        }
        if (token && action.shape) {
          const facing = ((token.rotation ?? 0) * Math.PI) / 180;
          const dist = Math.max(1, action.reach || 4) * scene.grid;
          campaign = withScene(campaign, scene.id, (current) => ({
            ...current,
            blasts: [
              ...(current.blasts ?? []),
              {
                id: uid(),
                shape: action.shape as BlastShape,
                ax: token.x,
                ay: token.y,
                bx: token.x + Math.sin(facing) * dist,
                by: token.y - Math.cos(facing) * dist,
              },
            ].slice(-12),
          }));
        }
        playCue(action.cue, state.muted);
        pushFlourish({ x: origin.x, y: origin.y, flourish: action.flourish, facing: token?.rotation ?? 0 });
        if (token) markPose(token.id, poseFor(action));
        const who = token?.name ?? "The world";
        let tokens = activeScene(campaign).tokens;
        const lines: string[] = [];
        let rolled = result;
        if (fighting && token) {
          const before = new Map(tokens.map((item) => [item.id, item]));
          const strike = resolveStrike(token, tokens, scene.grid, action, state.selectedId);
          tokens = strike.tokens;
          lines.push(...strike.lines);
          rolled = strike.roll;
          for (const updated of tokens) {
            const prev = before.get(updated.id);
            if (!prev || prev.hp === updated.hp) continue;
            const broken = updated.kind === "object" && (updated.hp <= 0 || updated.conditions.includes("Destroyed"));
            const flourish = broken ? "burst" : updated.conditions.includes("Dead") ? "rise" : action.flourish === "glow" ? "glow" : "slash";
            pushFlourish({ x: updated.x, y: updated.y, flourish, facing: updated.rotation ?? 0 });
          }
          campaign = clampTurn(withScene(campaign, scene.id, (current) => ({ ...current, tokens })));
        }
        const text = lines[0] ?? (rolled ? `${who} — ${action.name}: ${rolled.formula} → ${rolled.total}` : `${who} — ${action.name}.`);
        let logged = logLine(campaign, text, rolled?.crit ? "crit" : rolled?.fumble ? "fumble" : rolled ? "roll" : "note");
        for (const extra of lines.slice(1)) logged = logLine(logged, extra, "roll");
        const noted = rolled ? attachOmen(state, logged, rolled, who) : { campaign: logged, omen: state.omen };
        set({
          activeRoll: rolled,
          undoStack,
          campaign: noted.campaign,
          omen: noted.omen,
        });
      },
      setTokenActions: (id, actions) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          const token = scene.tokens.find((item) => item.id === id);
          if (!token) return state;
          if (state.playerView && token.kind !== "pc" && token.kind !== "ally") return state;
          return {
            campaign: withScene(state.campaign, scene.id, (current) => ({
              ...current,
              tokens: current.tokens.map((item) =>
                item.id === id
                  ? {
                      ...item,
                      actions: actions ? cleanActions(actions) : undefined,
                      ...(actions ? {} : { icon: undefined, iconMotion: undefined }),
                    }
                  : item,
              ),
            })),
          };
        }),
      setTokenIcon: (id, icon, motion) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          const token = scene.tokens.find((item) => item.id === id);
          if (!token) return state;
          if (token.kind === "object" || token.kind === "marker" || token.kind === "vehicle") return state;
          if (state.playerView && token.kind !== "pc" && token.kind !== "ally") return state;
          return {
            campaign: withScene(state.campaign, scene.id, (current) => ({
              ...current,
              tokens: current.tokens.map((item) =>
                item.id === id
                  ? {
                      ...item,
                      icon: icon ?? undefined,
                      iconMotion: motion ?? undefined,
                    }
                  : item,
              ),
            })),
          };
        }),
      answerOmen: (sentence) =>
        set((state) => {
          const omen = state.omen;
          if (!omen || state.playerView) return state;
          const body = sentence?.trim().slice(0, 240) ?? "";
          if (!body) {
            return {
              omen: null,
              campaign: omen.logId
                ? { ...state.campaign, log: state.campaign.log.filter((entry) => entry.id !== omen.logId) }
                : state.campaign,
            };
          }
          const text = `${omen.who} — ${omen.kind === "washout" ? "Washout" : "Clean sweep"}: ${body}`;
          const tone = omen.kind === "washout" ? "fumble" : "crit";
          if (omen.logId && state.campaign.log.some((entry) => entry.id === omen.logId)) {
            return {
              omen: null,
              campaign: {
                ...state.campaign,
                log: state.campaign.log.map((entry) => (entry.id === omen.logId ? { ...entry, text, tone } : entry)),
              },
            };
          }
          return { omen: null, campaign: logLine(state.campaign, text, tone) };
        }),
      setWorldActions: (actions) =>
        set((state) => {
          if (state.playerView || !canEdit()) return state;
          const next = cleanActions(actions);
          return { campaign: { ...state.campaign, worldActions: next.length > 0 ? next : WORLD_ACTIONS.map((action) => ({ ...action })) } };
        }),
      toggleLights: () =>
        set((state) => {
          if (state.playerView) return state;
          const id = state.campaign.activeSceneId;
          return {
            campaign: withScene(state.campaign, id, (scene) => ({ ...scene, lights: scene.lights === false })),
          };
        }),
      addPerson: (kind) => {
        const hero = kind === "pc";
        get().addPreset({
          name: hero ? "New hero" : "New monster",
          kind,
          color: hero ? "copper" : "wine",
          size: 1,
          hp: hero ? 12 : 11,
          ac: hero ? 13 : 12,
          initMod: hero ? 2 : 1,
          atk: hero ? 4 : 3,
          dmg: hero ? "1d8+2" : "1d6+1",
          note: hero ? "Write who they are." : "What it wants, and what it is hiding.",
        });
        const id = get().selectedId;
        if (id) get().updateToken(id, { role: hero ? "Hero" : "Monster", speed: 30, race: hero ? "human" : undefined, inventory: [] });
      },
      addObject: (icon) => {
        const spec = {
          knife: { name: "Knife", hp: 3, ac: 12, portable: true, storage: false, note: "A belt knife. Someone close can pick it up." },
          cask: { name: "Cask", hp: 10, ac: 12, portable: false, storage: true, note: "Too heavy to pocket. It can hold what you stow." },
          chest: { name: "Chest", hp: 14, ac: 15, portable: false, storage: true, note: "Banded and latched. Stow things inside." },
          lantern: { name: "Lantern", hp: 2, ac: 10, portable: true, storage: false, note: "A small flame. It can be carried." },
          gear: { name: "Object", hp: 6, ac: 11, portable: true, storage: false, note: "Something on the table." },
        }[icon];
        get().addPreset({
          name: spec.name,
          kind: "object",
          color: "ash",
          size: 1,
          hp: spec.hp,
          ac: spec.ac,
          initMod: 0,
          atk: 0,
          dmg: "0",
          note: spec.note,
        });
        const id = get().selectedId;
        if (id) {
          get().updateToken(id, {
            portable: spec.portable,
            storage: spec.storage,
            objectIcon: icon,
            inventory: [],
            light: icon === "lantern" ? 4 : undefined,
          });
        }
      },
      adjustHp: (id, delta) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          const token = scene.tokens.find((item) => item.id === id);
          if (!token) return state;
          const next = delta < 0 ? harm(token, -delta) : mend(token, delta);
          if (!next.line) return state;
          return {
            campaign: logLine(
              withScene(state.campaign, scene.id, (current) => ({
                ...current,
                tokens: current.tokens.map((item) => (item.id === id ? next.token : item)),
              })),
              next.line,
              next.line.includes("dies") || next.line.includes("destroyed") ? "fumble" : "note",
            ),
          };
        }),
      takeObject: (actorId, objectId) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          const actor = scene.tokens.find((item) => item.id === actorId);
          const object = scene.tokens.find((item) => item.id === objectId);
          if (!actor || !object || object.kind !== "object" || !object.portable || isDestroyed(object)) return state;
          if (actor.kind !== "pc" && actor.kind !== "ally" && actor.kind !== "foe") return state;
          if (actor.hp <= 0 || actor.conditions.includes("Dead")) return state;
          if (state.playerView && actor.kind === "foe") return state;
          if (squaresBetween(actor, object, scene.grid) > 1) {
            return { campaign: logLine(state.campaign, `${actor.name} cannot reach ${object.name}.`, "note") };
          }
          const gear = gearFromToken(object);
          return {
            selectedId: actor.id,
            campaign: logLine(
              withScene(state.campaign, scene.id, (current) => ({
                ...current,
                tokens: current.tokens
                  .filter((item) => item.id !== object.id)
                  .map((item) => (item.id === actor.id ? { ...item, inventory: [...(item.inventory ?? []), gear] } : item)),
              })),
              `${actor.name} picks up ${object.name}.`,
              "note",
            ),
          };
        }),
      dropGear: (actorId, gearId) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          const actor = scene.tokens.find((item) => item.id === actorId);
          const gear = actor?.inventory?.find((item) => item.id === gearId);
          if (!actor || !gear) return state;
          if (state.playerView && actor.kind === "foe") return state;
          const spot = snapCenter(actor.x + scene.grid, actor.y, scene.grid, 1);
          const spawned = tokenFromGear(gear, spot.x, spot.y);
          const inventory = (actor.inventory ?? []).flatMap((item) => {
            if (item.id !== gearId) return [item];
            if (item.qty > 1) return [{ ...item, qty: item.qty - 1 }];
            return [];
          });
          return {
            campaign: logLine(
              withScene(state.campaign, scene.id, (current) => ({
                ...current,
                tokens: [
                  ...current.tokens.map((item) => (item.id === actor.id ? { ...item, inventory } : item)),
                  spawned,
                ],
              })),
              `${actor.name} drops ${gear.name}.`,
              "note",
            ),
          };
        }),
      stowGear: (actorId, containerId, gearId) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          const actor = scene.tokens.find((item) => item.id === actorId);
          const container = scene.tokens.find((item) => item.id === containerId);
          const gear = actor?.inventory?.find((item) => item.id === gearId);
          if (!actor || !container || !gear || !container.storage || isDestroyed(container)) return state;
          if (squaresBetween(actor, container, scene.grid) > 1) {
            return { campaign: logLine(state.campaign, `${actor.name} cannot reach ${container.name}.`, "note") };
          }
          const moved = { ...gear, qty: 1 };
          const inventory = (actor.inventory ?? []).flatMap((item) => {
            if (item.id !== gearId) return [item];
            if (item.qty > 1) return [{ ...item, qty: item.qty - 1 }];
            return [];
          });
          return {
            campaign: logLine(
              withScene(state.campaign, scene.id, (current) => ({
                ...current,
                tokens: current.tokens.map((item) => {
                  if (item.id === actor.id) return { ...item, inventory };
                  if (item.id === container.id) return { ...item, inventory: [...(item.inventory ?? []), moved] };
                  return item;
                }),
              })),
              `${actor.name} stows ${gear.name} in ${container.name}.`,
              "note",
            ),
          };
        }),
      drawGear: (actorId, containerId, gearId) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          const actor = scene.tokens.find((item) => item.id === actorId);
          const container = scene.tokens.find((item) => item.id === containerId);
          const gear = container?.inventory?.find((item) => item.id === gearId);
          if (!actor || !container || !gear || isDestroyed(container)) return state;
          if (actor.hp <= 0) return state;
          if (state.playerView && actor.kind === "foe") return state;
          if (squaresBetween(actor, container, scene.grid) > 1) {
            return { campaign: logLine(state.campaign, `${actor.name} cannot reach ${container.name}.`, "note") };
          }
          const moved = { ...gear, qty: 1, id: uid() };
          const stored = (container.inventory ?? []).flatMap((item) => {
            if (item.id !== gearId) return [item];
            if (item.qty > 1) return [{ ...item, qty: item.qty - 1 }];
            return [];
          });
          return {
            campaign: logLine(
              withScene(state.campaign, scene.id, (current) => ({
                ...current,
                tokens: current.tokens.map((item) => {
                  if (item.id === container.id) return { ...item, inventory: stored };
                  if (item.id === actor.id) return { ...item, inventory: [...(item.inventory ?? []), moved] };
                  return item;
                }),
              })),
              `${actor.name} takes ${gear.name} from ${container.name}.`,
              "note",
            ),
          };
        }),
      setSession: (session) => set((state) => ({ campaign: { ...state.campaign, session } })),
      setHelpers: (ids) =>
        set((state) => ({ campaign: { ...state.campaign, helpers: ids.filter(Boolean).slice(0, 8) } })),
      generateDungeon: () =>
        set((state) => {
          const scene = activeScene(state.campaign);
          const tiles = carveDungeon();
          return {
            undoStack: pushUndo(state.undoStack, { kind: "tiles", sceneId: scene.id, tiles: scene.tiles ?? {} }),
            campaign: logLine(
              withScene(state.campaign, scene.id, (current) => ({
                ...current,
                tiles,
                theme: "dungeon",
                fog: true,
                vision: Math.max(current.vision ?? 0, 6),
                revealed: [],
              })),
              "A multi-room dungeon is carved into the map.",
              "note",
            ),
          };
        }),
      chronicle: (text) =>
        set((state) => {
          const body = text.trim().slice(0, 600);
          if (!body) return state;
          return { campaign: logLine(state.campaign, body, "note") };
        }),

      setCamera: (camera) =>
        set((state) => {
          const id = state.campaign.activeSceneId;
          return { campaign: withScene(state.campaign, id, (scene) => ({ ...scene, camera })) };
        }),

      addPreset: (preset) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          const taken = (px: number, py: number) =>
            scene.tokens.some((token) => Math.hypot(token.x - px, token.y - py) < scene.grid * 0.6);
          const inBounds = (px: number, py: number) =>
            px >= scene.grid && py >= scene.grid && px <= scene.width - scene.grid && py <= scene.height - scene.grid;
          let spot = snapCenter(scene.camera.x, scene.camera.y, scene.grid, preset.size);
          if (preset.kind === "foe" || preset.kind === "object") {
            const anchors = scene.tokens
              .filter((token) => token.kind === "pc" || token.kind === "ally" || (preset.kind === "object" && token.kind === "foe"))
              .slice()
              .sort(
                (a, b) =>
                  Math.hypot(a.x - scene.camera.x, a.y - scene.camera.y) - Math.hypot(b.x - scene.camera.x, b.y - scene.camera.y),
              );
            const dirs = [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
              [1, 1],
              [-1, 1],
              [1, -1],
              [-1, -1],
            ];
            let placed = false;
            for (const anchor of anchors) {
              const cx = Math.floor(anchor.x / scene.grid);
              const cy = Math.floor(anchor.y / scene.grid);
              for (const [dx, dy] of dirs) {
                const next = snapCenter((cx + dx + 0.5) * scene.grid, (cy + dy + 0.5) * scene.grid, scene.grid, preset.size);
                if (inBounds(next.x, next.y) && !taken(next.x, next.y)) {
                  spot = next;
                  placed = true;
                  break;
                }
              }
              if (placed) break;
            }
          }
          let { x, y } = spot;
          if (taken(x, y)) {
            for (let i = 1; i < 12 && taken(x, y); i++) {
              const nudged = snapCenter(spot.x + i * scene.grid, spot.y, scene.grid, preset.size);
              x = nudged.x;
              y = nudged.y;
            }
          }
          const token: Token = {
            id: uid(),
            name: preset.name,
            kind: preset.kind,
            color: preset.color,
            x,
            y,
            size: preset.size,
            hp: preset.hp,
            maxHp: preset.hp,
            ac: preset.ac,
            init: preset.kind === "object" || preset.kind === "marker" || preset.kind === "vehicle" ? null : 0,
            initMod: preset.initMod,
            atk: preset.atk,
            dmg: preset.dmg,
            hidden: preset.kind === "foe",
            conditions: [],
            note: preset.note,
          };
          return {
            selectedId: token.id,
            drawer: "sheet",
            undoStack: pushUndo(state.undoStack, {
              kind: "add-token",
              sceneId: scene.id,
              tokenId: token.id,
            }),
            campaign: withScene(state.campaign, scene.id, (current) => ({
              ...current,
              tokens: [...current.tokens, token],
            })),
          };
        }),

      updateToken: (id, patch) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          return {
            campaign: clampTurn(
              withScene(state.campaign, scene.id, (current) => ({
                ...current,
                tokens: current.tokens.map((token) => {
                  if (token.id !== id) return token;
                  const next = { ...token, ...patch };
                  if (typeof patch.hp === "number") {
                    const floor = token.kind === "object" ? 0 : -3;
                    const cap = next.maxHp > 0 ? next.maxHp : next.hp;
                    next.hp = Math.max(floor, Math.min(cap, Math.round(next.hp)));
                  }
                  return next;
                }),
              })),
            ),
          };
        }),

      moveToken: (id, x, y, from) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          const token = scene.tokens.find((item) => item.id === id);
          if (!token) return state;
          if (!canEdit() && token.kind !== "pc" && token.kind !== "ally") return state;
          const snapped = snapCenter(x, y, scene.grid, token.size);
          if (snapped.x === from.x && snapped.y === from.y) return state;
          if (!canEdit()) playerAsk({ t: "move", id, x: snapped.x, y: snapped.y });
          const tokens = scene.tokens.map((item) =>
            item.id === id ? { ...item, x: snapped.x, y: snapped.y } : item,
          );
          const seen = visibleCells({ ...scene, tokens }, tokens);
          const revealed = seen.size ? [...new Set([...scene.revealed, ...seen])] : scene.revealed;
          return {
            undoStack: pushUndo(state.undoStack, { kind: "move", sceneId: scene.id, tokenId: id, x: from.x, y: from.y }),
            campaign: withScene(state.campaign, scene.id, (current) => ({
              ...current,
              tokens,
              revealed,
            })),
          };
        }),

      deleteSelected: () =>
        set((state) => {
          const id = state.selectedId;
          if (!id) return state;
          const scene = activeScene(state.campaign);
          const index = scene.tokens.findIndex((token) => token.id === id);
          if (index < 0) return state;
          const token = scene.tokens[index]!;
          return {
            selectedId: null,
            undoStack: pushUndo(state.undoStack, { kind: "delete-token", sceneId: scene.id, token, index }),
            campaign: clampTurn(
              logLine(
                withScene(state.campaign, scene.id, (current) => ({
                  ...current,
                  tokens: current.tokens.filter((item) => item.id !== id),
                })),
                `${token.name} leaves the table.`,
                "note",
              ),
            ),
          };
        }),

      toggleCondition: (id, condition) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          return {
            campaign: withScene(state.campaign, scene.id, (current) => ({
              ...current,
              tokens: current.tokens.map((token) => {
                if (token.id !== id) return token;
                const has = token.conditions.includes(condition);
                return {
                  ...token,
                  conditions: has
                    ? token.conditions.filter((item) => item !== condition)
                    : [...token.conditions, condition],
                };
              }),
            })),
          };
        }),

      addStroke: (stroke) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          if (stroke.points.length < 2) return state;
          return {
            undoStack: pushUndo(state.undoStack, { kind: "stroke", sceneId: scene.id, strokeId: stroke.id }),
            campaign: withScene(state.campaign, scene.id, (current) => ({
              ...current,
              strokes: [...current.strokes, stroke].slice(-200),
            })),
          };
        }),

      clearStrokes: () =>
        set((state) => {
          const scene = activeScene(state.campaign);
          if (scene.strokes.length === 0) return state;
          return {
            undoStack: pushUndo(state.undoStack, {
              kind: "strokes",
              sceneId: scene.id,
              strokes: scene.strokes,
            }),
            campaign: withScene(state.campaign, scene.id, (current) => ({ ...current, strokes: [] })),
          };
        }),

      paintTiles: (cells, tile) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          if (cells.length === 0) return state;
          const before = { ...(scene.tiles ?? {}) };
          const tiles = { ...before };
          for (const cell of cells) {
            if (tile === "floor") delete tiles[cell];
            else tiles[cell] = tile;
          }
          return {
            undoStack: pushUndo(state.undoStack, { kind: "tiles", sceneId: scene.id, tiles: before }),
            campaign: withScene(state.campaign, scene.id, (current) => ({ ...current, tiles })),
          };
        }),

      paintFog: (cells, mode) =>
        set((state) => {
          const scene = activeScene(state.campaign);
          if (cells.length === 0) return state;
          const before = scene.revealed;
          const setCells = new Set(before);
          for (const cell of cells) {
            if (mode === "reveal") setCells.add(cell);
            else setCells.delete(cell);
          }
          const revealed = [...setCells];
          if (revealed.length === before.length && revealed.every((cell) => before.includes(cell))) {
            return state;
          }
          return {
            undoStack: pushUndo(state.undoStack, { kind: "fog", sceneId: scene.id, revealed: before }),
            campaign: withScene(state.campaign, scene.id, (current) => ({
              ...current,
              fog: true,
              revealed,
            })),
          };
        }),

      rollDie: (sides) => {
        const state = get();
        const mod = state.diceMod;
        const modLabel = mod === 0 ? "" : mod > 0 ? `+${mod}` : `${mod}`;
        const expr =
          state.diceMode !== "normal" && sides === 20 && state.diceCount === 1
            ? `2d20${state.diceMode === "adv" ? "kh1" : "kl1"}${modLabel}`
            : `${state.diceCount}d${sides}${modLabel}`;
        if (playerAsk({ t: "roll", expr, who: myName() })) return;
        const result = rollPool({
          count: state.diceCount,
          sides,
          modifier: state.diceMod,
          mode: state.diceMode,
        });
        const scene = activeScene(state.campaign);
        const actor = scene.tokens.find((token) => token.id === state.selectedId);
        const who = actor?.name ?? "The table";
        const text = `${actor ? actor.name + " · " : ""}${result.formula} → ${result.total}`;
        const noted = attachOmen(state, logLine(state.campaign, text, result.crit ? "crit" : result.fumble ? "fumble" : "roll"), result, who);
        set({
          activeRoll: result,
          campaign: noted.campaign,
          omen: noted.omen,
        });
      },

      rollCustom: (expr, who?: string) => {
        if (!parseDice(expr)) return false;
        if (!who && playerAsk({ t: "roll", expr, who: myName() })) return true;
        const result = rollExpression(expr, who);
        if (!result) return false;
        const state = get();
        const noted = attachOmen(
          state,
          logLine(
            state.campaign,
            `${who ? who + " · " : ""}${result.formula} → ${result.total}`,
            result.crit ? "crit" : result.fumble ? "fumble" : "roll",
          ),
          result,
          who || "The table",
        );
        set({ activeRoll: result, campaign: noted.campaign, omen: noted.omen });
        return true;
      },

      rollToken: (id, which) => {
        const state = get();
        const token = activeScene(state.campaign).tokens.find((item) => item.id === id);
        if (!token) return;
        if (!canEdit()) {
          if (which === "attack") {
            const mod = token.atk;
            playerAsk({ t: "roll", expr: `1d20${mod >= 0 ? `+${mod}` : mod}`, who: token.name });
          } else if (which === "damage" && token.dmg !== "0") {
            playerAsk({ t: "roll", expr: token.dmg, who: token.name });
          }
          return;
        }
        let result: RollResult | null = null;
        if (which === "attack") {
          result = rollPool({
            count: 1,
            sides: 20,
            modifier: token.atk,
            mode: state.diceMode,
            label: `${token.name} attack`,
          });
        } else if (which === "damage") {
          result = rollExpression(token.dmg, `${token.name} damage`);
        } else {
          const rolled = rollPool({
            count: 1,
            sides: 20,
            modifier: token.initMod,
            mode: "normal",
            label: `${token.name} initiative`,
          });
          result = rolled;
          set((current) => ({
            campaign: withScene(current.campaign, activeScene(current.campaign).id, (scene) => ({
              ...scene,
              tokens: scene.tokens.map((item) => (item.id === id ? { ...item, init: rolled.total } : item)),
            })),
          }));
        }
        if (!result) return;
        const latest = get();
        const noted = attachOmen(
          latest,
          logLine(
            latest.campaign,
            `${result.label} ${result.formula} → ${result.total}`,
            result.crit ? "crit" : result.fumble ? "fumble" : "roll",
          ),
          result,
          token.name,
        );
        set({
          activeRoll: result,
          campaign: noted.campaign,
          omen: noted.omen,
        });
      },

      rollAbility: () => {
        if (playerAsk({ t: "roll", expr: "4d6dl1", who: myName() })) return;
        const result = rollAbility();
        set((state) => {
          const noted = attachOmen(state, logLine(state.campaign, `Ability ${result.detail} → ${result.total}`, "roll"), result, "The table");
          return { activeRoll: result, campaign: noted.campaign, omen: noted.omen };
        });
      },

      dismissRoll: () => set({ activeRoll: null }),

      rollInitiative: () =>
        set((state) => {
          const scene = activeScene(state.campaign);
          let noted = { campaign: state.campaign, omen: state.omen };
          let extreme: RollResult | null = null;
          const tokens = scene.tokens.map((token) => {
            if (token.kind === "object" || token.kind === "marker" || token.kind === "vehicle") return token;
            const result = rollPool({ count: 1, sides: 20, modifier: token.initMod, mode: "normal" });
            const next = attachOmen({ playerView: state.playerView, omen: noted.omen }, noted.campaign, result, token.name);
            if (next.omen !== noted.omen) extreme = result;
            noted = next;
            return { ...token, init: result.total };
          });
          const order = turnOrder({ ...scene, tokens });
          const lead = order[0]?.name ?? "Nobody";
          return {
            activeRoll: extreme,
            omen: noted.omen,
            campaign: logLine(
              clampTurn(
                withScene({ ...noted.campaign, round: 1, turnIndex: 0 }, scene.id, (current) => ({
                  ...current,
                  tokens,
                })),
              ),
              `Initiative rolled. ${lead} leads round 1.`,
              "turn",
            ),
          };
        }),

      nextTurn: () =>
        set((state) => {
          const scene = activeScene(state.campaign);
          const order = turnOrder(scene);
          const nextIndex = state.campaign.turnIndex + 1;
          if (order.length === 0 || nextIndex >= order.length) {
            const bled = scene.tokens.map((token) => bleedOne(token, Math.random() < 0.5));
            const tokens = bled.map((item) => item.token);
            const round = state.campaign.round + 1;
            const nextOrder = turnOrder({ ...scene, tokens });
            const name = nextOrder[0]?.name ?? "No one";
            let campaign = logLine(
              withScene({ ...state.campaign, round, turnIndex: 0 }, scene.id, (current) => ({ ...current, tokens })),
              `Round ${round}. ${name} is up.`,
              "turn",
            );
            for (const item of bled) {
              if (!item.line) continue;
              campaign = logLine(campaign, item.line, item.line.includes("dies") ? "fumble" : "note");
            }
            return { selectedId: nextOrder[0]?.id ?? null, campaign };
          }
          const name = order[nextIndex]!.name;
          return {
            selectedId: order[nextIndex]!.id,
            campaign: logLine({ ...state.campaign, turnIndex: nextIndex }, `${name} is up.`, "turn"),
          };
        }),

      endEncounter: () =>
        set((state) => {
          const scene = activeScene(state.campaign);
          return {
            selectedId: null,
            campaign: logLine(
              withScene({ ...state.campaign, round: 1, turnIndex: 0 }, scene.id, (current) => ({
                ...current,
                tokens: current.tokens.map((token) => ({ ...token, init: null })),
              })),
              "Encounter ended.",
              "turn",
            ),
          };
        }),

      renameCampaign: (name) =>
        set((state) => ({
          campaign: { ...state.campaign, name: name.slice(0, 60) },
        })),

      newTable: () =>
        set((state) => ({
          library: stash(state.library, state.campaign),
          campaign: blankCampaign("Untitled table", state.campaign.systemId),
          selectedId: null,
          undoStack: [],
          activeRoll: null,
          omen: null,
          tool: "select",
          playerView: false,
        })),

      openTable: (id) =>
        set((state) => {
          const saved = state.library.find((item) => item.id === id);
          if (!saved || saved.id === state.campaign.id) return state;
          return {
            library: stash(state.library, state.campaign).filter((item) => item.id !== saved.id),
            campaign: saved.campaign,
            selectedId: null,
            undoStack: [],
            activeRoll: null,
            omen: null,
            tool: "select",
          };
        }),

      removeSaved: (id) =>
        set((state) => ({
          library: state.library.filter((item) => item.id !== id || item.id === state.campaign.id),
        })),

      undo: () =>
        set((state) => {
          const item = state.undoStack[state.undoStack.length - 1];
          if (!item) return state;
          const undoStack = state.undoStack.slice(0, -1);
          let campaign = state.campaign;
          if (item.kind === "add-token") {
            campaign = withScene(campaign, item.sceneId, (scene) => ({
              ...scene,
              tokens: scene.tokens.filter((token) => token.id !== item.tokenId),
            }));
          } else if (item.kind === "delete-token") {
            campaign = withScene(campaign, item.sceneId, (scene) => {
              const tokens = scene.tokens.slice();
              tokens.splice(Math.min(item.index, tokens.length), 0, item.token);
              return { ...scene, tokens };
            });
          } else if (item.kind === "move") {
            campaign = withScene(campaign, item.sceneId, (scene) => ({
              ...scene,
              tokens: scene.tokens.map((token) =>
                token.id === item.tokenId ? { ...token, x: item.x, y: item.y } : token,
              ),
            }));
          } else if (item.kind === "stroke") {
            campaign = withScene(campaign, item.sceneId, (scene) => ({
              ...scene,
              strokes: scene.strokes.filter((stroke) => stroke.id !== item.strokeId),
            }));
          } else if (item.kind === "strokes") {
            campaign = withScene(campaign, item.sceneId, (scene) => ({ ...scene, strokes: item.strokes }));
          } else if (item.kind === "fog") {
            campaign = withScene(campaign, item.sceneId, (scene) => ({ ...scene, revealed: item.revealed }));
          } else if (item.kind === "tiles") {
            campaign = withScene(campaign, item.sceneId, (scene) => ({ ...scene, tiles: item.tiles }));
          } else if (item.kind === "blasts") {
            campaign = withScene(campaign, item.sceneId, (scene) => ({ ...scene, blasts: item.blasts }));
          }
          return {
            undoStack,
            campaign: clampTurn(campaign),
            selectedId: item.kind === "delete-token" ? item.token.id : state.selectedId,
          };
        }),

      resetDemo: () =>
        set({
          campaign: seedCampaign(),
          selectedId: null,
          undoStack: [],
          activeRoll: null,
          omen: null,
          playerView: false,
          tool: "select",
        }),

      loadCampaign: (campaign) =>
        set({
          campaign: sanitizeCampaign(campaign),
          selectedId: null,
          undoStack: [],
          activeRoll: null,
          omen: null,
        }),
    }),
    {
      name: "lantern-hall-v1",
      version: 1,
      partialize: (state) => ({ campaign: state.campaign, library: state.library, muted: state.muted }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<Pick<TableState, "campaign" | "library" | "muted">>;
        return {
          ...current,
          muted: typeof saved.muted === "boolean" ? saved.muted : current.muted,
          campaign: sanitizeCampaign(saved.campaign),
          library: readLibrary(saved.library),
        };
      },
    },
  ),
);

export function useActiveScene(): Scene {
  return useTable((state) => activeScene(state.campaign));
}
