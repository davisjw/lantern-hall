import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EYE, blocked, feetAt, stand, walkStep, type WalkScene } from "./foot.ts";
import type { Theme, TileType } from "./types.ts";

function room(tiles: Record<string, TileType>, theme: Theme = "dungeon"): WalkScene {
  return { width: 640, height: 512, grid: 64, theme, tiles };
}

describe("walking the ground", () => {
  it("stands at eye height and slides along a wall", () => {
    const scene = room({ "5,4": "wall" });
    const stepped = walkStep(scene, 4.2, 4.5, 1, 0.45);
    assert.ok(stepped.x < 4.8, `crossed the wall ${stepped.x}`);
    assert.ok(stepped.z > 4.5, "lost the free axis");
    assert.ok(Math.abs(stepped.y - EYE) < 0.02, `eye ${stepped.y}`);
    assert.equal(blocked(scene, 5.2, 4.5), true);
  });

  it("refuses water, lava, and the open edge of the map", () => {
    const scene = room({ "3,3": "water", "6,3": "lava" });
    assert.equal(blocked(scene, 3.5, 3.5), true);
    assert.equal(blocked(scene, 6.5, 3.5), true);
    const edge = walkStep(scene, 0.4, 3, -1, 0);
    assert.ok(edge.x >= 0.26, `left the map ${edge.x}`);
  });

  it("keeps a sparse indoor room inside its wall ring, with a gap", () => {
    const scene = room({ "4,4": "wall" }, "forge");
    assert.equal(blocked(scene, 0.4, 3.5), true);
    assert.equal(blocked(scene, 5.5, 7.4), false);
  });

  it("stops at the taproom bar and stands on the floor", () => {
    const scene = room({}, "tavern");
    assert.equal(blocked(scene, 14, 2.6), true);
    const floor = stand(scene, 16, 8);
    assert.ok(Math.abs(floor.y - EYE) < 0.02);
    assert.equal(blocked(scene, floor.x, floor.z), false);
  });

  it("climbs a stair and stands higher on the mill bank than at its foot", () => {
    const stairs = room({ "3,3": "stairs" });
    const low = feetAt(stairs, 3.5, 3.1);
    const high = feetAt(stairs, 3.5, 3.9);
    assert.ok(high > low + 0.4, `stair ${low} -> ${high}`);
    const tiles: Record<string, TileType> = {};
    for (let z = 8; z <= 13; z++) tiles[`14,${z}`] = "falls";
    for (let x = 2; x <= 28; x++) tiles[`${x},14`] = "water";
    const mill: WalkScene = { width: 2048, height: 1536, grid: 64, theme: "wild", tiles };
    const head = feetAt(mill, 12.7, 8.3);
    const foot = feetAt(mill, 12.7, 14.8);
    assert.ok(head > foot + 0.4, `bank ${head} foot ${foot}`);
    assert.equal(blocked(mill, 14.5, 10.5), true);
  });
});
