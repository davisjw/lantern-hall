import {
  CircleDot,
  Dices,
  Download,
  Eye,
  EyeOff,
  Flame,
  Grid3x3,
  Hand,
  Lightbulb,
  MousePointer2,
  Pencil,
  Plus,
  RotateCcw,
  Ruler,
  Radius,
  Shield,
  Square,
  Swords,
  Trash2,
  Undo2,
  Upload,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { createPortal } from "react-dom";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { playDice, unlockAudio } from "@/lib/vtt/audio";
import { analyzeDice, compareDice, type Die, type OddsReport, type RollResult } from "@/lib/vtt/dice";
import { narrateTwist } from "@/lib/vtt/narrate";
import { MAP_PRESETS } from "@/lib/vtt/mapshelf";
import { outdoorTheme } from "@/lib/vtt/sky";
import { SWATCH_CLASS } from "@/lib/vtt/palette";
import { BESTIARY, useActiveScene, useTable } from "@/lib/vtt/store";
import { getSystem, searchGuides, SYSTEMS } from "@/lib/vtt/systems";
import { activeScene, turnOrder, type BlastShape, type MapMotion, type Pen, type SessionStatus, type Sky, type Theme, type TileType, type Token, type Tool } from "@/lib/vtt/types";
import { flushCamera, MapCanvas } from "./MapCanvas";
import { SceneWalk } from "./SceneWalk";
import { AbilityGrid, Belongings, CharacterActions, Company, IconPicker, WorldEvents } from "./Playbook";
import { RoomDock, TableLinkStatus } from "./RoomDock";

class WalkBoundary extends Component<{ children: ReactNode; onBack: () => void }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="grid h-full place-items-center bg-walnut px-6 text-center text-parchment">
        <div>
          <p className="font-display text-xl">The walk view did not open.</p>
          <p className="mt-2 max-w-sm text-sm text-pretty text-mist">{this.state.error.message}</p>
          <button type="button" className="press mt-4 min-h-11 rounded-md bg-ember px-4 text-sm text-ink" onClick={this.props.onBack}>
            Back to the table
          </button>
        </div>
      </div>
    );
  }
}

const TOOLS: { id: Tool; label: string; icon: typeof MousePointer2 }[] = [
  { id: "select", label: "Select", icon: MousePointer2 },
  { id: "pan", label: "Pan", icon: Hand },
  { id: "reveal", label: "Reveal", icon: Eye },
  { id: "shroud", label: "Shroud", icon: EyeOff },
  { id: "paint", label: "Tiles", icon: Square },
  { id: "pen", label: "Draw", icon: Pencil },
  { id: "measure", label: "Measure", icon: Ruler },
  { id: "blast", label: "Template", icon: Radius },
  { id: "ping", label: "Ping", icon: CircleDot },
];

const PENS: { id: Pen; label: string; className: string }[] = [
  { id: "chalk", label: "Chalk", className: "bg-parchment" },
  { id: "ember", label: "Ember", className: "bg-ember" },
  { id: "moss", label: "Moss", className: "bg-moss" },
  { id: "blood", label: "Blood", className: "bg-blood" },
  { id: "tide", label: "Tide", className: "bg-token-tide" },
];

const TILES: { id: TileType; label: string }[] = [
  { id: "wall", label: "Wall" },
  { id: "door", label: "Door" },
  { id: "shut", label: "Shut" },
  { id: "secret", label: "Secret" },
  { id: "hall", label: "Hall" },
  { id: "chest", label: "Chest" },
  { id: "pit", label: "Pit" },
  { id: "water", label: "Water" },
  { id: "falls", label: "Falls" },
  { id: "lava", label: "Lava" },
  { id: "torch", label: "Torch" },
  { id: "stairs", label: "Stairs" },
  { id: "trap", label: "Trap" },
  { id: "floor", label: "Erase" },
];

const BLASTS: { id: BlastShape; label: string }[] = [
  { id: "circle", label: "Circle" },
  { id: "cone", label: "Cone" },
  { id: "line", label: "Line" },
  { id: "square", label: "Square" },
];

const THEMES: { id: Theme; label: string }[] = [
  { id: "tavern", label: "Taproom" },
  { id: "dungeon", label: "Dungeon" },
  { id: "wild", label: "Wilds" },
  { id: "deck", label: "Deck" },
  { id: "crypt", label: "Crypt" },
  { id: "parchment", label: "Parchment" },
  { id: "shore", label: "Shore" },
  { id: "sewer", label: "Sewer" },
  { id: "forge", label: "Forge" },
  { id: "snow", label: "Snow" },
  { id: "temple", label: "Temple" },
];

const DICE: Die[] = [4, 6, 8, 10, 12, 20, 100];
const SIGHT = [0, 4, 6, 8, 12];
const SESSIONS: { id: SessionStatus; label: string }[] = [
  { id: "preparing", label: "Preparing" },
  { id: "live", label: "Live" },
  { id: "paused", label: "Paused" },
  { id: "ended", label: "Ended" },
];
const TONES = [
  { id: "grim", label: "Grim" },
  { id: "heroic", label: "Heroic" },
  { id: "whimsical", label: "Whimsical" },
  { id: "horror", label: "Horror" },
] as const;

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

const iconBtn =
  "press grid size-11 shrink-0 place-items-center rounded-md border border-line bg-walnut text-parchment";

