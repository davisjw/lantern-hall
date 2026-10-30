import { useEffect, useRef } from "react";
import * as THREE from "three";
import { motionAllowed } from "@/lib/vtt/icons";
import { stormWash } from "@/lib/vtt/sky";
import { useTable } from "@/lib/vtt/store";
import { activeScene } from "@/lib/vtt/types";
import { stand, walkStep } from "@/lib/vtt/foot";
import { buildWalkWorld, framePose, paintVeil, syncFigureMotion, syncFigures, syncTokenLights, type WalkBuild } from "@/lib/vtt/walkworld";

declare global {
  interface Window {
    __controlsTest?: {
      getYaw: () => number;
      getSpeed: () => number;
      getPos: () => { x: number; y: number; z: number };
      setKeys: (codes: string[]) => void;
      setYaw: (yaw: number) => void;
      setPos: (x: number, y: number, z: number) => void;
      figureFeet: () => { name: string; x: number; y: number; z: number }[];
      figureFrame: () => { name: string; frame: string }[];
      lightSpans: () => { tiles: number[]; tokens: number[] };
      cellAlpha: (x: number, z: number) => number | null;
    };
  }
}

const MOVE = ["KeyW", "KeyA", "KeyS", "KeyD", "Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] as const;

export function SceneWalk() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const heldRef = useRef(new Set<string>());
  const overrideRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const canvas = document.createElement("canvas");
    canvas.className = "h-full w-full touch-none";
    wrap.appendChild(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    if (!renderer.getContext()) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.12;

    const scene3 = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, 1, 0.08, 220);
    camera.rotation.order = "YXZ";
    const pose = { yaw: 0, pitch: -0.45 };
    const ambient = new THREE.AmbientLight(0xfff2e4, 0.55);
    const hemi = new THREE.HemisphereLight(0xb7c6d4, 0x3d4a32, 0.75);
    const sun = new THREE.DirectionalLight(0xffe0b8, 1.4);
    sun.position.set(18, 28, 8);
    scene3.add(ambient, hemi, sun, sun.target);
    const tokenLights = new THREE.Group();
    tokenLights.name = "token-lights";
    scene3.add(tokenLights);

    let world: WalkBuild | null = null;
    let sig = "";
    let figureSig = "";
    let seenId = "";
    let anim = 0;
    let speed = 0;
    let wheel = 0;
    let hop = 0;
    let hopV = 0;
    let spaceWas = false;
    const held = heldRef.current;
    const keys = new Set<string>();

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(wrap);

    const onKeyDown = (event: KeyboardEvent) => {
      if (typing(event.target)) return;
      if ((MOVE as readonly string[]).includes(event.code)) event.preventDefault();
      keys.add(event.code);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      keys.delete(event.code);
    };
    const clearKeys = () => keys.clear();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearKeys);

    const pointers = new Map<number, { x: number; y: number }>();
    let pinch: number | null = null;
    const onPointerDown = (event: PointerEvent) => {
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2) pinch = span(pointers);
    };
    const onPointerMove = (event: PointerEvent) => {
      const prev = pointers.get(event.pointerId);
      if (!prev) return;
      const dx = event.clientX - prev.x;
      const dy = event.clientY - prev.y;
      prev.x = event.clientX;
      prev.y = event.clientY;
      if (pointers.size >= 2 && pinch) {
        const next = span(pointers);
        wheel += (next - pinch) * 0.02;
        pinch = next;
        pan(dx, dy);
        return;
      }
      if (event.buttons & 2) pan(dx, dy);
      else {
        pose.yaw -= dx * 0.0045;
        pose.pitch = Math.max(-1.15, Math.min(1.05, pose.pitch - dy * 0.004));
      }
    };
    const onPointerUp = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinch = null;
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      wheel += -Math.sign(event.deltaY) * Math.min(1.4, Math.abs(event.deltaY) * 0.01);
    };
    const onContext = (event: Event) => event.preventDefault();
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", onContext);

    const activeCodes = () => overrideRef.current ?? new Set([...keys, ...held]);

    function pan(dx: number, dy: number) {
      const tableScene = activeScene(useTable.getState().campaign);
      const yaw = pose.yaw;
      const forwardX = -Math.sin(yaw);
      const forwardZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const scale = 0.014;
      const stepped = walkStep(tableScene, camera.position.x, camera.position.z, -(rightX * dx + forwardX * dy) * scale, -(rightZ * dx + forwardZ * dy) * scale);
      camera.position.set(stepped.x, stepped.y + hop, stepped.z);
    }

    function rebuild(tableScene: ReturnType<typeof activeScene>) {
      if (world) {
        scene3.remove(world.root);
        world.dispose();
      }
      world = buildWalkWorld(tableScene);
      scene3.add(world.root);
      scene3.fog = new THREE.FogExp2(world.fogColor, world.fogDensity);
      scene3.background = new THREE.Color(world.fogColor);
      ambient.color.setHex(world.sunColor);
      ambient.intensity = world.ambientIntensity;
      hemi.color.setHex(world.hemiSky);
      hemi.groundColor.setHex(world.hemiGround);
      hemi.intensity = world.hemiIntensity;
      sun.color.setHex(world.sunColor);
      sun.intensity = world.sunIntensity;
      const cols = tableScene.width / tableScene.grid;
      const rows = tableScene.height / tableScene.grid;
      sun.position.set(cols * 0.2, 32, rows * 0.15);
      sun.target.position.set(cols / 2, 0, rows / 2);
    }

    let last = performance.now();
    let frame = 0;
    let veilDirty = true;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const state = useTable.getState();
      const tableScene = activeScene(state.campaign);
      if (tableScene.id !== seenId) {
        seenId = tableScene.id;
        const framed = framePose(tableScene);
        const stood = stand(tableScene, framed.x, framed.z);
        camera.position.set(stood.x, stood.y, stood.z);
        pose.yaw = framed.yaw;
        pose.pitch = framed.pitch;
        hop = 0;
        hopV = 0;
      }
      const nextSig = signature(tableScene);
      if (nextSig !== sig) {
        sig = nextSig;
        rebuild(tableScene);
        figureSig = "";
        veilDirty = true;
      }
      const nextFigures = figureSignature(tableScene, state.playerView);
      if (world && nextFigures !== figureSig) {
        figureSig = nextFigures;
        syncFigures(world.figures, tableScene, state.playerView);
        syncTokenLights(tokenLights, tableScene);
        veilDirty = true;
      }

      const still = tableScene.motion === "still" || !motionAllowed();
      if (!still) anim += dt;
      if (world?.water) {
        world.water.uniforms.uTime!.value = anim;
        world.water.uniforms.uStill!.value = still ? 1 : 0;
      }
      if (world?.lava) {
        world.lava.uniforms.uTime!.value = anim;
        world.lava.uniforms.uStill!.value = still ? 1 : 0;
      }
      if (world?.falls) {
        world.falls.uniforms.uTime!.value = anim;
        world.falls.uniforms.uStill!.value = still ? 1 : 0;
      }
      if (world?.skyMat) {
        world.skyMat.uniforms.uTime!.value = anim;
        world.skyMat.uniforms.uStill!.value = still ? 1 : 0;
      }
      if (world) {
        if (world.veil && (veilDirty || !still)) {
          paintVeil(world.veil, tableScene, state.playerView, now);
          veilDirty = false;
        }
        syncFigureMotion(world.figures, tableScene, now);
        const flicker = still ? 1 : 0.82 + Math.sin(anim * 9) * 0.18;
        for (const flame of world.flames) flame.scale.setScalar(flicker);
        const pulsing = [...world.pulse, ...tokenLights.children] as THREE.PointLight[];
        for (const light of pulsing) light.intensity = light.userData.base ?? remember(light);
        if (!still) {
          for (const light of pulsing) {
            const base = light.userData.base as number;
            light.intensity = base * (0.75 + Math.sin(anim * 8 + light.position.x) * 0.25);
          }
        }
      }

      camera.rotation.y = pose.yaw;
      camera.rotation.x = pose.pitch;
      camera.rotation.z = 0;
      const codes = activeCodes();
      const yaw = pose.yaw;
      const forwardX = -Math.sin(yaw);
      const forwardZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      let mx = 0;
      let mz = 0;
      if (codes.has("KeyW") || codes.has("ArrowUp")) {
        mx += forwardX;
        mz += forwardZ;
      }
      if (codes.has("KeyS") || codes.has("ArrowDown")) {
        mx -= forwardX;
        mz -= forwardZ;
      }
      if (codes.has("KeyD") || codes.has("ArrowRight")) {
        mx += rightX;
        mz += rightZ;
      }
      if (codes.has("KeyA") || codes.has("ArrowLeft")) {
        mx -= rightX;
        mz -= rightZ;
      }
      const len = Math.hypot(mx, mz);
      const boost = codes.has("ShiftLeft") || codes.has("ShiftRight") ? 2.1 : 1;
      const move = (len > 0 ? 7.5 / len : 0) * boost * dt;
      const beforeX = camera.position.x;
      const beforeZ = camera.position.z;
      let stepped = walkStep(tableScene, beforeX, beforeZ, mx * move, mz * move);
      if (wheel !== 0) {
        const step = Math.max(-1.2, Math.min(1.2, wheel));
        stepped = walkStep(tableScene, stepped.x, stepped.z, forwardX * step, forwardZ * step);
        wheel = 0;
      }
      const space = codes.has("Space");
      if (space && !spaceWas && hop === 0) hopV = 4.4;
      spaceWas = space;
      hopV -= 16 * dt;
      hop = Math.max(0, hop + hopV * dt);
      if (hop === 0) hopV = 0;
      camera.position.set(stepped.x, stepped.y + hop, stepped.z);
      speed = Math.hypot(stepped.x - beforeX, stepped.z - beforeZ) / Math.max(dt, 0.0001);
      sun.target.updateMatrixWorld();

      if (world) {
        world.figures.traverse((obj) => {
          if (obj.userData.billboard) obj.lookAt(camera.position.x, obj.position.y, camera.position.z);
        });
      }
      const flash = stormWash(now, tableScene, still);
      renderer.toneMappingExposure = (world?.exposure ?? 1) + flash * 1.1;
      renderer.render(scene3, camera);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    if (import.meta.env.DEV) {
      window.__controlsTest = {
        getYaw: () => pose.yaw,
        getSpeed: () => speed,
        getPos: () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z }),
        setKeys: (codes) => {
          overrideRef.current = codes.length ? new Set(codes) : null;
        },
        setYaw: (yaw) => {
          pose.yaw = yaw;
        },
        setPos: (x, y, z) => {
          camera.position.set(x, y, z);
        },
        figureFeet: () =>
          world
            ? world.figures.children.map((child) => ({
                name: child.name,
                x: Math.round(child.position.x * 100) / 100,
                y: Math.round(child.position.y * 100) / 100,
                z: Math.round(child.position.z * 100) / 100,
              }))
            : [],
        figureFrame: () =>
          world
            ? world.figures.children
                .filter((child) => typeof child.userData.frame === "string")
                .map((child) => ({ name: child.name, frame: child.userData.frame as string }))
            : [],
        lightSpans: () => ({
          tiles: (world?.pulse ?? []).map((light) => light.distance),
          tokens: tokenLights.children.map((light) => (light as THREE.PointLight).distance),
        }),
        cellAlpha: (x, z) => {
          const veil = world?.veil;
          if (!veil) return null;
          const cols = veil.userData.cols as number;
          const rows = veil.userData.rows as number;
          if (x < 0 || z < 0 || x >= cols || z >= rows) return null;
          const colors = veil.geometry.getAttribute("color") as THREE.BufferAttribute;
          return colors.getW((z * cols + x) * 30);
        },
      };
    }

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearKeys);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContext);
      if (world) world.dispose();
      for (const child of [...tokenLights.children]) {
        tokenLights.remove(child);
        (child as THREE.PointLight).dispose?.();
      }
      hemi.dispose();
      sun.dispose();
      ambient.dispose();
      renderer.dispose();
      canvas.remove();
      if (window.__controlsTest) delete window.__controlsTest;
    };
  }, []);

  const press = (code: string, down: boolean) => {
    if (down) heldRef.current.add(code);
    else heldRef.current.delete(code);
  };

  return (
    <div ref={wrapRef} className="absolute inset-0 touch-none bg-ink">
      <p className="pointer-events-none absolute top-14 right-3 left-3 z-10 hidden rounded-md bg-bark/80 px-3 py-2 text-xs text-pretty text-mist md:block md:right-auto md:max-w-sm">
        Drag to look. Right-drag to slide along the floor. WASD walks. Space jumps. Scroll steps. The flat table is where you paint and aim a bolt.
      </p>
      <div className="absolute bottom-3 left-3 z-10 grid grid-cols-3 gap-1 md:hidden">
        <span />
        <Hold label="Ahead" code="KeyW" press={press} />
        <Hold label="Jump" code="Space" press={press} />
        <Hold label="Left" code="KeyA" press={press} />
        <Hold label="Back" code="KeyS" press={press} />
        <Hold label="Right" code="KeyD" press={press} />
      </div>
    </div>
  );
}

