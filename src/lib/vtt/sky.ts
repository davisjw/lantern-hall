import type { Scene, Sky, Theme } from "./types.ts";

export function outdoorTheme(theme: Theme): boolean {
  return theme === "wild" || theme === "deck" || theme === "shore" || theme === "snow";
}

/** Null indoors. Outdoor scenes with no setting read as clear. */
export function sceneSky(scene: Pick<Scene, "theme" | "sky">): Sky | null {
  if (!outdoorTheme(scene.theme)) return null;
  if (scene.sky === "moon" || scene.sky === "storm") return scene.sky;
  return "clear";
}

export interface BoltAim {
  tokenIds: string[];
  x: number;
  y: number;
  label: string;
}

export interface BoltFlash {
  sceneId: string;
  x: number;
  y: number;
  at: number;
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function mulberry(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Clouds, moonlight, or a storm wash. `still` freezes the drift. Does not deal damage. */
export function drawSky(ctx: CanvasRenderingContext2D, scene: Scene, now: number, still: boolean): void {
  const sky = sceneSky(scene);
  if (!sky) return;
  const t = still ? 0 : now;
  const rand = mulberry(hash(`${scene.id}:${sky}`));
  const w = scene.width;
  const h = scene.height;

  if (sky === "moon") {
    ctx.fillStyle = "rgba(16, 28, 52, 0.2)";
    ctx.fillRect(0, 0, w, h);
  } else if (sky === "storm") {
    ctx.fillStyle = "rgba(12, 16, 28, 0.28)";
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = "rgba(176, 198, 206, 0.07)";
    ctx.fillRect(0, 0, w, h);
  }

  const count = sky === "storm" ? 8 : 6;
  const speed = sky === "storm" ? 0.022 : sky === "moon" ? 0.007 : 0.012;
  for (let i = 0; i < count; i++) {
    const phase = rand() * (w + 500);
    const by = rand() * h * (sky === "storm" ? 0.85 : 0.62);
    const rw = 160 + rand() * (sky === "storm" ? 340 : 240);
    const rh = 40 + rand() * (sky === "storm" ? 70 : 48);
    const span = w + 500;
    const x = ((phase + t * speed) % span + span) % span - 220;
    const y = by + (still ? 0 : Math.sin(t / 2600 + i) * 10);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, rh / rw);
    const g = ctx.createRadialGradient(0, 0, rw * 0.08, 0, 0, rw);
    if (sky === "storm") {
      g.addColorStop(0, "rgba(22, 28, 40, 0.62)");
      g.addColorStop(0.55, "rgba(22, 28, 40, 0.28)");
      g.addColorStop(1, "rgba(22, 28, 40, 0)");
    } else if (sky === "moon") {
      g.addColorStop(0, "rgba(214, 218, 226, 0.2)");
      g.addColorStop(1, "rgba(214, 218, 226, 0)");
    } else {
      g.addColorStop(0, "rgba(244, 236, 220, 0.34)");
      g.addColorStop(1, "rgba(244, 236, 220, 0)");
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rw, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (sky !== "moon") return;
  const mx = w * 0.58;
  const my = h * 0.22;
  const r = scene.grid * 1.2;
  const glow = ctx.createRadialGradient(mx, my, r * 0.2, mx, my, r * 4);
  glow.addColorStop(0, "rgba(244, 236, 214, 0.42)");
  glow.addColorStop(1, "rgba(244, 236, 214, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(mx, my, r * 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f4ecd6";
  ctx.beginPath();
  ctx.arc(mx, my, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(168, 158, 136, 0.45)";
  ctx.beginPath();
  ctx.ellipse(mx - r * 0.28, my - r * 0.08, r * 0.32, r * 0.2, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(mx + r * 0.22, my + r * 0.18, r * 0.16, r * 0.12, 0.4, 0, Math.PI * 2);
  ctx.fill();
}

/** Screen-space brightness for a storm. Zero when the map is still. Never damages anyone. */
export function stormWash(now: number, scene: Scene, still: boolean): number {
  if (still || sceneSky(scene) !== "storm") return 0;
  const period = 8000 + (hash(scene.id) % 3500);
  const phase = now % period;
  const span = 260;
  if (phase > span) return 0;
  const u = phase / span;
  const bell = u < 0.16 ? u / 0.16 : (1 - (u - 0.16) / 0.84) ** 1.5;
  return bell * 0.38;
}

/** A bolt the keeper already confirmed. Fades. Does not apply damage. */
export function drawBolt(
  ctx: CanvasRenderingContext2D,
  flash: BoltFlash,
  now: number,
  zoom: number,
  reduced: boolean,
): void {
  const age = now - flash.at;
  if (age < 0 || age > 680) return;
  const alpha = 1 - age / 680;
  const x = flash.x;
  const y = flash.y;
  const top = y - 560;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x + (reduced ? 0 : Math.sin(flash.at) * 14), top);
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    const yy = top + ((y - top) * i) / steps;
    const end = i === steps;
    const jitter = reduced || end ? 0 : Math.sin(flash.at * 0.013 + i * 1.7) * 42;
    ctx.lineTo(x + jitter, yy);
  }
  ctx.strokeStyle = `rgba(170, 204, 255, ${0.9 * alpha})`;
  ctx.lineWidth = 6 / zoom;
  ctx.stroke();
  ctx.strokeStyle = `rgba(255, 250, 236, ${alpha})`;
  ctx.lineWidth = 2 / zoom;
  ctx.stroke();
  const glow = ctx.createRadialGradient(x, y, 4, x, y, 110);
  glow.addColorStop(0, `rgba(255, 248, 220, ${0.65 * alpha})`);
  glow.addColorStop(1, "rgba(255, 248, 220, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 110, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
