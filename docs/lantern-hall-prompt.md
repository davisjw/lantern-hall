# Lantern Hall — build prompt

You are working in the existing Lantern Hall app (TanStack Start, React 19, Tailwind v4, Zustand persist key `lantern-hall-v1`). Do not restart from a blank app. Do not add accounts, a database for play data, Discord, voice, or a self-hosted installer. Auth stays off. Persistence stays in localStorage. Desktop means the browser app.

The table is a hot-seat virtual tabletop. The keeper (DM / Keeper / GM) and the players share one browser, with a Player view that hides keeper secrets. A shared-table room already exists; do not rebuild it.

Match the current visual language: walnut, bark, parchment, ember, Fraunces for titles, Outfit for UI. No new palette, no emoji, no gradient blobs. Buttons stay at least 44px on touch. Do not invent a second chrome.

## Already on the table — keep it working

- Scenes, fog, tile paint, closed doors and secret doors, dungeon carving, dice with keep/drop and exploding dice, odds, templates (circle, cone, line, square), company list, character and monster sheets, actions, world events, sounds, flourishes.
- Sheets live in the right tray under Company. A hero or monster has a role, hit points, speed, armor, and (for the fantasy rules) six abilities. Hero and Monster add someone. Mira Vale and the owlbear are the examples.
- Actions: Strike, Shot, Cantrip, Mend, Step for heroes. Bite, Rend, Roar, Lunge for monsters. World: Thunderclap, Door slams, Trap springs, Coin on the bar, The room shifts. `@attack` uses the sheet's attack bonus. `@damage` uses the damage line. Change edits the list. Base set restores it. Players may edit their own heroes and allies. The keeper edits monsters and the world. Playing an action may roll, step along facing, lay a template, play a cue, and draw a flourish.
- Odds copy already explains exact counts versus an 8,000-roll seeded sample, the margin on the average, meet-or-beat, and equal-or-under. Leave that explanation in place.
- Template tool copy already explains drag, circle, cone, line, and square. Leave it.

## 1. Player view must obey the light setting

This was broken: Player view painted the whole map nearly black and only cut a weak hole, and a doused lantern (`light: 0`) replaced scene sight with zero, so the table went black and miniatures vanished.

Required behavior, in both DM view and Player view:

- Scene sight (the Sight control: Off, 20 ft, 30 ft, 40 ft, 60 ft) is the ambient distance heroes and allies can see.
- A miniature's Light control is a carried lantern. Off means no lantern. On means a radius in feet. The plus and minus change that radius.
- The room Lights control (header bulb, and "Lights are on" under Sight) turns every carried lantern off at once. It must not turn off scene sight.
- Seeing distance for a hero or ally is the greater of scene sight and their lantern, unless the room lights are out, in which case only scene sight remains. A lantern set to 0 must not zero out scene sight.
- Foes and props do not get scene sight. They see only if they are carrying a lantern and the room lights are on.
- Player view: cells in line of sight and inside that distance show the map clearly, with a soft dim at the edge of the light. Cells the keeper has already revealed, but that are not currently lit, stay dimly visible so the room reads as a room. Cells never revealed stay dark. Miniatures outside current sight stay hidden, including concealed foes.
- If scene sight is Off and nobody is carrying a light, Player view falls back to the keeper's manual fog. Revealed rooms stay visible. The map must never become a solid black field when there is something to see.
- Walls, closed doors, secret doors, pits, and empty squares still block sight. An open door does not. Players still see a secret door as a wall.
- Do not let Player view ignore a lantern the keeper left on, and do not let DM view and Player view disagree about the same radii.

## 2. Character icons, static or animated

Every hero, ally, and monster needs a portrait icon on the sheet and on the miniature, instead of initials alone.

Default icons are chosen from the sheet, not typed in by hand:

