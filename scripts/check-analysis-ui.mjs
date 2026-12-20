// Evaluates the pure analysis-helpers block from the web client (public/index.html + public/js) (between the markers).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, run } from "./lib/tiny-test.mjs";
import { commanderSlug as serverCommanderSlug } from "../lib/edhrec.js";
import { readAppSource } from "./lib/app-source.mjs";

const html = readAppSource();
const BEGIN = "// @testable analysis-helpers begin";
const END = "// @testable analysis-helpers end";
if (!html.includes(BEGIN) || !html.includes(END)) throw new Error("analysis helper markers not found in the web client source");
// The analysis asks isCommanderIn() about every card, so the commanders block comes along.
const block = html.split("// @testable commanders begin")[1].split("// @testable commanders end")[0] + html.split(BEGIN)[1].split(END)[0];
const h = Function(`${block}; return { deckGaps, otherChecks, keepOffered, manaAdvice, targetCount, targetRange, gapTileCount, rankAdds, rolesFromProfile, isWincon, deckPlan, planChecks, isWinconText, roleGradeWeight, hypergeomAtLeast, openingHandOdds, drawRandom, commanderSlug, escAttr, oddsTone, typicalCurve, typeTargetsFor, suggestBasicSplit, trimBudget, cutKeepScore, projectToLibrary, pairCommanders, simulateTurns, pickStaples, landEntersTapped, colorBalance, suggestLandCuts, pairLandSwaps, planAutofill, autofillNeeds, estimateBracket, bracketRoom, isExtraTurnText, reviewNumbers, ownedForReview, swapStatus };`)();

// Passing unless told otherwise; only the fields deckGaps and targetCount read.
const check = (key, value, lo, hi = null) => ({ key, value, lo, hi, status: value < lo ? "low" : hi != null && value > hi ? "high" : "ok", pass: value >= lo && (hi == null || value <= hi) });
const chips = (items, total) => h.deckGaps(items, total).map((g) => `${g.kind} ${g.key} ${g.n}`);

test("deckGaps: over 100 the cut comes first, and too much of a role isn't its own chip", () => {
  const items = [check("ramp", 17, 8, 12), check("draw", 8, 10), check("wipes", 0, 3, 5), check("removal", 7, 6, 10)];
  assert.deepEqual(chips(items, 106), ["cut cut 6", "add wipes 3", "add draw 2"]); // furthest from target first
});

test("deckGaps: at exactly 100 too much of a role asks for cuts", () => {
  assert.deepEqual(chips([check("ramp", 14, 8, 12), check("draw", 9, 10)], 100), ["add draw 1", "cut ramp 2"]);
});

test("deckGaps: under 100 it asks for the missing cards, never for cuts", () => {
  assert.deepEqual(chips([check("ramp", 14, 8, 12)], 88), ["add fill 12"]);
});

test("deckGaps: short colours share one chip, named while there are two or fewer", () => {
  const two = h.deckGaps([check("source-W", 3, 5), check("source-U", 6, 5), check("source-B", 2, 5)], 100);
  assert.deepEqual(two.map((g) => g.label), ["Short on white and black mana"]);
  const three = h.deckGaps(["W", "U", "B"].map((c) => check(`source-${c}`, 1, 5)), 100);
  assert.deepEqual(three.map((g) => g.label), ["Short on 3 colours"]);
});

test("deckGaps: wording, part counts round up, and checks without a card fix stay out", () => {
  const g = h.deckGaps([check("wipes", 2, 3, 5), check("lands", 34.5, 36, 38), check("curve", 4.1, 0, 3.5), check("payoffs", 1, 6), check("expensive", 12, 0, 9)], 100);
  assert.deepEqual(g.map((x) => x.title), ["Add 1 board wipe", "Add 2 lands", "Cut 3 expensive cards"]);
  assert.deepEqual(h.deckGaps([check("draw", 10, 10)], 100), []);
  assert.equal(h.deckGaps([], 101)[0].title, "Cut 1 card");
});

test("otherChecks: off-target checks no card swap covers; over 100, too much of a role is part of the cut", () => {
  const items = [check("ramp", 14, 8, 12), check("curve", 4.1, 0, 3.5), check("source-W", 1, 5), check("draw", 3, 10)];
  const others = (total) => h.otherChecks(items, h.deckGaps(items, total), total).map((x) => x.key);
  assert.deepEqual([others(100), others(106), others(88)], [["curve"], ["curve"], ["ramp", "curve"]]);
});

test("keepOffered: a card you added keeps its place, new ones fill the end, stale ones leave", () => {
  const x = (id) => ({ card: { id } }), ids = (xs) => xs.map((y) => y.card.id).join(""), done = (c) => c.id === "b";
  assert.equal(ids(h.keepOffered([], ["a", "b", "c"].map(x), () => false, 2)), "ab");
  assert.equal(ids(h.keepOffered(["a", "b"].map(x), ["a", "c", "d"].map(x), done, 2)), "abc");
  assert.equal(ids(h.keepOffered(["a", "b"].map(x), ["c"].map(x), done, 2)), "bc"); // "a" is no longer suggested
  assert.equal(ids(h.keepOffered(["b"].map(x), ["c"].map(x), done, 0)), "b");       // on target: nothing new
});

test("manaAdvice: a short colour first, then basics that don't match, and never a swap that leaves a colour short", () => {
  const src = (c, have, need, status = "ok") => ({ c, have, need, status }), bal = (c, pipShare, srcShare) => ({ c, pipShare, srcShare });
  const basics = (have, split) => ({ total: 12, have: { W: 0, U: 0, B: 0, R: 0, G: 0, ...have }, split });
  const balance = [bal("B", 0.4, 0.35), bal("R", 0.08, 0.29), bal("G", 0.51, 0.35)], b = basics({ B: 4, R: 2, G: 6 }, { B: 5, R: 1, G: 6 });
  assert.equal(h.manaAdvice({ sources: [src("G", 11.5, 17, "short"), src("R", 5, 7, "low")], balance, basics: b }).title, "Add 6 more green sources.");
  assert.deepEqual(h.manaAdvice({ sources: [src("B", 23, 15), src("R", 18, 7), src("G", 24, 17)], balance, basics: b }),
    { title: "Swap 1 Mountain for 1 Swamp.", text: "Red is 8% of your mana symbols but 29% of your land colours." });
  assert.equal(h.manaAdvice({ sources: [src("B", 23, 15), src("R", 7, 7), src("G", 24, 17)], balance, basics: b }).title, "Your lands fit your spells.");
  assert.equal(h.manaAdvice({ sources: [src("G", 24, 17)], balance: [], basics: { total: 0, have: {}, split: {} } }).title, "Your lands fit your spells.");
  assert.equal(h.manaAdvice({ sources: [], balance: [], basics: null }).title, "No coloured mana needed.");
});

