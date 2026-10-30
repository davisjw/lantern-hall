import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { rollOmen, type DieFace, type RollResult } from "./dice.ts";

function result(dice: DieFace[], modifier = 0): RollResult {
  return {
    id: "r",
    label: "test",
    formula: "2d6",
    detail: "",
    dice,
    modifier,
    total: 0,
    crit: false,
    fumble: false,
    at: 0,
  };
}

describe("rollOmen", () => {
  it("calls a washout only when every kept face is 1", () => {
    assert.equal(
      rollOmen(
        result([
          { sides: 6, value: 1, kept: true },
          { sides: 6, value: 1, kept: true },
        ]),
      ),
      "washout",
    );
    assert.equal(
      rollOmen(
        result([
          { sides: 6, value: 1, kept: true },
          { sides: 6, value: 6, kept: false },
        ]),
      ),
      "washout",
    );
    assert.equal(
      rollOmen(
        result([
          { sides: 6, value: 1, kept: true },
          { sides: 6, value: 2, kept: true },
        ]),
      ),
      null,
    );
  });

  it("calls a clean sweep only when every kept face is its maximum", () => {
    assert.equal(
      rollOmen(
        result(
          [
            { sides: 6, value: 6, kept: true },
            { sides: 8, value: 8, kept: true },
          ],
          5,
        ),
      ),
      "sweep",
    );
    assert.equal(
      rollOmen(
        result([
          { sides: 6, value: 6, kept: true },
          { sides: 6, value: 1, kept: false },
        ]),
      ),
      "sweep",
    );
    assert.equal(
      rollOmen(
        result([
          { sides: 20, value: 20, kept: true },
          { sides: 6, value: 4, kept: true },
        ]),
      ),
      null,
    );
    assert.equal(rollOmen(result([])), null);
  });
});
