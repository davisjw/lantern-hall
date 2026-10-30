import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAP_PRESETS } from "./mapshelf.ts";
import { WATER_Y, aimPose, buildElevation, centroid, fallsFragment, flowDir, lavaFragment, planFall, shoreAt, waterFragment, waterVertex } from "./surfaces.ts";

function preset(id: string) {
  const found = MAP_PRESETS.find((item) => item.id === id);
  assert.ok(found, id);
  return found;
}

function moonwell(): Record<string, string> {
  const tiles: Record<string, string> = {};
  for (const [x, y] of [
    [16, 12],
    [16, 13],
    [17, 15],
    [18, 15],
    [19, 15],
    [20, 16],
    [21, 16],
    [22, 16],
  ] as const) {
    tiles[`${x},${y}`] = "water";
  }
  tiles["17,13"] = "falls";
  tiles["17,14"] = "falls";
  return tiles;
}

describe("forge lava", () => {
  it("keeps a coal bed large enough to see, and the walk opens on it", () => {
    const forge = preset("forge");
    const lava = centroid(forge.tiles, "lava");
    assert.ok(lava);
    assert.ok(lava.n >= 20);
    assert.equal(forge.theme, "forge");
    const pose = aimPose({ width: 2048, height: 1536, grid: 64, theme: "forge", tiles: forge.tiles });
    assert.ok(pose.x < 16, `camera x ${pose.x} is the generic room, not the bed`);
    assert.ok(pose.z > lava.z + 3);
    assert.ok(pose.y < 6);
    assert.ok(pose.pitch < -0.4);
  });
});

describe("water and falls", () => {
  it("slopes a fall into the stream instead of standing a wall on it", () => {
    const mill = preset("mill");
    const falls = Object.entries(mill.tiles).filter(([, tile]) => tile === "falls");
    assert.ok(falls.length >= 4);
    for (const [key] of falls) {
      const [x, z] = key.split(",").map(Number);
      const plan = planFall(mill.tiles, x!, z!);
      const drop = Math.abs(plan.y0 - plan.y1);
      assert.ok(drop > 0.05 && drop < 0.7, `${key} drop ${drop}`);
      assert.ok(Math.max(plan.y0, plan.y1) < 1.2);
    }
    const top = planFall(mill.tiles, 14, 8);
    const foot = planFall(mill.tiles, 14, 13);
    assert.ok(Math.max(top.y0, top.y1) > Math.max(foot.y0, foot.y1));
    assert.ok(Math.min(foot.y0, foot.y1) <= WATER_Y + 0.2);
  });

  it("shades water from a ripple normal and a shore, not a painted disc", () => {
    assert.match(waterVertex, /attribute float shore/);
    assert.match(waterFragment, /halfDir/);
    assert.match(waterFragment, /vNormal/);
    assert.match(waterFragment, /vShore/);
    assert.match(waterFragment, /fres/);
    assert.doesNotMatch(waterFragment, /viewDir\.y/);
    assert.doesNotMatch(waterFragment, /vec4\(col, 0\.9\)/);
  });

  it("feathers a fall and cracks a lava crust", () => {
    assert.match(fallsFragment, /vRibbon/);
    assert.match(lavaFragment, /crack/);
    assert.doesNotMatch(lavaFragment, /viewDir\.y/);
  });

  it("foams the bank and leaves the middle of a square clear", () => {
    const tiles = { "5,5": "water" };
    assert.ok(shoreAt(tiles, 5.5, 5.5) < 0.05);
    assert.ok(shoreAt(tiles, 5.05, 5.5) > 0.6);
  });

  it("sends the moonwell downstream, not back up the fall", () => {
    const tiles = moonwell();
    const lip = flowDir(tiles, 17, 13);
    assert.ok(lip.z > 0.8 && Math.abs(lip.x) < 0.2);
    const run = flowDir(tiles, 18, 15);
    assert.ok(run.x > 0.8);
    const pool = flowDir(tiles, 17, 15);
    assert.ok(pool.z >= -0.2, `plunge pool flowed up the fall: ${pool.z}`);
    assert.ok(pool.x > 0.4);
  });

  it("opens a creek from the bank, and leaves a dry field on the wide view", () => {
    const tiles: Record<string, string> = {};
    for (let x = 4; x < 12; x++) tiles[`${x},8`] = "water";
    const creek = aimPose({ width: 2048, height: 1536, grid: 64, theme: "wild", tiles });
    assert.ok(creek.y < 6);
    const field = aimPose({ width: 2048, height: 1536, grid: 64, theme: "wild", tiles: {} });
    assert.ok(field.y > 7);
  });
});

describe("height field", () => {
  it("puts the moonwell pool on a bank and the lower creek in the bed", () => {
    const tiles = moonwell();
    const land = buildElevation(tiles);
    const upper = land.surfaceAt(16.5, 12.5);
    const lower = land.surfaceAt(18.5, 15.5);
    assert.ok(upper !== null && upper > 0.85, `upper pool ${upper}`);
    assert.ok(lower !== null && lower < WATER_Y + 0.04, `lower creek ${lower}`);
    const rim = land.groundAt(15.55, 12.5);
    const far = land.groundAt(3.5, 3.5);
    assert.ok(rim > 0.9, `bank ${rim} does not meet the lip`);
    assert.ok(Math.abs(far) < 0.3, `far ground ${far} became a hill`);
    const besideHead = land.groundAt(18.3, 13.2);
    const besideFoot = land.groundAt(18.3, 14.9);
    assert.ok(besideHead > 0.8, `head bank ${besideHead}`);
    assert.ok(besideFoot < 0.45, `foot bank ${besideFoot}`);
  });

  it("raises the head of the mill race and leaves the foot on the plain", () => {
    const mill = preset("mill");
    const land = buildElevation(mill.tiles);
    const head = land.groundAt(12.7, 8.3);
    const foot = land.groundAt(12.7, 14.4);
    assert.ok(head > 0.75, `head ${head}`);
    assert.ok(foot < 0.45, `foot ${foot}`);
    assert.ok(head > foot + 0.4);
  });
});