test("targetCount: colour checks count as one", () => {
  const items = [check("ramp", 9, 8), check("draw", 3, 10), check("source-W", 5, 5), check("source-U", 1, 5)];
  assert.deepEqual(h.targetCount(items), { ok: 1, all: 3 });
  assert.deepEqual(h.targetCount(items.slice(0, 3)), { ok: 2, all: 3 });
});

test("targetRange and gapTileCount", () => {
  assert.deepEqual([h.targetRange(10, null), h.targetRange(8, 12), h.targetRange(0, 3.5), h.targetRange(1, 1)], ["10+", "8–12", "up to 3.5", "1"]);
  assert.deepEqual([{ kind: "cut", n: 1 }, { kind: "cut", n: 9 }, { kind: "add", n: 1 }, { kind: "add", n: 40 }].map(h.gapTileCount), [6, 11, 4, 12]);
});

test("rankAdds: owned first, then how often the commander's decks play it, then search order", () => {
  const x = (name, owned, inclusion) => ({ name, owned, e: inclusion == null ? null : { inclusion, synergy: 0 } });
  const list = [x("s1", false, null), x("low", false, 0.1), x("high", false, 0.6), x("mine", true, 0.05), x("s2", false, null)];
  assert.deepEqual(h.rankAdds(list).map((c) => c.name), ["mine", "high", "low", "s1", "s2"]);
});

test("reviewNumbers: the AI review gets the chips' own targets and titles", () => {
  const items = [{ ...check("ramp", 14, 8, 12), label: "Ramp", valueLabel: "14" }, { ...check("interaction", 3, 8), label: "Interaction", valueLabel: "3" }, { ...check("source-W", 3, 5), label: "White sources", valueLabel: "3" }];
  const r = h.reviewNumbers(items, h.deckGaps(items, 100));
  assert.deepEqual(r.targets[0], { label: "Ramp", value: "14", range: "8–12", status: "high" });
  assert.equal(r.targets[1].label, "Instant answers"); // the name on the chip
  assert.deepEqual(r.gaps, ["Add 5 instant answers", "Cut 2 ramp cards", "Short on white mana"]);
});

test("ownedForReview: grouped by what the deck is short on, each card once, best first, capped", () => {
  const card = (name, role, rate, edhrec_rank) => ({ name, role, rate, edhrec_rank });
  const owned = [card("Wipe B", "wipes", null, 900), card("Wipe A", "wipes", 0.4, 999), card("Both", "draw", 0.1, 5), card("Staple", null, 0.6, 50), card("Unplayed", null, null, 1)];
  const gaps = [{ key: "cut", kind: "cut" }, { key: "wipes", kind: "add", label: "Board wipes" }, { key: "draw", kind: "add", label: "Card draw" }, { key: "fill", kind: "add", label: "Cards to go" }];
  const opts = { fills: (k, c) => c.role === k, playRate: (c) => c.rate };
  assert.deepEqual(h.ownedForReview(owned, gaps, opts), [
    { job: "Board wipes", names: ["Wipe A", "Wipe B"] }, { job: "Card draw", names: ["Both"] }, { job: "Often played with this commander", names: ["Staple"] },
  ]);
  const many = Array.from({ length: 900 }, (_, i) => card(`W${i}`, "wipes", 0.5, i));
  assert.ok(h.ownedForReview(many, gaps, opts).flatMap((g) => g.names).length <= 40);
  assert.deepEqual(h.ownedForReview([], gaps, opts), []);
});

// A small deck: an ordinary card, the commander, a pinned card and a basic, with Opt in Candidates.
const swapCtx = (extra = {}) => ({
  main: [{ id: "ms", name: "Mind Stone", type_line: "Artifact" }, { id: "cmd", name: "Boss", type_line: "Legendary Creature" }, { id: "pin", name: "Keeper", type_line: "Creature" }, { id: "isl", name: "Island", type_line: "Basic Land — Island" }],
  maybe: [{ id: "opt", name: "Opt", type_line: "Instant", legalities: { commander: "legal" }, color_identity: ["U"] }],
  commander: { id: "cmd", name: "Boss" }, isPinned: (id) => id === "pin", colors: ["U"], lookup: () => undefined, ...extra,
});
const legal = (name, extra = {}) => ({ id: name, name, legalities: { commander: "legal" }, color_identity: ["U"], ...extra });
const swapState = (cut, add, extra) => h.swapStatus({ cut, add }, swapCtx(extra)).state;

test("swapStatus: ready only for a real, legal, on-colour add and a cuttable card", () => {
  const found = (card) => ({ lookup: () => card });
  assert.equal(swapState("mind stone", "Ponder", found(legal("Ponder"))), "ready");
  assert.equal(swapState("Mind Stone", "Ponder"), "loading");         // not looked up yet
  assert.equal(swapState("Mind Stone", "Pondr", found(null)), "drop"); // no such card
  assert.equal(swapState("Mind Stone", "Banned", found(legal("Banned", { legalities: { commander: "banned" } }))), "drop");
  assert.equal(swapState("Mind Stone", "Shock", found(legal("Shock", { color_identity: ["R"] }))), "drop");
  for (const cut of ["Boss", "Keeper", "Island", "Not Here"]) assert.equal(swapState(cut, "Ponder", found(legal("Ponder"))), "drop", cut);
  assert.equal(swapState("Mind Stone", "Keeper", found(legal("Keeper"))), "drop"); // already in the deck
});

