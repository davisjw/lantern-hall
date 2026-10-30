import { useEffect, useRef } from "react";
import { flourishMarks } from "@/lib/vtt/actions";
import { canStrike } from "@/lib/vtt/combat";
import { figureImage, figurePoseFor, figureSample, frameImage, motionAllowed, objectImage, portraitSample, poseElapsed, resolvedIcon, shippedFigure } from "@/lib/vtt/icons";
import { paintGrid, sceneBackground } from "@/lib/vtt/maps";
import { PEN_COLOR, TOKEN_FILL, UI } from "@/lib/vtt/palette";
import { drawBolt, drawSky, sceneSky, stormWash } from "@/lib/vtt/sky";
import { useTable } from "@/lib/vtt/store";
import {
  FEET_PER_SQUARE,
  activeScene,
  cellKey,
  turnOrder,
  uid,
  type Blast,
  type Scene,
  type TileType,
  type Token,
} from "@/lib/vtt/types";
import { carriedGlow, cellShade, lightLevel, tableFog, tileLightRadius } from "@/lib/vtt/vision";
import { canEdit, cursorMarks, notePointer, pingMarks, sharePing } from "@/lib/vtt/link";

let commitCamera = () => {};

export function flushCamera(): void {
  commitCamera();
}

interface View {
  x: number;
  y: number;
  zoom: number;
}

interface Ping {
  x: number;
  y: number;
  t: number;
}

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

function clampZoom(zoom: number): number {
  return Math.max(0.35, Math.min(2.6, zoom));
}

