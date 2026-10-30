import * as THREE from "three";
import { figurePoseFor, figureSample, figureSrc, motionAllowed, poseElapsed, shippedFigure, type FigurePose } from "./icons";
import { TOKEN_FILL } from "./palette";
import { outdoorTheme, sceneSky } from "./sky";
import {
  LAVA_Y,
  WATER_Y,
  aimPose,
  buildElevation,
  fallEase,
  fallsFragment,
  fallsVertex,
  flowDir,
  lavaFragment,
  lavaVertex,
  planFall,
  shoreAt,
  waterFragment,
  waterVertex,
  type Elevation,
} from "./surfaces";
import type { Scene, Theme, TileType, Token } from "./types";
import { cellKey } from "./types";
import { terrainTextures } from "./terraintex";
import { carriedGlow, cellShade, lightLevel, tableFog } from "./vision";

const dummy = new THREE.Object3D();
const color = new THREE.Color();
const texCache = new Map<string, THREE.Texture>();
const loader = new THREE.TextureLoader();

type SurfaceMaps = {
  earth: THREE.Texture;
  earthNormal: THREE.Texture;
  snow: THREE.Texture;
  snowNormal: THREE.Texture;
  stone: THREE.Texture;
  stoneNormal: THREE.Texture;
  floorStone: THREE.Texture;
  floorStoneNormal: THREE.Texture;
  wall: THREE.Texture;
  wallNormal: THREE.Texture;
  wood: THREE.Texture;
  woodNormal: THREE.Texture;
  floorWood: THREE.Texture;
  floorWoodNormal: THREE.Texture;
  wideWood: THREE.Texture;
  wideWoodNormal: THREE.Texture;
};

let surfaceMaps: SurfaceMaps | null = null;

function repeatTexture(data: Uint8Array, size: number, colorSpace: THREE.ColorSpace, rx: number, ry: number): THREE.Texture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = colorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 1;
  tex.repeat.set(rx, ry);
  tex.needsUpdate = true;
  return tex;
}

function sharpen(mat: THREE.MeshStandardMaterial) {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace("texture2D( map, vMapUv )", "texture2D( map, vMapUv, -1.2 )")
      .replaceAll("texture2D( normalMap, vNormalMapUv )", "texture2D( normalMap, vNormalMapUv, -0.8 )");
  };
}

function maps(): SurfaceMaps {
  if (surfaceMaps) return surfaceMaps;
  const size = 256;
  const made = terrainTextures(size);
  const linear = THREE.LinearSRGBColorSpace;
  const srgb = THREE.SRGBColorSpace;
  const tex = (data: Uint8Array, space: THREE.ColorSpace, rx: number, ry: number) => repeatTexture(data, size, space, rx, ry);
  surfaceMaps = {
    earth: tex(made.earth.albedo, srgb, 1, 1),
    earthNormal: tex(made.earth.normal, linear, 1, 1),
    snow: tex(made.snow.albedo, srgb, 1, 1),
    snowNormal: tex(made.snow.normal, linear, 1, 1),
    stone: tex(made.stone.albedo, srgb, 2, 2),
    stoneNormal: tex(made.stone.normal, linear, 2, 2),
    floorStone: tex(made.stone.albedo, srgb, 1, 1),
    floorStoneNormal: tex(made.stone.normal, linear, 1, 1),
    wall: tex(made.stone.albedo, srgb, 2, 5),
    wallNormal: tex(made.stone.normal, linear, 2, 5),
    wood: tex(made.wood.albedo, srgb, 1, 2),
    woodNormal: tex(made.wood.normal, linear, 1, 2),
    floorWood: tex(made.wood.albedo, srgb, 1, 1),
    floorWoodNormal: tex(made.wood.normal, linear, 1, 1),
    wideWood: tex(made.wood.albedo, srgb, 16, 2),
    wideWoodNormal: tex(made.wood.normal, linear, 16, 2),
  };
  return surfaceMaps;
}

function grainMaterial(
  colorHex: number,
  albedo: THREE.Texture,
  normal: THREE.Texture,
  roughness: number,
  metalness = 0,
  normalScale = 1.05,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    map: albedo,
    normalMap: normal,
    roughness,
    metalness,
  });
  mat.normalScale.set(normalScale, normalScale);
  mat.userData.keepMap = true;
  sharpen(mat);
  return mat;
}

export type WalkBuild = {
  root: THREE.Group;
  sky: THREE.Mesh | null;
  figures: THREE.Group;
  flames: THREE.Object3D[];
  pulse: THREE.PointLight[];
  water?: THREE.ShaderMaterial;
  lava?: THREE.ShaderMaterial;
  falls?: THREE.ShaderMaterial;
  skyMat?: THREE.ShaderMaterial;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  exposure: number;
  /** Fill that stays on when carried lights are doused. Not stacked a second time by the walker. */
  ambientIntensity: number;
  indoor: boolean;
  veil: THREE.Mesh;
  dispose: () => void;
};

type Look = {
  ground: number;
  path: number;
  wall: number;
  water: number;
  waterDeep: number;
  tree: number;
  trunk: number;
  fog: number;
  zenith: number;
  horizon: number;
  sun: number;
  indoor: boolean;
};

function cellHash(x: number, z: number): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileAt(tiles: Record<string, TileType>, x: number, z: number): TileType {
  return tiles[`${x},${z}`] ?? "floor";
}

function nearBlocked(tiles: Record<string, TileType>, x: number, z: number): boolean {
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tile = tileAt(tiles, x + dx, z + dz);
      if (tile === "water" || tile === "falls" || tile === "lava" || tile === "hall" || tile === "pit") return true;
    }
  }
  return false;
}

function lookFor(theme: Theme, sky: "clear" | "moon" | "storm" | null): Look {
  const outdoor = outdoorTheme(theme) || theme === "temple";
  const base: Look = {
    ground: 0x5a4636,
    path: 0x6e5a40,
    wall: 0x3a2c24,
    water: 0x2f7f8c,
    waterDeep: 0x12343c,
    tree: 0x2c6a3c,
    trunk: 0x5a3a24,
    fog: 0x1a140f,
    zenith: 0x87b0cc,
    horizon: 0xf0e2c8,
    sun: 0xffe0b8,
    indoor: !outdoor,
  };
  if (theme === "tavern") return { ...base, ground: 0x7a5236, path: 0x8b6240, wall: 0x3a2618, fog: 0x140e0c };
  if (theme === "dungeon") return { ...base, ground: 0x4a4944, wall: 0x2a2926, fog: 0x10100e, tree: 0x3a4038 };
  if (theme === "crypt") return { ...base, ground: 0x6a655c, wall: 0x3e3c36, fog: 0x10120f, water: 0x3d6a58, waterDeep: 0x14241c };
  if (theme === "sewer") return { ...base, ground: 0x4a4038, wall: 0x5c4036, water: 0x3e7a48, waterDeep: 0x14301c, fog: 0x10140f };
  if (theme === "forge") return { ...base, ground: 0x3a332e, wall: 0x241c18, fog: 0x140c0a, water: 0xff6a1a, waterDeep: 0x4a1404 };
  if (theme === "parchment") return { ...base, ground: 0xc4aa78, wall: 0x6a5030, fog: 0x24180f };
  if (theme === "wild") return applySky({ ...base, ground: 0x4a6240, path: 0x6e6248, wall: 0x4a5a40, tree: 0x3d6a45, fog: 0x9bb0c4, zenith: 0x7eb0d4, horizon: 0xf2e4cc }, sky);
  if (theme === "deck") return applySky({ ...base, ground: 0x8a6240, wall: 0x4a3424, water: 0x1c6e86, waterDeep: 0x0c3040, fog: 0x8eb4c8, zenith: 0x6aa4d0, horizon: 0xf3e6d0 }, sky);
  if (theme === "shore") return applySky({ ...base, ground: 0xd2bc90, path: 0xb7a078, wall: 0x6a5c4c, water: 0x1f86a0, waterDeep: 0x0e4a58, tree: 0x3e6a40, fog: 0xc5d4c8, zenith: 0x7eb6dc, horizon: 0xf6ead4 }, sky);
  if (theme === "snow") return applySky({ ...base, ground: 0xe7eef6, path: 0xb7c4d4, wall: 0x8aa0b4, water: 0x9ec8dc, waterDeep: 0x4a7890, tree: 0x1a3a30, trunk: 0x4a3428, fog: 0xd5e0ea, zenith: 0xb9c8dc, horizon: 0xf7f4ef }, sky);
  if (theme === "temple") return { ...base, ground: 0xe4dcc8, wall: 0xf3eee4, path: 0xd4c8ae, tree: 0x6a8a62, fog: 0xd5dbe4, zenith: 0xc5d4e4, horizon: 0xf7f1e6, indoor: false };
  return base;
}