export function TableApp() {
  const campaign = useTable((state) => state.campaign);
  const scene = useActiveScene();
  const tool = useTable((state) => state.tool);
  const pen = useTable((state) => state.pen);
  const tile = useTable((state) => state.tile);
  const blast = useTable((state) => state.blast);
  const playerView = useTable((state) => state.playerView);
  const drawer = useTable((state) => state.drawer);
  const muted = useTable((state) => state.muted);
  const roll = useTable((state) => state.activeRoll);
  const system = getSystem(campaign.systemId);
  const fileRef = useRef<HTMLInputElement>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [walk, setWalk] = useState(false);
  const walkRef = useRef(false);
  walkRef.current = walk;

  useEffect(() => {
    const onPointer = () => unlockAudio();
    window.addEventListener("pointerdown", onPointer, { once: true });
    return () => window.removeEventListener("pointerdown", onPointer);
  }, []);

  useEffect(() => {
    if (!roll) return;
    const omen = useTable.getState().omen;
    const extreme = omen && omen.rollId === roll.id ? omen.kind : null;
    const kind = extreme === "washout" || roll.fumble ? "fumble" : extreme === "sweep" || roll.crit ? "crit" : "roll";
    playDice(kind, useTable.getState().muted);
    const timer = window.setTimeout(() => useTable.getState().dismissRoll(), 3400);
    return () => window.clearTimeout(timer);
  }, [roll]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (event.code === "Space" && !typing) event.preventDefault();
      if (typing) return;
      const table = useTable.getState();
      if (walkRef.current) {
        const move = ["KeyW", "KeyA", "KeyS", "KeyD", "Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
        if (move.includes(event.code)) event.preventDefault();
        if (!event.metaKey && !event.ctrlKey && event.key !== "Escape" && event.key !== "n" && event.key !== "N") return;
      }
      if (event.key === "Escape" && table.aimingBolt) {
        table.cancelBolt();
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        table.deleteSelected();
      } else if (event.key === "n" || event.key === "N") table.nextTurn();
      else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        table.undo();
      } else if (event.key === "v") table.setTool("select");
      else if (event.key === "h") table.setTool("pan");
      else if (event.key === "d") table.setTool("pen");
      else if (event.key === "m") table.setTool("measure");
      else if (event.key === "b") table.setTool("blast");
      else if (event.key === "f" && !table.playerView) table.setTool("reveal");
      else if (event.key === "t" && !table.playerView) table.setTool("paint");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const order = turnOrder(scene);
  const current = order[campaign.turnIndex];
  const currentHidden = playerView && current?.hidden;

  const goScene = (id: string) => {
    flushCamera();
    useTable.getState().setScene(id);
    useTable.getState().setDrawer(null);
  };

  const note = (message: string) => {
    setBanner(message);
    window.setTimeout(() => setBanner(null), 2400);
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-walnut text-parchment">
      <OmenCard />
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-bark px-2 sm:px-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ember text-ink" aria-hidden>
          <Flame className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs tracking-widest text-mist uppercase">Lantern Hall</p>
          <label className="sr-only" htmlFor="scene-pick">
            Scene
          </label>
          <select
            id="scene-pick"
            className="w-full truncate bg-transparent font-display text-base leading-tight text-parchment outline-none"
            value={scene.id}
            onChange={(event) => goScene(event.target.value)}
          >
            {campaign.scenes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className={cx(
            "press h-10 shrink-0 rounded-md px-2.5 text-xs font-medium",
            playerView ? "bg-parchment text-ink" : "border border-line bg-walnut text-parchment",
          )}
          aria-pressed={playerView}
          onClick={() => useTable.getState().setPlayerView(!playerView)}
        >
          {playerView ? system.player : system.facilitator}
        </button>
        <button
          type="button"
          className={cx(iconBtn, "lg:hidden", drawer === "library" && "border-ember text-ember")}
          aria-label="Miniatures and scenes"
          onClick={() => useTable.getState().setDrawer(drawer === "library" ? null : "library")}
        >
          <Users className="size-4" />
        </button>
        <button
          type="button"
          className={cx(iconBtn, "lg:hidden", drawer === "sheet" && "border-ember text-ember")}
          aria-label="Dice and character sheet"
          onClick={() => useTable.getState().setDrawer(drawer === "sheet" ? null : "sheet")}
        >
          <Dices className="size-4" />
        </button>
        <button
          type="button"
          className={cx(iconBtn, "hidden sm:grid", scene.lights !== false && "border-ember text-ember")}
          aria-label={scene.lights === false ? "Turn lights on" : "Turn lights off"}
          aria-pressed={scene.lights !== false}
          title={scene.lights === false ? "Lights are out" : "Lights are on"}
          onClick={() => useTable.getState().toggleLights()}
        >
          <Lightbulb className="size-4" />
        </button>
        <button
          type="button"
          className={cx(iconBtn, "hidden sm:grid")}
          aria-label={muted ? "Unmute dice" : "Mute dice"}
          onClick={() => useTable.getState().setMuted(!muted)}
        >
          {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
        </button>
        <TableLinkStatus />
      </header>
      {campaign.session !== "live" && (
        <p className="shrink-0 border-b border-line bg-plank px-3 py-1.5 text-center text-xs tracking-widest text-parchment uppercase">
          {SESSIONS.find((item) => item.id === campaign.session)?.label ?? "Live"}
        </p>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[16rem_minmax(0,1fr)_20rem]">
        <aside className="hidden min-h-0 border-r border-line bg-bark lg:flex lg:flex-col">
          <Library onScene={goScene} onImport={() => fileRef.current?.click()} onNote={note} />
        </aside>
        <div className="relative min-h-0 min-w-0">
          {walk ? (
            <WalkBoundary onBack={() => setWalk(false)}>
              <SceneWalk />
            </WalkBoundary>
          ) : (
            <MapCanvas />
          )}
          <button
            type="button"
            className={cx(
              "press absolute top-3 right-3 z-20 min-h-11 rounded-md px-3 text-sm",
              walk ? "bg-ember text-ink" : "border border-line bg-bark/95 text-parchment",
            )}
            aria-pressed={walk}
            onClick={() => setWalk((on) => !on)}
          >
            {walk ? "Back to the table" : "Walk the scene"}
          </button>
          {roll && <DiceToast roll={roll} />}
          {banner && (
            <p className="absolute top-3 left-3 z-20 max-w-xs rounded-md border border-line bg-bark px-3 py-2 text-sm text-parchment">
              {banner}
            </p>
          )}
          <p className="pointer-events-none absolute top-3 left-1/2 z-10 hidden -translate-x-1/2 rounded-md bg-bark/90 px-3 py-1 text-xs text-mist md:block">
            {currentHidden ? "Something shifts in the dark." : current ? `Round ${campaign.round} · ${current.name}` : `Round ${campaign.round}`}
          </p>
          {!walk && tool === "blast" && (
            <p className="pointer-events-none absolute top-12 right-3 left-3 z-10 rounded-md bg-bark/90 px-3 py-2 text-xs text-pretty text-mist md:top-12 md:right-auto md:max-w-sm">
              Drag from where it starts. A circle is the radius. A cone ends as wide as it is long. A line is one square wide. A square is the box you drag. The label is in feet.
            </p>
          )}
          {!walk && !playerView && <BoltCard />}
          {drawer && (
            <div className="absolute inset-0 z-30 flex min-h-0 flex-col bg-bark lg:hidden">
              <div className="flex items-center justify-between border-b border-line px-3 py-2">
                <h2 className="font-display text-lg">{drawer === "library" ? "The tray" : "The sheet"}</h2>
                <button type="button" className={iconBtn} aria-label="Close panel" onClick={() => useTable.getState().setDrawer(null)}>
                  <X className="size-4" />
                </button>
              </div>
              {drawer === "library" ? (
                <Library onScene={goScene} onImport={() => fileRef.current?.click()} onNote={note} />
              ) : (
                <Sheet />
              )}
            </div>
          )}
        </div>
        <aside className="hidden min-h-0 border-l border-line bg-bark lg:flex lg:flex-col">
          <Sheet />
        </aside>
      </div>

      <footer className="flex min-h-16 shrink-0 flex-wrap items-center gap-2 border-t border-line bg-bark px-2 py-1.5">
        <div className={cx("flex min-w-0 flex-1 items-center gap-1", tool === "paint" ? "flex-wrap" : "overflow-x-auto")}>
          {TOOLS.map((item) => {
            const locked = playerView && (item.id === "reveal" || item.id === "shroud" || item.id === "paint");
            const Icon = item.icon;
            const on = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={locked}
                aria-pressed={on}
                aria-label={item.label}
                title={item.label}
                className={cx(
                  "press flex h-11 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-sm",
                  on ? "border-ember bg-ember text-ink" : "border-line bg-walnut text-parchment",
                  locked && "opacity-40",
                )}
                onClick={() => useTable.getState().setTool(item.id)}
              >
                <Icon className="size-4" />
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            );
          })}
          {tool === "pen" &&
            PENS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                aria-pressed={pen === item.id}
                className={cx("press size-8 shrink-0 rounded-full border-2", item.className, pen === item.id ? "border-parchment" : "border-transparent")}
                onClick={() => useTable.getState().setPen(item.id)}
              />
            ))}
          {tool === "paint" &&
            TILES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={tile === item.id}
                className={cx(
                  "press min-h-11 shrink-0 rounded-md px-3 text-sm",
                  tile === item.id ? "bg-ember text-ink" : "bg-walnut text-mist",
                )}
                onClick={() => useTable.getState().setTile(item.id)}
              >
                {item.label}
              </button>
            ))}
          {tool === "blast" &&
            BLASTS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={blast === item.id}
                className={cx("press h-8 shrink-0 rounded-md px-2 text-xs", blast === item.id ? "bg-ember text-ink" : "bg-walnut text-mist")}
                onClick={() => useTable.getState().setBlast(item.id)}
              >
                {item.label}
              </button>
            ))}
        </div>
        <button type="button" className={iconBtn} aria-label="Undo" onClick={() => useTable.getState().undo()}>
          <Undo2 className="size-4" />
        </button>
        <button
          type="button"
          className="press h-11 shrink-0 rounded-md bg-ember px-3 text-sm font-medium text-ink"
          onClick={() => {
            const table = useTable.getState();
            if (turnOrder(activeScene(table.campaign)).length === 0) table.rollInitiative();
            else table.nextTurn();
          }}
        >
          {order.length === 0 ? "Roll initiative" : "Next turn"}
        </button>
      </footer>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          try {
            useTable.getState().loadCampaign(JSON.parse(await file.text()));
          } catch {
            note("That file isn't a Lantern Hall table.");
          }
        }}
      />
    </div>
  );
}