export function MapCanvas() {
  const aiming = useTable((state) => state.aimingBolt && !state.playerView);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<View>(activeScene(useTable.getState().campaign).camera);
  const sceneIdRef = useRef(activeScene(useTable.getState().campaign).id);
  const spaceRef = useRef(false);
  const dragging = useRef(false);
  const tokenDrag = useRef<{ id: string; dx: number; dy: number; ox: number; oy: number; x: number; y: number } | null>(
    null,
  );
  const panRef = useRef<{ x: number; y: number } | null>(null);
  const penRef = useRef<{ x: number; y: number }[] | null>(null);
  const measureRef = useRef<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  const fogRef = useRef<{ mode: "reveal" | "shroud"; cells: Set<string> } | null>(null);
  const paintRef = useRef<{ tile: TileType; cells: Set<string> } | null>(null);
  const blastRef = useRef<Omit<Blast, "id" | "shape"> | null>(null);
  const doorTap = useRef<{ key: string; x: number; y: number } | null>(null);
  const pingsRef = useRef<Ping[]>([]);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ dist: number; worldX: number; worldY: number } | null>(null);
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const size = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      const bw = Math.floor(w * dpr);
      const bh = Math.floor(h * dpr);
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      return { w, h, dpr, left: rect.left, top: rect.top };
    };

    const toWorld = (clientX: number, clientY: number) => {
      const { w, h, left, top } = size();
      const view = viewRef.current;
      return {
        x: (clientX - left - w / 2) / view.zoom + view.x,
        y: (clientY - top - h / 2) / view.zoom + view.y,
      };
    };

    const commit = () => {
      const state = useTable.getState();
      const scene = activeScene(state.campaign);
      const view = viewRef.current;
      if (scene.camera.x === view.x && scene.camera.y === view.y && scene.camera.zoom === view.zoom) return;
      state.setCamera({ ...view });
    };
    commitCamera = commit;

    const hitToken = (scene: Scene, wx: number, wy: number, playerView: boolean): Token | null => {
      for (let i = scene.tokens.length - 1; i >= 0; i--) {
        const token = scene.tokens[i]!;
        if (playerView && token.hidden) continue;
        const live = tokenDrag.current?.id === token.id ? tokenDrag.current : null;
        const x = live ? live.x : token.x;
        const y = live ? live.y : token.y;
        const span = token.size * scene.grid;
        const r = span / 2;
        const key = shippedFigure(token);
        const person = token.kind !== "object" && token.kind !== "marker" && token.kind !== "vehicle";
        if (person && key) {
          const footY = y + r;
          const top = footY - span * 1.55;
          if (wx >= x - span * 0.4 && wx <= x + span * 0.4 && wy >= top && wy <= footY + span * 0.08) return token;
        } else if ((wx - x) ** 2 + (wy - y) ** 2 <= r * r) return token;
      }
      return null;
    };

    const paintCells = (scene: Scene, wx: number, wy: number, bucket: Set<string>) => {
      const radius = scene.grid * 1.15;
      const cx = Math.floor(wx / scene.grid);
      const cy = Math.floor(wy / scene.grid);
      for (let y = cy - 2; y <= cy + 2; y++) {
        for (let x = cx - 2; x <= cx + 2; x++) {
          const ccx = (x + 0.5) * scene.grid;
          const ccy = (y + 0.5) * scene.grid;
          if (Math.hypot(ccx - wx, ccy - wy) <= radius) bucket.add(cellKey(x, y));
        }
      }
    };

    const drawToken = (
      scene: Scene,
      token: Token,
      x: number,
      y: number,
      opts: { selected: boolean; current: boolean; showNumbers: boolean; now: number },
    ) => {
      const radius = (token.size * scene.grid) / 2 - Math.max(4, scene.grid * 0.08);
      ctx.save();
      const destroyed = token.kind === "object" && (token.conditions.includes("Destroyed") || (token.maxHp > 0 && token.hp <= 0));
      if (token.hidden) ctx.globalAlpha = 0.72;
      if (destroyed) ctx.globalAlpha = 0.4;
      const scenic = token.kind === "marker" || token.kind === "vehicle";
      const person = token.kind !== "object" && !scenic;
      if (!person) {
        ctx.fillStyle = "rgba(0,0,0,0.28)";
        ctx.beginPath();
        ctx.ellipse(x, y + radius * 0.72, radius * 0.85, radius * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fillStyle = TOKEN_FILL[token.color];
        ctx.fill();
      }
      const motion = token.iconMotion !== "still" && motionAllowed();
      let drawn = false;
      if (token.kind === "object") {
        const portrait = objectImage(token.objectIcon ?? "gear");
        drawn = !!portrait;
        if (portrait) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(x, y, radius - 1, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(portrait, x - radius, y - radius, radius * 2, radius * 2);
          ctx.restore();
        }
        if (token.objectIcon === "lantern" && !destroyed) {
          const flick = flamePulse(opts.now, x + y, !motion);
          ctx.fillStyle = `rgba(255, 186, 70, ${0.55 * flick})`;
          ctx.beginPath();
          ctx.arc(x, y - radius * 0.2, radius * 0.22 * (0.75 + flick * 0.25), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (!scenic) {
        const actionPose = motion ? poseElapsed(token.id, opts.now).pose : "idle";
        const status = figurePoseFor(token, actionPose);
        const sample = figureSample(token.id, status, opts.now, !motion);
        const key = shippedFigure(token);
        const span = token.size * scene.grid;
        const footY = y + span / 2;
        const standing = status !== "dead" && status !== "sleep";
        const destH = span * (standing ? 1.48 : status === "sleep" ? 1.2 : 1.05);
        const base = ctx.globalAlpha;
        const paint = (pose: typeof sample.pose, ia: number, ib: number, t: number, alpha: number) => {
          if (!key || alpha < 0.02) return;
          const first = figureImage(key, pose, ia);
          if (!first) return;
          drawn = true;
          const destW = destH * (first.naturalWidth / first.naturalHeight);
          const left = x - destW / 2;
          const top = footY - destH;
          ctx.globalAlpha = base * alpha;
          ctx.drawImage(first, left, top, destW, destH);
          if (t > 0.02 && ib !== ia) {
            const second = figureImage(key, pose, ib);
            if (second) {
              ctx.globalAlpha = base * alpha * t;
              ctx.drawImage(second, left, top, destW, destH);
            }
          }
        };
        ctx.save();
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.beginPath();
        ctx.ellipse(x, footY - span * 0.04, span * 0.34, span * 0.12, 0, 0, Math.PI * 2);
        ctx.fill();
        if (sample.restMix > 0.02) paint(sample.restPose, sample.restA, sample.restB, sample.restT, sample.restMix);
        if (sample.restMix < 0.98) paint(sample.pose, sample.a, sample.b, sample.t, 1 - sample.restMix);
        ctx.restore();
        ctx.globalAlpha = base;
        if (!drawn) {
          const clip = resolvedIcon(token);
          const bust = portraitSample(token.id, clip, opts.now, !motion);
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fillStyle = TOKEN_FILL[token.color];
          ctx.fill();
          ctx.save();
          ctx.beginPath();
          ctx.arc(x, y, radius - 1, 0, Math.PI * 2);
          ctx.clip();
          const paintBust = (action: typeof bust.action, ia: number, ib: number, t: number, alpha: number) => {
            if (alpha < 0.02) return;
            const first = frameImage(clip, action, ia) ?? frameImage(clip, "idle", 0);
            if (!first) return;
            drawn = true;
            ctx.globalAlpha = base * alpha;
            ctx.drawImage(first, x - radius, y - radius, radius * 2, radius * 2);
            if (t > 0.02 && ib !== ia) {
              const second = frameImage(clip, action, ib);
              if (second) {
                ctx.globalAlpha = base * alpha * t;
                ctx.drawImage(second, x - radius, y - radius, radius * 2, radius * 2);
              }
            }
          };
          if (bust.idleMix > 0.02) paintBust("idle", bust.idleA, bust.idleB, bust.idleT, bust.idleMix);
          if (bust.idleMix < 0.98) paintBust(bust.action, bust.a, bust.b, bust.t, 1 - bust.idleMix);
          ctx.restore();
          ctx.globalAlpha = base;
        }
      }
      if (token.kind === "object" || scenic || !drawn) {
        ctx.lineWidth = token.hidden ? 2 : 3;
        ctx.strokeStyle = token.hidden ? UI.mist : "rgba(20,12,8,0.55)";
        if (token.hidden) ctx.setLineDash([6, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const span = token.size * scene.grid;
        const footY = y + span / 2;
        ctx.beginPath();
        ctx.ellipse(x, footY - span * 0.02, span * 0.42, span * 0.14, 0, 0, Math.PI * 2);
        ctx.strokeStyle = token.hidden ? UI.mist : "rgba(20,12,8,0.35)";
        ctx.lineWidth = token.hidden ? 2 : 2.5;
        if (token.hidden) ctx.setLineDash([6, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (token.kind === "object" && token.maxHp > 0) {
        const pct = Math.max(0, Math.min(1, token.hp / token.maxHp));
        ctx.beginPath();
        ctx.strokeStyle = pct > 0.5 ? UI.moss : pct > 0.25 ? UI.gold : UI.blood;
        ctx.lineWidth = Math.max(3, radius * 0.12);
        ctx.arc(x, y, radius - 2, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
        ctx.stroke();
      }

      if (opts.current || opts.selected) {
        ctx.beginPath();
        if (person && drawn) {
          const span = token.size * scene.grid;
          ctx.ellipse(x, y + span / 2, span * 0.46, span * 0.16, 0, 0, Math.PI * 2);
        } else {
          ctx.arc(x, y, radius + 7, 0, Math.PI * 2);
        }
        ctx.strokeStyle = opts.current ? UI.gold : UI.ember;
        ctx.lineWidth = opts.current ? 3 : 2.5;
        if (opts.current) {
          ctx.setLineDash([10, 8]);
          ctx.lineDashOffset = -opts.now / 40;
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.fillStyle = UI.ink;
      ctx.font = `600 ${Math.max(13, radius * 0.46)}px Outfit, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (!drawn) ctx.fillText(initials(token.name), x, y + 1);
      if ((token.rotation ?? 0) !== 0 || token.kind === "vehicle") {
        const facing = ((token.rotation ?? 0) * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(x + Math.sin(facing) * (radius * 0.2), y - Math.cos(facing) * (radius * 0.2));
        ctx.lineTo(x + Math.sin(facing) * (radius + 8), y - Math.cos(facing) * (radius + 8));
        ctx.strokeStyle = UI.ink;
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      const label = token.maxHp > 0 && opts.showNumbers ? `${token.name}  ${token.hp}` : token.name;
      ctx.font = `500 ${Math.max(11, scene.grid * 0.2)}px Outfit, sans-serif`;
      const width = ctx.measureText(label).width;
      const plateW = width + 14;
      const plateH = Math.max(16, scene.grid * 0.28);
      const plateY = person && drawn ? y + (token.size * scene.grid) / 2 + 8 : y + radius + 8;
      ctx.fillStyle = "rgba(20, 14, 10, 0.82)";
      ctx.beginPath();
      ctx.roundRect(x - plateW / 2, plateY, plateW, plateH, 6);
      ctx.fill();
      ctx.fillStyle = UI.parchment;
      ctx.textBaseline = "middle";
      ctx.fillText(label, x, plateY + plateH / 2);

      ctx.restore();
    };

    const draw = (now: number) => {
      const { w, h, dpr } = size();
      const state = useTable.getState();
      const scene = activeScene(state.campaign);
      if (sceneIdRef.current !== scene.id) {
        sceneIdRef.current = scene.id;
        viewRef.current = { ...scene.camera };
        tokenDrag.current = null;
        penRef.current = null;
        measureRef.current = null;
        fogRef.current = null;
        paintRef.current = null;
        blastRef.current = null;
        doorTap.current = null;
      }
      const view = viewRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = UI.walnut;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(view.zoom, view.zoom);
      ctx.translate(-view.x, -view.y);

      ctx.drawImage(sceneBackground(scene), 0, 0);
      const tiles = { ...(scene.tiles ?? {}) };
      if (paintRef.current) {
        for (const cell of paintRef.current.cells) {
          if (paintRef.current.tile === "floor") delete tiles[cell];
          else tiles[cell] = paintRef.current.tile;
        }
      }
      drawTiles(ctx, scene, tiles, state.playerView, now);
      paintGrid(ctx, scene);
      const stillSky = scene.motion === "still" || !motionAllowed();
      drawSky(ctx, scene, now, stillSky);

      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const strokes = penRef.current
        ? [...scene.strokes, { id: "draft", points: penRef.current, pen: state.pen, width: 3 }]
        : scene.strokes;
      for (const stroke of strokes) {
        if (stroke.points.length < 2) continue;
        ctx.beginPath();
        ctx.strokeStyle = PEN_COLOR[stroke.pen];
        ctx.lineWidth = (stroke.width || 3) / view.zoom;
        ctx.moveTo(stroke.points[0]!.x, stroke.points[0]!.y);
        for (const point of stroke.points.slice(1)) ctx.lineTo(point.x, point.y);
        ctx.stroke();
      }

      if (measureRef.current) {
        const { a, b } = measureRef.current;
        ctx.beginPath();
        ctx.strokeStyle = UI.gold;
        ctx.lineWidth = 2 / view.zoom;
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        const feet = (Math.hypot(b.x - a.x, b.y - a.y) / scene.grid) * FEET_PER_SQUARE;
        ctx.font = `600 ${14 / view.zoom}px Outfit, sans-serif`;
        ctx.fillStyle = UI.ink;
        ctx.strokeStyle = UI.gold;
        ctx.lineWidth = 4 / view.zoom;
        const label = `${Math.round(feet)} ft`;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        ctx.strokeText(label, mx, my);
        ctx.fillText(label, mx, my);
      }

      const blasts = blastRef.current
        ? [...(scene.blasts ?? []), { id: "draft", shape: state.blast, ...blastRef.current }]
        : (scene.blasts ?? []);
      for (const blast of blasts) drawBlast(ctx, scene, blast, view.zoom);

      const order = turnOrder(scene);
      const currentId = order[state.campaign.turnIndex]?.id ?? null;
      const fog = tableFog({ ...scene, tiles }, state.playerView, scene.tokens);
      const visible = fog.visible;
      for (const token of scene.tokens) {
        if (state.playerView && token.hidden) continue;
        if (state.playerView && scene.fog && visible && !visible.has(cellKey(Math.floor(token.x / scene.grid), Math.floor(token.y / scene.grid)))) {
          continue;
        }
        const live = tokenDrag.current?.id === token.id ? tokenDrag.current : null;
        drawToken(scene, token, live ? live.x : token.x, live ? live.y : token.y, {
          selected: token.id === state.selectedId,
          current: token.id === currentId,
          showNumbers: !state.playerView || token.kind === "pc" || token.kind === "ally",
          now,
        });
      }

      for (const ping of pingsRef.current) {
        const age = (now - ping.t) / 1000;
        if (age < 0 || age > 1.15) continue;
        const alpha = 1 - age / 1.15;
        ctx.beginPath();
        ctx.strokeStyle = `rgba(224, 138, 60, ${alpha})`;
        ctx.lineWidth = 3 / view.zoom;
        ctx.arc(ping.x, ping.y, (12 + age * 120) / view.zoom, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (scene.fog) {
        const revealed = new Set(scene.revealed);
        const draft = fogRef.current;
        if (draft) {
          for (const cell of draft.cells) {
            if (draft.mode === "reveal") revealed.add(cell);
            else revealed.delete(cell);
          }
        }
        const cols = Math.ceil(scene.width / scene.grid);
        const rows = Math.ceil(scene.height / scene.grid);
        if (fog.kind === "sight" && visible) {
          const grid = scene.grid;
          for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
              const key = cellKey(x, y);
              if (visible.has(key)) {
                const level = lightLevel({ ...scene, tiles }, x, y, scene.tokens);
                const breath = scene.motion === "still" || !motionAllowed() ? 1 : 0.94 + 0.06 * Math.sin(now / 170 + x * 0.8 + y);
                const alpha = cellShade("sight", true, level * breath, true);
                if (alpha > 0) {
                  ctx.fillStyle = `rgba(8, 6, 4, ${alpha})`;
                  ctx.fillRect(x * grid, y * grid, grid, grid);
                }
                continue;
              }
              ctx.fillStyle = `rgba(8, 6, 4, ${cellShade("sight", false, 0, revealed.has(key))})`;
              ctx.fillRect(x * grid, y * grid, grid, grid);
            }
          }
        } else {
          ctx.beginPath();
          ctx.rect(0, 0, scene.width, scene.height);
          for (const cell of revealed) {
            const [xs, ys] = cell.split(",");
            const x = Number(xs);
            const y = Number(ys);
            if (x < -1 || y < -1 || x > cols || y > rows) continue;
            ctx.rect(x * scene.grid, y * scene.grid, scene.grid, scene.grid);
          }
          ctx.fillStyle = UI.fogVeil;
          ctx.fill("evenodd");
          drawLivingLights(ctx, scene, tiles, scene.tokens, now);
        }
      } else {
        drawLivingLights(ctx, scene, tiles, scene.tokens, now);
      }

      drawFlourishes(ctx, now, view.zoom);
      const flash = state.boltFlash;
      if (flash && flash.sceneId === scene.id) drawBolt(ctx, flash, now, view.zoom, !motionAllowed());
      const aim = state.aimingBolt && !state.playerView ? state.boltTarget : null;
      if (aim && sceneSky(scene) === "storm") {
        ctx.beginPath();
        ctx.strokeStyle = UI.gold;
        ctx.lineWidth = 2 / view.zoom;
        ctx.arc(aim.x, aim.y, scene.grid * 0.55, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(aim.x, aim.y - scene.grid * 3);
        ctx.lineTo(aim.x, aim.y);
        ctx.stroke();
      }

      for (const mark of cursorMarks()) {
        ctx.beginPath();
        ctx.fillStyle = "rgba(244, 236, 220, 0.9)";
        ctx.arc(mark.x, mark.y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = `600 ${12 / view.zoom}px Outfit, sans-serif`;
        ctx.fillText(mark.name, mark.x + 8, mark.y);
      }
      for (const mark of pingMarks()) {
        const age = (performance.now() - mark.t) / 1000;
        ctx.beginPath();
        ctx.strokeStyle = `rgba(224, 138, 60, ${1 - age})`;
        ctx.lineWidth = 3 / view.zoom;
        ctx.arc(mark.x, mark.y, (12 + age * 80) / view.zoom, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();

      const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.72);
      vignette.addColorStop(0, "rgba(0,0,0,0)");
      vignette.addColorStop(1, "rgba(0,0,0,0.38)");
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);
      const wash = stormWash(now, scene, stillSky);
      let strike = 0;
      if (flash && flash.sceneId === scene.id) {
        const age = now - flash.at;
        if (age >= 0 && age < 180) strike = 1 - age / 180;
      }
      const gleam = Math.min(0.7, wash + strike * 0.5);
      if (gleam > 0.02) {
        ctx.fillStyle = `rgba(232, 236, 244, ${gleam})`;
        ctx.fillRect(0, 0, w, h);
      }

      pingsRef.current = pingsRef.current.filter((ping) => now - ping.t < 1200);
    };

    let frame = 0;
    const loop = (now: number) => {
      draw(now);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Space") spaceRef.current = true;
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") spaceRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const before = toWorld(event.clientX, event.clientY);
      const view = viewRef.current;
      view.zoom = clampZoom(view.zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08));
      const after = toWorld(event.clientX, event.clientY);
      view.x += before.x - after.x;
      view.y += before.y - after.y;
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
      wheelTimer.current = setTimeout(commit, 180);
    };
    wrap.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      wrap.removeEventListener("wheel", onWheel);
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
      if (commitCamera === commit) commitCamera = () => {};
    };
  }, []);

  const worldFromEvent = (event: React.PointerEvent) => {
    const wrap = wrapRef.current;
    const view = viewRef.current;
    if (!wrap) return { x: 0, y: 0 };
    const rect = wrap.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left - rect.width / 2) / view.zoom + view.x,
      y: (event.clientY - rect.top - rect.height / 2) / view.zoom + view.y,
    };
  };

  return (
    <div ref={wrapRef} className="absolute inset-0 touch-none">
      <canvas
        ref={canvasRef}
        className={aiming ? "h-full w-full cursor-crosshair" : "h-full w-full"}
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={(event) => {
          const canvas = canvasRef.current;
          canvas?.setPointerCapture(event.pointerId);
          pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (pointers.current.size >= 2) {
            tokenDrag.current = null;
            panRef.current = null;
            penRef.current = null;
            const pts = [...pointers.current.values()];
            const dist = Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
            const mid = worldFromClient((pts[0]!.x + pts[1]!.x) / 2, (pts[0]!.y + pts[1]!.y) / 2, wrapRef.current, viewRef.current);
            pinchRef.current = { dist: Math.max(1, dist), worldX: mid.x, worldY: mid.y };
            return;
          }
          dragging.current = true;
          const state = useTable.getState();
          const scene = activeScene(state.campaign);
          const world = worldFromEvent(event);
          const panMode = event.button === 1 || spaceRef.current || state.tool === "pan" || (state.playerView && (state.tool === "reveal" || state.tool === "shroud" || state.tool === "paint"));
          if (panMode) {
            panRef.current = { x: event.clientX, y: event.clientY };
            return;
          }
          if (state.aimingBolt && !state.playerView && canEdit() && sceneSky(scene) === "storm") {
            const token = [...scene.tokens].reverse().find((item) => {
              if (item.hidden && state.playerView) return false;
              const span = item.size * scene.grid;
              if (item.kind === "object" || item.kind === "marker" || item.kind === "vehicle") {
                const r = span / 2;
                return (world.x - item.x) ** 2 + (world.y - item.y) ** 2 <= r * r;
              }
              const footY = item.y + span / 2;
              return Math.abs(world.x - item.x) <= span * 0.55 && world.y >= footY - span * 1.7 && world.y <= footY + span * 0.25;
            });
            if (token) {
              state.aimBolt({
                tokenIds: canStrike(token) ? [token.id] : [],
                x: token.x,
                y: token.y,
                label: token.name,
              });
              return;
            }
            const cx = Math.floor(world.x / scene.grid);
            const cy = Math.floor(world.y / scene.grid);
            const cols = Math.ceil(scene.width / scene.grid);
            const rows = Math.ceil(scene.height / scene.grid);
            if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return;
            const hits = scene.tokens.filter(
              (item) =>
                Math.floor(item.x / scene.grid) === cx &&
                Math.floor(item.y / scene.grid) === cy &&
                canStrike(item),
            );
            const center = { x: (cx + 0.5) * scene.grid, y: (cy + 0.5) * scene.grid };
            state.aimBolt({
              tokenIds: hits.map((item) => item.id),
              x: center.x,
              y: center.y,
              label: hits.length > 0 ? hits.map((item) => item.name).join(", ") : "bare ground",
            });
            return;
          }
          if (state.tool === "ping") {
            pingsRef.current.push({ x: world.x, y: world.y, t: performance.now() });
            sharePing(world.x, world.y);
            return;
          }
          if (state.tool === "pen") {
            penRef.current = [world];
            return;
          }
          if (state.tool === "measure") {
            measureRef.current = { a: world, b: world };
            return;
          }
          if (state.tool === "blast") {
            blastRef.current = { ax: world.x, ay: world.y, bx: world.x, by: world.y };
            return;
          }
          if (state.tool === "reveal" || state.tool === "shroud" || state.tool === "paint") {
            const cells = brushCells(scene, world.x, world.y);
            if (state.tool === "paint") paintRef.current = { tile: state.tile, cells };
            else fogRef.current = { mode: state.tool, cells };
            return;
          }
          const token = [...scene.tokens].reverse().find((item) => {
            if (state.playerView && item.hidden) return false;
            const span = item.size * scene.grid;
            if (item.kind === "object" || item.kind === "marker" || item.kind === "vehicle") {
              const r = span / 2;
              return (world.x - item.x) ** 2 + (world.y - item.y) ** 2 <= r * r;
            }
            const footY = item.y + span / 2;
            return Math.abs(world.x - item.x) <= span * 0.55 && world.y >= footY - span * 1.7 && world.y <= footY + span * 0.25;
          });
          if (token) {
            state.select(token.id);
            tokenDrag.current = {
              id: token.id,
              dx: world.x - token.x,
              dy: world.y - token.y,
              ox: token.x,
              oy: token.y,
              x: token.x,
              y: token.y,
            };
          } else {
            const key = cellKey(Math.floor(world.x / scene.grid), Math.floor(world.y / scene.grid));
            const tile = scene.tiles?.[key];
            if (
              !state.playerView &&
              canEdit() &&
              (tile === "door" || tile === "shut" || tile === "secret")
            ) {
              doorTap.current = { key, x: event.clientX, y: event.clientY };
              return;
            }
            state.select(null);
            panRef.current = { x: event.clientX, y: event.clientY };
          }
        }}
        onPointerMove={(event) => {
          const hover = worldFromEvent(event);
          notePointer(hover.x, hover.y);
          if (!pointers.current.has(event.pointerId)) return;
          pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (pointers.current.size >= 2 && pinchRef.current) {
            const pts = [...pointers.current.values()];
            const dist = Math.max(1, Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y));
            const midX = (pts[0]!.x + pts[1]!.x) / 2;
            const midY = (pts[0]!.y + pts[1]!.y) / 2;
            const view = viewRef.current;
            view.zoom = clampZoom(view.zoom * (dist / pinchRef.current.dist));
            const now = worldFromClient(midX, midY, wrapRef.current, view);
            view.x += pinchRef.current.worldX - now.x;
            view.y += pinchRef.current.worldY - now.y;
            pinchRef.current.dist = dist;
            return;
          }
          const world = worldFromEvent(event);
          if (doorTap.current) {
            if (Math.hypot(event.clientX - doorTap.current.x, event.clientY - doorTap.current.y) > 8) {
              panRef.current = { x: event.clientX, y: event.clientY };
              doorTap.current = null;
            }
            return;
          }
          if (panRef.current) {
            const view = viewRef.current;
            view.x -= (event.clientX - panRef.current.x) / view.zoom;
            view.y -= (event.clientY - panRef.current.y) / view.zoom;
            panRef.current = { x: event.clientX, y: event.clientY };
            return;
          }
          if (tokenDrag.current) {
            tokenDrag.current.x = world.x - tokenDrag.current.dx;
            tokenDrag.current.y = world.y - tokenDrag.current.dy;
            return;
          }
          if (penRef.current) {
            const last = penRef.current[penRef.current.length - 1];
            if (!last || Math.hypot(last.x - world.x, last.y - world.y) > 2) penRef.current.push(world);
            return;
          }
          if (measureRef.current) {
            measureRef.current = { ...measureRef.current, b: world };
            return;
          }
          if (blastRef.current) {
            blastRef.current = { ...blastRef.current, bx: world.x, by: world.y };
            return;
          }
          if (fogRef.current || paintRef.current) {
            const scene = activeScene(useTable.getState().campaign);
            const cells = brushCells(scene, world.x, world.y);
            if (paintRef.current) {
              for (const cell of cells) paintRef.current.cells.add(cell);
            }
            if (fogRef.current) {
              for (const cell of cells) fogRef.current.cells.add(cell);
            }
          }
        }}
        onPointerUp={(event) => endPointer(event.pointerId)}
        onPointerCancel={(event) => endPointer(event.pointerId)}
      />
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-bark/90 px-2 py-1 text-xs text-mist tabular-nums">
        <ZoomReadout />
      </div>
      <div className="absolute right-3 bottom-3 flex gap-2">
        <button
          type="button"
          className="press grid size-11 place-items-center rounded-md border border-line bg-bark text-parchment"
          aria-label="Zoom out"
          onClick={() => {
            viewRef.current.zoom = clampZoom(viewRef.current.zoom / 1.15);
            flushCamera();
          }}
        >
          −
        </button>
        <button
          type="button"
          className="press grid size-11 place-items-center rounded-md border border-line bg-bark text-parchment"
          aria-label="Zoom in"
          onClick={() => {
            viewRef.current.zoom = clampZoom(viewRef.current.zoom * 1.15);
            flushCamera();
          }}
        >
          +
        </button>
      </div>
    </div>
  );

  function endPointer(pointerId: number) {
    pointers.current.delete(pointerId);
    if (pointers.current.size < 2) pinchRef.current = null;
    if (pointers.current.size > 0) return;
    const state = useTable.getState();
    if (tokenDrag.current) {
      const drag = tokenDrag.current;
      state.moveToken(drag.id, drag.x, drag.y, { x: drag.ox, y: drag.oy });
      tokenDrag.current = null;
    }
    if (penRef.current) {
      state.addStroke({ id: uid(), points: penRef.current, pen: state.pen, width: 3 });
      penRef.current = null;
    }
    if (fogRef.current) {
      state.paintFog([...fogRef.current.cells], fogRef.current.mode);
      fogRef.current = null;
    }
    if (paintRef.current) {
      state.paintTiles([...paintRef.current.cells], paintRef.current.tile);
      paintRef.current = null;
    }
    if (blastRef.current) {
      state.addBlast({ ...blastRef.current, shape: state.blast });
      blastRef.current = null;
    }
    if (doorTap.current) {
      state.toggleDoor(doorTap.current.key);
      doorTap.current = null;
    }
    measureRef.current = null;
    panRef.current = null;
    dragging.current = false;
    flushCamera();
  }
}

function brushCells(scene: Scene, wx: number, wy: number): Set<string> {
  const cells = new Set<string>();
  const radius = scene.grid * 0.72;
  const cx = Math.floor(wx / scene.grid);
  const cy = Math.floor(wy / scene.grid);
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 1; x <= cx + 1; x++) {
      const ccx = (x + 0.5) * scene.grid;
      const ccy = (y + 0.5) * scene.grid;
      if (Math.hypot(ccx - wx, ccy - wy) <= radius) cells.add(cellKey(x, y));
    }
  }
  if (cells.size === 0) cells.add(cellKey(cx, cy));
  return cells;
}

const TILE_FILL: Partial<Record<TileType, string>> = {
  wall: "#1c1612",
  door: "#6b4630",
  shut: "#6b4630",
  secret: "#1c1612",
  hall: "rgba(20, 16, 12, 0.35)",
  chest: "#8a6430",
  pit: "#070605",
  water: "#1d4c55",
  falls: "#164852",
  stairs: "#3c403c",
  trap: "#5a2420",
  lava: "#6a2414",
  torch: "#2a211c",
  empty: "#0c0a08",
};

function flamePulse(now: number, salt: number, still: boolean): number {
  if (still) return 0.85;
  const wobble = Math.sin(now / 130 + salt) * 0.55 + Math.sin(now / 62 + salt * 1.8) * 0.45;
  return 0.62 + wobble * 0.38;
}

function drawLivingLights(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  tiles: Record<string, TileType>,
  tokens: Token[],
  now: number,
) {
  if (scene.lights === false) return;
  const still = scene.motion === "still" || !motionAllowed();
  const glow = (x: number, y: number, reach: number, salt: number) => {
    if (reach <= 0) return;
    const flick = flamePulse(now, salt, still);
    const radius = reach * scene.grid * (0.92 + flick * 0.08);
    const grad = ctx.createRadialGradient(x, y, 6, x, y, radius);
    grad.addColorStop(0, `rgba(224, 168, 90, ${0.16 * flick})`);
    grad.addColorStop(1, "rgba(224, 168, 90, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const token of tokens) {
    const reach = carriedGlow(token, true);
    glow(token.x, token.y, reach, token.x);
  }
  for (const [key, tile] of Object.entries(tiles)) {
    const reach = tileLightRadius(tile, true);
    if (!reach) continue;
    const [xs, ys] = key.split(",");
    const cx = Number(xs);
    const cy = Number(ys);
    if (Number.isNaN(cx) || Number.isNaN(cy)) continue;
    glow((cx + 0.5) * scene.grid, (cy + 0.5) * scene.grid, reach, cx * 3 + cy);
  }
}

function drawTiles(ctx: CanvasRenderingContext2D, scene: Scene, tiles: Record<string, TileType>, playerView: boolean, now: number) {
  const grid = scene.grid;
  const still = scene.motion === "still" || !motionAllowed();
  for (const [key, raw] of Object.entries(tiles)) {
    if (raw === "floor") continue;
    const tile = playerView && raw === "secret" ? "wall" : raw;
    const [xs, ys] = key.split(",");
    const cx = Number(xs);
    const cy = Number(ys);
    const x = cx * grid;
    const y = cy * grid;
    ctx.fillStyle = TILE_FILL[tile] ?? "#1c1612";
    ctx.fillRect(x + 1, y + 1, grid - 2, grid - 2);
    if (tile === "door" || tile === "shut") {
      ctx.strokeStyle = UI.ember;
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 8, y + 8, grid - 16, grid - 16);
      if (tile === "shut") {
        ctx.beginPath();
        ctx.moveTo(x + 14, y + grid / 2);
        ctx.lineTo(x + grid - 14, y + grid / 2);
        ctx.stroke();
      }
    } else if (tile === "secret") {
      ctx.strokeStyle = UI.gold;
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 8, y + 8, grid - 16, grid - 16);
      ctx.setLineDash([]);
    } else if (tile === "chest") {
      ctx.strokeStyle = UI.gold;
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 14, y + 18, grid - 28, grid - 32);
    } else if (tile === "trap") {
      ctx.strokeStyle = UI.blood;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 10, y + grid - 10);
      ctx.lineTo(x + grid / 2, y + 10);
      ctx.lineTo(x + grid - 10, y + grid - 10);
      ctx.closePath();
      ctx.stroke();
    } else if (tile === "stairs") {
      ctx.strokeStyle = UI.mist;
      ctx.lineWidth = 2;
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(x + 10, y + i * (grid / 4));
        ctx.lineTo(x + grid - 10, y + i * (grid / 4));
        ctx.stroke();
      }
    } else if (tile === "wall") {
      ctx.strokeStyle = "#4a3c30";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, y + 2, grid - 4, grid - 4);
    } else if (tile === "water" || tile === "falls") {
      drawCurrent(ctx, tiles, cx, cy, x, y, grid, now, tile === "falls", still);
    } else if (tile === "lava") {
      const flick = flamePulse(now, cx * 5 + cy, still);
      ctx.fillStyle = `rgba(196, 78, 28, ${0.45 + flick * 0.4})`;
      const inset = 8 + (1 - flick) * 6;
      ctx.fillRect(x + inset, y + inset, grid - inset * 2, grid - inset * 2);
      ctx.fillStyle = `rgba(255, 196, 80, ${0.25 + flick * 0.45})`;
      ctx.beginPath();
      ctx.arc(x + grid * 0.42, y + grid * (0.35 + (still ? 0 : (now / 1400 + cx) % 1) * 0.3), grid * 0.12 * flick, 0, Math.PI * 2);
      ctx.fill();
    } else if (tile === "torch") {
      const flick = flamePulse(now, cx * 4 + cy * 2, still);
      ctx.fillStyle = "#4a3428";
      ctx.fillRect(x + grid * 0.42, y + grid * 0.48, grid * 0.16, grid * 0.36);
      ctx.fillStyle = `rgba(224, 110, 32, ${0.85 * flick})`;
      ctx.beginPath();
      ctx.ellipse(x + grid / 2, y + grid * 0.4, grid * 0.14 * (0.7 + flick * 0.3), grid * 0.24 * flick, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 226, 150, ${0.9 * flick})`;
      ctx.beginPath();
      ctx.ellipse(x + grid / 2, y + grid * 0.42, grid * 0.05, grid * 0.1 * flick, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawCurrent(
  ctx: CanvasRenderingContext2D,
  tiles: Record<string, TileType>,
  cx: number,
  cy: number,
  x: number,
  y: number,
  grid: number,
  now: number,
  falls: boolean,
  still: boolean,
) {
  const wet = (tile: TileType | undefined) => tile === "water" || tile === "falls";
  const vertical =
    falls ||
    (wet(tiles[cellKey(cx, cy - 1)]) || wet(tiles[cellKey(cx, cy + 1)])) &&
      !(wet(tiles[cellKey(cx - 1, cy)]) || wet(tiles[cellKey(cx + 1, cy)]));
  const speed = falls ? 0.55 : 0.28;
  const phase = still ? 0.2 : (now / 1000) * speed;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 2, y + 2, grid - 4, grid - 4);
  ctx.clip();
  for (let i = 0; i < 4; i++) {
    const shift = ((phase + i / 4) % 1) * (grid + 20) - 8;
    ctx.fillStyle = falls ? `rgba(220, 240, 234, ${0.34 + (i % 2) * 0.12})` : `rgba(176, 220, 212, ${0.2 + (i % 2) * 0.08})`;
    if (vertical) ctx.fillRect(x + 6 + i * (grid / 5), y + shift, falls ? 5 : 3, grid * (falls ? 0.55 : 0.4));
    else ctx.fillRect(x + shift, y + 8 + i * (grid / 5), grid * 0.46, falls ? 5 : 3);
  }
  ctx.restore();
}

function drawBlast(ctx: CanvasRenderingContext2D, scene: Scene, blast: Blast, zoom: number) {
  const { ax, ay, bx, by, shape } = blast;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 4) return;
  const feet = (len / scene.grid) * FEET_PER_SQUARE;
  ctx.save();
  ctx.fillStyle = "rgba(224, 138, 60, 0.28)";
  ctx.strokeStyle = UI.gold;
  ctx.lineWidth = 2 / zoom;
  let label = "";
  let lx = (ax + bx) / 2;
  let ly = (ay + by) / 2;
  if (shape === "circle") {
    ctx.beginPath();
    ctx.arc(ax, ay, len, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    label = `${Math.round(feet)} ft`;
    lx = ax;
    ly = ay - 8 / zoom;
  } else if (shape === "square") {
    const x = Math.min(ax, bx);
    const y = Math.min(ay, by);
    ctx.fillRect(x, y, Math.abs(dx), Math.abs(dy));
    ctx.strokeRect(x, y, Math.abs(dx), Math.abs(dy));
    label = `${Math.round((Math.abs(dx) / scene.grid) * FEET_PER_SQUARE)} × ${Math.round((Math.abs(dy) / scene.grid) * FEET_PER_SQUARE)} ft`;
  } else if (shape === "line") {
    const angle = Math.atan2(dy, dx);
    const half = scene.grid / 2;
    ctx.translate(ax, ay);
    ctx.rotate(angle);
    ctx.fillRect(0, -half, len, half * 2);
    ctx.strokeRect(0, -half, len, half * 2);
    label = `${Math.round(feet)} ft`;
  } else {
    const angle = Math.atan2(dy, dx);
    const spread = Math.atan(0.5);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax + Math.cos(angle - spread) * len, ay + Math.sin(angle - spread) * len);
    ctx.lineTo(ax + Math.cos(angle + spread) * len, ay + Math.sin(angle + spread) * len);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    label = `${Math.round(feet)} ft cone`;
  }
  ctx.restore();
  ctx.font = `600 ${14 / zoom}px Outfit, sans-serif`;
  ctx.lineWidth = 4 / zoom;
  ctx.strokeStyle = UI.ink;
  ctx.fillStyle = UI.parchment;
  ctx.strokeText(label, lx, ly);
  ctx.fillText(label, lx, ly);
}

function drawFlourishes(ctx: CanvasRenderingContext2D, now: number, zoom: number) {
  const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const mark of flourishMarks(now)) {
    const age = (now - mark.at) / 1000;
    if (age < 0 || age > 1) continue;
    const alpha = 1 - age;
    const facing = (mark.facing * Math.PI) / 180;
    ctx.save();
    ctx.translate(mark.x, mark.y);
    ctx.rotate(facing);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = UI.gold;
    ctx.fillStyle = "rgba(224, 138, 60, 0.35)";
    ctx.lineWidth = 3 / zoom;
    if (reduce || mark.flourish === "burst" || mark.flourish === "none") {
      ctx.beginPath();
      ctx.arc(0, 0, (16 + age * 70) / zoom, 0, Math.PI * 2);
      ctx.stroke();
    } else if (mark.flourish === "slash") {
      ctx.beginPath();
      ctx.arc(0, 0, 28 / zoom, -0.8, 0.8);
      ctx.stroke();
    } else if (mark.flourish === "glow") {
      ctx.beginPath();
      ctx.arc(0, 0, (20 + age * 24) / zoom, 0, Math.PI * 2);
      ctx.fill();
    } else if (mark.flourish === "bolt") {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -((40 + age * 80) / zoom));
      ctx.stroke();
    } else if (mark.flourish === "rise") {
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc((i - 1) * (10 / zoom), -age * (50 / zoom) - i * 4, 3 / zoom, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

function worldFromClient(
  clientX: number,
  clientY: number,
  wrap: HTMLDivElement | null,
  view: View,
): { x: number; y: number } {
  if (!wrap) return { x: view.x, y: view.y };
  const rect = wrap.getBoundingClientRect();
  return {
    x: (clientX - rect.left - rect.width / 2) / view.zoom + view.x,
    y: (clientY - rect.top - rect.height / 2) / view.zoom + view.y,
  };
}

function ZoomReadout() {
  const zoom = useTable((state) => Math.round(activeScene(state.campaign).camera.zoom * 100));
  return <span>{zoom}%</span>;
}