function applySky(look: Look, sky: "clear" | "moon" | "storm" | null): Look {
  if (!sky || sky === "clear") return look;
  if (sky === "moon") return { ...look, zenith: 0x243656, horizon: 0x8ea0be, fog: 0x6e86a4, sun: 0xd5e2f4 };
  return { ...look, zenith: 0x2a3344, horizon: 0x6a7588, fog: 0x596478, sun: 0xc5ceda };
}

function place(mesh: THREE.InstancedMesh, index: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0) {
  dummy.position.set(x, y, z);
  dummy.rotation.set(0, ry, 0);
  dummy.scale.set(sx, sy, sz);
  dummy.updateMatrix();
  mesh.setMatrixAt(index, dummy.matrix);
}

function touchingTiles(tiles: Record<string, TileType>, x: number, z: number, cols: number, rows: number) {
  const eps = 1e-3;
  const seen = new Set<string>();
  let water = 0;
  let lava = 0;
  let pit = 0;
  let n = 0;
  for (const fx of [x - eps, x + eps]) {
    for (const fz of [z - eps, z + eps]) {
      const cx = Math.floor(fx);
      const cz = Math.floor(fz);
      if (cx < 0 || cz < 0 || cx >= cols || cz >= rows) continue;
      const key = `${cx},${cz}`;
      if (seen.has(key)) continue;
      seen.add(key);
      n += 1;
      const tile = tileAt(tiles, cx, cz);
      if (tile === "water" || tile === "falls") water += 1;
      else if (tile === "lava") lava += 1;
      else if (tile === "pit") pit += 1;
    }
  }
  return { water, lava, pit, n };
}

function sampleGround(
  theme: Theme,
  look: Look,
  tiles: Record<string, TileType>,
  x: number,
  z: number,
  cols: number,
  rows: number,
  field: Elevation,
): { y: number; hex: number } {
  const cx = Math.min(cols - 1, Math.max(0, Math.floor(x)));
  const cz = Math.min(rows - 1, Math.max(0, Math.floor(z)));
  const tile = tileAt(tiles, cx, cz);
  const n = cellHash(cx, cz);
  let y = (n - 0.5) * (look.indoor ? 0.04 : theme === "snow" ? 0.28 : theme === "shore" ? 0.12 : 0.2);
  y += Math.sin(x * 0.35) * Math.cos(z * 0.28) * (look.indoor ? 0 : 0.08);
  let hex = tile === "hall" ? look.path : look.ground;
  if (theme === "tavern" || theme === "deck") {
    y = 0;
    hex = Math.floor(z * 2) % 2 === 0 ? look.ground : look.path;
    return { y, hex };
  }
  if (!look.indoor) {
    y = field.groundAt(x, z);
    if (tile === "water" || tile === "falls") {
      color.setHex(0x4e4940);
      color.offsetHSL(0, 0, (cellHash(Math.floor(x * 2), Math.floor(z * 2)) - 0.5) * 0.12);
      hex = color.getHex();
    } else if (y > 0.4) {
      color.setHex(hex);
      color.lerp(new THREE.Color(0x6d665c), Math.min(0.72, (y - 0.4) / 0.75));
      hex = color.getHex();
    } else {
      color.setHex(hex);
      color.offsetHSL(0, 0, (n - 0.5) * 0.08);
      hex = color.getHex();
    }
    return { y, hex };
  }
  const touch = touchingTiles(tiles, x, z, cols, rows);
  if (touch.n > 0 && touch.pit === touch.n) {
    y = -0.95;
    hex = 0x100e0c;
  } else if (touch.pit > 0) {
    y = -0.28;
    hex = 0x1a1410;
  } else if (touch.n > 0 && touch.lava === touch.n) {
    y = -0.02;
    hex = 0x1c0c08;
  } else if (touch.lava > 0) {
    y = 0;
    hex = 0x5a3220;
  } else if (touch.n > 0 && touch.water === touch.n) {
    y = -0.22;
    color.setHex(look.waterDeep);
    color.lerp(new THREE.Color(0x5a564c), 0.7);
    color.offsetHSL(0, 0, (cellHash(Math.floor(x * 2), Math.floor(z * 2)) - 0.5) * 0.2);
    hex = color.getHex();
  } else if (touch.water > 0) {
    y = 0;
    color.setHex(look.ground);
    color.lerp(new THREE.Color(look.water), theme === "snow" ? 0.25 : 0.42);
    hex = color.getHex();
  }
  return { y, hex };
}

function paintGround(geo: THREE.PlaneGeometry, tiles: Record<string, TileType>, look: Look, theme: Theme, cols: number, rows: number, field: Elevation) {
  const pos = geo.attributes.position!;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const sample = sampleGround(theme, look, tiles, x, z, cols, rows, field);
    const bank = touchingTiles(tiles, x, z, cols, rows);
    const special = bank.water > 0 || bank.lava > 0 || bank.pit > 0;
    pos.setY(i, sample.y);
    color.setHex(sample.hex);
    if (!special) {
      color.offsetHSL(0, 0, (cellHash(Math.floor(x), Math.floor(z)) - 0.5) * 0.08);
      color.lerp(new THREE.Color(0xffffff), 0.28);
    }
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
}

function quad(positions: number[], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, x3: number, y3: number, z3: number) {
  positions.push(x0, y0, z0, x1, y1, z1, x2, y2, z2, x0, y0, z0, x2, y2, z2, x3, y3, z3);
}

function surfaceMesh(
  positions: number[],
  material: THREE.Material,
  extras?: Array<{ name: string; size: number; data: number[] }>,
): THREE.Mesh | null {
  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  for (const extra of extras ?? []) geo.setAttribute(extra.name, new THREE.Float32BufferAttribute(extra.data, extra.size));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return mesh;
}

const skyVertex = `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  }
`;