test("swapStatus: neither of two commanders can be cut", () => {
  const commander = h.pairCommanders({ id: "cmd", name: "Boss" }, { id: "ms", name: "Mind Stone" });
  for (const cut of ["Boss", "Mind Stone"]) assert.equal(swapState(cut, "Ponder", { commander, lookup: () => legal("Ponder") }), "drop", cut);
});

test("swapStatus: an add waiting in Candidates uses that copy, and an applied swap reads as done", () => {
  const r = h.swapStatus({ cut: "Mind Stone", add: "Opt" }, swapCtx());
  assert.deepEqual([r.state, r.add.id, r.fromCandidates], ["ready", "opt", true]);
  const before = swapCtx();
  const after = swapCtx({ maybe: [before.main[0]], main: [...before.main.slice(1), legal("Ponder")] });
  assert.equal(h.swapStatus({ cut: "Mind Stone", add: "Ponder" }, after).state, "done");
});

const profileCard = (typeLine, oracleText, extra = {}) => ({ type_line: typeLine, oracle_text: oracleText, ...extra });
const profile = (mechanics, extra = {}) => ({ summary: "Test summary.", mechanics, synergies: [], model: "claude-sonnet-5", ...extra });

test("rolesFromProfile: a blink card (flicker/etb-value, instant) is not removal or interaction", () => {
  const card = profileCard("Instant", "Exile target creature you control, then return it to the battlefield.");
  const roles = h.rolesFromProfile(card, profile(["flicker", "etb-value"]));
  assert.equal(roles.removal, undefined);
  assert.equal(roles.interaction, undefined);
});

test("rolesFromProfile: spot-removal at instant speed is removal + interaction", () => {
  const card = profileCard("Instant", "Destroy target creature.");
  const roles = h.rolesFromProfile(card, profile(["spot-removal"]));
  assert.ok(roles.removal);
  assert.equal(roles.removal.instant, true);
  assert.ok(roles.interaction);
});

test("rolesFromProfile: spot-removal at sorcery speed is removal only", () => {
  const card = profileCard("Sorcery", "Destroy target creature.");
  const roles = h.rolesFromProfile(card, profile(["spot-removal"]));
  assert.ok(roles.removal);
  assert.equal(roles.removal.instant, false);
  assert.equal(roles.interaction, undefined);
});

test("rolesFromProfile: counterspell is interaction", () => {
  const card = profileCard("Instant", "Counter target spell.");
  const roles = h.rolesFromProfile(card, profile(["counterspell"]));
  assert.ok(roles.interaction);
});

test("rolesFromProfile: card-draw is draw", () => {
  const card = profileCard("Sorcery", "Draw a card for each Shrine you control.");
  const roles = h.rolesFromProfile(card, profile(["card-draw"]));
  assert.ok(roles.draw);
});

test("rolesFromProfile: removal target types still come from the rules text", () => {
  const card = profileCard("Instant", "Destroy target creature or planeswalker.");
  const roles = h.rolesFromProfile(card, profile(["spot-removal"]));
  assert.deepEqual(new Set(roles.removal.targets), new Set(["creature", "planeswalker"]));
});

test("isWincon: true only when the profile is tagged wincon", () => {
  assert.equal(h.isWincon(profile(["wincon"])), true);
  assert.equal(h.isWincon(profile(["card-draw"])), false);
  assert.equal(h.isWincon(null), false);
});

// The brief's worked example (~0.605) doesn't match the exact hypergeometric value for
// N=99,K=36,n=7,k=3 — cross-checked independently with exact BigInt binomial coefficients,
// which agree with hypergeomAtLeast to ~1e-14 and land at ~0.501, not ~0.605. Pinning the
// verified value here; flagged for the reviewer in the task report.
test("hypergeomAtLeast: 99-card library, 36 lands, 7-card hand, P(>=3 lands) ≈ 0.501", () => {
  const p = h.hypergeomAtLeast(99, 36, 7, 3);
  assert.ok(Math.abs(p - 0.501) <= 0.01, `expected ~0.501, got ${p}`);
});

test("hypergeomAtLeast: k <= 0 is a certainty", () => {
  assert.equal(h.hypergeomAtLeast(99, 36, 7, 0), 1);
  assert.equal(h.hypergeomAtLeast(99, 36, 7, -2), 1);
});

test("hypergeomAtLeast: no successes in the pool makes any k >= 1 impossible", () => {
  assert.equal(h.hypergeomAtLeast(99, 0, 7, 1), 0);
});

test("hypergeomAtLeast: drawing the whole population guarantees exactly K successes", () => {
  assert.equal(h.hypergeomAtLeast(99, 36, 99, 36), 1);
});

test("hypergeomAtLeast: always returns a probability in [0, 1]", () => {
  for (const [N, K, n, k] of [[99, 36, 7, 3], [99, 10, 7, 5], [40, 15, 7, 2], [99, 99, 7, 7]]) {
    const p = h.hypergeomAtLeast(N, K, n, k);
    assert.ok(p >= 0 && p <= 1, `${N},${K},${n},${k} -> ${p}`);
  }
});

test("openingHandOdds: keepable stays in [0,1] and tracks landsIn7 minus the P(>=6) tail", () => {
  const N = 99, lands = 36;
  const odds = h.openingHandOdds({ N, lands, ramp: 8 });
  assert.ok(odds.keepableLands >= 0 && odds.keepableLands <= 1);
  const atLeast6 = h.hypergeomAtLeast(N, lands, 7, 6);
  assert.ok(odds.keepableLands >= odds.landsIn7 - atLeast6 - 1e-9);
});

// classifyRoleCard sits outside the helpers block but only needs its functions.
const roleSrc = html.slice(html.indexOf("function classifyRoleCard("), html.indexOf("// AI card profiles are canonical"));
const classifyRoleCard = Function(`${block}; ${roleSrc}; return classifyRoleCard;`)();

test("openingHandOdds: counts the turn-1 draw (multiplayer)", () => {
  const odds = h.openingHandOdds({ N: 99, lands: 38, ramp: 11, commanderMv: 4 });
  assert.ok(Math.abs(odds.rampByT2 - h.hypergeomAtLeast(99, 11, 9, 1)) < 1e-12);
  assert.ok(Math.abs(odds.commanderOnCurve - h.hypergeomAtLeast(99, 49, 11, 4)) < 1e-12);
});

