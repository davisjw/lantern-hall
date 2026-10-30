import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { surfaceSample, terrainTextures, tileNoise, type SurfaceKind } from "./terraintex.ts";

describe("surface textures", () => {
  it("repeats the noise so a tile has no seam", () => {
    assert.equal(tileNoise(0, 1.25, 6), tileNoise(6, 1.25, 6));
    assert.equal(tileNoise(2.4, 0, 6), tileNoise(2.4, 6, 6));
  });

  it("matches the opposite edge of every surface", () => {
    const kinds: SurfaceKind[] = ["earth", "stone", "wood", "snow"];
    for (const kind of kinds) {
      for (const j of [0, 13, 41]) {
        const left = surfaceSample(kind, 0, j, 64);
        const right = surfaceSample(kind, 64, j, 64);
        assert.ok(Math.abs(left.r - right.r) < 1e-6 && Math.abs(left.g - right.g) < 1e-6 && Math.abs(left.b - right.b) < 1e-6);
        const bottom = surfaceSample(kind, j, 0, 64);
        const top = surfaceSample(kind, j, 64, 64);
        assert.ok(Math.abs(bottom.r - top.r) < 1e-6 && Math.abs(bottom.g - top.g) < 1e-6 && Math.abs(bottom.b - top.b) < 1e-6);
      }
    }
  });

  it("keeps strong grain and a little color, not a flat gray fill", () => {
    const set = terrainTextures(64);
    for (const image of [set.earth, set.stone, set.wood]) {
      assert.equal(image.albedo.length, 64 * 64 * 4);
      assert.equal(image.normal.length, image.albedo.length);
      let min = 255;
      let max = 0;
      let chroma = 0;
      for (let i = 0; i < image.albedo.length; i += 4) {
        const r = image.albedo[i]!;
        const g = image.albedo[i + 1]!;
        const b = image.albedo[i + 2]!;
        if (r < min) min = r;
        if (r > max) max = r;
        chroma = Math.max(chroma, Math.abs(r - g), Math.abs(g - b));
      }
      assert.ok(max - min > 80, `range ${max - min}`);
      assert.ok(chroma > 8, `chroma ${chroma}`);
      assert.ok(image.normal[2]! > 120);
    }
  });
});
