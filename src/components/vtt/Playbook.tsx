import { useEffect, useState } from "react";
import {
  ABILITY_FIELDS,
  actionsFor,
  blankAction,
  CUES,
  FLOURISHES,
  SHAPES,
  WORLD_ACTIONS,
} from "@/lib/vtt/actions";
import { isDestroyed, squaresBetween } from "@/lib/vtt/combat";
import {
  figureLabel,
  figurePoseFor,
  figureSample,
  figureSrc,
  iconSrc,
  motionAllowed,
  objectSrc,
  poseElapsed,
  resolvedIcon,
  shippedFigure,
  type FigurePose,
} from "@/lib/vtt/icons";
import { useActiveScene, useTable } from "@/lib/vtt/store";
import { uid, type Ability, type ObjectIcon, type PlayAction, type Token } from "@/lib/vtt/types";

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

const field =
  "h-10 w-full rounded-md border border-line bg-walnut px-2 text-sm text-parchment outline-none focus-visible:ring-2 focus-visible:ring-ember";

export function Company() {
  const scene = useActiveScene();
  const playerView = useTable((state) => state.playerView);
  const selectedId = useTable((state) => state.selectedId);
  const people = scene.tokens.filter((token) => {
    if (token.kind === "object" || token.kind === "marker" || token.kind === "vehicle") return false;
    if (playerView && (token.hidden || token.kind === "foe")) return false;
    return true;
  });
  const objects = scene.tokens.filter((token) => token.kind === "object" && !(playerView && token.hidden));

  return (
    <section className="border-b border-line p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-display text-lg">Company</h2>
        {!playerView && (
          <div className="flex gap-1">
            <button type="button" className="press h-9 rounded-md border border-line px-2 text-xs text-mist" onClick={() => useTable.getState().addPerson("pc")}>
              Hero
            </button>
            <button type="button" className="press h-9 rounded-md border border-line px-2 text-xs text-mist" onClick={() => useTable.getState().addPerson("foe")}>
              Monster
            </button>
            <label className="sr-only" htmlFor="add-object">
              Add an object
            </label>
            <select
              id="add-object"
              className="press h-9 rounded-md border border-line bg-walnut px-1 text-xs text-mist"
              value=""
              onChange={(event) => {
                const icon = event.target.value as ObjectIcon;
                if (icon) useTable.getState().addObject(icon);
              }}
            >
              <option value="">Object</option>
              <option value="knife">Knife</option>
              <option value="cask">Cask</option>
              <option value="chest">Chest</option>
              <option value="lantern">Lantern</option>
            </select>
          </div>
        )}
      </div>
      <ul className="flex flex-col gap-1">
        {people.map((token) => (
          <li key={token.id}>
            <button
              type="button"
              className={cx(
                "press flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm",
                token.id === selectedId ? "bg-ember text-ink" : "bg-walnut text-parchment",
              )}
              onClick={() => useTable.getState().select(token.id)}
            >
              {shippedFigure(token) ? (
                <img src={figureSrc(shippedFigure(token)!, "idle", 0)} alt="" className="h-11 w-8 shrink-0 object-contain object-bottom" />
              ) : (
                <img src={iconSrc(resolvedIcon(token))} alt="" className="size-8 shrink-0 rounded-full object-cover" />
              )}
              <span className="w-12 shrink-0 text-xs tracking-widest uppercase opacity-80">{token.kind === "foe" ? "Foe" : "Hero"}</span>
              <span className="min-w-0 flex-1 truncate">{token.name}</span>
              {token.maxHp > 0 && <span className="tabular-nums">{token.hp}</span>}
            </button>
          </li>
        ))}
        {people.length === 0 && <li className="text-sm text-mist">No one is on this scene yet.</li>}
      </ul>
      {objects.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1">
          {objects.map((token) => (
            <li key={token.id}>
              <button
                type="button"
                className={cx(
                  "press flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm",
                  token.id === selectedId ? "bg-ember text-ink" : "bg-walnut text-parchment",
                )}
                onClick={() => useTable.getState().select(token.id)}
              >
                <img src={objectSrc(token.objectIcon ?? "gear")} alt="" className="size-8 shrink-0 rounded-full object-cover" />
                <span className="w-12 shrink-0 text-xs tracking-widest uppercase opacity-80">Object</span>
                <span className="min-w-0 flex-1 truncate">{token.name}</span>
                <span className="tabular-nums">{isDestroyed(token) ? "Broken" : token.hp}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Portrait({ token, className }: { token: Token; className?: string }) {
  const motion = token.iconMotion ?? "animated";
  const key = shippedFigure(token);
  const [frame, setFrame] = useState<{ pose: FigurePose; a: number; b: number; t: number; restPose: FigurePose; restA: number; restB: number; restT: number; restMix: number }>(() =>
    figureSample(token.id, "idle", 0, motion === "still"),
  );
  useEffect(() => {
    if (motion === "still" || !motionAllowed()) {
      setFrame(figureSample(token.id, figurePoseFor(token, "idle"), 0, true));
      return;
    }
    let raf = 0;
    const tick = (now: number) => {
      const next = figureSample(token.id, figurePoseFor(token, poseElapsed(token.id, now).pose), now, false);
      setFrame((prev) =>
        prev.pose === next.pose &&
        prev.a === next.a &&
        prev.b === next.b &&
        prev.restA === next.restA &&
        Math.abs(prev.t - next.t) < 0.04 &&
        Math.abs(prev.restMix - next.restMix) < 0.04
          ? prev
          : next,
      );
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [motion, token]);
  if (!key) {
    return (
      <span className={cx("relative inline-grid overflow-hidden rounded-full bg-walnut", className)}>
        <img src={iconSrc(resolvedIcon(token))} alt="" className="col-start-1 row-start-1 size-full object-cover" />
      </span>
    );
  }
  const showAction = frame.restMix < 0.98 && frame.pose !== frame.restPose;
  return (
    <span className={cx("relative inline-grid items-end justify-items-center", className)}>
      <img src={figureSrc(key, frame.restPose, frame.restA)} alt="" className="col-start-1 row-start-1 h-full w-full object-contain object-bottom" style={{ opacity: showAction ? frame.restMix : 1 }} />
      {frame.restT > 0.02 && (
        <img src={figureSrc(key, frame.restPose, frame.restB)} alt="" className="col-start-1 row-start-1 h-full w-full object-contain object-bottom" style={{ opacity: frame.restT * (showAction ? frame.restMix : 1) }} />
      )}
      {showAction && <img src={figureSrc(key, frame.pose, frame.a)} alt="" className="col-start-1 row-start-1 h-full w-full object-contain object-bottom" style={{ opacity: 1 - frame.restMix }} />}
      {showAction && frame.t > 0.02 && (
        <img src={figureSrc(key, frame.pose, frame.b)} alt="" className="col-start-1 row-start-1 h-full w-full object-contain object-bottom" style={{ opacity: frame.t * (1 - frame.restMix) }} />
      )}
    </span>
  );
}

export function IconPicker({ token, playerView }: { token: Token; playerView: boolean }) {
  const scenic = token.kind === "object" || token.kind === "marker" || token.kind === "vehicle";
  if (scenic) return null;
  if (playerView && token.hidden) return null;
  const canEdit = !playerView || token.kind === "pc" || token.kind === "ally";
  const motion = token.iconMotion ?? "animated";
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs tracking-widest text-mist uppercase">Figure</p>
      </div>
      <div className="flex items-end gap-3">
        <Portrait token={token} className="h-36 w-24" />
        <p className="pb-1 text-sm text-mist">
          {figureLabel(token)}. {motion === "still" ? "Still." : "Moves."}
        </p>
      </div>
      {canEdit && (
        <div className="mt-2 flex gap-1">
            <button
              type="button"
              aria-pressed={motion !== "still"}
              className={cx("press h-10 flex-1 rounded-md border text-sm", motion !== "still" ? "border-ember text-parchment" : "border-line text-mist")}
              onClick={() => useTable.getState().setTokenIcon(token.id, token.icon ?? null, "animated")}
            >
              Animated
            </button>
            <button
              type="button"
              aria-pressed={motion === "still"}
              className={cx("press h-10 flex-1 rounded-md border text-sm", motion === "still" ? "border-ember text-parchment" : "border-line text-mist")}
              onClick={() => useTable.getState().setTokenIcon(token.id, token.icon ?? null, "still")}
            >
              Still
            </button>
          </div>
      )}
    </div>
  );
}

export function Belongings({ token, playerView }: { token: Token; playerView: boolean }) {
  const scene = useActiveScene();
  const inventory = token.inventory ?? [];
  const object = token.kind === "object";
  const broken = object && isDestroyed(token);
  const near = (other: Token) => squaresBetween(token, other, scene.grid) <= 1;
  const hands = scene.tokens.filter(
    (actor) =>
      (actor.kind === "pc" || actor.kind === "ally" || (!playerView && actor.kind === "foe")) &&
      actor.hp > 0 &&
      !actor.conditions.includes("Dead") &&
      near(actor),
  );
  const stores = scene.tokens.filter((item) => item.kind === "object" && item.storage && !isDestroyed(item) && near(item));
  const loose = scene.tokens.filter((item) => item.kind === "object" && item.portable && !isDestroyed(item) && near(item));
  return (
    <div>
      <p className="mb-1 text-xs tracking-widest text-mist uppercase">{object && token.storage ? "Inside" : "Inventory"}</p>
      {broken && <p className="text-sm text-mist">Destroyed. Nothing can be taken from it.</p>}
      {!broken && inventory.length === 0 && <p className="text-sm text-mist">Empty.</p>}
      {!broken &&
        inventory.map((item) => (
          <div key={item.id} className="mb-1 flex flex-wrap items-center gap-1">
            <span className="min-w-0 flex-1 truncate text-sm">
              {item.name}
              {item.qty > 1 ? ` ×${item.qty}` : ""}
            </span>
            {!object && (
              <button type="button" className="press h-9 rounded-md border border-line px-2 text-xs text-mist" onClick={() => useTable.getState().dropGear(token.id, item.id)}>
                Drop
              </button>
            )}
            {!object &&
              stores.map((container) => (
                <button
                  key={container.id}
                  type="button"
                  className="press h-9 rounded-md border border-line px-2 text-xs text-mist"
                  onClick={() => useTable.getState().stowGear(token.id, container.id, item.id)}
                >
                  Stow in {container.name}
                </button>
              ))}
            {object &&
              hands.map((actor) => (
                <button
                  key={actor.id}
                  type="button"
                  className="press h-9 rounded-md border border-line px-2 text-xs text-mist"
                  onClick={() => useTable.getState().drawGear(actor.id, token.id, item.id)}
                >
                  {actor.name} takes it
                </button>
              ))}
          </div>
        ))}
      {!object &&
        loose.map((item) => (
          <button
            key={item.id}
            type="button"
            className="press mt-1 h-10 w-full rounded-md border border-line text-sm text-parchment"
            onClick={() => useTable.getState().takeObject(token.id, item.id)}
          >
            Pick up {item.name}
          </button>
        ))}
      {object && token.portable && !broken && hands.length === 0 && <p className="text-sm text-mist">No one is close enough to pick this up.</p>}
      {object &&
        token.portable &&
        !broken &&
        hands.map((actor) => (
          <button
            key={actor.id}
            type="button"
            className="press mt-1 h-10 w-full rounded-md border border-line text-sm text-parchment"
            onClick={() => useTable.getState().takeObject(actor.id, token.id)}
          >
            {actor.name} picks this up
          </button>
        ))}
    </div>
  );
}

export function CharacterActions({ token, playerView }: { token: Token; playerView: boolean }) {
  const scenic = token.kind === "object" || token.kind === "marker" || token.kind === "vehicle";
  if (scenic) return null;
  const canEdit = !playerView || token.kind === "pc" || token.kind === "ally";
  return (
    <ActionList
      title={token.kind === "foe" ? "Monster actions" : "Actions"}
      hint="Strike and shot use the attack bonus. @damage uses the damage line."
      actions={actionsFor(token)}
      canEdit={canEdit}
      onPlay={(id) => useTable.getState().perform(token.id, id)}
      onSave={(next) => useTable.getState().setTokenActions(token.id, next)}
      onReset={() => useTable.getState().setTokenActions(token.id, null)}
    />
  );
}

export function WorldEvents() {
  const playerView = useTable((state) => state.playerView);
  const actions = useTable((state) => (state.campaign.worldActions?.length ? state.campaign.worldActions : WORLD_ACTIONS));
  if (playerView) return null;
  return (
    <section>
      <ActionList
        title="World"
        hint="Keeper events. Each one plays a sound and a flourish on the map."
        actions={actions}
        canEdit
        onPlay={(id) => useTable.getState().perform(null, id)}
        onSave={(next) => useTable.getState().setWorldActions(next)}
        onReset={() => useTable.getState().setWorldActions(WORLD_ACTIONS.map((action) => ({ ...action })))}
      />
    </section>
  );
}

export function AbilityGrid({ token }: { token: Token }) {
  const setAbility = (id: Ability, raw: string) => {
    const trimmed = raw.replace(/[^\d-]/g, "").slice(0, 2);
    const abilities = { ...(token.abilities ?? {}) };
    if (trimmed === "" || trimmed === "-") delete abilities[id];
    else abilities[id] = Math.max(1, Math.min(30, Number(trimmed)));
    useTable.getState().updateToken(token.id, { abilities });
  };
  return (
    <div className="grid grid-cols-6 gap-1">
      {ABILITY_FIELDS.map((field) => (
        <label key={field.id} className="text-center">
          <span className="text-xs tracking-widest text-mist uppercase">{field.label}</span>
          <input
            inputMode="numeric"
            aria-label={field.label}
            value={token.abilities?.[field.id] ?? ""}
            onChange={(event) => setAbility(field.id, event.target.value)}
            className="mt-1 h-10 w-full rounded-md border border-line bg-walnut text-center text-sm text-parchment outline-none focus-visible:ring-2 focus-visible:ring-ember"
          />
        </label>
      ))}
    </div>
  );
}

function ActionList({
  title,
  hint,
  actions,
  canEdit,
  onPlay,
  onSave,
  onReset,
}: {
  title: string;
  hint: string;
  actions: PlayAction[];
  canEdit: boolean;
  onPlay: (id: string) => void;
  onSave: (next: PlayAction[]) => void;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const patch = (index: number, partial: Partial<PlayAction>) => {
    onSave(actions.map((action, i) => (i === index ? { ...action, ...partial } : action)));
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-base">{title}</h3>
        {canEdit && (
          <button type="button" className="press h-8 rounded-md px-2 text-xs text-mist" aria-pressed={open} onClick={() => setOpen((value) => !value)}>
            {open ? "Done" : "Change"}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        {actions.map((action) => (
          <button key={action.id} type="button" className="press h-10 rounded-md bg-walnut px-3 text-sm text-parchment" onClick={() => onPlay(action.id)}>
            {action.name}
          </button>
        ))}
        {actions.length === 0 && <p className="text-sm text-mist">No actions yet.</p>}
      </div>
      {open && canEdit && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-pretty text-mist">{hint}</p>
          {actions.map((action, index) => (
            <div key={action.id} className="flex flex-col gap-1 rounded-md border border-line p-2">
              <input aria-label={`${action.name} name`} value={action.name} onChange={(event) => patch(index, { name: event.target.value.slice(0, 40) })} className={field} />
              <input
                aria-label={`${action.name} formula`}
                value={action.expr}
                placeholder="@attack, @damage, or 2d6"
                onChange={(event) => patch(index, { expr: event.target.value.slice(0, 48) })}
                className={field}
              />
              <div className="grid grid-cols-2 gap-1">
                <select aria-label={`${action.name} kind`} value={action.kind} onChange={(event) => patch(index, { kind: event.target.value as PlayAction["kind"] })} className={field}>
                  <option value="attack">Attack</option>
                  <option value="spell">Spell</option>
                  <option value="move">Move</option>
                  <option value="event">Event</option>
                </select>
                <select aria-label={`${action.name} template`} value={action.shape} onChange={(event) => patch(index, { shape: event.target.value as PlayAction["shape"] })} className={field}>
                  {SHAPES.map((item) => (
                    <option key={item.label} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
                <select aria-label={`${action.name} sound`} value={action.cue} onChange={(event) => patch(index, { cue: event.target.value as PlayAction["cue"] })} className={field}>
                  {CUES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
                <select aria-label={`${action.name} flourish`} value={action.flourish} onChange={(event) => patch(index, { flourish: event.target.value as PlayAction["flourish"] })} className={field}>
                  {FLOURISHES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2 text-xs text-mist">
                  Reach
                  <input
                    aria-label={`${action.name} reach`}
                    inputMode="numeric"
                    value={action.reach}
                    onChange={(event) => patch(index, { reach: Math.max(0, Math.min(12, Number(event.target.value.replace(/\D/g, "")) || 0)) })}
                    className="h-10 w-14 rounded-md border border-line bg-walnut text-center text-sm text-parchment outline-none"
                  />
                </label>
                <button type="button" className="press ml-auto h-10 rounded-md px-2 text-xs text-mist" onClick={() => onSave(actions.filter((_, i) => i !== index))}>
                  Remove
                </button>
              </div>
            </div>
          ))}
          <div className="flex gap-1">
            <button
              type="button"
              className="press h-10 flex-1 rounded-md border border-line text-sm text-mist"
              onClick={() => onSave([...actions, { ...blankAction(), id: uid() }])}
            >
              Add action
            </button>
            <button type="button" className="press h-10 rounded-md border border-line px-3 text-sm text-mist" onClick={onReset}>
              Base set
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
