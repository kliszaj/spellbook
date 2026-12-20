// Deck synergy: links between cards from what each one gives and wants (its tags). Pure: no network, no files.
// score() compares a deck with random ones. It failed its fair test on 2026-12-20 (9 of 15 unseen precons),
// so the app shows links only; score() is kept for scripts/synergy-fair-test.mjs.

// tag: [what a card that gives it does, what a card that wants it does]
export const TAGS = {
  token: ["makes creature tokens", "rewards having many creatures"],
  treasure: ["makes Treasure", "rewards Treasure"],
  food: ["makes Food", "rewards Food"],
  clue: ["makes Clues", "rewards Clues"],
  blood: ["makes Blood", "rewards Blood"],
  artifact: ["makes artifacts", "rewards having artifacts"],
  sac: ["lets you sacrifice", "rewards being sacrificed or sacrificing"],
  fodder: ["is good to sacrifice", "needs something to sacrifice"],
  death: ["makes creatures die", "rewards creatures dying"],
  grave: ["fills your graveyard", "uses your graveyard"],
  reanimate: ["returns creatures to play", "is worth returning to play"],
  discard: ["makes you discard", "rewards discarding"],
  oppdiscard: ["makes opponents discard", "rewards opponents discarding"],
  oppmill: ["fills opponents' graveyards", "uses opponents' graveyards"],
  draw: ["draws cards", "rewards drawing cards"],
  oppdraw: ["makes opponents draw", "rewards opponents drawing"],
  life: ["gains life", "rewards gaining life"],
  hurt: ["makes players lose life", "rewards players losing life"],
  counter: ["adds +1/+1 counters", "rewards +1/+1 counters"],
  anycounter: ["adds more counters", "has counters worth adding to"],
  shrink: ["adds -1/-1 counters", "rewards -1/-1 counters"],
  poison: ["gives poison", "rewards poisoned opponents"],
  time: ["uses time counters", "rewards time counters"],
  exilecast: ["lets you play cards from exile", "rewards playing cards from exile"],
  castother: ["lets you cast from outside your hand", "rewards casting from outside your hand"],
  cascade: ["has cascade or discover", "rewards cascade"],
  top: ["arranges the top of your library", "uses the top of your library"],
  bigcost: ["costs a lot of mana", "rewards expensive cards"],
  cheat: ["puts cards into play for free", "is expensive and worth putting into play"],
  ramp: ["makes extra mana", "needs a lot of mana"],
  land: ["puts lands into play", "rewards lands entering"],
  bigpower: ["has or gives high power", "rewards high power"],
  evasion: ["makes creatures hard to block", "needs to get past blockers"],
  combatdmg: ["makes creatures hard to block", "rewards combat damage"],
  attack: ["makes attacking better", "rewards attacking"],
  flicker: ["blinks your permanents", "is worth blinking"],
  etb: ["does something when it enters", "rewards cards entering"],
  equip: ["is or finds Equipment or Auras", "rewards Equipment or Auras"],
  dice: ["rolls dice", "rewards dice rolls"],
  coin: ["flips coins", "rewards coin flips"],
  vote: ["starts votes", "rewards voting"],
  party: ["is a party creature", "rewards a full party"],
  monarch: ["makes you the monarch", "rewards being the monarch"],
  goad: ["goads creatures", "rewards goading"],
  steal: ["takes opponents' cards", "rewards taking opponents' cards"],
  curse: ["is or finds a Curse", "rewards Curses"],
  storm: ["casts many spells in a turn", "rewards casting many spells"],
  spell: ["is an instant or sorcery", "rewards instants and sorceries"],
  copy: ["makes copies", "is worth copying"],
  gift: ["gives opponents something", "rewards giving to opponents"],
  tap: ["taps or untaps creatures", "rewards tapping or untapping"],
  fly: ["flies or gives flying", "rewards flyers"],
  colours: ["makes every colour of mana", "rewards playing many colours"],
  xmana: ["has X in its cost", "rewards X spells"],
};

