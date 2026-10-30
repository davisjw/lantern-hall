import type { SystemId } from "./types";

export interface DicePreset {
  id: string;
  label: string;
  expression: string;
}

export interface Guide {
  id: string;
  audience: "table" | "facilitator";
  title: string;
  body: string;
}

export interface GameSystem {
  id: SystemId;
  name: string;
  short: string;
  facilitator: string;
  player: string;
  presets: DicePreset[];
  conditions: string[];
  guides: Guide[];
}

export const SYSTEMS: GameSystem[] = [
  {
    id: "dnd5e",
    name: "Dungeons & Dragons",
    short: "5th edition",
    facilitator: "DM",
    player: "Player",
    presets: [
      { id: "adv", label: "Adv", expression: "2d20kh1" },
      { id: "dis", label: "Dis", expression: "2d20kl1" },
      { id: "stat", label: "4d6dl1", expression: "4d6dl1" },
      { id: "dmg", label: "2d6", expression: "2d6" },
    ],
    conditions: ["Blinded", "Charmed", "Frightened", "Poisoned", "Prone", "Restrained", "Asleep", "Concentrating", "Blessed", "Marked"],
    guides: [
      {
        id: "combat",
        audience: "facilitator",
        title: "Combat basics",
        body: "Roll 1d20 plus Dexterity for initiative. Higher goes first. When a creature you can see leaves your reach, you may spend a reaction on one melee attack. Reveal fog only where the party can see. A carved dungeon is for exploration; keep a single room when the fight is tight.",
      },
      {
        id: "checks",
        audience: "table",
        title: "Making checks",
        body: "Roll 1d20 and add the ability and, if proficient, the proficiency bonus. Meet or beat the difficulty. Advantage is 2d20kh1. Disadvantage is 2d20kl1.",
      },
    ],
  },
  {
    id: "coc7e",
    name: "Call of Cthulhu",
    short: "7th edition",
    facilitator: "Keeper",
    player: "Investigator",
    presets: [
      { id: "d100", label: "d100", expression: "1d100" },
      { id: "san", label: "1d6 SAN", expression: "1d6" },
      { id: "dmg", label: "1d8", expression: "1d8" },
      { id: "boom", label: "d6!", expression: "1d6!" },
    ],
    conditions: ["Temporary insanity", "Indefinite insanity", "Unconscious", "Dying", "Frightened"],
    guides: [
      {
        id: "skills",
        audience: "table",
        title: "Skill rolls",
        body: "Roll 1d100. Equal or under the skill succeeds. Hard success is half the skill. Extreme is one fifth. With the Keeper's permission you may push a failed roll once, at greater risk if the second roll fails.",
      },
      {
        id: "sanity",
        audience: "facilitator",
        title: "Sanity",
        body: "A shocking scene costs Sanity, often 1d6 or 1d4. Losing five or more in one scene forces a temporary insanity check. Track current Sanity on the sheet. Magic points are a separate pool.",
      },
    ],
  },
  {
    id: "generic",
    name: "Freeform",
    short: "System-agnostic",
    facilitator: "GM",
    player: "Player",
    presets: [
      { id: "2d6", label: "2d6", expression: "2d6" },
      { id: "3d6", label: "3d6", expression: "3d6" },
      { id: "kh", label: "2d20kh1", expression: "2d20kh1" },
      { id: "kl", label: "2d20kl1", expression: "2d20kl1" },
    ],
    conditions: ["Hurt", "Stressed", "Hidden", "Marked"],
    guides: [
      {
        id: "frame",
        audience: "facilitator",
        title: "Scene framing",
        body: "Open on a concrete situation with tension. Name the place, who is present, and what is about to change. Ask questions and honor the answers. Cut when a scene stalls, and spotlight quieter players.",
      },
      {
        id: "play",
        audience: "table",
        title: "Playing freeform",
        body: "Say what your character does, not which rule you want. The table picks a die when the outcome is uncertain. Build on what the others just said.",
      },
    ],
  },
];

export function searchGuides(system: GameSystem, query: string): Guide[] {
  const words = query.toLowerCase().split(/\W+/).filter((word) => word.length > 2);
  if (words.length === 0) return system.guides;
  return system.guides.filter((guide) => {
    const hay = `${guide.title} ${guide.body}`.toLowerCase();
    return words.some((word) => hay.includes(word));
  });
}

export function getSystem(id: string | undefined): GameSystem {
  return SYSTEMS.find((system) => system.id === id) ?? SYSTEMS[0]!;
}