test("counterspells are interaction only, and interaction weighs half", () => {
  const roles = classifyRoleCard({ type_line: "Instant", oracle_text: "Counter target spell." });
  assert.ok(roles.interaction && !roles.removal);
  const kill = classifyRoleCard({ type_line: "Instant", oracle_text: "Destroy target creature." });
  assert.ok(kill.interaction && kill.removal);
  assert.equal(h.roleGradeWeight("interaction", { interaction: 1 }), 0.5);
  assert.equal(h.roleGradeWeight("removal", { removal: 1.2 }), 1.2);
});

test("isWinconText: finishers yes, stall, drawbacks and small pumps no", () => {
  for (const t of ["You win the game.", "Each opponent loses X life, where X is your devotion to black.", "Creatures you control gain trample and get +X/+X until end of turn."]) assert.ok(h.isWinconText(t), t);
  for (const t of ["You can't lose the game and your opponents can't win the game.", "You lose the game.", "Creatures you control get +1/+1.", "Target creature gets +3/+3 until end of turn."]) assert.ok(!h.isWinconText(t), t);
});

const firja = { id: "cmd", name: "Firja, Judge of Valor", type_line: "Legendary Creature — Angel Cleric", cmc: 5, oracle_text: "Flying, lifelink\nWhenever you cast your second spell each turn, look at the top three cards of your library." };
const many = (n, card) => Array.from({ length: n }, (_, i) => ({ id: `${card.name}${i}`, name: `${card.name} ${i}`, cmc: 2, oracle_text: "", ...card, ...{ name: `${card.name} ${i}` } }));

test("deckPlan: reads the plan from the commander; leaves out lands and the commander", () => {
  const cards = [firja, ...many(20, { name: "Bear", type_line: "Creature — Bear" }), ...many(5, { name: "Payoff", type_line: "Enchantment", cmc: 4, oracle_text: "Whenever you cast a creature spell, draw a card." }), ...many(30, { name: "Plains", type_line: "Basic Land — Plains", cmc: 0 })];
  const plan = h.deckPlan({ cards, commander: firja });
  assert.deepEqual(plan.themes, ["Casting two spells a turn"]);
  assert.equal(plan.cards, 25);
  assert.equal(plan.payoffCount, 5);
});

test("deckPlan: null when too few cards back the theme, and reminder text is ignored", () => {
  assert.equal(h.deckPlan({ cards: [firja, ...many(5, { name: "Bear", type_line: "Creature — Bear" })], commander: firja }), null);
  const intimidate = { ...firja, oracle_text: "Intimidate (This creature can't be blocked except by artifact creatures.)" };
  assert.equal(h.deckPlan({ cards: [intimidate, ...many(20, { name: "Rock", type_line: "Artifact" })], commander: intimidate }), null);
});

test("deckPlan: typal needs the commander or a tag to name the type; quantities count", () => {
  const lord = { id: "lord", name: "Lord", type_line: "Legendary Creature — Elf", cmc: 3, oracle_text: "Other Elves you control get +1/+1." };
  const cards = [lord, { id: "e", name: "Rat Elf", type_line: "Creature — Elf", cmc: 1, oracle_text: "" }];
  assert.deepEqual(h.deckPlan({ cards, commander: lord, qtyOf: () => 15 }).themes, ["Elf typal"]);
  assert.equal(h.deckPlan({ cards: [{ ...lord, oracle_text: "Vigilance" }, cards[1]], commander: { ...lord, oracle_text: "Vigilance" }, qtyOf: () => 15 }), null);
});

test("planChecks: no plan or unprofiled win conditions are left out, never failed", () => {
  const keys = (o) => h.planChecks(o).map((c) => c.key);
  assert.deepEqual(keys({ curve: [1, 5, 10, 10, 8, 5, 2, 1] }), ["cheap", "expensive"]);
  assert.deepEqual(keys({ plan: { themes: ["Tokens"], cards: 20, payoffCount: 4 }, wincons: ["A"] }), ["plan", "payoffs", "wincons"]);
  assert.equal(h.planChecks({ wincons: [], tags: ["Voltron"] })[0].lo, 1);
  assert.ok(h.planChecks({ plan: { themes: ["Tokens"], cards: 0, payoffCount: 0 }, wincons: [], curve: Array(8).fill(0) }).every((c) => c.weight < 0.7), "fuzzy checks never count as critical");
});

test("openingHandOdds: commanderOnCurve is absent without a commander mana value", () => {
  const odds = h.openingHandOdds({ N: 99, lands: 36, ramp: 8 });
  assert.equal(odds.commanderOnCurve, undefined);
  const withCommander = h.openingHandOdds({ N: 99, lands: 36, ramp: 8, commanderMv: 2 });
  assert.ok(withCommander.commanderOnCurve > 0 && withCommander.commanderOnCurve <= 1);
});

test("openingHandOdds: commanderMv is rounded before use", () => {
  const N = 99, lands = 36, ramp = 8;
  const fractional = h.openingHandOdds({ N, lands, ramp, commanderMv: 2.6 });
  const rounded = h.openingHandOdds({ N, lands, ramp, commanderMv: 3 });
  assert.equal(fractional.commanderOnCurve, rounded.commanderOnCurve);
});

test("drawRandom: returns n distinct cards from the input with a seeded rng", () => {
  const cards = Array.from({ length: 20 }, (_, i) => ({ id: `c${i}` }));
  let seed = 42;
  const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const hand = h.drawRandom(cards, 7, rng);
  assert.equal(hand.length, 7);
  assert.equal(new Set(hand.map((c) => c.id)).size, 7); // distinct entries, not duplicated by the shuffle
  hand.forEach((c) => assert.ok(cards.includes(c)));
});

test("drawRandom: never returns more cards than the library holds", () => {
  const cards = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const hand = h.drawRandom(cards, 7);
  assert.equal(hand.length, 3);
});