const skyFragment = `
  varying vec3 vDir;
  uniform float uTime;
  uniform float uStill;
  uniform float uStorm;
  uniform float uMoon;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
  }
  void main() {
    vec3 dir = normalize(vDir);
    float up = clamp(dir.y, 0.0, 1.0);
    vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.62, up));
    float t = uStill > 0.5 ? 0.0 : uTime;
    vec2 uv = dir.xz / max(0.2, dir.y + 0.45);
    float n = noise(uv * 1.3 + vec2(t * (0.12 + uStorm * 0.28), t * 0.02));
    n += 0.4 * noise(uv * 2.6 + vec2(t * 0.18, -t * 0.04));
    float clouds = smoothstep(0.4, 0.78, n);
    vec3 cloudCol = mix(vec3(0.95, 0.92, 0.86), vec3(0.2, 0.22, 0.28), uStorm);
    col = mix(col, cloudCol, clouds * mix(0.42, 0.88, uStorm) * smoothstep(0.0, 0.22, up));
    if (uMoon > 0.5) {
      float d = dot(dir, normalize(vec3(0.38, 0.64, -0.22)));
      col += vec3(1.0, 0.96, 0.86) * smoothstep(0.9976, 0.9993, d);
      col += vec3(0.55, 0.66, 0.88) * smoothstep(0.986, 0.9976, d) * 0.5;
    } else if (uStorm < 0.5) {
      float d = dot(dir, normalize(vec3(0.5, 0.72, 0.18)));
      col += vec3(1.0, 0.84, 0.55) * smoothstep(0.9982, 0.9996, d);
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

function instancedBoxes(spots: Array<[number, number, number, number, number, number]>, material: THREE.Material): THREE.InstancedMesh | null {
  if (spots.length === 0) return null;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.computeTangents();
  const mesh = new THREE.InstancedMesh(geo, material, spots.length);
  spots.forEach(([x, y, z, sx, sy, sz], index) => place(mesh, index, x, y, z, sx, sy, sz));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

function addTrees(root: THREE.Group, theme: Theme, tiles: Record<string, TileType>, cols: number, rows: number, look: Look, field: Elevation) {
  if (theme !== "wild" && theme !== "snow" && theme !== "shore") return;
  const gate = theme === "snow" ? 0.11 : theme === "shore" ? 0.045 : 0.09;
  const spots: Array<[number, number, number]> = [];
  for (let z = 1; z < rows - 1; z++) {
    for (let x = 1; x < cols - 1; x++) {
      const tile = tileAt(tiles, x, z);
      if (tile !== "floor") continue;
      if (nearBlocked(tiles, x, z)) continue;
      const n = cellHash(x, z);
      if (n > gate) continue;
      spots.push([x + 0.5, z + 0.5, 0.75 + n * 1.5]);
    }
  }
  if (spots.length === 0) return;
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.08, 0.13, 1.15, 6),
    grainMaterial(look.trunk, maps().wood, maps().woodNormal, 0.94),
    spots.length,
  );
  const layers = [
    { radius: 0.72, height: 1.2, lift: 0.78, shade: -0.06 },
    { radius: 0.52, height: 1.0, lift: 1.35, shade: 0 },
    { radius: 0.3, height: 0.75, lift: 1.85, shade: 0.05 },
  ];
  const crowns = layers.map(
    (layer) =>
      new THREE.InstancedMesh(
        new THREE.ConeGeometry(layer.radius, layer.height, 8),
        new THREE.MeshStandardMaterial({ color: look.tree, roughness: 0.82 }),
        spots.length,
      ),
  );
  spots.forEach(([x, z, scale], index) => {
    const ground = Math.max(0, field.groundAt(x, z));
    place(trunks, index, x, ground + 0.575 * scale, z, 1, scale, 1);
    layers.forEach((layer, layerIndex) => {
      place(crowns[layerIndex]!, index, x, ground + scale * layer.lift, z, scale, scale, scale, cellHash(x + layerIndex, z) * 3);
      color.setHex(look.tree).offsetHSL((cellHash(x + 3, z) - 0.5) * 0.03, -0.05, (cellHash(x, z) - 0.5) * 0.1 + layer.shade);
      crowns[layerIndex]!.setColorAt(index, color);
    });
  });
  trunks.castShadow = true;
  for (const crown of crowns) {
    crown.castShadow = true;
    if (crown.instanceColor) crown.instanceColor.needsUpdate = true;
    root.add(crown);
  }
  root.add(trunks);
}

function addLipRocks(root: THREE.Group, tiles: Record<string, TileType>, field: Elevation) {
  const spots: Array<[number, number, number, number]> = [];
  for (const [key, tile] of Object.entries(tiles)) {
    if (tile !== "falls") continue;
    const [x, z] = key.split(",").map(Number);
    if (x === undefined || z === undefined || Number.isNaN(x) || Number.isNaN(z)) continue;
    const plan = planFall(tiles, x, z);
    const sides = plan.axis === "z" ? ([[-1, 0], [1, 0]] as const) : ([[0, -1], [0, 1]] as const);
    for (const [dx, dz] of sides) {
      if (tileAt(tiles, x + dx, z + dz) !== "floor") continue;
      const px = x + 0.5 + dx * 0.62;
      const pz = z + 0.5 + dz * 0.62;
      const gy = field.groundAt(px, pz);
      if (gy < 0.35) continue;
      const n = cellHash(x + dx * 3, z + dz * 5);
      spots.push([px + (n - 0.5) * 0.12, gy, pz + (cellHash(z, x) - 0.5) * 0.12, 0.22 + n * 0.26]);
    }
  }
  if (spots.length === 0) return;
  const mesh = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.42, 0),
    grainMaterial(0x6a6458, maps().stone, maps().stoneNormal, 0.94),
    spots.length,
  );
  spots.forEach(([px, py, pz, scale], index) => {
    place(mesh, index, px, py + scale * 0.2, pz, scale, scale * 0.62, scale * 0.8, cellHash(Math.floor(px * 4), Math.floor(pz * 4)) * 6);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
}

function addRocks(root: THREE.Group, tiles: Record<string, TileType>, cols: number, rows: number) {
  const spots: Array<[number, number, number]> = [];
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      if (tileAt(tiles, x, z) !== "floor") continue;
      if (z > rows * 0.55) continue;
      const n = cellHash(x + 9, z + 4);
      if (n > 0.06) continue;
      spots.push([x + 0.5, z + 0.5, 0.25 + n * 2]);
    }
  }
  if (spots.length === 0) return;
  const mesh = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.38, 0),
    grainMaterial(0x8a8074, maps().stone, maps().stoneNormal, 0.95),
    spots.length,
  );
  spots.forEach(([x, z, scale], index) => place(mesh, index, x, scale * 0.35, z, scale, scale * 0.7, scale, nAngle(x, z)));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
}

function floorFinish(theme: Theme, indoor: boolean): { albedo: THREE.Texture; normal: THREE.Texture; su: number; sv: number; rough: number; normalScale: number } {
  const m = maps();
  if (theme === "snow") return { albedo: m.snow, normal: m.snowNormal, su: 0.45, sv: 0.45, rough: 0.74, normalScale: 0.85 };
  if (theme === "tavern" || theme === "deck") return { albedo: m.floorWood, normal: m.floorWoodNormal, su: 1, sv: 0.28, rough: 0.66, normalScale: 1 };
  if (theme === "parchment") return { albedo: m.snow, normal: m.snowNormal, su: 0.3, sv: 0.3, rough: 0.94, normalScale: 0.35 };
  if (indoor || theme === "temple") return { albedo: m.floorStone, normal: m.floorStoneNormal, su: 1, sv: 1, rough: 0.8, normalScale: 1.15 };
  return { albedo: m.earth, normal: m.earthNormal, su: 0.28, sv: 0.28, rough: 0.84, normalScale: 1.3 };
}

function varyInstances(mesh: THREE.InstancedMesh | null) {
  if (!mesh) return;
  for (let index = 0; index < mesh.count; index++) {
    const n = cellHash(index, mesh.count);
    color.setRGB(0.9 + n * 0.14, 0.9 + cellHash(index, 2) * 0.12, 0.88 + cellHash(index, 5) * 0.1);
    mesh.setColorAt(index, color);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

function nAngle(x: number, z: number): number {
  return cellHash(x, z) * Math.PI * 2;
}

function addDressing(
  root: THREE.Group,
  theme: Theme,
  tiles: Record<string, TileType>,
  cols: number,
  rows: number,
  look: Look,
  flames: THREE.Object3D[],
) {
  const wallMat = grainMaterial(look.wall, maps().wall, maps().wallNormal, 0.9);
  const wood = grainMaterial(0x6b4630, maps().wood, maps().woodNormal, 0.78);
  const stone = grainMaterial(look.wall, maps().stone, maps().stoneNormal, 0.84);
  const wallCount = Object.values(tiles).filter((tile) => tile === "wall" || tile === "secret").length;

  if (look.indoor && wallCount < 10 && theme !== "parchment") {
    const spots: Array<[number, number, number, number, number, number]> = [];
    for (let x = 0; x < cols; x++) {
      for (let z = 0; z < rows; z++) {
        const edge = x === 0 || z === 0 || x === cols - 1 || z === rows - 1;
        if (!edge) continue;
        if (z === rows - 1 && Math.abs(x - Math.floor(cols / 2)) <= 1) continue;
        spots.push([x + 0.5, 1.25, z + 0.5, 1, 2.5, 1]);
      }
    }
    const ring = instancedBoxes(spots, wallMat);
    if (ring) root.add(ring);
  }

  if (theme === "tavern") {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(18, 1.05, 1.15),
      grainMaterial(0x6b4630, maps().wideWood, maps().wideWoodNormal, 0.62),
    );
    bar.position.set(14, 0.52, 2.6);
    bar.castShadow = true;
    bar.receiveShadow = true;
    root.add(bar);
    for (const [x, z, r] of [
      [13, 12, 1.35],
      [22, 15, 1.05],
      [8, 17, 0.9],
    ] as const) {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.12, 18), wood);
      top.position.set(x, 0.78, z);
      top.castShadow = true;
      root.add(top);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.72, 8), wood);
      leg.position.set(x, 0.36, z);
      root.add(leg);
    }
    const hearth = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.2), stone);
    hearth.position.set(2.2, 0.55, 16.5);
    root.add(hearth);
    const fire = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xff9a3c }),
    );
    fire.position.set(2.2, 1.25, 16.5);
    fire.userData.flame = true;
    flames.push(fire);
    root.add(fire);
  }

  if (theme === "deck") {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 8, 8), wood);
    mast.position.set(cols / 2, 4, rows / 2);
    mast.castShadow = true;
    root.add(mast);
    const posts: Array<[number, number, number, number, number, number]> = [];
    for (let x = 1; x < cols - 1; x += 2) {
      posts.push([x + 0.5, 0.55, 0.4, 0.12, 1.1, 0.12]);
      posts.push([x + 0.5, 0.55, rows - 0.4, 0.12, 1.1, 0.12]);
    }
    for (let z = 1; z < rows - 1; z += 2) {
      posts.push([0.4, 0.55, z + 0.5, 0.12, 1.1, 0.12]);
      posts.push([cols - 0.4, 0.55, z + 0.5, 0.12, 1.1, 0.12]);
    }
    const rail = instancedBoxes(posts, wood);
    if (rail) root.add(rail);
  }

  if (theme === "crypt" && wallCount < 8) {
    const colsSpots: Array<[number, number, number, number, number, number]> = [];
    for (let z = 4; z < rows - 3; z += 5) {
      for (let x = 4; x < cols - 3; x += 5) colsSpots.push([x + 0.5, 1.4, z + 0.5, 0.7, 2.8, 0.7]);
    }
    const columns = instancedBoxes(colsSpots, stone);
    if (columns) root.add(columns);
    for (const [x, z] of [
      [10, 12],
      [16, 12],
      [22, 12],
    ] as const) {
      const tomb = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.7, 2.4), stone);
      tomb.position.set(x, 0.35, z);
      tomb.castShadow = true;
      root.add(tomb);
    }
  }

  if (theme === "parchment") {
    const table = new THREE.Mesh(new THREE.BoxGeometry(8, 0.85, 3.2), wood);
    table.position.set(cols / 2, 0.42, rows / 2);
    table.castShadow = true;
    root.add(table);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(cols - 4, 2.2, 0.4), new THREE.MeshStandardMaterial({ color: 0x4a3424, roughness: 0.8 }));
    shelf.position.set(cols / 2, 1.1, 1);
    root.add(shelf);
  }

  if (theme === "forge") {
    const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.45), new THREE.MeshStandardMaterial({ color: 0x3a3e44, metalness: 0.55, roughness: 0.35 }));
    anvil.position.set(15, 0.7, 14);
    anvil.castShadow = true;
    root.add(anvil);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.7), wood);
    stand.position.set(15, 0.35, 14);
    root.add(stand);
  }

  if (theme === "temple") {
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 0.35, 8), stone);
    dais.position.set(cols / 2, 0.18, rows * 0.38);
    dais.receiveShadow = true;
    root.add(dais);
  }
}

function sharedTexture(url: string): THREE.Texture {
  let tex = texCache.get(url);
  if (!tex) {
    tex = loader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    texCache.set(url, tex);
  }
  return tex;
}

function labelSprite(name: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  if (g) {
    g.fillStyle = "rgba(20,14,10,0.82)";
    g.beginPath();
    g.roundRect(8, 10, 240, 44, 10);
    g.fill();
    g.fillStyle = "#f4ecdc";
    g.font = "600 28px Outfit, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(name.slice(0, 18), 128, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.8, 0.45, 1);
  return sprite;
}

export function syncFigures(group: THREE.Group, scene: Scene, playerView: boolean) {
  while (group.children.length) {
    const child = group.children[0]!;
    group.remove(child);
    disposeNode(child);
  }
  const grid = scene.grid || 64;
  const fog = tableFog(scene, playerView);
  for (const token of scene.tokens) {
    if (playerView && token.hidden) continue;
    const cx = Math.floor(token.x / grid);
    const cz = Math.floor(token.y / grid);
    if (playerView && scene.fog && fog.visible && !fog.visible.has(cellKey(cx, cz))) continue;
    const x = token.x / grid;
    const z = token.y / grid;
    group.add(tokenMesh(token, scene, x, z));
  }
}

/** Idle loops and an attack plays once, on the same sampler the flat map uses. Still figures hold frame 0. */
export function syncFigureMotion(group: THREE.Group, scene: Scene, now: number) {
  const byId = new Map(scene.tokens.map((token) => [token.id, token]));
  for (const child of group.children) {
    const key = child.userData.figureKey as string | undefined;
    const id = child.userData.tokenId as string | undefined;
    if (!key || !id) continue;
    const token = byId.get(id);
    if (!token) continue;
    const motion = token.iconMotion !== "still" && motionAllowed();
    const action = motion ? poseElapsed(id, now).pose : "idle";
    const sample = figureSample(id, figurePoseFor(token, action), now, !motion);
    const rest = child.getObjectByName("rest");
    const act = child.getObjectByName("act");
    if (rest) applyPair(rest, key, sample.restPose, sample.restA, sample.restB, sample.restT, sample.restMix);
    const acting = sample.pose === "attack" && sample.restMix < 0.999;
    if (act) applyPair(act, key, acting ? "attack" : sample.restPose, sample.a, sample.b, sample.t, acting ? 1 - sample.restMix : 0);
    child.userData.frame = acting ? `attack:${sample.a}` : `${sample.restPose}:${sample.restA}`;
  }
}

function applyPair(group: THREE.Object3D, key: string, pose: FigurePose, a: number, b: number, t: number, opacity: number) {
  const meshA = group.children[0] as THREE.Mesh | undefined;
  const meshB = group.children[1] as THREE.Mesh | undefined;
  if (!meshA || !meshB) return;
  if (opacity <= 0.02) {
    group.visible = false;
    return;
  }
  group.visible = true;
  setCutout(meshA, figureSrc(key, pose, a), opacity * (1 - t));
  const blend = t > 0.02 && a !== b;
  meshB.visible = blend;
  if (blend) setCutout(meshB, figureSrc(key, pose, b), opacity * t);
}

function setCutout(mesh: THREE.Mesh, url: string, opacity: number) {
  const mat = mesh.material as THREE.MeshStandardMaterial;
  const next = sharedTexture(url);
  if (mat.map !== next) {
    mat.map = next;
    mat.emissiveMap = next;
    mat.needsUpdate = true;
  }
  mat.opacity = opacity;
}

/** Billboards face the camera, so a side light would otherwise miss the plane. */
function litCutout(map: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map,
    emissive: 0xffffff,
    emissiveMap: map,
    emissiveIntensity: 0.12,
    transparent: true,
    alphaTest: 0.04,
    side: THREE.DoubleSide,
    roughness: 0.9,
    metalness: 0,
    depthWrite: false,
  });
  mat.userData.keepMap = true;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "float dotNL = saturate( dot( geometryNormal, directLight.direction ) );",
      "float dotNL = max( saturate( dot( geometryNormal, directLight.direction ) ), 0.7 );",
    );
  };
  return mat;
}

function figurePair(name: string, geo: THREE.BufferGeometry, h: number, url: string): THREE.Group {
  const pair = new THREE.Group();
  pair.name = name;
  const front = new THREE.Mesh(geo, litCutout(sharedTexture(url)));
  const back = new THREE.Mesh(geo, litCutout(sharedTexture(url)));
  front.position.y = h / 2;
  back.position.y = h / 2;
  front.userData.billboard = true;
  back.userData.billboard = true;
  front.renderOrder = name === "act" ? 4 : 2;
  back.renderOrder = name === "act" ? 5 : 3;
  back.visible = false;
  pair.add(front, back);
  return pair;
}

function vertexY(theme: Theme, tiles: Record<string, TileType>, x: number, z: number, cols: number, rows: number, field: Elevation): number {
  return sampleGround(theme, lookFor(theme, null), tiles, x, z, cols, rows, field).y;
}

function terrainY(theme: Theme, tiles: Record<string, TileType>, x: number, z: number, cols: number, rows: number, field: Elevation): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = x - x0;
  const tz = z - z0;
  const y00 = vertexY(theme, tiles, x0, z0, cols, rows, field);
  const y10 = vertexY(theme, tiles, x0 + 1, z0, cols, rows, field);
  const y01 = vertexY(theme, tiles, x0, z0 + 1, cols, rows, field);
  const y11 = vertexY(theme, tiles, x0 + 1, z0 + 1, cols, rows, field);
  return y00 * (1 - tx) * (1 - tz) + y10 * tx * (1 - tz) + y01 * (1 - tx) * tz + y11 * tx * tz;
}

type Solid = { top: number; hit: (x: number, z: number) => boolean };

function boxTop(x: number, z: number, hx: number, hz: number, top: number): Solid {
  return { top, hit: (px, pz) => Math.abs(px - x) <= hx && Math.abs(pz - z) <= hz };
}

function discTop(x: number, z: number, r: number, top: number): Solid {
  return { top, hit: (px, pz) => (px - x) ** 2 + (pz - z) ** 2 <= r * r };
}

/** Tops of the solid props built in the walk. Feet rest on these instead of clipping through. */
function solids(theme: Theme, tiles: Record<string, TileType>, cols: number, rows: number): Solid[] {
  const walls = Object.values(tiles).filter((tile) => tile === "wall" || tile === "secret").length;
  const list: Solid[] = [];
  if (theme === "tavern") {
    list.push(boxTop(14, 2.6, 9, 0.575, 1.045));
    list.push(boxTop(2.2, 16.5, 0.8, 0.6, 1.1));
    for (const [x, z, r] of [
      [13, 12, 1.35],
      [22, 15, 1.05],
      [8, 17, 0.9],
    ] as const) {
      list.push(discTop(x, z, r, 0.84));
    }
  }
  if (theme === "crypt" && walls < 8) {
    for (const [x, z] of [
      [10, 12],
      [16, 12],
      [22, 12],
    ] as const) {
      list.push(boxTop(x, z, 0.7, 1.2, 0.7));
    }
  }
  if (theme === "parchment") list.push(boxTop(cols / 2, rows / 2, 4, 1.6, 0.845));
  if (theme === "forge") list.push(boxTop(15, 14, 0.45, 0.225, 1.05));
  if (theme === "temple") list.push(discTop(cols / 2, rows * 0.38, 2.3, 0.355));
  return list;
}

function stairTop(localZ: number): number {
  let top = 0;
  for (let step = 0; step < 4; step++) {
    const mid = 0.15 + step * 0.22;
    if (localZ >= mid - 0.125 && localZ <= mid + 0.125) top = Math.max(top, 0.19 + step * 0.16);
  }
  return top;
}

/** Height where a token's feet or base should rest. */
export function standY(scene: Scene, x: number, z: number): number {
  const grid = scene.grid || 64;
  const cols = Math.max(1, Math.round(scene.width / grid));
  const rows = Math.max(1, Math.round(scene.height / grid));
  const tiles = scene.tiles ?? {};
  const theme = scene.theme;
  const field = buildElevation(tiles);
  let y = terrainY(theme, tiles, x, z, cols, rows, field);
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  const tile = tileAt(tiles, cx, cz);
  if (tile === "water" || tile === "falls") {
    const surface = field.surfaceAt(x, z);
    y = Math.max(y, (surface ?? WATER_Y) + 0.02);
  } else if (tile === "lava") y = Math.max(y, LAVA_Y + 0.04);
  else if (tile === "wall" || tile === "secret") {
    if (theme === "temple") {
      const dx = x - (cx + 0.5);
      const dz = z - (cz + 0.5);
      if (dx * dx + dz * dz <= 0.36 * 0.36) y = Math.max(y, 3.2);
    } else y = Math.max(y, 2.5);
  } else if (tile === "shut") y = Math.max(y, 2.3);
  else if (tile === "chest") {
    if (Math.abs(x - (cx + 0.5)) <= 0.35 && Math.abs(z - (cz + 0.5)) <= 0.24) y = Math.max(y, 0.505);
  } else if (tile === "stairs") y = Math.max(y, stairTop(z - cz));
  else if (tile === "door") {
    const localX = x - cx;
    if (localX < 0.21 || localX > 0.79) y = Math.max(y, 2.5);
  }
  const indoor = !(outdoorTheme(theme) || theme === "temple");
  const painted = Object.values(tiles).filter((item) => item === "wall" || item === "secret").length;
  if (indoor && theme !== "parchment" && painted < 10) {
    const edge = cx === 0 || cz === 0 || cx === cols - 1 || cz === rows - 1;
    const door = cz === rows - 1 && Math.abs(cx - Math.floor(cols / 2)) <= 1;
    if (edge && !door) y = Math.max(y, 2.5);
  }
  for (const solid of solids(theme, tiles, cols, rows)) {
    if (solid.hit(x, z)) y = Math.max(y, solid.top);
  }
  return y + 0.02;
}

function tokenMesh(token: Token, scene: Scene, x: number, z: number): THREE.Object3D {
  const wrap = new THREE.Group();
  wrap.name = token.name;
  wrap.position.set(x, standY(scene, x, z), z);
  const people = token.kind === "pc" || token.kind === "ally" || token.kind === "foe";
  if (people) {
    const key = shippedFigure(token);
    const pose = figurePoseFor(token, "idle");
    const h = 1.65 * (token.size ?? 1) * 0.82;
    const w = h * 0.52;
    wrap.userData.tokenId = token.id;
    if (key) {
      wrap.userData.figureKey = key;
      wrap.userData.frame = `${pose}:0`;
      const geo = new THREE.PlaneGeometry(w, h);
      const url = figureSrc(key, pose, 0);
      wrap.add(figurePair("rest", geo, h, url));
      wrap.add(figurePair("act", geo, h, url));
    } else {
      const mat = new THREE.MeshStandardMaterial({ color: TOKEN_FILL[token.color] ?? "#c4784a", roughness: 0.7 });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.position.y = h / 2;
      mesh.userData.billboard = true;
      wrap.add(mesh);
    }
  } else if (token.kind === "marker") {
    const pin = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.55, 8),
      new THREE.MeshStandardMaterial({ color: TOKEN_FILL[token.color] ?? "#d7b15e", roughness: 0.5 }),
    );
    pin.position.y = 0.4;
    wrap.add(pin);
  } else {
    const icon = token.objectIcon;
    const mat = new THREE.MeshStandardMaterial({
      color: icon === "lantern" ? 0xe6c27a : (TOKEN_FILL[token.color] ?? "#a89880"),
      roughness: icon === "lantern" ? 0.35 : 0.75,
      emissive: icon === "lantern" ? 0xff9a3c : 0x000000,
      emissiveIntensity: icon === "lantern" ? 0.6 : 0,
    });
    const geo =
      icon === "cask" || icon === "chest"
        ? new THREE.BoxGeometry(0.7, 0.55, 0.5)
        : icon === "knife"
          ? new THREE.BoxGeometry(0.08, 0.08, 0.55)
          : icon === "lantern"
            ? new THREE.BoxGeometry(0.22, 0.32, 0.22)
            : new THREE.BoxGeometry(0.45, 0.35, 0.45);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = icon === "knife" ? 0.08 : 0.28;
    mesh.castShadow = true;
    wrap.add(mesh);
  }
  const label = labelSprite(token.name);
  label.position.y = peopleHeight(token) + 0.35;
  wrap.add(label);
  return wrap;
}

function peopleHeight(token: Token): number {
  if (token.kind === "pc" || token.kind === "ally" || token.kind === "foe") return 1.65 * (token.size ?? 1) * 0.82;
  return 0.6;
}

function disposeNode(obj: THREE.Object3D) {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && !geos.has(mesh.geometry)) {
      geos.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    const list = Array.isArray(material) ? material : material ? [material] : [];
    for (const mat of list) {
      if (mats.has(mat)) continue;
      mats.add(mat);
      const mapped = mat as THREE.MeshBasicMaterial;
      if (mapped.map && !mat.userData.keepMap) mapped.map.dispose();
      mat.dispose();
    }
  });
}

function fillCell(positions: number[], x: number, z: number, y: number, seg = 4) {
  for (let j = 0; j < seg; j++) {
    for (let i = 0; i < seg; i++) {
      const x0 = x + i / seg;
      const x1 = x0 + 1 / seg;
      const z0 = z + j / seg;
      const z1 = z0 + 1 / seg;
      quad(positions, x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
    }
  }
}

function pushWater(positions: number[], shores: number[], flows: number[], tiles: Record<string, TileType>, x: number, y: number, z: number) {
  positions.push(x, y, z);
  shores.push(shoreAt(tiles, x, z));
  const flow = flowDir(tiles, x, z);
  flows.push(flow.x, flow.z);
}

function fillWater(positions: number[], shores: number[], flows: number[], tiles: Record<string, TileType>, x: number, z: number, y: number) {
  const seg = 5;
  for (let j = 0; j < seg; j++) {
    for (let i = 0; i < seg; i++) {
      const x0 = x + i / seg;
      const x1 = x0 + 1 / seg;
      const z0 = z + j / seg;
      const z1 = z0 + 1 / seg;
      const corners: Array<[number, number, number]> = [
        [x0, y, z0],
        [x1, y, z0],
        [x1, y, z1],
        [x0, y, z0],
        [x1, y, z1],
        [x0, y, z1],
      ];
      for (const [px, py, pz] of corners) pushWater(positions, shores, flows, tiles, px, py, pz);
    }
  }
}

function layFall(positions: number[], ribbons: number[], x: number, z: number, tiles: Record<string, TileType>) {
  const plan = planFall(tiles, x, z);
  const steps = 7;
  const inset = 0.14;
  const ease = fallEase;
  const push = (px: number, py: number, pz: number, ribbon: number) => {
    positions.push(px, py, pz);
    ribbons.push(ribbon);
  };
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const yA = plan.y0 + (plan.y1 - plan.y0) * ease(t0);
    const yB = plan.y0 + (plan.y1 - plan.y0) * ease(t1);
    const corners =
      plan.axis === "z"
        ? [
            [x + inset, yA, z + t0, 0],
            [x + 1 - inset, yA, z + t0, 1],
            [x + 1 - inset, yB, z + t1, 1],
            [x + inset, yA, z + t0, 0],
            [x + 1 - inset, yB, z + t1, 1],
            [x + inset, yB, z + t1, 0],
          ]
        : [
            [x + t0, yA, z + inset, 0],
            [x + t1, yB, z + inset, 0],
            [x + t1, yB, z + 1 - inset, 1],
            [x + t0, yA, z + inset, 0],
            [x + t1, yB, z + 1 - inset, 1],
            [x + t0, yA, z + 1 - inset, 1],
          ];
    for (const corner of corners) push(corner[0]!, corner[1]!, corner[2]!, corner[3]!);
  }
}

function warmLight(color: number, intensity: number, distance: number, x: number, y: number, z: number): THREE.PointLight {
  const light = new THREE.PointLight(color, intensity, distance, 1);
  light.position.set(x, y, z);
  light.userData.base = intensity;
  return light;
}

const TOKEN_LIGHT = 6.5;

/** Carried lights live outside the tile rebuild so a moved lantern follows the token. */
export function syncTokenLights(group: THREE.Group, scene: Scene) {
  const lightsOn = scene.lights !== false;
  const grid = scene.grid || 64;
  const wanted = new Map<string, { x: number; y: number; z: number; distance: number }>();
  if (lightsOn) {
    for (const token of scene.tokens) {
      const distance = carriedGlow(token, true);
      if (distance <= 0) continue;
      const x = token.x / grid;
      const z = token.y / grid;
      wanted.set(token.id, { x, y: standY(scene, x, z) + 0.9, z, distance });
    }
  }
  const existing = new Map<string, THREE.PointLight>();
  for (const child of group.children) {
    if ((child as THREE.PointLight).isPointLight) existing.set(child.name, child as THREE.PointLight);
  }
  for (const [id, item] of wanted) {
    let light = existing.get(id);
    if (!light) {
      light = warmLight(0xffb15a, TOKEN_LIGHT, item.distance, item.x, item.y, item.z);
      light.name = id;
      group.add(light);
    }
    light.position.set(item.x, item.y, item.z);
    light.distance = item.distance;
    light.intensity = TOKEN_LIGHT;
    light.userData.base = TOKEN_LIGHT;
    existing.delete(id);
  }
  for (const light of existing.values()) {
    group.remove(light);
    light.dispose();
  }
}

function pushVeilQuad(positions: number[], ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number) {
  positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
}

function buildVeil(cols: number, rows: number, land: (x: number, z: number) => number): THREE.Mesh {
  const positions: number[] = [];
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const h = land(x + 0.5, z + 0.5);
      const y = h + 0.07;
      const top = h + 2.7;
      pushVeilQuad(positions, x, y, z, x + 1, y, z, x + 1, y, z + 1, x, y, z + 1);
      pushVeilQuad(positions, x, y, z, x + 1, y, z, x + 1, top, z, x, top, z);
      pushVeilQuad(positions, x + 1, y, z, x + 1, y, z + 1, x + 1, top, z + 1, x + 1, top, z);
      pushVeilQuad(positions, x + 1, y, z + 1, x, y, z + 1, x, top, z + 1, x + 1, top, z + 1);
      pushVeilQuad(positions, x, y, z + 1, x, y, z, x, top, z, x, top, z + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const colors = new Float32Array((positions.length / 3) * 4);
  const r = 8 / 255;
  const g = 6 / 255;
  const b = 4 / 255;
  for (let i = 0; i < colors.length; i += 4) {
    colors[i] = r;
    colors[i + 1] = g;
    colors[i + 2] = b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 4));
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "veil";
  mesh.renderOrder = 6;
  mesh.userData.cols = cols;
  mesh.userData.rows = rows;
  mesh.visible = false;
  return mesh;
}

function paintQuadAlpha(colors: THREE.BufferAttribute, vertex: number, alpha: number): number {
  for (let i = 0; i < 6; i++) colors.setW(vertex + i, alpha);
  return vertex + 6;
}

/** Same cell alphas as the flat map. A curtain only where a darker cell meets a lighter one, so layers do not stack. */
export function paintVeil(mesh: THREE.Mesh, scene: Scene, playerView: boolean, now: number) {
  const cols = mesh.userData.cols as number;
  const rows = mesh.userData.rows as number;
  const colors = mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
  const fog = tableFog(scene, playerView);
  const revealed = new Set(scene.revealed ?? []);
  const still = scene.motion === "still" || !motionAllowed();
  const shades = new Float32Array(cols * rows);
  let peak = 0;
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const key = cellKey(x, z);
      let alpha = 0;
      if (fog.kind === "veil") alpha = cellShade("veil", false, 0, revealed.has(key));
      else if (fog.kind === "sight" && fog.visible) {
        const inSight = fog.visible.has(key);
        if (!inSight) alpha = cellShade("sight", false, 0, revealed.has(key));
        else {
          let level = lightLevel(scene, x, z);
          if (!still) level *= 0.94 + 0.06 * Math.sin(now / 170 + x * 0.8 + z);
          alpha = cellShade("sight", true, level, true);
        }
      }
      shades[z * cols + x] = alpha;
      if (alpha > peak) peak = alpha;
    }
  }
  const at = (x: number, z: number) => (x < 0 || z < 0 || x >= cols || z >= rows ? null : shades[z * cols + x]!);
  let vertex = 0;
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const mine = shades[z * cols + x]!;
      const edge = (nx: number, nz: number) => {
        const other = at(nx, nz);
        return other === null ? 0 : Math.max(0, mine - other);
      };
      vertex = paintQuadAlpha(colors, vertex, mine);
      vertex = paintQuadAlpha(colors, vertex, edge(x, z - 1));
      vertex = paintQuadAlpha(colors, vertex, edge(x + 1, z));
      vertex = paintQuadAlpha(colors, vertex, edge(x, z + 1));
      vertex = paintQuadAlpha(colors, vertex, edge(x - 1, z));
    }
  }
  colors.needsUpdate = true;
  mesh.visible = peak > 0.01;
}

export function framePose(scene: Scene): { x: number; y: number; z: number; yaw: number; pitch: number } {
  return aimPose(scene);
}

export function buildWalkWorld(scene: Scene): WalkBuild {
  const cols = Math.max(1, Math.round(scene.width / scene.grid));
  const rows = Math.max(1, Math.round(scene.height / scene.grid));
  const tiles = scene.tiles ?? {};
  const sky = sceneSky(scene);
  const look = lookFor(scene.theme, sky);
  const root = new THREE.Group();
  const flames: THREE.Object3D[] = [];
  const pulse: THREE.PointLight[] = [];
  const lightsOn = scene.lights !== false;
  const field = buildElevation(tiles);
  const land = (x: number, z: number) => (look.indoor || scene.theme === "deck" ? 0 : Math.max(0, field.groundAt(x, z)));

  const groundGeo = new THREE.PlaneGeometry(cols, rows, cols * 4, rows * 4);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.translate(cols / 2, 0, rows / 2);
  paintGround(groundGeo, tiles, look, scene.theme, cols, rows, field);
  const floor = floorFinish(scene.theme, look.indoor);
  const uv = groundGeo.attributes.uv;
  const pos = groundGeo.attributes.position;
  if (uv && pos) {
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) * floor.su, pos.getZ(i) * floor.sv);
    uv.needsUpdate = true;
  }
  groundGeo.computeTangents();
  const groundMat = new THREE.MeshStandardMaterial({
    map: floor.albedo,
    normalMap: floor.normal,
    vertexColors: true,
    roughness: floor.rough,
    metalness: 0.02,
  });
  groundMat.normalScale.set(floor.normalScale, floor.normalScale);
  groundMat.userData.keepMap = true;
  sharpen(groundMat);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  root.add(ground);

  const skirt = new THREE.Mesh(
    new THREE.CircleGeometry(90, 40),
    new THREE.MeshStandardMaterial({ color: look.fog, roughness: 1 }),
  );
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.set(cols / 2, -0.55, rows / 2);
  root.add(skirt);

  const wallMat = grainMaterial(look.wall, maps().wall, maps().wallNormal, 0.88);
  const doorMat = grainMaterial(0x4a3020, maps().wood, maps().woodNormal, 0.7);
  const walls: Array<[number, number, number, number, number, number]> = [];
  const columns: Array<[number, number, number, number, number, number]> = [];
  const water: number[] = [];
  const shores: number[] = [];
  const flows: number[] = [];
  const falls: number[] = [];
  const ribbons: number[] = [];
  const lava: number[] = [];
  let lavaN = 0;
  const lavaLip = grainMaterial(0x3a322c, maps().stone, maps().stoneNormal, 0.92);

  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const tile = tileAt(tiles, x, z);
      const gy = land(x + 0.5, z + 0.5);
      if (tile === "wall" || tile === "secret") {
        if (scene.theme === "temple") columns.push([x + 0.5, 1.6 + gy, z + 0.5, 0.72, 3.2, 0.72]);
        else walls.push([x + 0.5, 1.25 + gy, z + 0.5, 1, 2.5, 1]);
      } else if (tile === "door") {
        walls.push([x + 0.12, 1.25 + gy, z + 0.5, 0.18, 2.5, 1]);
        walls.push([x + 0.88, 1.25 + gy, z + 0.5, 0.18, 2.5, 1]);
        walls.push([x + 0.5, 2.25 + gy, z + 0.5, 1, 0.4, 1]);
      } else if (tile === "shut") {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(0.92, 2.3, 0.16), doorMat);
        slab.position.set(x + 0.5, 1.15 + gy, z + 0.5);
        slab.castShadow = true;
        root.add(slab);
      } else if (tile === "water") {
        fillWater(water, shores, flows, tiles, x, z, field.surfaceAt(x + 0.5, z + 0.5) ?? WATER_Y);
      } else if (tile === "falls") {
        layFall(falls, ribbons, x, z, tiles);
      } else if (tile === "lava") {
        fillCell(lava, x, z, LAVA_Y, 3);
        lavaN += 1;
        if (lightsOn) {
          const light = warmLight(0xff6a18, 2.2, 2, x + 0.5, 1.15, z + 0.5);
          root.add(light);
          pulse.push(light);
        }
        const edge = (nx: number, nz: number, px: number, pz: number, sx: number, sz: number) => {
          if (tileAt(tiles, nx, nz) === "lava") return;
          const block = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.22, sz), lavaLip);
          block.position.set(px, 0.08, pz);
          root.add(block);
        };
        edge(x, z - 1, x + 0.5, z - 0.02, 1.04, 0.16);
        edge(x, z + 1, x + 0.5, z + 1.02, 1.04, 0.16);
        edge(x - 1, z, x - 0.02, z + 0.5, 0.16, 1.04);
        edge(x + 1, z, x + 1.02, z + 0.5, 0.16, 1.04);
      } else if (tile === "chest") {
        const chest = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.48), grainMaterial(0x6b4630, maps().wood, maps().woodNormal, 0.7));
        chest.position.set(x + 0.5, 0.28 + gy, z + 0.5);
        chest.castShadow = true;
        root.add(chest);
      } else if (tile === "stairs") {
        for (let step = 0; step < 4; step++) {
          const box = new THREE.Mesh(new THREE.BoxGeometry(1, 0.18, 0.25), wallMat);
          box.position.set(x + 0.5, 0.1 + step * 0.16 + gy, z + 0.15 + step * 0.22);
          root.add(box);
        }
      } else if (tile === "torch" && lightsOn) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.3, 6), wallMat);
        post.position.set(x + 0.5, 0.65 + gy, z + 0.5);
        root.add(post);
        const flame = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb15a }));
        flame.position.set(x + 0.5, 1.4 + gy, z + 0.5);
        root.add(flame);
        flames.push(flame);
        const light = warmLight(0xff8a3a, 7, 4, x + 0.5, 1.55 + gy, z + 0.5);
        root.add(light);
        pulse.push(light);
      }
    }
  }

  const wallMesh = instancedBoxes(walls, wallMat);
  varyInstances(wallMesh);
  if (wallMesh) root.add(wallMesh);
  const columnMesh = instancedBoxes(columns, grainMaterial(look.wall, maps().stone, maps().stoneNormal, 0.72));
  varyInstances(columnMesh);
  if (columnMesh) root.add(columnMesh);

  let waterMat: THREE.ShaderMaterial | undefined;
  let fallsMat: THREE.ShaderMaterial | undefined;
  if (water.length || falls.length || scene.theme === "shore" || scene.theme === "deck") {
    const shallow = new THREE.Color(look.water).lerp(new THREE.Color(0x8a9188), 0.22);
    const deep = new THREE.Color(look.waterDeep);
    const skyTint = new THREE.Color(look.horizon).lerp(new THREE.Color(0xb7c2c0), 0.3);
    waterMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: {
        uTime: { value: 0 },
        uStill: { value: 0 },
        uShallow: { value: shallow },
        uDeep: { value: deep },
        uSky: { value: skyTint },
      },
      vertexShader: waterVertex,
      fragmentShader: waterFragment,
    });
    const sheet = surfaceMesh(water, waterMat, [
      { name: "shore", size: 1, data: shores },
      { name: "flow", size: 2, data: flows },
    ]);
    if (sheet) {
      sheet.renderOrder = 2;
      root.add(sheet);
    }
    if (falls.length) {
      fallsMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        premultipliedAlpha: false,
        side: THREE.DoubleSide,
        uniforms: { uTime: { value: 0 }, uStill: { value: 0 } },
        vertexShader: fallsVertex,
        fragmentShader: fallsFragment,
      });
      const curtain = surfaceMesh(falls, fallsMat, [{ name: "ribbon", size: 1, data: ribbons }]);
      if (curtain) {
        curtain.renderOrder = 3;
        root.add(curtain);
      }
    }
    if (scene.theme === "shore" || scene.theme === "deck") {
      const span = scene.theme === "deck" ? 70 : 48;
      const seaY = scene.theme === "deck" ? -0.16 : WATER_Y;
      const ocean = new THREE.PlaneGeometry(cols + span, scene.theme === "deck" ? rows + span : 36, 48, 24);
      ocean.rotateX(-Math.PI / 2);
      ocean.translate(cols / 2, seaY, scene.theme === "deck" ? rows / 2 : rows + 10);
      const count = ocean.attributes.position!.count;
      const seaShore = new Float32Array(count);
      const seaFlow = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) {
        seaFlow[i * 2] = 0.9;
        seaFlow[i * 2 + 1] = 0.35;
      }
      ocean.setAttribute("shore", new THREE.BufferAttribute(seaShore, 1));
      ocean.setAttribute("flow", new THREE.BufferAttribute(seaFlow, 2));
      const sea = new THREE.Mesh(ocean, waterMat);
      sea.renderOrder = 1;
      root.add(sea);
    }
  }

  let lavaMat: THREE.ShaderMaterial | undefined;
  if (lava.length) {
    lavaMat = new THREE.ShaderMaterial({
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: { uTime: { value: 0 }, uStill: { value: 0 } },
      vertexShader: lavaVertex,
      fragmentShader: lavaFragment,
    });
    const pool = surfaceMesh(lava, lavaMat);
    if (pool) {
      pool.renderOrder = 2;
      root.add(pool);
    }
  }

  addTrees(root, scene.theme, tiles, cols, rows, look, field);
  addLipRocks(root, tiles, field);
  if (scene.theme === "shore") addRocks(root, tiles, cols, rows);
  addDressing(root, scene.theme, tiles, cols, rows, look, flames);

  const veil = buildVeil(cols, rows, land);

  let skyMesh: THREE.Mesh | null = null;
  let skyMat: THREE.ShaderMaterial | undefined;
  if (!look.indoor) {
    skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uStill: { value: 0 },
        uStorm: { value: sky === "storm" ? 1 : 0 },
        uMoon: { value: sky === "moon" ? 1 : 0 },
        uZenith: { value: new THREE.Color(look.zenith) },
        uHorizon: { value: new THREE.Color(look.horizon) },
      },
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
    });
    skyMesh = new THREE.Mesh(new THREE.SphereGeometry(160, 28, 18), skyMat);
    skyMesh.frustumCulled = false;
    root.add(skyMesh);
  }

  const figures = new THREE.Group();
  figures.name = "figures";
  root.add(figures);
  root.add(veil);

  const storm = sky === "storm";
  const moon = sky === "moon";
  return {
    root,
    sky: skyMesh,
    figures,
    flames,
    pulse,
    water: waterMat,
    lava: lavaMat,
    falls: fallsMat,
    skyMat,
    fogColor: look.fog,
    fogDensity: lavaN > 4 ? 0.004 : look.indoor ? 0.012 : storm ? 0.01 : moon ? 0.008 : 0.006,
    sunColor: storm ? 0xd5deea : moon ? 0xe4eefc : look.sun,
    sunIntensity: look.indoor ? 0.55 : storm ? 0.5 : moon ? 0.72 : 0.95,
    hemiSky: look.indoor ? 0xc4a080 : storm ? 0x8a98ae : moon ? 0x9eb4d4 : look.zenith,
    hemiGround: look.indoor ? 0x6a4a32 : look.ground,
    hemiIntensity: look.indoor ? 0.4 : storm ? 0.38 : moon ? 0.5 : 0.58,
    ambientIntensity: look.indoor ? 0.46 : storm ? 0.32 : moon ? 0.38 : 0.42,
    exposure: look.indoor ? 1.02 : storm ? 0.98 : moon ? 1 : 1.08,
    indoor: look.indoor,
    veil,
    dispose: () => disposeNode(root),
  };
}