function Shelf({ onNote }: { onNote: (message: string) => void }) {
  const library = useTable((state) => state.library);
  const currentId = useTable((state) => state.campaign.id);
  const saved = library.filter((item) => item.id !== currentId);
  if (saved.length === 0) return <p className="text-sm text-mist">This is the only table so far.</p>;
  return (
    <ul className="flex flex-col gap-1">
      {saved.map((item) => (
        <li key={item.id} className="flex gap-1">
          <button
            type="button"
            className="press min-h-11 min-w-0 flex-1 truncate rounded-md bg-walnut px-3 text-left text-sm"
            onClick={() => {
              flushCamera();
              useTable.getState().openTable(item.id);
              onNote(`Opened ${item.name}.`);
            }}
          >
            <span className="block truncate">{item.name}</span>
            <span className="text-xs text-mist">{getSystem(item.systemId).short}</span>
          </button>
          <button type="button" className={iconBtn} aria-label={`Remove ${item.name} from the shelf`} onClick={() => useTable.getState().removeSaved(item.id)}>
            <Trash2 className="size-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Library({
  onScene,
  onImport,
  onNote,
}: {
  onScene: (id: string) => void;
  onImport: () => void;
  onNote: (message: string) => void;
}) {
  const campaign = useTable((state) => state.campaign);
  const scene = useActiveScene();
  const playerView = useTable((state) => state.playerView);
  const aimingBolt = useTable((state) => state.aimingBolt);
  const selectedId = useTable((state) => state.selectedId);
  const system = getSystem(campaign.systemId);
  const [name, setName] = useState("New scene");
  const [theme, setTheme] = useState<Theme>("dungeon");
  const [motion, setMotion] = useState<MapMotion>("moving");
  const [confirm, setConfirm] = useState(false);
  const [guideId, setGuideId] = useState<string | null>(null);
  const [guideQuery, setGuideQuery] = useState("");
  const tokens = scene.tokens.filter((token) => !playerView || !token.hidden);
  const guides = searchGuides(system, guideQuery);
  const guide = guides.find((item) => item.id === guideId) ?? null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3">
      <div>
        <p className="text-xs tracking-widest text-mist uppercase">Campaign</p>
        <input
          value={campaign.name}
          aria-label="Campaign name"
          onChange={(event) => useTable.getState().renameCampaign(event.target.value)}
          className="mt-1 w-full bg-transparent font-display text-2xl leading-tight text-parchment outline-none focus-visible:ring-2 focus-visible:ring-ember"
        />
        <p className="mt-1 text-sm text-pretty text-mist">
          Switch systems, keep a shelf of tables, and check the odds before you call for the roll.
        </p>
      </div>

      <RoomDock onNote={onNote} />
      <WorldEvents />

      {!playerView && (
        <section>
          <h2 className="mb-2 font-display text-lg">Session</h2>
          <div className="flex flex-wrap gap-1">
            {SESSIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={campaign.session === item.id}
                className={cx("press h-9 rounded-md px-2 text-xs", campaign.session === item.id ? "bg-ember text-ink" : "bg-walnut text-mist")}
                onClick={() => useTable.getState().setSession(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="press mt-2 h-10 w-full rounded-md border border-line bg-plank text-sm"
            onClick={() => {
              useTable.getState().generateDungeon();
              onNote("Dungeon carved. Undo restores the old floor.");
            }}
          >
            Carve a dungeon
          </button>
          <p className="mt-1 text-xs text-pretty text-mist">Rooms, halls, a door, a chest, a pit, and stairs. Fog comes on.</p>
          <StoryTwist />
        </section>
      )}

      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="font-display text-lg">Your tables</h2>
          <button
            type="button"
            className="press h-9 rounded-md border border-line px-2 text-xs text-mist"
            onClick={() => {
              flushCamera();
              useTable.getState().newTable();
              onNote("New table ready. The last one is on the shelf.");
            }}
          >
            New table
          </button>
        </div>
        <Shelf onNote={onNote} />
      </section>

      {playerView && scene.handout.trim() && (
        <section>
          <h2 className="mb-2 font-display text-lg">Read aloud</h2>
          <p className="text-sm text-pretty text-parchment">{scene.handout}</p>
        </section>
      )}

      <section>
        <h2 className="mb-2 font-display text-lg">System</h2>
        <div className="flex flex-col gap-1">
          {SYSTEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={campaign.systemId === item.id}
              className={cx(
                "press min-h-11 rounded-md px-3 text-left text-sm",
                campaign.systemId === item.id ? "bg-ember text-ink" : "bg-walnut text-parchment",
              )}
              onClick={() => useTable.getState().setSystem(item.id)}
            >
              <span className="block">{item.name}</span>
              <span className={cx("text-xs", campaign.systemId === item.id ? "text-ink/80" : "text-mist")}>{item.short}</span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-display text-lg">Guides</h2>
        <input
          value={guideQuery}
          aria-label="Search the guides"
          placeholder="Search the guides"
          onChange={(event) => setGuideQuery(event.target.value)}
          className="mb-2 h-10 w-full rounded-md border border-line bg-walnut px-3 text-sm outline-none placeholder:text-mist focus-visible:ring-2 focus-visible:ring-ember"
        />
        <ul className="flex flex-col gap-1">
          {guides.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={cx("press min-h-11 w-full rounded-md px-3 text-left text-sm", guideId === item.id ? "bg-parchment text-ink" : "bg-walnut")}
                onClick={() => setGuideId(guideId === item.id ? null : item.id)}
              >
                {item.title}
              </button>
            </li>
          ))}
        </ul>
        {guides.length === 0 && <p className="mt-2 text-sm text-mist">Nothing in these notes matches.</p>}
        {guide && <p className="mt-2 text-sm text-pretty text-mist">{guide.body}</p>}
      </section>

      <section>
        <h2 className="mb-2 font-display text-lg">Scenes</h2>
        <ul className="flex flex-col gap-1">
          {campaign.scenes.map((item) => (
            <li key={item.id} className="flex gap-1">
              <button
                type="button"
                className={cx(
                  "press min-h-11 min-w-0 flex-1 truncate rounded-md px-3 text-left text-sm",
                  item.id === scene.id ? "bg-ember text-ink" : "bg-walnut text-parchment",
                )}
                onClick={() => onScene(item.id)}
              >
                {item.name}
              </button>
              {campaign.scenes.length > 1 && (
                <button type="button" className={iconBtn} aria-label={`Remove ${item.name}`} onClick={() => useTable.getState().removeScene(item.id)}>
                  <Trash2 className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
        <form
          className="mt-2 flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            flushCamera();
            useTable.getState().addScene(name, theme, motion);
            setName("New scene");
          }}
        >
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-label="New scene name"
            className="h-10 rounded-md border border-line bg-walnut px-3 text-sm text-parchment outline-none focus-visible:ring-2 focus-visible:ring-ember"
          />
          <div className="flex flex-wrap gap-1">
            {THEMES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={theme === item.id}
                className={cx("press min-h-11 rounded-md px-3 text-sm", theme === item.id ? "bg-parchment text-ink" : "bg-plank text-mist")}
                onClick={() => setTheme(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            <button
              type="button"
              aria-pressed={motion === "moving"}
              className={cx("press min-h-11 flex-1 rounded-md text-sm", motion === "moving" ? "bg-ember text-ink" : "bg-walnut text-mist")}
              onClick={() => setMotion("moving")}
            >
              Moving
            </button>
            <button
              type="button"
              aria-pressed={motion === "still"}
              className={cx("press min-h-11 flex-1 rounded-md text-sm", motion === "still" ? "bg-ember text-ink" : "bg-walnut text-mist")}
              onClick={() => setMotion("still")}
            >
              Still
            </button>
          </div>
          <button type="submit" className="press h-10 rounded-md border border-line bg-plank text-sm text-parchment">
            Add scene
          </button>
        </form>
        {!playerView && (
          <div className="mt-4">
            <h3 className="mb-1 font-display text-base">Map shelf</h3>
            <p className="mb-2 text-xs text-pretty text-mist">Ready floors. Moving ones flow and flicker. Still ones stay quiet until you switch them.</p>
            <ul className="flex flex-col gap-1">
              {MAP_PRESETS.map((preset) => (
                <li key={preset.id}>
                  <button
                    type="button"
                    className="press flex min-h-11 w-full items-center justify-between gap-2 rounded-md bg-walnut px-3 text-left text-sm text-parchment"
                    onClick={() => {
                      flushCamera();
                      useTable.getState().addMap(preset.id);
                    }}
                  >
                    <span className="min-w-0 truncate">{preset.name}</span>
                    <span className="shrink-0 text-xs tracking-widest text-mist uppercase">{preset.motion}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="font-display text-lg">On the map</h2>
          <div className="flex gap-1">
            <button
              type="button"
              className={cx(iconBtn, "size-9", scene.showGrid && "border-ember")}
              aria-label="Toggle grid"
              aria-pressed={scene.showGrid}
              onClick={() => useTable.getState().toggleGrid()}
            >
              <Grid3x3 className="size-4" />
            </button>
            {!playerView && (
              <button
                type="button"
                className={cx(iconBtn, "size-9", scene.fog && "border-ember")}
                aria-label="Toggle fog"
                aria-pressed={scene.fog}
                onClick={() => useTable.getState().toggleFog()}
              >
                <Eye className="size-4" />
              </button>
            )}
          </div>
        </div>
        {!playerView && (
          <div className="mb-2 flex gap-1">
            <button
              type="button"
              aria-pressed={(scene.motion ?? "moving") === "moving"}
              className={cx("press min-h-11 flex-1 rounded-md text-sm", (scene.motion ?? "moving") === "moving" ? "bg-ember text-ink" : "border border-line text-parchment")}
              onClick={() => useTable.getState().setMotion("moving")}
            >
              Moving
            </button>
            <button
              type="button"
              aria-pressed={scene.motion === "still"}
              className={cx("press min-h-11 flex-1 rounded-md text-sm", scene.motion === "still" ? "bg-ember text-ink" : "border border-line text-parchment")}
              onClick={() => useTable.getState().setMotion("still")}
            >
              Still
            </button>
          </div>
        )}
        {!playerView && outdoorTheme(scene.theme) && (
          <SkyControls sceneSky={scene.sky} aiming={aimingBolt} />
        )}
        {!playerView && (
          <div className="mb-2">
            <p className="mb-1 text-xs tracking-widest text-mist uppercase">Sight</p>
            <div className="flex flex-wrap gap-1">
              {SIGHT.map((radius) => (
                <button
                  key={radius}
                  type="button"
                  aria-pressed={(scene.vision ?? 0) === radius}
                  className={cx("press h-8 rounded-md px-2 text-xs", (scene.vision ?? 0) === radius ? "bg-ember text-ink" : "bg-walnut text-mist")}
                  onClick={() => useTable.getState().setVision(radius)}
                >
                  {radius === 0 ? "Off" : `${radius * 5} ft`}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-mist">Heroes see this far. Walls, closed doors, secret doors, pits, and empty squares block it. Tap a door to open or bar it.</p>
            <button
              type="button"
              aria-pressed={scene.lights !== false}
              className={cx("press mt-2 h-10 w-full rounded-md text-sm", scene.lights !== false ? "bg-ember text-ink" : "border border-line text-mist")}
              onClick={() => useTable.getState().toggleLights()}
            >
              {scene.lights === false ? "Lights are out" : "Lights are on"}
            </button>
          </div>
        )}
        <ul className="flex flex-col gap-1">
          {tokens.map((token) => (
            <li key={token.id}>
              <button
                type="button"
                className={cx(
                  "press flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm",
                  token.id === selectedId ? "bg-ember text-ink" : "bg-walnut text-parchment",
                )}
                onClick={() => useTable.getState().select(token.id)}
              >
                <span className={cx("size-3 shrink-0 rounded-full", SWATCH_CLASS[token.color])} />
                <span className="min-w-0 flex-1 truncate">{token.name}</span>
                {token.hidden && !playerView && <EyeOff className="size-3.5 shrink-0" aria-label="Concealed" />}
                {token.maxHp > 0 && (!playerView || token.kind !== "foe") && <span className="tabular-nums text-xs">{token.hp}</span>}
              </button>
            </li>
          ))}
          {tokens.length === 0 && <li className="text-sm text-mist">The map is clear.</li>}
        </ul>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="font-display text-lg">Add to the table</h2>
          {!playerView && (
            <button type="button" className="press h-9 rounded-md border border-line px-2 text-xs text-mist" onClick={() => useTable.getState().arrive()}>
              Someone arrives
            </button>
          )}
        </div>
        <ul className="grid grid-cols-2 gap-1">
          {BESTIARY.map((preset) => (
            <li key={`${preset.kind}-${preset.name}`}>
              <button
                type="button"
                className="press flex min-h-11 w-full items-center gap-2 rounded-md bg-walnut px-2 text-left text-sm"
                onClick={() => useTable.getState().addPreset(preset)}
              >
                <span className={cx("size-3 shrink-0 rounded-full", SWATCH_CLASS[preset.color])} />
                <span className="truncate">{preset.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {!playerView && (
        <section>
          <h2 className="mb-2 font-display text-lg">Keeper notes</h2>
          <textarea
            value={scene.notes}
            onChange={(event) => useTable.getState().setNotes(event.target.value)}
            rows={4}
            aria-label="Keeper notes"
            className="w-full resize-none rounded-md border border-line bg-walnut px-3 py-2 text-sm text-parchment outline-none focus-visible:ring-2 focus-visible:ring-ember"
          />
          <h3 className="mt-3 mb-2 font-display text-base">For the players</h3>
          <textarea
            value={scene.handout}
            onChange={(event) => useTable.getState().setHandout(event.target.value)}
            rows={3}
            aria-label="Handout the players can read"
            placeholder="What the table is allowed to know"
            className="w-full resize-none rounded-md border border-line bg-walnut px-3 py-2 text-sm text-parchment outline-none placeholder:text-mist focus-visible:ring-2 focus-visible:ring-ember"
          />
          <button type="button" className="press mt-2 h-10 w-full rounded-md border border-line text-sm text-mist" onClick={() => useTable.getState().clearStrokes()}>
            Clear drawings
          </button>
          {(scene.blasts ?? []).length > 0 && (
            <button type="button" className="press mt-2 h-10 w-full rounded-md border border-line text-sm text-mist" onClick={() => useTable.getState().clearBlasts()}>
              Clear templates
            </button>
          )}
        </section>
      )}

      <section className="flex flex-col gap-1 border-t border-line pt-3">
        <RowButton
          icon={<Download className="size-4" />}
          label="Save table file"
          onClick={() => {
            const blob = new Blob([JSON.stringify(useTable.getState().campaign)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "lantern-hall.json";
            link.click();
            URL.revokeObjectURL(url);
          }}
        />
        <RowButton icon={<Upload className="size-4" />} label="Open table file" onClick={onImport} />
        <RowButton
          icon={<RotateCcw className="size-4" />}
          label={confirm ? "Confirm reset" : "Reset the demo"}
          onClick={() => {
            if (!confirm) {
              setConfirm(true);
              return;
            }
            useTable.getState().resetDemo();
            setConfirm(false);
            onNote("Demo table restored.");
          }}
        />
      </section>
    </div>
  );
}

function RowButton({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" className="press flex h-11 items-center gap-2 rounded-md px-2 text-left text-sm text-parchment hover:bg-plank" onClick={onClick}>
      {icon}
      {label}
    </button>
  );
}

function Sheet() {
  const scene = useActiveScene();
  const campaign = useTable((state) => state.campaign);
  const selectedId = useTable((state) => state.selectedId);
  const playerView = useTable((state) => state.playerView);
  const fullOrder = turnOrder(scene);
  const order = fullOrder.filter((token) => !playerView || !token.hidden);
  const token = scene.tokens.find((item) => item.id === selectedId) ?? null;
  const concealed = !!(playerView && token?.hidden);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <DiceTray />
      <Company />
      <section className="border-b border-line p-3">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-display text-lg">Initiative</h2>
            {!playerView && (
              <div className="flex gap-1">
                <button type="button" className="press h-9 rounded-md border border-line px-2 text-xs text-mist" onClick={() => useTable.getState().rollInitiative()}>
                  Roll all
                </button>
                {fullOrder.length > 0 && (
                  <button type="button" className="press h-9 rounded-md border border-line px-2 text-xs text-mist" onClick={() => useTable.getState().endEncounter()}>
                    End
                  </button>
                )}
              </div>
            )}
          </div>
          <ol className="flex flex-col gap-1">
            {order.map((item) => {
              const active = fullOrder[campaign.turnIndex]?.id === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={cx(
                      "press flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm",
                      active ? "bg-ember text-ink" : "bg-walnut text-parchment",
                    )}
                    onClick={() => useTable.getState().select(item.id)}
                  >
                    <span className="w-8 tabular-nums">{item.init}</span>
                    <span className="min-w-0 flex-1 truncate">{item.name}</span>
                  </button>
                </li>
              );
            })}
            {order.length === 0 && <li className="text-sm text-mist">No one has rolled yet.</li>}
          </ol>
        </section>
        <section className="border-b border-line p-3">
          {!token && <p className="text-sm text-mist">Select a miniature to open its sheet.</p>}
          {token && concealed && <p className="text-sm text-mist">Concealed from the players.</p>}
          {token && !concealed && <TokenSheet token={token} playerView={playerView} />}
        </section>
        <Log />
    </div>
  );
}

function TokenSheet({ token, playerView }: { token: Token; playerView: boolean }) {
  const systemId = useTable((state) => state.campaign.systemId);
  const system = getSystem(systemId);
  const hideNumbers = playerView && token.kind === "foe";
  const object = token.kind === "object";
  const scenic = token.kind === "marker" || token.kind === "vehicle";
  const lightsOn = useTable((state) => activeScene(state.campaign).lights !== false);
  const destroyed = object && (token.conditions.includes("Destroyed") || (token.maxHp > 0 && token.hp <= 0));
  const status = destroyed ? "Destroyed" : token.conditions.includes("Dead") || token.hp <= -3 ? "Dead" : token.hp <= 0 ? "Stunned" : token.hp <= token.maxHp / 2 ? "Bloodied" : "Steady";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-2">
        <span className={cx("mt-2 size-3 shrink-0 rounded-full", SWATCH_CLASS[token.color])} />
        <div className="min-w-0 flex-1">
          <input
            value={token.name}
            aria-label="Name"
            readOnly={hideNumbers}
            onChange={(event) => useTable.getState().updateToken(token.id, { name: event.target.value })}
            className="w-full bg-transparent font-display text-xl text-parchment outline-none"
          />
          <p className="text-xs tracking-widest text-mist uppercase">
            {object ? "Object" : token.kind === "foe" ? "Monster sheet" : "Character sheet"}
            {token.hidden ? " · concealed" : ""}
            {(token.rotation ?? 0) !== 0 ? ` · ${token.rotation}°` : ""}
          </p>
          {!hideNumbers && !object && (
            <div className="mt-1 flex gap-2">
              <input
                value={token.role ?? ""}
                aria-label={token.kind === "foe" ? "Nature" : "Role"}
                placeholder={token.kind === "foe" ? "Beast, bruiser, archer" : "Rogue, wizard, paladin"}
                onChange={(event) => useTable.getState().updateToken(token.id, { role: event.target.value.slice(0, 40) })}
                className="min-w-0 flex-1 bg-transparent text-sm text-parchment outline-none placeholder:text-mist"
              />
              <select
                aria-label="Race"
                value={token.race ?? ""}
                onChange={(event) => useTable.getState().updateToken(token.id, { race: (event.target.value || undefined) as Token["race"] })}
                className="bg-transparent text-sm text-mist outline-none"
              >
                <option value="">Race</option>
                <option value="human">Human</option>
                <option value="elf">Elf</option>
                <option value="dwarf">Dwarf</option>
                <option value="orc">Orc</option>
                <option value="beast">Beast</option>
                <option value="horror">Horror</option>
              </select>
              <select
                aria-label="Gender"
                value={token.gender ?? ""}
                onChange={(event) => useTable.getState().updateToken(token.id, { gender: event.target.value === "female" || event.target.value === "male" ? event.target.value : undefined })}
                className="bg-transparent text-sm text-mist outline-none"
              >
                <option value="">Gender</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
              </select>
            </div>
          )}
          {hideNumbers && token.role && <p className="text-sm text-mist">{token.role}</p>}
        </div>
        {!playerView && (
          <button type="button" className={iconBtn} aria-label="Remove miniature" onClick={() => useTable.getState().deleteSelected()}>
            <Trash2 className="size-4" />
          </button>
        )}
      </div>
      <IconPicker token={token} playerView={playerView} />

      {token.maxHp > 0 &&
        (hideNumbers ? (
          <div>
            <div className="mb-1 flex justify-between text-xs tracking-widest text-mist uppercase">
              <span>Condition</span>
              <span>{status}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-walnut">
              <div
                className={cx("h-full rounded-full", token.hp <= token.maxHp / 2 ? "bg-blood" : "bg-moss")}
                style={{ width: `${Math.round((token.hp / token.maxHp) * 100)}%` }}
              />
            </div>
          </div>
        ) : (
          <div>
            <div className="mb-1 flex justify-between text-xs tracking-widest text-mist uppercase">
              <span>Hit points</span>
              <span>{status}</span>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className={iconBtn} aria-label="Lose a hit point" onClick={() => useTable.getState().adjustHp(token.id, -1)}>
                −
              </button>
              <p className="min-w-0 flex-1 text-center font-display text-3xl tabular-nums leading-none">
                {token.hp}
                <span className="text-base text-mist">/{token.maxHp}</span>
              </p>
              <button type="button" className={iconBtn} aria-label="Heal a hit point" onClick={() => useTable.getState().adjustHp(token.id, 1)}>
                +
              </button>
            </div>
            {object && <p className="mt-2 text-sm text-pretty text-mist">At 0 hit points this is destroyed.</p>}
            {!object && token.hp <= 0 && (
              <p className="mt-2 text-sm text-pretty text-mist">
                Stunned, and skipped. Each new round there is an even chance they slip by 1. At −3 they die.
              </p>
            )}
          </div>
        ))}

      {systemId === "coc7e" && !scenic && !object && !hideNumbers && (
        <div>
          <div className="mb-1 text-xs tracking-widest text-mist uppercase">Sanity</div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={iconBtn}
              aria-label="Lose sanity"
              onClick={() => useTable.getState().updateToken(token.id, { san: Math.max(0, (token.san ?? token.sanMax ?? 50) - 1), sanMax: token.sanMax ?? 50 })}
            >
              −
            </button>
            <p className="min-w-0 flex-1 text-center font-display text-2xl tabular-nums">
              {token.san ?? token.sanMax ?? 50}
              <span className="text-base text-mist">/{token.sanMax ?? 50}</span>
            </p>
            <button
              type="button"
              className={iconBtn}
              aria-label="Regain sanity"
              onClick={() =>
                useTable.getState().updateToken(token.id, {
                  sanMax: token.sanMax ?? 50,
                  san: Math.min(token.sanMax ?? 50, (token.san ?? token.sanMax ?? 50) + 1),
                })
              }
            >
              +
            </button>
          </div>
        </div>
      )}

      {!scenic && !object && !hideNumbers && (systemId === "dnd5e" || systemId === "coc7e") && (
        <Pool
          label={systemId === "coc7e" ? "Magic" : "Focus"}
          value={token.mp ?? 0}
          max={token.mpMax ?? (systemId === "coc7e" ? 12 : 4)}
          onChange={(value, max) => useTable.getState().updateToken(token.id, { mp: value, mpMax: max })}
        />
      )}
      {!scenic && !object && !hideNumbers && systemId === "generic" && (
        <Pool
          label="Stress"
          value={token.stress ?? 0}
          max={token.stressMax ?? 6}
          onChange={(value, max) => useTable.getState().updateToken(token.id, { stress: value, stressMax: max })}
        />
      )}

      {!scenic && !object && !hideNumbers && (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label="AC" value={String(token.ac)} />
            <Stat label="Init" value={token.init === null ? "—" : String(token.init)} />
            <Stat label="Atk" value={token.atk >= 0 ? `+${token.atk}` : String(token.atk)} />
          </div>
          <div className="grid grid-cols-3 gap-1">
            <button type="button" className="press flex h-11 items-center justify-center gap-1 rounded-md bg-walnut text-xs" onClick={() => useTable.getState().rollToken(token.id, "attack")}>
              <Swords className="size-3.5" /> Attack
            </button>
            <button type="button" className="press flex h-11 items-center justify-center gap-1 rounded-md bg-walnut text-xs" onClick={() => useTable.getState().rollToken(token.id, "damage")}>
              <Flame className="size-3.5" /> {token.dmg}
            </button>
            <button type="button" className="press flex h-11 items-center justify-center gap-1 rounded-md bg-walnut text-xs" onClick={() => useTable.getState().rollToken(token.id, "init")}>
              <Shield className="size-3.5" /> Init
            </button>
          </div>
          {!hideNumbers && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs tracking-widest text-mist uppercase">Speed</span>
              <div className="flex items-center gap-1">
                <button type="button" className={iconBtn} aria-label="Slower" onClick={() => useTable.getState().updateToken(token.id, { speed: Math.max(0, (token.speed ?? 30) - 5) })}>
                  −
                </button>
                <span className="w-16 text-center text-sm tabular-nums">{token.speed ?? 30} ft</span>
                <button type="button" className={iconBtn} aria-label="Faster" onClick={() => useTable.getState().updateToken(token.id, { speed: Math.min(120, (token.speed ?? 30) + 5) })}>
                  +
                </button>
              </div>
            </div>
          )}
          {systemId === "dnd5e" && !hideNumbers && <AbilityGrid token={token} />}
          <CharacterActions token={token} playerView={playerView} />
          <Belongings token={token} playerView={playerView} />
        </>
      )}

      {object && !hideNumbers && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2 text-center">
            <Stat label="AC" value={String(token.ac)} />
            <Stat label="Hit points" value={`${token.hp}/${token.maxHp}`} />
          </div>
          {!playerView && (
            <div className="flex gap-1">
              <button
                type="button"
                aria-pressed={!!token.portable}
                className={cx("press h-10 flex-1 rounded-md border text-sm", token.portable ? "border-ember text-parchment" : "border-line text-mist")}
                onClick={() => useTable.getState().updateToken(token.id, { portable: !token.portable })}
              >
                Can be carried
              </button>
              <button
                type="button"
                aria-pressed={!!token.storage}
                className={cx("press h-10 flex-1 rounded-md border text-sm", token.storage ? "border-ember text-parchment" : "border-line text-mist")}
                onClick={() => useTable.getState().updateToken(token.id, { storage: !token.storage })}
              >
                Holds items
              </button>
            </div>
          )}
          {!playerView && (
            <div className="flex gap-1">
              {(["knife", "cask", "chest", "lantern"] as const).map((icon) => (
                <button
                  key={icon}
                  type="button"
                  aria-label={icon}
                  aria-pressed={token.objectIcon === icon}
                  className={cx("press size-11 overflow-hidden rounded-full border", token.objectIcon === icon ? "border-ember" : "border-line")}
                  onClick={() => useTable.getState().updateToken(token.id, { objectIcon: icon })}
                >
                  <img src={`/icons/objects/${icon}.png`} alt="" className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
          <Belongings token={token} playerView={playerView} />
        </div>
      )}

      {!playerView && !scenic && (
        <div className="flex flex-wrap gap-1">
          {system.conditions.map((condition) => {
            const on = token.conditions.includes(condition);
            return (
              <button
                key={condition}
                type="button"
                aria-pressed={on}
                className={cx("press h-8 rounded-full px-2.5 text-xs", on ? "bg-ember text-ink" : "bg-walnut text-mist")}
                onClick={() => useTable.getState().toggleCondition(token.id, condition)}
              >
                {condition}
              </button>
            );
          })}
        </div>
      )}
      {playerView && token.conditions.length > 0 && <p className="text-sm text-mist">{token.conditions.join(" · ")}</p>}

      {!playerView && (
        <>
          <label className="block text-xs tracking-widest text-mist uppercase">
            Note
            <textarea
              value={token.note}
              rows={3}
              onChange={(event) => useTable.getState().updateToken(token.id, { note: event.target.value })}
              className="mt-1 w-full resize-none rounded-md border border-line bg-walnut px-3 py-2 text-sm tracking-normal text-parchment normal-case outline-none focus-visible:ring-2 focus-visible:ring-ember"
            />
          </label>
          <div className="grid grid-cols-2 gap-1">
            <button type="button" className="press h-10 rounded-md border border-line text-sm" onClick={() => useTable.getState().updateToken(token.id, { hidden: !token.hidden })}>
              {token.hidden ? "Reveal" : "Conceal"}
            </button>
            <button
              type="button"
              className="press h-10 rounded-md border border-line text-sm"
              onClick={() => useTable.getState().updateToken(token.id, { rotation: ((token.rotation ?? 0) + 45) % 360 })}
            >
              Turn to face ({token.rotation ?? 0}°)
            </button>
          </div>
        </>
      )}
      {playerView && token.note && token.kind !== "foe" && <p className="text-sm text-pretty text-mist">{token.note}</p>}
      {!hideNumbers && !scenic && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-pressed={!!token.light}
            className={cx("press h-10 flex-1 rounded-md text-sm", token.light ? "bg-ember text-ink" : "border border-line text-parchment")}
            onClick={() => useTable.getState().updateToken(token.id, { light: token.light ? 0 : 6 })}
          >
            {token.light ? `Light ${token.light * 5} ft` : "Light off"}
          </button>
          <button
            type="button"
            className={iconBtn}
            aria-label="Dim light"
            disabled={!token.light}
            onClick={() => useTable.getState().updateToken(token.id, { light: Math.max(2, (token.light ?? 6) - 2) })}
          >
            −
          </button>
          <button
            type="button"
            className={iconBtn}
            aria-label="Brighten light"
            disabled={!token.light}
            onClick={() => useTable.getState().updateToken(token.id, { light: Math.min(12, (token.light ?? 4) + 2) })}
          >
            +
          </button>
        </div>
      )}
      {!lightsOn && <p className="text-xs text-mist">The room lights are out. Personal lights return when the table turns them back on.</p>}
    </div>
  );
}

function StoryTwist() {
  const ask = useServerFn(narrateTwist);
  const [tone, setTone] = useState<(typeof TONES)[number]["id"]>("grim");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="mt-3 flex flex-col gap-2">
      <p className="text-xs tracking-widest text-mist uppercase">A twist</p>
      <div className="flex flex-wrap gap-1">
        {TONES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={tone === item.id}
            className={cx("press h-8 rounded-md px-2 text-xs", tone === item.id ? "bg-parchment text-ink" : "bg-walnut text-mist")}
            onClick={() => setTone(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={busy}
        className="press h-10 rounded-md border border-line text-sm disabled:opacity-60"
        onClick={() => {
          const table = useTable.getState();
          const scene = activeScene(table.campaign);
          setBusy(true);
          setErr(null);
          void ask({
            data: {
              system: getSystem(table.campaign.systemId).name,
              tone,
              place: scene.name,
              notes: scene.notes,
              log: table.campaign.log
                .slice(-4)
                .map((entry) => entry.text)
                .join(" "),
            },
          })
            .then((result) => {
              if (result.ok) useTable.getState().chronicle(result.text);
              else setErr(result.error);
            })
            .catch(() => setErr("The story did not come through."))
            .finally(() => setBusy(false));
        }}
      >
        {busy ? "Listening…" : "Ask for a twist"}
      </button>
      {err && <p className="text-xs text-pretty text-mist">{err}</p>}
    </div>
  );
}

function OmenCard() {
  const omen = useTable((state) => state.omen);
  const playerView = useTable((state) => state.playerView);
  const [text, setText] = useState("");
  useEffect(() => {
    setText("");
  }, [omen?.id]);
  if (!omen || playerView || typeof document === "undefined") return null;
  const washout = omen.kind === "washout";
  return createPortal(
    <form
      className="fixed bottom-4 left-1/2 z-40 w-[min(24rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-lg border border-line bg-bark p-3 text-parchment shadow-lg"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) return;
        useTable.getState().answerOmen(text);
      }}
    >
      <p className="font-display text-lg">{washout ? "Washout" : "Clean sweep"}</p>
      <p className="text-sm text-pretty text-mist">
        {omen.who} · {omen.formula} · {omen.faces}
      </p>
      <label className="mt-2 block text-xs tracking-widest text-mist uppercase" htmlFor="omen-effect">
        {washout ? "Negative effect" : "Positive effect"}
      </label>
      <textarea
        id="omen-effect"
        value={text}
        maxLength={240}
        rows={2}
        onChange={(event) => setText(event.target.value.slice(0, 240))}
        className="mt-1 w-full rounded-md border border-line bg-walnut p-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ember"
      />
      <div className="mt-2 flex gap-2">
        <button type="submit" disabled={!text.trim()} className="press h-11 flex-1 rounded-md bg-ember text-sm font-medium text-ink disabled:opacity-40">
          Write it in
        </button>
        <button type="button" className="press h-11 rounded-md border border-line px-3 text-sm text-mist" onClick={() => useTable.getState().answerOmen(null)}>
          Skip
        </button>
      </div>
    </form>,
    document.body,
  );
}

function kindName(kind: Token["kind"]): string {
  if (kind === "pc") return "Hero";
  if (kind === "foe") return "Foe";
  if (kind === "ally") return "Ally";
  if (kind === "vehicle") return "Vehicle";
  if (kind === "marker") return "Marker";
  return "Prop";
}

function Pool({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (value: number, max: number) => void }) {
  return (
    <div>
      <div className="mb-1 text-xs tracking-widest text-mist uppercase">{label}</div>
      <div className="flex items-center gap-2">
        <button type="button" className={iconBtn} aria-label={`Spend ${label}`} onClick={() => onChange(Math.max(0, value - 1), max)}>
          −
        </button>
        <p className="min-w-0 flex-1 text-center font-display text-2xl tabular-nums">
          {value}
          <span className="text-base text-mist">/{max}</span>
        </p>
        <button type="button" className={iconBtn} aria-label={`Restore ${label}`} onClick={() => onChange(Math.min(max, value + 1), max)}>
          +
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-walnut px-2 py-2">
      <p className="text-xs tracking-widest text-mist uppercase">{label}</p>
      <p className="font-display text-xl tabular-nums">{value}</p>
    </div>
  );
}

function DiceTray() {
  const count = useTable((state) => state.diceCount);
  const mod = useTable((state) => state.diceMod);
  const mode = useTable((state) => state.diceMode);
  const muted = useTable((state) => state.muted);
  const systemId = useTable((state) => state.campaign.systemId);
  const presets = getSystem(systemId).presets;
  const [expr, setExpr] = useState("2d6+1");
  const [other, setOther] = useState("");
  const [bad, setBad] = useState(false);
  const [target, setTarget] = useState("7");
  const [odds, setOdds] = useState<OddsReport | null>(null);
  const [versus, setVersus] = useState<ReturnType<typeof compareDice>>(null);

  const goal = () => {
    if (target.trim() === "") return undefined;
    const dc = Number(target);
    return Number.isFinite(dc) ? dc : undefined;
  };

  const checkOdds = () => {
    const dc = goal();
    const report = analyzeDice(expr, dc);
    setOdds(report);
    setBad(!report);
    setVersus(other.trim() ? compareDice(expr, other, dc) : null);
  };

  return (
    <section className="border-b border-line p-3">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-display text-lg">Dice</h2>
        <button type="button" className="text-xs text-mist" onClick={() => useTable.getState().setMuted(!muted)}>
          {muted ? "Sound off" : "Sound on"}
        </button>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-1">
        <Stepper
          label="Count"
          value={count}
          onDown={() => useTable.getState().setDice({ count: Math.max(1, count - 1) })}
          onUp={() => useTable.getState().setDice({ count: Math.min(12, count + 1) })}
        />
        <Stepper
          label="Mod"
          value={mod > 0 ? `+${mod}` : String(mod)}
          onDown={() => useTable.getState().setDice({ mod: Math.max(-20, mod - 1) })}
          onUp={() => useTable.getState().setDice({ mod: Math.min(20, mod + 1) })}
        />
        {(["normal", "adv", "dis"] as const).map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={mode === item}
            className={cx("press h-9 rounded-md px-2 text-xs", mode === item ? "bg-ember text-ink" : "bg-walnut text-mist")}
            onClick={() => useTable.getState().setDice({ mode: item })}
          >
            {item === "normal" ? "Flat" : item === "adv" ? "Adv" : "Dis"}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-1">
        {DICE.map((sides) => (
          <button key={sides} type="button" className="press h-11 rounded-md bg-walnut font-display text-lg" onClick={() => useTable.getState().rollDie(sides)}>
            d{sides === 100 ? "%" : sides}
          </button>
        ))}
        <button type="button" className="press h-11 rounded-md bg-plank text-xs" onClick={() => useTable.getState().rollAbility()}>
          4d6
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="press h-8 rounded-md border border-line px-2 text-xs text-mist"
            onClick={() => useTable.getState().rollCustom(preset.expression)}
          >
            {preset.label}
          </button>
        ))}
      </div>
      <form
        className="mt-2 flex gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          const ok = useTable.getState().rollCustom(expr);
          setBad(!ok);
        }}
      >
        <input
          value={expr}
          aria-label="Dice formula"
          onChange={(event) => {
            setExpr(event.target.value);
            setBad(false);
            setOdds(null);
            setVersus(null);
          }}
          className={cx(
            "h-10 min-w-0 flex-1 rounded-md border bg-walnut px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ember",
            bad ? "border-blood" : "border-line",
          )}
        />
        <button type="submit" className="press h-10 rounded-md bg-ember px-3 text-sm font-medium text-ink">
          Roll
        </button>
      </form>
      <div className="mt-2 flex gap-1">
        <input
          value={other}
          aria-label="Compare with another formula"
          placeholder="Compare"
          onChange={(event) => {
            setOther(event.target.value);
            setVersus(null);
          }}
          className="h-10 min-w-0 flex-1 rounded-md border border-line bg-walnut px-3 text-sm outline-none placeholder:text-mist focus-visible:ring-2 focus-visible:ring-ember"
        />
        <input
          value={target}
          aria-label="Difficulty or skill"
          inputMode="numeric"
          onChange={(event) => {
            setTarget(event.target.value.replace(/[^\d-]/g, "").slice(0, 4));
            setOdds(null);
            setVersus(null);
          }}
          className="h-10 w-16 rounded-md border border-line bg-walnut px-2 text-center text-sm outline-none focus-visible:ring-2 focus-visible:ring-ember"
        />
        <button type="button" className="press h-10 rounded-md border border-line px-3 text-sm text-parchment" onClick={checkOdds}>
          Odds
        </button>
      </div>
      {bad && <p className="mt-1 text-xs text-blood">Try 2d20kh1, 4d6dl1, 2d6!1, or 1d6!.</p>}
      {odds && (
        <p className="mt-1 text-xs text-pretty text-mist">
          {odds.exact ? "Exact" : `About ${odds.samples?.toLocaleString()} rolls`}. Average {odds.mean.toFixed(1)}, from {odds.min} to {odds.max}.
          {odds.band != null && ` Margin ±${odds.band.toFixed(2)}.`}
          {odds.meet != null && ` Meet or beat: ${pct(odds.meet)}.`}
          {odds.under != null && ` Equal or under: ${pct(odds.under)}.`}
        </p>
      )}
      <details className="mt-2 text-xs text-pretty text-mist">
        <summary className="cursor-pointer">How odds are counted</summary>
        <p className="mt-1">
          A small pool is counted face by face, so the chance is exact. Exploding dice, and pools too large to count, are rolled 8,000 times from a fixed seed. The margin is how far that sample's average can drift, not a second roll. Meet or beat is the chance of the target or higher. Equal or under is the chance of the target or lower, which is how a percentile skill is read.
        </p>
      </details>
      {versus && (
        <p className="mt-1 text-xs text-pretty text-mist">
          Against {versus.right.expression}, this averages {versus.meanDelta <= 0 ? "+" : ""}
          {(-versus.meanDelta).toFixed(1)}.
          {versus.meetDelta != null &&
            ` Chance shifts ${versus.meetDelta <= 0 ? "+" : ""}${pct(-versus.meetDelta)}.`}
        </p>
      )}
    </section>
  );
}

function pct(value: number): string {
  return `${Math.round(value * 1000) / 10}%`;
}

const SKY_CHOICES: { id: Sky; label: string }[] = [
  { id: "clear", label: "Clear" },
  { id: "moon", label: "Moon" },
  { id: "storm", label: "Storm" },
];

function SkyControls({ sceneSky, aiming }: { sceneSky: Sky | undefined; aiming: boolean }) {
  const current: Sky = sceneSky === "moon" || sceneSky === "storm" ? sceneSky : "clear";
  return (
    <div className="mb-2">
      <p className="mb-1 text-xs tracking-widest text-mist uppercase">Sky</p>
      <div className="flex gap-1">
        {SKY_CHOICES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={current === item.id}
            className={cx(
              "press min-h-11 flex-1 rounded-md text-sm",
              current === item.id ? "bg-ember text-ink" : "border border-line text-parchment",
            )}
            onClick={() => useTable.getState().setSky(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <p className="mt-1 text-xs text-pretty text-mist">
        {current === "storm"
          ? "Flashes are for show. A bolt hurts only where you aim it, and only after the roll."
          : current === "moon"
            ? "Moonlight dims the ground. Carried lights and sight still work."
            : "Clouds drift unless this map is still."}
      </p>
      {current === "storm" && (
        <button
          type="button"
          aria-pressed={aiming}
          className={cx(
            "press mt-2 min-h-11 w-full rounded-md text-sm",
            aiming ? "bg-ember text-ink" : "border border-line text-parchment",
          )}
          onClick={() => useTable.getState().beginBolt()}
        >
          {aiming ? "Aiming a bolt" : "Aim a bolt"}
        </button>
      )}
    </div>
  );
}

const BOLT_DICE = ["1d6", "2d6", "3d6", "4d6"] as const;

function BoltCard() {
  const aiming = useTable((state) => state.aimingBolt);
  const target = useTable((state) => state.boltTarget);
  const scene = useActiveScene();
  const [expr, setExpr] = useState<(typeof BOLT_DICE)[number]>("2d6");
  if (!aiming || scene.sky !== "storm" || !outdoorTheme(scene.theme)) return null;
  return (
    <div className="absolute top-14 right-3 left-3 z-20 rounded-md border border-line bg-bark/95 p-3 md:right-auto md:w-96">
      {target ? (
        <>
          <p className="font-display text-lg text-parchment">Lightning on {target.label}</p>
          <p className="mt-1 text-xs text-mist">Nothing is hurt until you roll.</p>
          <div className="mt-2 flex gap-1">
            {BOLT_DICE.map((die) => (
              <button
                key={die}
                type="button"
                aria-pressed={expr === die}
                className={cx(
                  "press min-h-11 flex-1 rounded-md text-sm",
                  expr === die ? "bg-ember text-ink" : "border border-line text-parchment",
                )}
                onClick={() => setExpr(die)}
              >
                {die}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-1">
            <button
              type="button"
              className="press min-h-11 flex-1 rounded-md bg-ember text-sm text-ink"
              onClick={() => useTable.getState().confirmBolt(expr)}
            >
              Roll the bolt
            </button>
            <button
              type="button"
              className="press min-h-11 flex-1 rounded-md border border-line text-sm text-parchment"
              onClick={() => useTable.getState().clearBoltTarget()}
            >
              Pick again
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="font-display text-lg text-parchment">Aim the bolt</p>
          <p className="mt-1 text-sm text-pretty text-mist">
            Click a creature or a square. A flash in the clouds does not deal damage.
          </p>
          <button
            type="button"
            className="press mt-2 min-h-11 w-full rounded-md border border-line text-sm text-parchment"
            onClick={() => useTable.getState().cancelBolt()}
          >
            Stop aiming
          </button>
        </>
      )}
    </div>
  );
}

function Stepper({ label, value, onDown, onUp }: { label: string; value: number | string; onDown: () => void; onUp: () => void }) {
  return (
    <div className="flex items-center overflow-hidden rounded-md border border-line">
      <button type="button" className="press grid size-9 place-items-center" aria-label={`Decrease ${label}`} onClick={onDown}>
        −
      </button>
      <span className="min-w-10 text-center text-xs tabular-nums">
        <span className="block text-mist">{label}</span>
        {value}
      </span>
      <button type="button" className="press grid size-9 place-items-center" aria-label={`Increase ${label}`} onClick={onUp}>
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}

function Log() {
  const log = useTable((state) => state.campaign.log);
  const [text, setText] = useState("");
  return (
    <section className="p-3">
      <h2 className="mb-2 font-display text-lg">Table log</h2>
      <ul className="flex flex-col gap-1.5">
        {[...log].reverse().map((entry) => (
          <li
            key={entry.id}
            className={cx(
              "text-sm text-pretty",
              entry.tone === "crit" && "text-gold",
              entry.tone === "fumble" && "text-blood",
              entry.tone === "note" && "text-mist",
              entry.tone === "turn" && "text-parchment-dim",
              entry.tone === "chat" && "text-parchment",
            )}
          >
            {entry.text}
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          useTable.getState().postChat(text);
          setText("");
        }}
      >
        <input
          value={text}
          aria-label="Say something at the table"
          placeholder="Say it, or type 2d6+1"
          onChange={(event) => setText(event.target.value)}
          className="h-10 min-w-0 flex-1 rounded-md border border-line bg-walnut px-3 text-sm outline-none placeholder:text-mist focus-visible:ring-2 focus-visible:ring-ember"
        />
        <button type="submit" className="press h-10 rounded-md bg-plank px-3 text-sm">
          Send
        </button>
      </form>
    </section>
  );
}

function DiceToast({ roll }: { roll: RollResult }) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    setSettled(false);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setSettled(true);
      return;
    }
    const timer = window.setTimeout(() => setSettled(true), 680);
    return () => window.clearTimeout(timer);
  }, [roll.id]);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
      <button
        type="button"
        className={cx(
          "pointer-events-auto rise-in max-w-full rounded-lg border bg-bark/95 px-3 py-3 text-left",
          roll.crit ? "border-gold" : roll.fumble ? "border-blood" : "border-line",
        )}
        onClick={() => useTable.getState().dismissRoll()}
      >
        <p className="text-xs tracking-widest text-mist uppercase">{roll.crit ? "Critical" : roll.fumble ? "Fumble" : roll.formula}</p>
        <div className="mt-2 flex max-w-sm flex-wrap items-end gap-2">
          {roll.dice.slice(0, 12).map((die, index) => (
            <span
              key={`${roll.id}-${index}`}
              className={cx(
                "dice-tumble grid size-12 place-items-center rounded-md font-display text-2xl tabular-nums",
                die.kept ? "bg-ember text-ink" : "bg-walnut text-mist line-through",
              )}
            >
              {settled ? die.value : "·"}
            </span>
          ))}
          <span className="pb-1 font-display text-4xl tabular-nums leading-none">{settled ? roll.total : "…"}</span>
        </div>
        <p className="mt-1 text-xs text-mist">{roll.detail}</p>
      </button>
    </div>
  );
}