// ── EDHREC ──────────────────────────────────────────────
test("commanderSlug: the client's copy matches the server's for the same inputs", () => {
  const names = [
    "Hei Bai, Forest Guardian",
    "Atraxa, Praetors' Voice",
    "Valki, God of Lies // Tibalt, Cosmic Impostor",
    "K'rrik, Son of Yawgmoth",
  ];
  for (const name of names) assert.equal(h.commanderSlug(name), serverCommanderSlug(name));
});

// ── escAttr ──────────────────────────────────────────────────────────
test("escAttr: a double quote and an apostrophe don't break out of a double-quoted attribute", () => {
  const note = `He said "counter it" and it's still good.`;
  const escaped = h.escAttr(note);
  assert.ok(!escaped.includes('"'), "raw double quote must not survive");
  assert.ok(!escaped.includes("'") || escaped.includes("&#39;"), "raw apostrophe must not survive unescaped");
  // Round-trips: parsing `<b title="${escaped}">` back out (naively, via a DOM-less regex
  // stand-in — a real attribute parser) recovers the original text.
  const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  assert.equal(unescape(escaped), note);
});

test("escAttr: also escapes & < > (same as esc(), plus quotes)", () => {
  assert.equal(h.escAttr(`<script>alert("x")</script> & "quoted" 'single'`),
    "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &quot;quoted&quot; &#39;single&#39;");
});

test("escAttr: null/undefined become an empty string", () => {
  assert.equal(h.escAttr(null), "");
  assert.equal(h.escAttr(undefined), "");
});


test("oddsTone: bands per stat — 36 lands in 99 reads as good for 3+ lands", () => {
  const odds = h.openingHandOdds({ N: 99, lands: 36, ramp: 10 });
  assert.equal(h.oddsTone("landsIn7", odds.landsIn7), "good");
  assert.equal(h.oddsTone("keepableLands", odds.keepableLands), "good");
  assert.equal(h.oddsTone("landsIn7", 0.4), "ok");
  assert.equal(h.oddsTone("keepableLands", 0.49), "bad");
  assert.equal(h.oddsTone("commanderOnCurve", 0.6), "ok");
  assert.equal(h.oddsTone("landsIn7", 0.2), "bad");
  assert.equal(h.oddsTone("keepableLands", 0.7), "ok");
  assert.equal(h.oddsTone("rampByT2", 0.3), "bad");
});


test("typicalCurve: scales to the selection size and keeps a ~3.1 average MV", () => {
  for (const n of [0, 23, 63]) {
    const c = h.typicalCurve(n);
    assert.equal(c.length, 8);
    assert.ok(Math.abs(c.reduce((a, b) => a + b, 0) - n) < 1e-9, `sums to ${n}`);
  }
  const c = h.typicalCurve(63);
  const avg = c.reduce((s, v, i) => s + v * i, 0) / 63;
  assert.ok(avg > 2.9 && avg < 3.3, `avg MV ${avg}`);
  assert.equal(Math.max(...c), c[2], "peaks at MV 2");
});


test("typeTargetsFor: defaults without a lens, archetypes shift creatures and spells", () => {
  assert.deepEqual(h.typeTargetsFor([]).creature, [25, 30]);
  assert.deepEqual(h.typeTargetsFor(["spellslinger"]).creature, [8, 15]);
  assert.deepEqual(h.typeTargetsFor(["spellslinger"]).artifact, [5, 10]);
  assert.deepEqual(h.typeTargetsFor(["spellslinger", "aggro"]).creature, [19, 27]);
  assert.deepEqual(h.typeTargetsFor(["casual"]), h.typeTargetsFor([]));
});

test("suggestBasicSplit: proportional to symbols, always sums to n, skips unused colors", () => {
  const split = h.suggestBasicSplit({ W: 10, U: 20, B: 0, R: 10, G: 10 }, 10);
  assert.equal(Object.values(split).reduce((a, b) => a + b, 0), 10);
  assert.equal(split.B, undefined);
  assert.equal(split.U, 4);
  const five = h.suggestBasicSplit({ W: 12, U: 12, B: 14, R: 11, G: 13 }, 7);
  assert.equal(Object.values(five).reduce((a, b) => a + b, 0), 7);
  assert.deepEqual(h.suggestBasicSplit({ W: 0 }, 5), {});
  assert.deepEqual(h.suggestBasicSplit({ W: 3 }, 0), {});
});


test("trimBudget: cut/add/ok per row, cuts first, headline is total - 100", () => {
  const b = h.trimBudget([
    { key: "ramp", label: "Ramp", have: 23, lo: 10, hi: 12 },
    { key: "wipes", label: "Wipes", have: 1, lo: 2, hi: 4 },
    { key: "draw", label: "Draw", have: 18, lo: 10, hi: null },
    { key: "creature", label: "Creatures", have: 41, lo: 25, hi: 30 },
  ], 147);
  assert.equal(b.toCut, 47);
  assert.deepEqual(b.rows.map((r) => [r.key, r.action, r.n]), [
    ["ramp", "cut", 11], ["creature", "cut", 11], ["wipes", "add", 1], ["draw", "ok", 0],
  ]);
  assert.equal(h.trimBudget([], 95).toCut, 0);
});

test("cutKeepScore: popular, synergistic, multi-role, cheap cards score higher", () => {
  const base = { inclusion: 0.2, synergy: 0, roles: 1, cmc: 3 };
  assert.ok(h.cutKeepScore({ ...base, inclusion: 0.6 }) > h.cutKeepScore(base));
  assert.ok(h.cutKeepScore({ ...base, synergy: 0.4 }) > h.cutKeepScore(base));
  assert.ok(h.cutKeepScore({ ...base, roles: 2 }) > h.cutKeepScore(base));
  assert.ok(h.cutKeepScore({ ...base, cmc: 2 }) > h.cutKeepScore(base));
});

test("projectToLibrary: scales counts from a big pool, leaves decks at or under 99 alone", () => {
  assert.equal(h.projectToLibrary(35, 146), 24);
  assert.equal(h.projectToLibrary(36, 99), 36);
  assert.equal(h.projectToLibrary(10, 60), 10);
  assert.equal(h.projectToLibrary(98, 196, 98), 49); // two commanders leave 98
});


