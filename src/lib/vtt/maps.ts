import { gridInk } from "./palette";
import type { Scene, Theme } from "./types";

function hash(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1440662683);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, inner: string) {
  const g = ctx.createRadialGradient(x, y, r * 0.05, x, y, r);
  g.addColorStop(0, inner);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function specks(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, n: number, alpha: number) {
  for (let i = 0; i < n; i++) {
    const x = hash(i, 3, seed) * w;
    const y = hash(i, 7, seed) * h;
    const a = alpha * (0.35 + hash(i, 9, seed));
    ctx.fillStyle = hash(i, 1, seed) > 0.5 ? `rgba(255,244,220,${a})` : `rgba(0,0,0,${a})`;
    const s = 1 + hash(i, 5, seed) * 2.2;
    ctx.fillRect(x, y, s, s);
  }
}

function frame(ctx: CanvasRenderingContext2D, w: number, h: number, inset: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, inset);
  ctx.fillRect(0, h - inset, w, inset);
  ctx.fillRect(0, 0, inset, h);
  ctx.fillRect(w - inset, 0, inset, h);
}

function paintTavern(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#5c3d28";
  ctx.fillRect(0, 0, w, h);
  const plank = 22;
  for (let y = 0; y < h; y += plank) {
    const shade = 0.86 + hash(0, y, 2) * 0.22;
    ctx.fillStyle = `rgb(${Math.floor(108 * shade)}, ${Math.floor(72 * shade)}, ${Math.floor(46 * shade)})`;
    ctx.fillRect(0, y, w, plank - 1);
    ctx.strokeStyle = "rgba(30,16,8,0.35)";
    ctx.strokeRect(0, y, w, plank);
    for (let k = 0; k < 8; k++) {
      const x = hash(k, y, 4) * w;
      ctx.fillStyle = "rgba(40,22,10,0.25)";
      ctx.beginPath();
      ctx.ellipse(x, y + plank / 2, 10 + hash(k, y, 5) * 18, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  specks(ctx, w, h, 11, 900, 0.04);
  frame(ctx, w, h, 52, "#2a1c12");
  ctx.strokeStyle = "#6a4a30";
  ctx.lineWidth = 8;
  ctx.strokeRect(56, 56, w - 112, h - 112);

  ctx.fillStyle = "#3a2618";
  ctx.fillRect(180, 90, w - 420, 150);
  ctx.fillStyle = "#6b4630";
  ctx.fillRect(180, 90, w - 420, 16);
  for (let i = 0; i < 14; i++) {
    const x = 230 + i * 110;
    ctx.fillStyle = i % 3 === 0 ? "#6e2e2a" : i % 3 === 1 ? "#2f4a38" : "#c9a15a";
    ctx.fillRect(x, 112, 16, 42);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(x + 3, 116, 4, 28);
  }

  const tables: Array<[number, number, number]> = [
    [820, 820, 150],
    [1420, 980, 120],
    [520, 1080, 90],
  ];
  for (const [x, y, r] of tables) {
    ctx.fillStyle = "rgba(20,12,8,0.35)";
    ctx.beginPath();
    ctx.ellipse(x, y + 18, r, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#6e4b32";
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#d7b07a";
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  ctx.fillStyle = "#6d2a2e";
  roundRect(ctx, 620, 700, 420, 280, 18);
  ctx.fill();
  ctx.strokeStyle = "#e6c27a";
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = "rgba(244,236,220,0.25)";
  ctx.strokeRect(648, 728, 364, 224);

  ctx.fillStyle = "#3e3a38";
  ctx.fillRect(90, 980, 220, 280);
  ctx.fillStyle = "#2a2726";
  ctx.fillRect(120, 1040, 160, 180);
  glow(ctx, 200, 1160, 220, "rgba(224,138,60,0.55)");
  glow(ctx, 820, 760, 340, "rgba(255,196,110,0.16)");

  ctx.fillStyle = "#4a3424";
  ctx.fillRect(w - 150, 520, 70, 220);
  ctx.fillStyle = "#1a120e";
  ctx.fillRect(w - 140, 540, 50, 180);
  ctx.fillStyle = "#c9a15a";
  ctx.fillRect(w - 128, 620, 12, 28);
}

function paintDungeon(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#2c3036";
  ctx.fillRect(0, 0, w, h);
  const cell = 64;
  for (let y = 0; y < h; y += cell) {
    for (let x = 0; x < w; x += cell) {
      const n = hash(x, y, 8);
      const shade = 48 + Math.floor(n * 28);
      ctx.fillStyle = `rgb(${shade + 4}, ${shade + 6}, ${shade + 8})`;
      const jx = (hash(x, y, 3) - 0.5) * 6;
      const jy = (hash(x, y, 4) - 0.5) * 6;
      ctx.fillRect(x + 3 + jx, y + 3 + jy, cell - 8, cell - 8);
    }
  }
  specks(ctx, w, h, 19, 700, 0.05);
  const pillars: Array<[number, number]> = [
    [480, 420],
    [480, 1100],
    [1560, 420],
    [1560, 1100],
  ];
  for (const [x, y] of pillars) {
    ctx.fillStyle = "#1c1e22";
    ctx.beginPath();
    ctx.arc(x, y, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#5c636e";
    ctx.lineWidth = 8;
    ctx.stroke();
  }
  glow(ctx, 320, 280, 180, "rgba(224,138,60,0.35)");
  glow(ctx, 1760, 300, 160, "rgba(224,138,60,0.28)");
  ctx.fillStyle = "rgba(70, 110, 120, 0.35)";
  ctx.beginPath();
  ctx.ellipse(1040, 860, 180, 70, 0.2, 0, Math.PI * 2);
  ctx.fill();
  frame(ctx, w, h, 36, "#16181c");
}

function paintWild(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#35543a";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 80; i++) {
    const x = hash(i, 2, 21) * w;
    const y = hash(i, 4, 21) * h;
    const r = 40 + hash(i, 6, 21) * 120;
    ctx.fillStyle = hash(i, 8, 21) > 0.5 ? "rgba(40,80,46,0.45)" : "rgba(90,120,60,0.28)";
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.7, hash(i, 1, 21) * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#6a5340";
  ctx.beginPath();
  ctx.moveTo(-20, h * 0.72);
  ctx.quadraticCurveTo(w * 0.3, h * 0.5, w * 0.55, h * 0.62);
  ctx.quadraticCurveTo(w * 0.8, h * 0.74, w + 20, h * 0.48);
  ctx.lineTo(w + 20, h * 0.62);
  ctx.quadraticCurveTo(w * 0.7, h * 0.9, w * 0.3, h * 0.7);
  ctx.closePath();
  ctx.fill();

  const trees: Array<[number, number, number]> = [
    [180, 220, 90],
    [360, 180, 70],
    [220, 480, 80],
    [1760, 240, 100],
    [1880, 520, 80],
    [1600, 200, 60],
    [240, 1280, 110],
    [1840, 1200, 90],
    [1500, 1360, 70],
  ];
  for (const [x, y, r] of trees) {
    ctx.fillStyle = "#1e3424";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2f5238";
    ctx.beginPath();
    ctx.arc(x - r * 0.2, y - r * 0.15, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#5a3e28";
    ctx.fillRect(x - 8, y + r * 0.4, 16, r * 0.55);
  }

  ctx.fillStyle = "#1d4c55";
  ctx.beginPath();
  ctx.ellipse(1020, 760, 210, 120, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(180, 220, 210, 0.35)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(1000, 740, 120, 40, -0.4, 0, Math.PI * 1.4);
  ctx.stroke();
  glow(ctx, 1020, 760, 280, "rgba(180, 220, 255, 0.12)");

  ctx.fillStyle = "#8d8a84";
  ctx.beginPath();
  ctx.moveTo(1480, 700);
  ctx.lineTo(1540, 560);
  ctx.lineTo(1605, 710);
  ctx.closePath();
  ctx.fill();
  specks(ctx, w, h, 23, 500, 0.04);
}

function paintDeck(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#1c4c56";
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 28) {
    ctx.fillStyle = `rgba(255,255,255,${0.03 + hash(1, y, 6) * 0.04})`;
    ctx.fillRect(0, y, w, 10);
  }
  ctx.fillStyle = "#6b4e34";
  roundRect(ctx, 120, 80, w - 240, h - 160, 28);
  ctx.fill();
  for (let x = 140; x < w - 140; x += 36) {
    ctx.strokeStyle = "rgba(30,16,8,0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, 90);
    ctx.lineTo(x, h - 90);
    ctx.stroke();
    const knotY = 120 + hash(x, 2, 9) * (h - 280);
    ctx.fillStyle = "rgba(40,22,10,0.3)";
    ctx.beginPath();
    ctx.ellipse(x, knotY, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#3a2a1c";
  ctx.lineWidth = 18;
  ctx.strokeRect(130, 90, w - 260, h - 180);
  ctx.fillStyle = "#4a3424";
  ctx.beginPath();
  ctx.arc(w / 2, h / 2 - 40, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(w / 2 - 8, 160, 16, h / 2 - 180);
  glow(ctx, 280, h - 220, 90, "rgba(224,138,60,0.4)");
  ctx.strokeStyle = "#cbbba6";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(300, h - 200, 36, 0, Math.PI * 1.7);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(330, h - 180, 24, 0.4, Math.PI * 1.8);
  ctx.stroke();
}

function paintCrypt(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#2a2c2a";
  ctx.fillRect(0, 0, w, h);
  const tile = 128;
  for (let y = 0; y < h; y += tile) {
    for (let x = 0; x < w; x += tile) {
      const alt = (x / tile + y / tile) % 2 === 0;
      ctx.fillStyle = alt ? "#343632" : "#2e312e";
      ctx.fillRect(x + 6, y + 6, tile - 12, tile - 12);
      ctx.strokeStyle = "rgba(0,0,0,0.35)";
      ctx.strokeRect(x + 6, y + 6, tile - 12, tile - 12);
    }
  }
  const tombs: Array<[number, number]> = [
    [420, 480],
    [420, 980],
    [1280, 480],
    [1280, 980],
  ];
  for (const [x, y] of tombs) {
    ctx.fillStyle = "#3e423e";
    roundRect(ctx, x, y, 280, 120, 8);
    ctx.fill();
    ctx.strokeStyle = "#8d8a78";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "rgba(244,236,220,0.18)";
    ctx.fillRect(x + 40, y + 48, 200, 8);
  }
  ctx.fillStyle = "#1e201e";
  for (const [x, y] of [
    [180, 240],
    [180, 1240],
    [1860, 240],
    [1860, 1240],
  ] as Array<[number, number]>) {
    ctx.beginPath();
    ctx.arc(x, y, 36, 0, Math.PI * 2);
    ctx.fill();
  }
  glow(ctx, w / 2, h / 2, 420, "rgba(126, 180, 140, 0.16)");
  specks(ctx, w, h, 31, 400, 0.05);
}

function paintParchment(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#e7dcc4";
  ctx.fillRect(0, 0, w, h);
  specks(ctx, w, h, 41, 1400, 0.05);
  ctx.strokeStyle = "rgba(120, 80, 40, 0.15)";
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, w - 96, h - 96);
  glow(ctx, 180, 160, 200, "rgba(180, 80, 40, 0.06)");
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function paintShore(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#d2b48a";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(120, 90, 50, ${0.08 + hash(i, 2, 8) * 0.1})`;
    ctx.beginPath();
    ctx.ellipse(hash(i, 4, 8) * w, hash(i, 6, 8) * h * 0.62, 30 + hash(i, 1, 8) * 80, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#1a5c68";
  ctx.beginPath();
  ctx.moveTo(0, h * 0.62);
  ctx.quadraticCurveTo(w * 0.25, h * 0.56, w * 0.5, h * 0.64);
  ctx.quadraticCurveTo(w * 0.75, h * 0.72, w, h * 0.58);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.fill();
  ctx.strokeStyle = "rgba(244, 236, 220, 0.45)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.62);
  ctx.quadraticCurveTo(w * 0.25, h * 0.56, w * 0.5, h * 0.64);
  ctx.quadraticCurveTo(w * 0.75, h * 0.72, w, h * 0.58);
  ctx.stroke();
  ctx.fillStyle = "#6e5840";
  ctx.beginPath();
  ctx.ellipse(w * 0.72, h * 0.48, 70, 28, 0.2, 0, Math.PI * 2);
  ctx.fill();
  specks(ctx, w, h * 0.6, 12, 300, 0.04);
}

function paintSewer(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#2c2824";
  ctx.fillRect(0, 0, w, h);
  const brick = 48;
  for (let y = 0; y < h; y += brick) {
    const offset = (y / brick) % 2 === 0 ? 0 : brick / 2;
    for (let x = -brick; x < w; x += brick) {
      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.strokeRect(x + offset, y, brick - 2, brick - 4);
      ctx.fillStyle = hash(x, y, 3) > 0.5 ? "#3a342e" : "#332e2a";
      ctx.fillRect(x + offset + 2, y + 2, brick - 6, brick - 8);
    }
  }
  ctx.fillStyle = "#14282c";
  ctx.fillRect(0, h * 0.42, w, h * 0.18);
  ctx.strokeStyle = "rgba(126, 165, 106, 0.25)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.46);
  ctx.lineTo(w, h * 0.5);
  ctx.stroke();
  glow(ctx, w * 0.3, h * 0.2, 160, "rgba(126, 165, 106, 0.12)");
  specks(ctx, w, h, 18, 250, 0.05);
}

function paintForge(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#3a322c";
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 96) {
    for (let x = 0; x < w; x += 96) {
      ctx.fillStyle = hash(x, y, 5) > 0.5 ? "#443c36" : "#322c28";
      ctx.fillRect(x + 4, y + 4, 88, 88);
    }
  }
  ctx.fillStyle = "#2a2420";
  roundRect(ctx, w * 0.15, h * 0.55, w * 0.7, 80, 6);
  ctx.fill();
  ctx.fillStyle = "#1c1816";
  ctx.fillRect(w * 0.62, h * 0.42, 36, h * 0.2);
  glow(ctx, w * 0.28, h * 0.38, 220, "rgba(224, 90, 30, 0.28)");
  glow(ctx, w * 0.7, h * 0.3, 140, "rgba(224, 138, 60, 0.2)");
  specks(ctx, w, h, 9, 200, 0.06);
}

function paintSnow(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#d5dde6";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = `rgba(190, 205, 216, ${0.35 + hash(i, 2, 14) * 0.4})`;
    ctx.beginPath();
    ctx.ellipse(hash(i, 3, 14) * w, hash(i, 5, 14) * h, 80 + hash(i, 1, 14) * 160, 30, hash(i, 7, 14), 0, Math.PI * 2);
    ctx.fill();
  }
  const pines: Array<[number, number, number]> = [
    [240, 280, 90],
    [520, 180, 70],
    [1680, 240, 110],
    [1840, 520, 80],
    [300, 1100, 100],
    [1700, 1200, 90],
  ];
  for (const [x, y, r] of pines) {
    ctx.fillStyle = "#2c4034";
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r * 0.7, y + r * 0.4);
    ctx.lineTo(x - r * 0.7, y + r * 0.4);
    ctx.fill();
    ctx.fillStyle = "#5a3e28";
    ctx.fillRect(x - 6, y + r * 0.35, 12, r * 0.35);
  }
  specks(ctx, w, h, 16, 700, 0.08);
}

function paintTemple(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#d9d0be";
  ctx.fillRect(0, 0, w, h);
  const tile = 128;
  for (let y = 0; y < h; y += tile) {
    for (let x = 0; x < w; x += tile) {
      const alt = (x / tile + y / tile) % 2 === 0;
      ctx.fillStyle = alt ? "#e4dcc8" : "#d4cbb8";
      ctx.fillRect(x + 4, y + 4, tile - 8, tile - 8);
    }
  }
  ctx.fillStyle = "#c4b8a0";
  for (const x of [280, 560, 1480, 1760]) {
    ctx.fillRect(x, 180, 48, h - 360);
    ctx.fillRect(x - 16, 160, 80, 28);
  }
  ctx.fillStyle = "#b7a88e";
  roundRect(ctx, w / 2 - 180, h / 2 - 80, 360, 160, 8);
  ctx.fill();
  glow(ctx, w / 2, h * 0.28, 260, "rgba(230, 194, 122, 0.16)");
}

const painters: Record<Theme, (ctx: CanvasRenderingContext2D, w: number, h: number) => void> = {
  tavern: paintTavern,
  dungeon: paintDungeon,
  wild: paintWild,
  deck: paintDeck,
  crypt: paintCrypt,
  parchment: paintParchment,
  shore: paintShore,
  sewer: paintSewer,
  forge: paintForge,
  snow: paintSnow,
  temple: paintTemple,
};

const cache = new Map<string, HTMLCanvasElement>();

export function sceneBackground(scene: Pick<Scene, "theme" | "width" | "height">): HTMLCanvasElement {
  const key = `${scene.theme}:${scene.width}:${scene.height}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = scene.width;
  canvas.height = scene.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  painters[scene.theme](ctx, scene.width, scene.height);
  cache.set(key, canvas);
  return canvas;
}

export function paintGrid(
  ctx: CanvasRenderingContext2D,
  scene: Pick<Scene, "theme" | "width" | "height" | "grid" | "showGrid">,
) {
  if (!scene.showGrid) return;
  const ink = gridInk(scene.theme);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, scene.width, scene.height);
  ctx.clip();
  ctx.lineWidth = 1;
  ctx.strokeStyle = ink;
  ctx.beginPath();
  for (let x = 0; x <= scene.width; x += scene.grid) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, scene.height);
  }
  for (let y = 0; y <= scene.height; y += scene.grid) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(scene.width, y + 0.5);
  }
  ctx.stroke();
  ctx.strokeStyle = scene.theme === "parchment" ? "rgba(28,20,12,0.45)" : "rgba(244,236,220,0.38)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let x = 0; x <= scene.width; x += scene.grid * 5) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, scene.height);
  }
  for (let y = 0; y <= scene.height; y += scene.grid * 5) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(scene.width, y + 0.5);
  }
  ctx.stroke();
  ctx.restore();
}