- Read the role (class, job, or nature) and, when the fantasy abilities are filled in, infer a rough build. Examples: high Dex and role Rogue → a rogue; role containing priest, cleric, or chaplain → a cleric; wizard, witch, or scholar → a mage; beast, wolf, owlbear → a creature; horror or cult → a cultist. If nothing matches, use a plain traveler for heroes and a plain foe for monsters.
- Ship a small built-in set, drawn in the Lantern Hall palette (walnut, parchment, ember, muted cloth). No chibi, no glossy game-UI portraits, no text in the art. Each entry has a still frame and a short idle (a breath, a cloak shift, a flame). Keep the set to about eight: traveler, fighter, rogue, mage, priest, beast, horror, foe.
- While an action is playing, swap to a matching motion for about a second: Strike and Bite use a slash, Shot and spells that throw a line use a cast, Mend uses a glow, Step and Lunge use a stride, Roar uses a rear. Then return to idle. Respect `prefers-reduced-motion`: show the still frame only.
- The icon sits in the miniature circle on the map and at the top of the sheet. It must stay legible at miniature size.

Who may change an icon:

- A player, in Player view, may change the icon only on heroes and allies.
- The keeper may change any hero, ally, or monster.
- Changing means picking another built-in icon, and choosing Still or Animated. Store the choice on the miniature (`icon` id, `iconMotion`: `"still"` or `"animated"`). Empty means "use the default for this role."
- Base set on the sheet clears a custom icon back to the role default. It must not wipe the rest of the sheet.
- Concealed foes do not show their icon to players.

Do not call an image API on every page load. The built-in set is local. Do not add uploads of arbitrary files in this pass.

## 3. All ones and all tops — ask the keeper for an effect

After any roll that used at least one die (the dice tray, a formula, an action, initiative, `@attack`, `@damage`), inspect the kept faces. Dropped dice do not count. Modifiers do not count. Exploded extra faces do count as dice that were rolled and kept.

- If every kept face is 1, the roll is a washout. A single 1 on a 1d20 counts. 2d6 showing 1 and 1 counts. 2d6 showing 1 and 2 does not. Only kept faces count, so advantage that drops a 1 and keeps a higher face is not a washout. Advantage that keeps a 1 is.
- If every kept face shows that die's maximum (a d20 showing 20, a d6 showing 6, a d8 showing 8), the roll is a clean sweep. Mixed dice still count: 1d8+1d6 is a sweep only when the d8 is 8 and the d6 is 6. A lone natural 20 counts. A dropped low face does not spoil a sweep, and a dropped high face does not create one.
- One die that is both the only die and a 1 is a washout, not a sweep. One die that is the maximum is a sweep, not a washout.

When either happens, and only then:

- Do not invent the effect yourself and do not fire it automatically.
- If the viewer is the keeper, open a small prompt over the table, not a browser `alert`. Title it "Washout" or "Clean sweep." Say which roll, and the faces. Ask for one short effect. Washout asks for a negative effect. Clean sweep asks for a positive effect. The field is required to confirm, with a Skip that logs nothing extra.
- On confirm, write one log line in the table voice: the character or "The table", the roll, and the keeper's sentence. Cap the sentence at 240 characters.
- In Player view, do not show the prompt. Leave a single log line that the keeper has a washout or a clean sweep to answer, without asking the player to invent the effect. When the keeper later answers on their side, the line updates. In hot-seat, switching back to DM shows the pending prompt if it was not answered.
- Play the existing fumble cue for a washout and the existing crit cue for a clean sweep, unless the table is muted. Do not add a second fanfare.
- A pending prompt must not block moving miniatures or rolling again. A newer washout or sweep replaces an unanswered prompt. Only one is pending.
- Store the pending prompt in memory, not as a permanent campaign field, aside from the log line once answered.

## How to know it works

- Player view of the Amber Taproom shows the party, the bar, and the floor. The edge of sight is dimmer. Unrevealed cellar dark stays dark. Turning a hero's Light off does not black out the room. Turning room lights off removes lantern halos and leaves scene sight. Setting Sight to Off shows the revealed taproom, not a black canvas.
- A rogue's miniature and sheet show the rogue icon, idling. Strike plays the slash motion once, then idle returns. The player can set their hero to Still. The keeper can set the owlbear's icon. Player view does not show a hidden foe's icon.
- Roll `1d6` until a 1: the keeper gets Washout. Roll until a 6: Clean sweep. `2d6` only prompts when both faces match the rule. Skip writes no effect. A sentence writes one log line. Player view does not show the editor.

## Do not

- Do not add accounts, Discord, voice, server-side dice, or a second map renderer.
- Do not remove Company, actions, world events, templates, or the odds explanation.
- Do not call an AI model for icons or for the washout text. The keeper writes the effect.