// Deterministic RNG for the simulator tests.
const seeded = (seed) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const libOf = (lands, ramp, other) => [
  ...Array(lands).fill({ land: true, ramp: false, cmc: 0 }),
  ...Array(ramp).fill({ land: false, ramp: true, cmc: 2 }),
  ...Array(other).fill({ land: false, ramp: false, cmc: 3 }),
];

test("simulateTurns: an all-land library plays a land every turn", () => {
  const r = h.simulateTurns({ library: libOf(99, 0, 0), commanderMvs: [3], trials: 200, rng: seeded(1) });
  assert.deepEqual(r.avgMana, [1, 2, 3, 4, 5]);
  assert.equal(r.missedDrop, 0);
  assert.equal(r.commanders[0].onCurve, 1);
});

test("simulateTurns: no lands means no mana and every game misses a drop", () => {
  const r = h.simulateTurns({ library: libOf(0, 0, 99), commanderMvs: [3], trials: 50, rng: seeded(2) });
  assert.deepEqual(r.avgMana, [0, 0, 0, 0, 0]);
  assert.equal(r.missedDrop, 1);
  assert.equal(r.commanders[0].onCurve, 0);
});

test("simulateTurns: two commanders get their own odds, the same as each would alone", () => {
  const sim = (commanderMvs) => h.simulateTurns({ library: libOf(37, 10, 51), commanderMvs, trials: 2000, rng: seeded(5) }).commanders;
  const both = sim([2, 5]);
  assert.deepEqual(both, [...sim([2]), ...sim([5])]);
  assert.ok(both[0].onCurve > both[1].onCurve);
  assert.ok(both[0].byNext >= both[0].onCurve);
  assert.equal(both[1].byNext, null); // past the last simulated turn
  assert.deepEqual(sim([]), []);
});

test("deckPlan: both commanders set the plan and neither counts as a card for it", () => {
  const a = { id: "a", name: "A", type_line: "Legendary Creature — Elf", oracle_text: "Other Elves you control get +1/+1." }, b = { id: "b", name: "B", type_line: "Legendary Creature — Elf", oracle_text: "Vigilance" };
  const elves = many(20, { type_line: "Creature — Elf", oracle_text: "Vigilance" }).map((c, i) => ({ ...c, id: `e${i}`, name: `Elf ${i}` }));
  for (const pair of [[a, b], [b, a]]) {
    const plan = h.deckPlan({ cards: [a, b, ...elves], commander: h.pairCommanders(...pair) });
    assert.deepEqual(plan.themes, ["Elf typal"]);
    assert.equal(plan.cards, 20);
  }
});

test("simulateTurns: ramp raises mana on later turns; a typical deck lands in a sane range", () => {
  const noRamp = h.simulateTurns({ library: libOf(37, 0, 62), commanderMvs: [4], trials: 3000, rng: seeded(3) });
  const ramp = h.simulateTurns({ library: libOf(37, 10, 52), commanderMvs: [4], trials: 3000, rng: seeded(3) });
  assert.ok(ramp.avgMana[4] > noRamp.avgMana[4]);
  assert.ok(ramp.commanders[0].onCurve > noRamp.commanders[0].onCurve);
  assert.ok(noRamp.avgLandsT5 > 3.5 && noRamp.avgLandsT5 < 5, `lands T5 ${noRamp.avgLandsT5}`);
  assert.ok(noRamp.missedDrop > 0.05 && noRamp.missedDrop < 0.5, `missed ${noRamp.missedDrop}`);
});

test("pickStaples: universal + pair rocks + lands by cycle, skipping what the deck has", () => {
  const picks = h.pickStaples({
    colors: ["U", "R"], inDeck: new Set(["sol ring"]),
    landsByCycle: { shockland: ["Steam Vents"], checkland: ["Sulfur Falls"], tricycleland: ["Raugrin Triome"] },
  });
  assert.ok(!picks.includes("Sol Ring"));
  assert.ok(picks.includes("Arcane Signet") && picks.includes("Command Tower"));
  assert.ok(picks.includes("Izzet Signet") && picks.includes("Talisman of Creativity"));
  assert.ok(picks.includes("Steam Vents") && picks.includes("Sulfur Falls"));
  assert.ok(!picks.includes("Raugrin Triome"), "triomes only at 3+ colors");
});

test("pickStaples: mono-color skips multicolor staples; rocks and lands are capped", () => {
  const mono = h.pickStaples({ colors: ["G"] });
  assert.ok(!mono.includes("Command Tower"));
  const five = h.pickStaples({
    colors: ["W", "U", "B", "R", "G"], maxRocks: 4, maxLands: 3,
    landsByCycle: { tricycleland: ["A Triome", "B Triome"], shockland: ["X Shock", "Y Shock"] },
  });
  const rocks = five.filter((n) => /Signet|Talisman/.test(n) && n !== "Arcane Signet");
  assert.equal(rocks.length, 4);
  assert.deepEqual(five.filter((n) => /Triome|Shock/.test(n)), ["A Triome", "B Triome", "X Shock"]);
});

test("pickStaples: Game Changers only within the allowance; EDHREC staples by inclusion, no lands", () => {
  const edhrec = [
    { name: "Rhystic Study", inclusion: 0.6, category: "Card Draw" },
    { name: "Cyclonic Rift", inclusion: 0.55, category: "Instants" },
    { name: "Reliquary Tower", inclusion: 0.7, category: "Utility Lands" },
    { name: "Ponder", inclusion: 0.5, category: "Sorceries" },
    { name: "Niche Card", inclusion: 0.1, category: "Creatures" },
  ];
  const gc = new Set(["rhystic study", "cyclonic rift"]);
  const b2 = h.pickStaples({ colors: ["U"], edhrec, gameChangers: gc, gcAllowance: 0 });
  assert.ok(b2.includes("Ponder") && !b2.includes("Rhystic Study") && !b2.includes("Cyclonic Rift"));
  assert.ok(!b2.includes("Reliquary Tower") && !b2.includes("Niche Card"));
  const b3 = h.pickStaples({ colors: ["U"], edhrec, gameChangers: gc, gcAllowance: 1 });
  assert.ok(b3.includes("Rhystic Study") && !b3.includes("Cyclonic Rift"));
});