// Tags that mean one plan, so the app can show it as one theme: [title, tags supplied, tags used, "14 …", "16 …"]
const THEMES = [
  ["Creature tokens", ["token"], ["token"], "make creatures", "get better with creatures"],
  ["Graveyard", ["grave"], ["grave"], "fill the graveyard", "use the graveyard"],
  ["Sacrifice", ["sac"], ["sac", "death"], "let you sacrifice", "pay you when creatures die"],
  ["Big attacks", ["bigpower", "evasion", "attack", "combatdmg"], ["bigpower", "evasion", "attack", "combatdmg"], "make attacks bigger or harder to block", "reward attacking"],
  ["Counters", ["counter", "anycounter"], ["counter", "anycounter"], "add counters", "get better with counters"],
  ["Artifacts", ["artifact", "Artifact", "treasure", "food", "clue", "blood"], ["artifact", "Artifact", "treasure", "food", "clue", "blood"], "are or make artifacts", "get better with artifacts"],
  ["Enchantments", ["Enchantment"], ["Enchantment"], "are enchantments", "get better with enchantments"],
  ["Equipment and Auras", ["equip", "Equipment", "Aura"], ["equip", "Equipment", "Aura"], "are or find Equipment or Auras", "get better with them"],
  ["Spells", ["spell", "storm"], ["spell", "storm", "Instant", "Sorcery"], "are instants and sorceries", "reward casting them"],
  ["Lands", ["land"], ["land", "Land"], "put lands into play", "reward lands entering"],
  ["Big mana", ["ramp"], ["ramp"], "make extra mana", "need a lot of mana"],
  ["Expensive cards", ["cheat", "bigcost"], ["cheat", "bigcost"], "cost a lot or put cards into play for free", "reward big cards or are worth cheating in"],
  ["Returning creatures", ["reanimate"], ["reanimate"], "return creatures to play", "are worth returning"],
  ["Blink", ["flicker"], ["flicker"], "blink your permanents", "are worth blinking"],
  ["Entering play", ["etb"], ["etb"], "do something when they enter", "reward cards entering"],
  ["Life gain", ["life"], ["life"], "gain life", "reward gaining life"],
  ["Life loss", ["hurt"], ["hurt"], "make players lose life", "reward players losing life"],
  ["Card draw", ["draw"], ["draw"], "draw cards", "reward drawing cards"],
  ["Discard", ["discard"], ["discard"], "make you discard", "reward discarding"],
  ["Opponents discard", ["oppdiscard"], ["oppdiscard"], "make opponents discard", "reward it"],
  ["Opponents draw", ["oppdraw"], ["oppdraw"], "make opponents draw", "reward it"],
  ["Mill", ["oppmill"], ["oppmill"], "fill opponents' graveyards", "use opponents' graveyards"],
  ["Casting from elsewhere", ["exilecast", "castother", "cascade"], ["exilecast", "castother", "cascade"], "let you cast from outside your hand", "reward doing it"],
  ["Top of the library", ["top"], ["top"], "arrange the top of your library", "use the top of your library"],
  ["Copies", ["copy"], ["copy"], "make copies", "are worth copying"],
  ["Flying", ["fly"], ["fly"], "fly or give flying", "reward flyers"],
  ["Tapping", ["tap"], ["tap"], "tap or untap creatures", "reward it"],
  ["-1/-1 counters", ["shrink"], ["shrink"], "add -1/-1 counters", "reward them"],
  ["Poison", ["poison"], ["poison"], "give poison", "reward poisoned opponents"],
  ["Time counters", ["time"], ["time"], "use time counters", "reward them"],
  ["All colours", ["colours"], ["colours"], "make every colour of mana", "reward many colours"],
  ["X spells", ["xmana"], ["xmana"], "have X in their cost", "reward X spells"],
  ["Stealing", ["steal"], ["steal"], "take opponents' cards", "reward it"],
  ["Giving", ["gift"], ["gift"], "give opponents something", "reward giving"],
  ["Goad", ["goad"], ["goad"], "goad creatures", "reward goading"],
  ["Monarch", ["monarch"], ["monarch"], "make you the monarch", "reward being the monarch"],
  ["Party", ["party"], ["party"], "are party creatures", "reward a full party"],
  ["Dice and coins", ["dice", "coin"], ["dice", "coin"], "roll dice or flip coins", "reward it"],
  ["Voting", ["vote"], ["vote"], "start votes", "reward voting"],
  ["Curses", ["curse", "Curse"], ["curse", "Curse"], "are or find Curses", "reward Curses"],
];
const THEMED = new Set(THEMES.flatMap(([, gives, wants]) => [...gives, ...wants]));
const NOT_KIN = new Set(["Legendary", "Colorless", "Basic", "Snow", "Creature", "Planeswalker", "Battle", "Kindred", "Tribal"]);

const PARTY = ["Cleric", "Rogue", "Warrior", "Wizard"];
const CHANGELING = ["Elf", "Faerie", "Horror", "Demon", "Dragon", "Human", ...PARTY];
const STRENGTH = { 3: 1, 2: 0.6 };
const RUNS = 60;

