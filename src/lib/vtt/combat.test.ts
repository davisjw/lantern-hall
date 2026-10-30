import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bleedOne, canStrike, harm, mend } from "./combat.ts";
import type { Token } from "./types.ts";

function figure(partial: Partial<Token> & Pick<Token, "name" | "kind" | "hp">): Token {
  return {
    id: "id",
    color: "copper",
    x: 0,
    y: 0,
    size: 1,
    maxHp: 12,
    ac: 14,
    init: 0,
    initMod: 0,
    atk: 4,
    dmg: "1d6",
    hidden: false,
    conditions: [],
    note: "",
    ...partial,
  };
}

describe("harm", () => {
  it("stuns a creature at 0 and kills them at -3", () => {
    const stunned = harm(figure({ name: "Mira", kind: "pc", hp: 4 }), 4);
    assert.equal(stunned.token.hp, 0);
    assert.ok(stunned.token.conditions.includes("Stunned"));
    assert.equal(stunned.line, "Mira is stunned at 0.");

    const fading = harm(stunned.token, 2);
    assert.equal(fading.token.hp, -2);
    assert.ok(fading.token.conditions.includes("Stunned"));
    assert.ok(!fading.token.conditions.includes("Dead"));

    const dead = harm(fading.token, 2);
    assert.equal(dead.token.hp, -3);
    assert.ok(dead.token.conditions.includes("Dead"));
    assert.ok(!dead.token.conditions.includes("Stunned"));
    assert.equal(harm(dead.token, 5).token.hp, -3);
  });

  it("destroys an object at 0 and does not bleed it", () => {
    const cask = figure({ name: "Cask", kind: "object", hp: 3, maxHp: 3 });
    const hit = harm(cask, 8);
    assert.equal(hit.token.hp, 0);
    assert.ok(hit.token.conditions.includes("Destroyed"));
    assert.equal(hit.line, "Cask is destroyed.");
    assert.equal(bleedOne(hit.token, true).line, null);
    assert.equal(canStrike(hit.token), false);
  });

  it("lets a strike land on a stunned creature, not a marker or the dead", () => {
    const stunned = harm(figure({ name: "Wolf", kind: "foe", hp: 2 }), 2).token;
    assert.equal(canStrike(stunned), true);
    assert.equal(canStrike(figure({ name: "Pin", kind: "marker", hp: 1 })), false);
    const dead = figure({ name: "Ash", kind: "pc", hp: -3, conditions: ["Dead"] });
    assert.equal(canStrike(dead), false);
  });
});

describe("bleed and mend", () => {
  it("drops a dying creature only when the slip lands", () => {
    const dying = figure({ name: "Ash", kind: "pc", hp: 0, conditions: ["Stunned"] });
    const held = bleedOne(dying, false);
    assert.equal(held.token.hp, 0);
    assert.match(held.line ?? "", /holds on/);
    const slipped = bleedOne(dying, true);
    assert.equal(slipped.token.hp, -1);
    assert.equal(bleedOne(figure({ name: "Mira", kind: "pc", hp: 5 }), true).line, null);
  });

  it("clears stun when healing brings someone above 0", () => {
    const down = figure({ name: "Mira", kind: "pc", hp: -1, conditions: ["Stunned"] });
    const up = mend(down, 4);
    assert.equal(up.token.hp, 3);
    assert.deepEqual(up.token.conditions, []);
  });
});