test("landEntersTapped: tri-lands tapped; shocks, checks, fast lands untapped; slow lands tapped", () => {
  assert.equal(h.landEntersTapped("Arcane Sanctum enters tapped.\n{T}: Add {W}, {U}, or {B}."), true);
  assert.equal(h.landEntersTapped("As Steam Vents enters, you may pay 2 life. If you don't, it enters tapped."), false);
  assert.equal(h.landEntersTapped("Sulfur Falls enters tapped unless you control an Island or a Mountain."), false);
  assert.equal(h.landEntersTapped("Spirebluff Canal enters tapped unless you control two or fewer other lands."), false);
  assert.equal(h.landEntersTapped("Stormcarved Coast enters tapped unless you control two or more other lands."), true);
  assert.equal(h.landEntersTapped("{T}: Add {C}."), false);
});

test("colorBalance flags colours whose land share trails their symbol share", () => {
  const bal = h.colorBalance({ pips: { U: 38, R: 30, B: 8 }, landSources: { U: 10, R: 10, B: 20 } });
  const by = Object.fromEntries(bal.map((b) => [b.c, b]));
  assert.equal(bal[0].c, "U"); // sorted by symbol share
  assert.equal(by.U.status, "short");
  assert.equal(by.B.status, "over");
});

test("simulateTurns: tapped lands give mana from the next turn; colours are tracked", () => {
  const tappedLib = Array(99).fill({ land: true, ramp: false, cmc: 0, produces: ["U"], tapped: true });
  const r = h.simulateTurns({ library: tappedLib, trials: 50, rng: seeded(4), spells: [{ cmc: 2, req: { U: 2 } }] });
  assert.deepEqual(r.avgMana, [0, 1, 2, 3, 4]);
  assert.equal(r.colorByT2.U, 1);
  assert.equal(r.spellsOnCurve, 0); // UU on turn 2 is impossible when every land enters tapped
  const untapped = Array(99).fill({ land: true, ramp: false, cmc: 0, produces: ["U"], tapped: false });
  assert.equal(h.simulateTurns({ library: untapped, trials: 50, rng: seeded(4), spells: [{ cmc: 2, req: { U: 2 } }] }).spellsOnCurve, 1);
});

test("suggestLandCuts + pairLandSwaps: cut over-supplied lands, replace within budget, prefer untapped", () => {
  const bal = h.colorBalance({ pips: { U: 40, R: 30, B: 5, G: 5 }, landSources: { U: 8, R: 8, B: 14, G: 14 } });
  const lands = [
    { name: "Llanowar Wastes", produces: ["B", "G"], tapped: false, eur: 1.5 },
    { name: "Swamp", produces: ["B"], tapped: false, eur: 0 },
    { name: "Command Tower", produces: ["W", "U", "B", "R", "G"], tapped: false, eur: 0.3 },
    { name: "Steam Vents", produces: ["U", "R"], tapped: false, eur: 9 },
  ];
  const cuts = h.suggestLandCuts(lands, bal);
  assert.deepEqual(cuts.map((c) => c.name).sort(), ["Llanowar Wastes", "Swamp"]);
  const cands = [
    { name: "Shivan Reef", produces: ["U", "R"], tapped: false, eur: 0.6 },
    { name: "Volcanic Island", produces: ["U", "R"], tapped: false, eur: 600 },
    { name: "Swiftwater Cliffs", produces: ["U", "R"], tapped: true, eur: 0.1 },
    { name: "Island", basic: true, produces: ["U"], tapped: false, eur: 0 },
  ];
  const pairs = h.pairLandSwaps(cuts, cands, bal);
  const by = Object.fromEntries(pairs.map((p) => [p.cut.name, p.add.name]));
  assert.equal(by["Llanowar Wastes"], "Shivan Reef");
  assert.equal(by["Swamp"], "Island"); // free untapped basic beats a tapped dual
  assert.ok(!pairs.some((p) => p.add.name === "Volcanic Island"));
});


const c = (name, score, extra = {}) => ({ name, score, eur: 1, owned: false, gc: false, ...extra });

test("planAutofill: fills each step best-first, never picks a card twice", () => {
  const r = h.planAutofill({ steps: [
    { key: "ramp", need: 2, pool: [c("Sol Ring", 90), c("Cultivate", 50), c("Farseek", 70)] },
    { key: "rest", need: 2, pool: [c("Sol Ring", 99), c("Ponder", 60), c("Opt", 40)] },
  ] });
  assert.deepEqual(r.steps[0].picks.map((p) => p.name), ["Sol Ring", "Farseek"]);
  assert.deepEqual(r.steps[1].picks.map((p) => p.name), ["Ponder", "Opt"]);
  assert.equal(r.added, 4);
});

test("planAutofill: owned cards are free and come first; budget and cap use spares", () => {
  const r = h.planAutofill({
    budget: 5, cap: 4,
    steps: [{ key: "draw", need: 3, pool: [
      c("Rhystic Study", 99, { eur: 30 }), c("Expensive", 80, { eur: 4.5 }), c("Brainstorm", 70, { eur: 2 }),
      c("Ponder", 60, { eur: 2 }), c("Opt", 10, { eur: 0.5 }), c("Owned Thing", 5, { owned: true, eur: 20 }),
    ] }],
  });
  assert.deepEqual(r.steps[0].picks.map((p) => p.name), ["Owned Thing", "Brainstorm", "Ponder"]);
  assert.equal(r.spent, 4);
  assert.equal(r.owned, 1);
});

test("planAutofill: onlyOwned leaves slots short; Game Changers need allowance", () => {
  const pool = [c("Rhystic Study", 99, { gc: true, owned: true }), c("Ponder", 60, { owned: true }), c("Opt", 50)];
  const owned = h.planAutofill({ onlyOwned: true, steps: [{ key: "draw", need: 3, pool }] });
  assert.deepEqual(owned.steps[0].picks.map((p) => p.name), ["Ponder"]);
  assert.equal(owned.steps[0].short, 2);
  const b3 = h.planAutofill({ gcAllowance: 1, steps: [{ key: "draw", need: 3, pool }] });
  assert.ok(b3.steps[0].picks.some((p) => p.name === "Rhystic Study"));
});

