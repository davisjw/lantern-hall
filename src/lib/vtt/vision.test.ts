import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cellKey, type Scene, type Token } from "./types.ts";
import { carriedGlow, cellShade, lightLevel, tableFog, tileLightRadius } from "./vision.ts";

function token(partial: Pick<Token, "kind" | "x" | "y"> & Partial<Token>): Token {
  return {
    id: "t",
    name: "T",
    color: "copper",
    size: 1,
    hp: 10,
    maxHp: 10,
    ac: 10,
    init: 0,
    initMod: 0,
    atk: 0,
    dmg: "0",
    hidden: false,
    conditions: [],
    note: "",
    ...partial,
  };
}

function scene(partial: Pick<Scene, "fog" | "vision" | "lights" | "tokens"> & Partial<Scene>): Scene {
  return {
    id: "s",
    name: "S",
    theme: "dungeon",
    grid: 64,
    showGrid: true,
    revealed: [],
    tiles: {},
    width: 1280,
    height: 1024,
    strokes: [],
    notes: "",
    handout: "",
    blasts: [],
    camera: { x: 0, y: 0, zoom: 1 },
    ...partial,
  } as Scene;
}

describe("table light", () => {
  it("uses the map radii and douses carried and tile glow together", () => {
    assert.equal(tileLightRadius("torch", true), 4);
    assert.equal(tileLightRadius("lava", true), 2);
    assert.equal(tileLightRadius("torch", false), 0);
    assert.equal(tileLightRadius("floor", true), 0);
    assert.equal(carriedGlow({ objectIcon: "lantern" }, true), 3);
    assert.equal(carriedGlow({ light: 4, objectIcon: "lantern" }, true), 4);
    assert.equal(carriedGlow({ light: 4, objectIcon: "lantern" }, false), 0);
    assert.equal(carriedGlow({ objectIcon: "knife" }, true), 0);
  });

  it("paints the same cell alphas the flat map uses", () => {
    assert.equal(cellShade("open", false, 0, false), 0);
    assert.equal(cellShade("sight", true, 1, false), 0);
    assert.equal(cellShade("sight", true, 0.2, true), 0.2);
    assert.equal(cellShade("sight", false, 0, true), 0.45);
    assert.equal(cellShade("sight", false, 0, false), 0.93);
    assert.equal(cellShade("veil", false, 0, true), 0);
    assert.equal(cellShade("veil", false, 0, false), 0.5);
  });

  it("keeps hero sight when the room lights are out", () => {
    const hero = token({ kind: "pc", x: 2.5 * 64, y: 2.5 * 64 });
    const lit = tableFog(scene({ fog: true, vision: 6, lights: false, tokens: [hero] }), true);
    assert.equal(lit.kind, "sight");
    assert.equal(lit.visible?.has(cellKey(2, 2)), true);
    assert.equal(lit.visible?.has(cellKey(12, 2)), false);
    const blind = tableFog(scene({ fog: true, vision: 0, lights: false, tokens: [hero] }), true);
    assert.equal(blind.kind, "veil");
    const keeper = tableFog(scene({ fog: true, vision: 6, lights: true, tokens: [hero] }), false);
    assert.equal(keeper.kind, "veil");
    assert.equal(tableFog(scene({ fog: false, vision: 6, lights: true, tokens: [hero] }), true).kind, "open");
  });

  it("stops sight on a wall and not on an open door", () => {
    const hero = token({ kind: "pc", x: 64, y: 2 * 64 });
    const walled = scene({
      fog: true,
      vision: 0,
      lights: true,
      tokens: [],
      tiles: { "1,2": "torch", "3,2": "wall" },
    });
    assert.ok(lightLevel(walled, 2, 2, [hero]) > 0.4);
    assert.equal(lightLevel(walled, 5, 2), 0);
    const open = scene({
      fog: true,
      vision: 0,
      lights: true,
      tokens: [],
      tiles: { "1,2": "torch", "3,2": "door" },
    });
    assert.ok(lightLevel(open, 5, 2) > 0);
  });
});