// The front face decides type, cost and size; printings of a card share its oracle id.
export function cardFacts(card) {
  const face = card.card_faces?.[0] || {}, cost = card.mana_cost || face.mana_cost || "";
  const type = String(face.type_line || card.type_line || "").split(" // ")[0];
  const mv = [...cost.split(" // ")[0].matchAll(/\{([^}]+)\}/g)].reduce((n, [, s]) => n + (/^\d+$/.test(s) ? Number(s) : s === "X" ? 0 : 1), 0);
  const power = parseInt(card.power ?? face.power, 10);
  return {
    id: card.oracle_id || face.oracle_id || null, name: card.name,
    types: type.split(/[\s—]+/).filter(Boolean), keywords: card.keywords || [],
    mv, power: Number.isFinite(power) ? power : 0, x: /\{X\}/.test(cost),
    colorless: !/[WUBRG]/.test(cost.split(" // ")[0]), identity: (card.color_identity || []).join(""),
  };
}

// Types, keywords and size count as things a card gives, so nobody has to tag them by hand.
export function prepareCard(facts, tags) {
  const gives = new Set([...tags.gives, ...facts.types]), creature = facts.types.includes("Creature");
  const has = (...words) => words.some((w) => facts.keywords.includes(w)), add = (...xs) => xs.forEach((x) => gives.add(x));
  if (facts.types.includes("Instant") || facts.types.includes("Sorcery")) add("spell");
  if (facts.types.includes("Equipment") || facts.types.includes("Aura")) add("equip");
  if (has("Flying") && creature) add("fly", "evasion");
  if (has("Menace", "Skulk", "Shadow", "Fear", "Intimidate", "Horsemanship")) add("evasion");
  if (has("Infect", "Toxic")) add("poison");
  if (has("Suspend", "Vanishing")) add("time");
  if (has("Suspend", "Foretell")) add("exilecast", "castother");
  if (has("Flashback", "Retrace", "Escape", "Disturb", "Rebound", "Jump-start", "Cascade")) add("castother");
  if (has("Cascade")) add("cascade", "exilecast");
  if (facts.mv >= 6) add("bigcost");
  if (facts.power >= 5) add("bigpower");
  if (facts.x) add("xmana");
  if (facts.colorless) add("Colorless");
  // A creature that is hard to block doesn't help another creature connect; only granting evasion does.
  if (tags.gives.includes("evasion") && !creature) add("combatdmg");
  if (has("Changeling")) add(...CHANGELING);
  if (PARTY.some((x) => gives.has(x))) add("party");
  // Using a mechanic isn't the same as rewarding it, so a minor want for something the card already does is dropped.
  const wants = tags.wants.filter((w) => !tags.gives.includes(w)).map((w) => [w.replace("!", ""), w.endsWith("!") ? 3 : 2]);
  return { ...facts, gives, wants, tagged: new Set(tags.gives) };
}

const helps = (a, b) => b.wants.filter(([tag]) => a.gives.has(tag)).map(([tag, weight]) => ({ tag, weight, from: a.id, to: b.id }));
export const pairLinks = (a, b) => [...helps(a, b), ...helps(b, a)];

const isA = (t) => (/^(Legendary|Colorless|Basic|Snow)$/.test(t) ? `is ${t.toLowerCase()}` : `is ${/^[AEIOU]/.test(t) ? "an" : "a"} ${t}`);
// "Krenko makes creature tokens; Impact Tremors rewards having many creatures"
export function linkText(tag, giver, wanter) {
  const [gives, wants] = TAGS[tag] || [isA(tag), `rewards ${tag} cards`];
  return `${giver} ${gives}; ${wanter} ${wants}`;
}

function strength(a, b) {
  let best = 0;
  for (const [tag, w] of b.wants) if (w > best && a.gives.has(tag)) best = w;
  for (const [tag, w] of a.wants) if (w > best && b.gives.has(tag)) best = w;
  return best ? STRENGTH[best] : 0;
}