test("estimateBracket follows the December 2026 limits", () => {
  const b = (gcNames, extra = {}) => h.estimateBracket({ gcNames, ...extra }).bracket;
  const gcs = (n) => Array.from({ length: n }, (_, i) => `Game Changer ${i}`);
  assert.deepEqual([0, 1, 3, 4, 6, 7].map((n) => b(gcs(n))), [2, 3, 3, 4, 4, 5]);
  assert.equal(b(["Ancient Tomb"]), 4); // fast mana isn't allowed in bracket 3
  assert.equal(b(["Ancient Tomb", "Mox Opal", "Gaea's Cradle"]), 4);
  assert.equal(b(["Ancient Tomb", "Mox Opal", "Gaea's Cradle", "Mana Vault"]), 5);
  assert.deepEqual([b([], { extraTurns: 1 }), b([], { extraTurns: 2 })], [2, 4]);
  assert.equal(b([], { massLandDenial: true }), 5);
});

test("bracketRoom: what still fits without raising the bracket", () => {
  assert.deepEqual(h.bracketRoom(2), { gc: 0, fast: 0, turns: 1 });
  assert.deepEqual(h.bracketRoom(3, { gcNames: ["Rhystic Study"], extraTurns: 1 }), { gc: 2, fast: 0, turns: 0 });
  assert.deepEqual(h.bracketRoom(4, { gcNames: ["Mox Opal", "Rhystic Study"] }), { gc: 4, fast: 2, turns: Infinity });
});

test("isExtraTurnText: your extra turns count, an opponent's don't", () => {
  assert.ok(h.isExtraTurnText("Take an extra turn after this one."));
  assert.ok(h.isExtraTurnText("Target player takes two extra turns after this one."));
  assert.ok(!h.isExtraTurnText("After that turn, that player takes an extra turn."));
  assert.ok(!h.isExtraTurnText("If a player would begin an extra turn, that player skips that turn instead."));
});

test("autofill and staples keep fast mana and extra turns within their own limits", () => {
  const pool = [c("Mox Opal", 99, { gc: true }), c("Rhystic Study", 90, { gc: true }), c("Time Warp", 80, { turn: true }), c("Temporal Mastery", 70, { turn: true }), c("Opt", 10)];
  const names = (o) => h.planAutofill({ steps: [{ key: "rest", need: 5, pool }], ...o }).steps[0].picks.map((p) => p.name);
  assert.deepEqual(names({ gcAllowance: 3, turnAllowance: 1 }), ["Rhystic Study", "Time Warp", "Opt"]);
  assert.deepEqual(names({ gcAllowance: 3, fastAllowance: 1 }), ["Mox Opal", "Rhystic Study", "Time Warp", "Temporal Mastery", "Opt"]);
  const edhrec = [{ name: "Mox Opal", inclusion: 0.6, category: "Artifacts" }];
  const staples = (o) => h.pickStaples({ colors: ["U"], edhrec, gameChangers: new Set(["mox opal"]), gcAllowance: 3, ...o }).includes("Mox Opal");
  assert.deepEqual([staples({}), staples({ fastAllowance: 1 })], [false, true]);
});

test("autofillNeeds: an empty deck gets role targets, themes and the rest up to 100 minus lands", () => {
  const profile = { landTarget: [36, 38], roleTargets: { ramp: [8, 12], draw: [10, null], removal: [6, 10], wipes: [3, 5] } };
  const n = h.autofillNeeds({ total: 1, lands: 0, counts: {}, profile, themeCount: 2 });
  assert.equal(n.landTarget, 37);
  assert.deepEqual([n.ramp, n.draw, n.removal, n.wipes, n.theme], [10, 12, 10, 3, 16]);
  assert.equal(n.ramp + n.draw + n.removal + n.wipes + n.theme + n.rest, 100 - 37 - 1);
  assert.equal(n.lands, 37);
  const full = h.autofillNeeds({ total: 100, lands: 37, counts: { ramp: 12, draw: 12, removal: 10, wipes: 3 }, profile });
  assert.deepEqual([full.ramp, full.draw, full.removal, full.wipes, full.theme, full.rest, full.lands], [0, 0, 0, 0, 0, 0, 0]);
});


test("planAutofill: an unknown price is never treated as free (only owned copies qualify)", () => {
  const r = h.planAutofill({ budget: 100, steps: [{ key: "lands", need: 2, pool: [
    c("Tropical Island", 99, { eur: null }), c("Steam Vents", 90, { eur: null, owned: true }), c("Shivan Reef", 50, { eur: 0.3 }),
  ] }] });
  assert.deepEqual(r.steps[0].picks.map((p) => p.name), ["Steam Vents", "Shivan Reef"]);
});

test("planAutofill: the budget is paced across steps so later steps still get a share", () => {
  const pricey = Array.from({ length: 10 }, (_, i) => c(`Ramp ${i}`, 100 - i, { eur: 5 }));
  const lands = Array.from({ length: 10 }, (_, i) => c(`Land ${i}`, 100 - i, { eur: 2 }));
  const r = h.planAutofill({ budget: 40, steps: [{ key: "ramp", need: 10, pool: pricey }, { key: "lands", need: 10, pool: lands, land: true }] });
  assert.equal(r.steps[0].picks.length, 4); // half the budget (€20) at €5 each
  assert.ok(r.steps[1].picks.length >= 10 - 0, `lands got ${r.steps[1].picks.length}`);
  assert.ok(r.spent <= 40);
});

test("planAutofill: backfill fills spell slots a short step left, never land slots", () => {
  const r = h.planAutofill({
    steps: [
      { key: "removal", need: 3, pool: [c("Path to Exile", 90)] },
      { key: "lands", need: 2, pool: [], land: true },
    ],
    backfill: { label: "Backfill", pool: [c("Path to Exile", 99), c("Ponder", 60), c("Opt", 50), c("Brainstorm", 40)] },
  });
  const back = r.steps.find((s) => s.key === "backfill");
  assert.deepEqual(back.picks.map((p) => p.name), ["Ponder", "Opt"]); // 2 removal slots short; lands short ignored
  assert.equal(r.added, 3);
});

await run("Deck analysis UI helpers");