function Hold({ label, code, press }: { label: string; code: string; press: (code: string, down: boolean) => void }) {
  return (
    <button
      type="button"
      className="press min-h-11 rounded-md border border-line bg-bark/90 px-2 text-xs text-parchment"
      onPointerDown={(event) => {
        event.preventDefault();
        press(code, true);
      }}
      onPointerUp={() => press(code, false)}
      onPointerLeave={() => press(code, false)}
      onPointerCancel={() => press(code, false)}
    >
      {label}
    </button>
  );
}

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

function span(pointers: Map<number, { x: number; y: number }>): number {
  const pts = [...pointers.values()];
  if (pts.length < 2) return 0;
  return Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
}

function signature(scene: ReturnType<typeof activeScene>): string {
  let h = 2166136261;
  const tiles = scene.tiles ?? {};
  for (const key of Object.keys(tiles)) {
    h = Math.imul(h ^ key.length, 16777619);
    h = Math.imul(h ^ (tiles[key]?.charCodeAt(0) ?? 0), 16777619);
  }
  return `${scene.id}|${scene.theme}|${scene.sky ?? ""}|${scene.lights !== false}|${scene.motion ?? ""}|${h}`;
}

function figureSignature(scene: ReturnType<typeof activeScene>, playerView: boolean): string {
  let rev = 2166136261;
  for (const cell of scene.revealed ?? []) {
    for (let i = 0; i < cell.length; i++) rev = Math.imul(rev ^ cell.charCodeAt(i), 16777619);
  }
  return (
    scene.tokens
      .map((token) => `${token.id}:${Math.round(token.x)}:${Math.round(token.y)}:${token.hp}:${token.hidden}:${token.kind}:${token.light ?? ""}:${token.objectIcon ?? ""}:${token.conditions.join(".")}`)
      .join(",") + `|${playerView ? "p" : "d"}|${scene.fog}|${scene.vision}|${scene.lights !== false}|${rev}`
  );
}

function remember(light: THREE.PointLight): number {
  light.userData.base = light.intensity;
  return light.intensity;
}
