import type { Kind, SystemId, TokenColor } from "./types";

export interface Arrival {
  name: string;
  kind: Kind;
  color: TokenColor;
  size: 1 | 2;
  hp: number;
  ac: number;
  initMod: number;
  atk: number;
  dmg: string;
  hidden: boolean;
  note: string;
}

const CAST: Record<SystemId, Arrival[]> = {
  dnd5e: [
    {
      name: "Sera Quill",
      kind: "ally",
      color: "tide",
      size: 1,
      hp: 9,
      ac: 12,
      initMod: 2,
      atk: 3,
      dmg: "1d4",
      hidden: false,
      note: "Traveling scribe. Secret: she is copying the party's names for someone in the city.",
    },
    {
      name: "Bram Holt",
      kind: "foe",
      color: "wine",
      size: 1,
      hp: 16,
      ac: 13,
      initMod: 1,
      atk: 4,
      dmg: "1d6+2",
      hidden: true,
      note: "Door warden. Secret: he owes the cellar knife a favor, and he knows the whistle.",
    },
    {
      name: "Sister Hale",
      kind: "ally",
      color: "gold",
      size: 1,
      hp: 22,
      ac: 16,
      initMod: 0,
      atk: 5,
      dmg: "1d8+2",
      hidden: false,
      note: "Field chaplain. Secret: her holy symbol is warm because something answered.",
    },
    {
      name: "The Maw",
      kind: "foe",
      color: "rose",
      size: 2,
      hp: 45,
      ac: 14,
      initMod: 1,
      atk: 7,
      dmg: "2d6+4",
      hidden: true,
      note: "It came up the stairs. Secret: it will not cross a closed door unless blood is on the threshold.",
    },
  ],
  coc7e: [
    {
      name: "Dr. Ives",
      kind: "ally",
      color: "ash",
      size: 1,
      hp: 8,
      ac: 10,
      initMod: 1,
      atk: 0,
      dmg: "1d3",
      hidden: false,
      note: "Alienist. Secret: he has already failed one Sanity roll tonight and is hiding it.",
    },
    {
      name: "The Man in Oilskin",
      kind: "foe",
      color: "tide",
      size: 1,
      hp: 11,
      ac: 11,
      initMod: 2,
      atk: 3,
      dmg: "1d6",
      hidden: true,
      note: "He asks for a name, not a drink. Secret: the name he wants is already in the investigator's notes.",
    },
    {
      name: "Nell Park",
      kind: "ally",
      color: "copper",
      size: 1,
      hp: 10,
      ac: 12,
      initMod: 3,
      atk: 2,
      dmg: "1d4",
      hidden: false,
      note: "Reporter. Secret: her camera has one frame left, and she will spend it badly.",
    },
    {
      name: "What Wore the Coat",
      kind: "foe",
      color: "slate",
      size: 2,
      hp: 28,
      ac: 9,
      initMod: 0,
      atk: 5,
      dmg: "1d8",
      hidden: true,
      note: "The coat still drips. Secret: a successful Spot Hidden shows the sleeves are empty.",
    },
  ],
  generic: [
    {
      name: "A stranger",
      kind: "ally",
      color: "copper",
      size: 1,
      hp: 8,
      ac: 11,
      initMod: 1,
      atk: 2,
      dmg: "1d6",
      hidden: false,
      note: "Knows one true thing and one useful lie. Ask which they offer first.",
    },
    {
      name: "Trouble",
      kind: "foe",
      color: "wine",
      size: 1,
      hp: 12,
      ac: 12,
      initMod: 2,
      atk: 3,
      dmg: "1d8",
      hidden: true,
      note: "Arrives with a demand. Secret: they will leave if the table grants one small, costly yes.",
    },
    {
      name: "The regular",
      kind: "ally",
      color: "gold",
      size: 1,
      hp: 6,
      ac: 10,
      initMod: 0,
      atk: 1,
      dmg: "1d4",
      hidden: false,
      note: "Has been here longer than the sign on the door. They remember last time.",
    },
    {
      name: "Weather",
      kind: "foe",
      color: "slate",
      size: 2,
      hp: 20,
      ac: 10,
      initMod: 0,
      atk: 4,
      dmg: "1d10",
      hidden: false,
      note: "Not a person. The scene itself turns. Cover helps. Waiting does not.",
    },
  ],
};

export function nextArrival(systemId: SystemId): Arrival {
  const cast = CAST[systemId];
  return cast[Math.floor(Math.random() * cast.length)]!;
}