export function createScorer(pool) {
  const typical = new Map(); // what an average pool card would give a card, so common effects don't count as synergy
  function usual(a) {
    if (!typical.has(a)) typical.set(a, pool.reduce((t, p) => t + (p.id === a.id ? 0 : strength(a, p)), 0) / pool.length);
    return typical.get(a);
  }
  function values(deck) {
    const got = new Array(deck.length).fill(0);
    for (let i = 0; i < deck.length; i++) for (let j = i + 1; j < deck.length; j++) { const s = strength(deck[i], deck[j]); got[i] += s; got[j] += s; }
    return deck.map((a, i) => 1 - Math.exp(-Math.max(0, got[i] - usual(a) * (deck.length - 1)) / 3));
  }
  const mean = (xs) => (xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : 0);

  function score(cards, colours) {
    const deck = [...cards].sort((a, b) => (a.id < b.id ? -1 : 1)); // the order cards arrive in must not matter
    const value = values(deck), real = 100 * mean(value), own = new Set(deck.map((c) => c.id));
    const legal = pool.filter((c) => !own.has(c.id) && [...c.identity].every((x) => colours.includes(x)));
    const result = {
      score: Math.round(real), random: null, beats: null, verdict: null,
      cards: deck.map((c, i) => ({
        id: c.id, name: c.name, value: value[i],
        links: deck.filter((d) => d !== c).flatMap((d) => pairLinks(c, d)).sort((a, b) => b.weight - a.weight),
      })).sort((a, b) => b.value - a.value),
    };
    if (!deck.length || legal.length < deck.length * 2) return result; // too few cards to draw varied random decks
    let seed = 11;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const random = Array.from({ length: RUNS }, () => {
      for (let i = 0; i < deck.length; i++) { const j = i + Math.floor(rnd() * (legal.length - i)); [legal[i], legal[j]] = [legal[j], legal[i]]; }
      return 100 * mean(values(legal.slice(0, deck.length)));
    });
    const beats = random.filter((r) => r < real).length / RUNS;
    return { ...result, random: Math.round(mean(random)), beats, verdict: beats < 0.95 ? "few" : real >= 45 ? "tight" : "connected" };
  }

  // The plans a deck is built on, biggest first. A plan counts when the deck has more cards using it than
  // common cards would bring by chance: almost every deck draws cards, so card draw is rarely a theme.
  function themesOf(deck, most = 4) {
    const kin = [...new Set(deck.flatMap((c) => c.wants.map(([tag]) => tag)))].filter((t) => !THEMED.has(t) && !TAGS[t] && !NOT_KIN.has(t))
      .map((t) => [t, [t], [t], `are or make ${t} cards`, `get better with ${t} cards`]);
    // A creature that is merely big doesn't help the others attack, so high power counts only when the card was tagged for it.
    const supplies = (c, tags) => tags.some((t) => (t === "bigpower" ? c.tagged.has(t) : c.gives.has(t)));
    const uses = (c, tags) => c.wants.some(([t]) => tags.includes(t));
    // A card that wants a kind the deck hardly has as cards (Saprolings, say) is after the tokens.
    const fromTokens = kin.map(([t]) => t).filter((t) => deck.filter((c) => c.gives.has(t)).length < 3);
    const all = THEMES.map((t) => (t[1][0] === "token" ? [t[0], t[1], [...t[2], ...fromTokens], t[3], t[4]] : t));
    return [...all, ...kin.map(([t, ...rest]) => [`${t} cards`, ...rest])].map(([title, gives, wants, supplyText, useText]) => {
      const supply = deck.filter((c) => supplies(c, gives)), use = deck.filter((c) => uses(c, wants));
      const usual = (test, tags) => (pool.filter((c) => test(c, tags)).length / (pool.length || 1)) * deck.length;
      const extraUse = use.length - usual(uses, wants), extraSupply = supply.length - usual(supplies, gives);
      return { title, supplyText, useText, supply: supply.map((c) => c.id), use: use.map((c) => c.id), size: extraUse * 2 + extraSupply, extraUse };
    }).filter((t) => t.supply.length >= 3 && t.use.length >= 3 && t.extraUse >= 2 && t.size >= 6)
      .sort((a, b) => b.size - a.size).slice(0, most).map(({ size, extraUse, ...t }) => ({ ...t, plan: /^[A-Z][a-z]/.test(t.title) && !kin.some(([k]) => t.title === `${k} cards`) ? t.title[0].toLowerCase() + t.title.slice(1) : t.title }));
  }

  // Everything the Synergy tab shows. `links` holds [giver, wanter, tag] as positions in `cards`, strongest link per pair;
  // `words` has the wording for the tags used, so the page can say why two cards work together.
  function map(cards) {
    const deck = [...cards].sort((a, b) => (a.id < b.id ? -1 : 1)), at = new Map(deck.map((c, i) => [c.id, i])), links = [], words = {};
    for (let i = 0; i < deck.length; i++) for (let j = i + 1; j < deck.length; j++) {
      const best = pairLinks(deck[i], deck[j]).sort((a, b) => b.weight - a.weight)[0];
      if (!best) continue;
      links.push([at.get(best.from), at.get(best.to), best.tag]);
      words[best.tag] ||= TAGS[best.tag] || [isA(best.tag), `rewards ${best.tag} cards`];
    }
    return { cards: deck.map((c) => ({ id: c.id, name: c.name.split(" // ")[0] })), links, words, themes: themesOf(deck) };
  }
  return { score, map };
}
