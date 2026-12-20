// What each card gives a deck and wants from it, for the synergy score. Tags ship with the app
// (lib/synergy-cards.json); cards that aren't in there are tagged by the AI once and kept in DATA_DIR.
import { createDeckProfiles } from "./deck-profiles.js";
import { createProfileStore } from "./profiles.js";
import { TAGS } from "./synergy.js";

// Bump when TAG_PROMPT changes meaning: every AI tag is redone, and the fair test has to be run again.
export const TAG_PROMPT_VERSION = 1;

export const TAG_PROMPT = `You tag Magic: The Gathering cards for a Commander deck-building app. The app links two cards when one gives what the other wants, so tag what a card does for the cards around it. Judge by function, not wording.

Input lines look like: <id>: <name> | <mana cost> | <type line> | <rules text> | <power/toughness>. Multi-faced cards list their faces separated by " // ".

"gives" lists what the card provides. "wants" lists what makes the card better. Add ! to a want only when the card is built around it and is weak without it.

Tags, as gives / wants:
- token: makes creature tokens / rewards having many creatures or tokens
- treasure, food, clue, blood: makes them / rewards them
- artifact: makes other artifacts / rewards them
- sac: lets you sacrifice / rewards being sacrificed or sacrificing
- fodder: something you are happy to sacrifice / needs things to sacrifice
- death: makes creatures die (removal, wipes) / rewards creatures dying
- grave: fills your graveyard, or returns cards from it to hand / uses cards in your graveyard
- reanimate: returns creatures to play / is worth returning
- discard: makes you discard (cycling counts) / rewards discarding or cycling
- oppdiscard: makes opponents discard / rewards it
- oppmill: puts opponents' cards in their graveyards / uses opponents' graveyards
- draw: draws cards / rewards drawing
- oppdraw: makes opponents draw / rewards it
- life: gains life / rewards gaining life
- hurt: players lose life or take damage outside combat / rewards it
- counter: puts +1/+1 counters / rewards +1/+1 counters
- anycounter: adds or multiplies any counters / has counters worth adding to (loyalty, quest, +1/+1)
- shrink: puts -1/-1 counters / rewards them
- poison: gives poison / rewards poisoned opponents
- time: suspend, vanishing, time counters / changes or rewards them
- exilecast: lets you play cards from exile / rewards it
- castother: lets you cast from graveyard, library or exile / rewards casting from outside your hand
- cascade: has or gives cascade or discover / rewards it
- top: arranges the top of your library / uses the top card
- bigcost: (automatic) / wants cards with high mana value
- cheat: puts cards into play without paying / is expensive and worth it
- ramp: makes extra mana or lowers costs / needs a lot of mana
- land: puts lands into play or hand / rewards lands entering
- bigpower: has or gives high power / rewards high power
- evasion: makes creatures hard to block / needs to connect
- combatdmg: (automatic) / rewards your creatures dealing combat damage
- attack: makes attacking better or more frequent / rewards attacking
- flicker: blinks or bounces your own permanents / is worth blinking
- etb: has a good enters ability / repeats or rewards enters abilities
- equip: is or finds Equipment or Auras / rewards them
- dice, coin, vote, party, monarch, goad, steal, curse, storm: does it / rewards it
- spell: (automatic) / rewards instants and sorceries
- copy: copies spells or permanents / is worth copying
- gift: gives opponents something / rewards it
- tap: taps or untaps creatures / rewards it, or has a tap ability worth repeating
- fly: gives flying or makes flyers / rewards flyers
- colours: makes every colour of mana / wants many colours
- xmana: (automatic) / wants X spells

Rules:
- A want can also be a card type or creature type, capitalised and singular: Goblin, Artifact, Enchantment, Planeswalker, Legendary, Equipment.
- Never list a card's own types, or anything marked automatic, under gives.
- A permanent with a good enters ability gives etb and wants flicker.
- Be sparing: usually 0-3 gives and 0-3 wants, and at most 2 wants with !. Plain mana rocks give only ramp. Plain removal gives only death, and only if creatures die. A card with nothing to link gets empty lists.

Made-up examples:
- Harbour Tallykeeper, a creature: "When this enters, create two 1/1 Thopter artifact creature tokens with flying." -> gives token, artifact, fly, etb; wants flicker
- Gravewind Choir, an enchantment: "Whenever a creature you control dies, each opponent loses 1 life and you gain 1 life." -> gives hurt, life; wants death!, sac!, token
- Moss Elder, an Elf: "Other Elves you control get +1/+1." -> gives nothing; wants Elf!, token
- Copper Dial, an artifact: "Tap: Add one mana of any color." -> gives ramp; wants nothing
- Swift Verdict, an instant: "Destroy target creature." -> gives death; wants nothing

Respond with ONLY minified JSON, no prose or code fences, with exactly one entry per input card and its exact id:
{"cards":[{"id":"c1","gives":["token"],"wants":["flicker"]}]}`;

const list = (items) => ({ type: "array", items });
export const TAG_SCHEMA = {
  type: "object",
  properties: {
    cards: list({
      type: "object",
      properties: { id: { type: "string" }, gives: list({ type: "string", enum: Object.keys(TAGS) }), wants: list({ type: "string" }) },
      required: ["id", "gives", "wants"],
      additionalProperties: false,
    }),
  },
  required: ["cards"],
  additionalProperties: false,
};

// Null when the reply isn't tags at all. Empty lists are a real answer: the card links to nothing.
export function normalizeTags(raw) {
  if (!raw || !Array.isArray(raw.gives) || !Array.isArray(raw.wants)) return null;
  const clean = (xs) => [...new Set(xs.map((x) => String(x).trim()))];
  const known = (t) => Object.hasOwn(TAGS, t);
  const wants = clean(raw.wants).filter((w) => known(w.replace(/!$/, "")) || /^[A-Z][A-Za-z'-]{1,30}!?$/.test(w));
  return {
    gives: clean(raw.gives).filter(known).slice(0, 8),
    wants: wants.filter((w) => w.endsWith("!") || !wants.includes(`${w}!`)).slice(0, 6),
  };
}

export function parseTagResponse(data, ids, model) {
  const profiles = {};
  for (const item of Array.isArray(data?.cards) ? data.cards : []) {
    const oid = ids.get(String(item?.id || "").trim()), tags = oid ? normalizeTags(item) : null;
    if (tags) profiles[oid] = { ...tags, model };
  }
  return { profiles, missing: [...ids.values()].filter((oid) => !profiles[oid]) };
}

export const TAG_KIND = {
  feature: "synergy", verb: "Tag", system: TAG_PROMPT, schema: TAG_SCHEMA, parse: parseTagResponse,
  tokens: { input: 230, output: 60 }, // per card, with its share of the prompt in a 25-card request; an estimate
};

// Same lookup/prepare as card profiles: nothing paid twice, 50 cards at most without a confirm.
export function createCardTags({ shipped, dataDir, getAi, usageLog }) {
  const ready = new Map(shipped.map((c) => [c.id, { gives: c.gives, wants: c.wants }]));
  const store = createProfileStore({ dataDir, file: "card-tags.json", version: TAG_PROMPT_VERSION });
  const profileStore = { ...store, get: async (oid) => ready.get(oid) || store.get(oid) };
  return createDeckProfiles({ profileStore, getAi, usageLog, kind: TAG_KIND });
}
