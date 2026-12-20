import assert from "node:assert/strict";
import { test, run } from "./lib/tiny-test.mjs";
import { TAGS, cardFacts, createScorer, linkText, pairLinks, prepareCard } from "../lib/synergy.js";

let n = 0;
const card = (type_line, gives = [], wants = [], extra = {}) => {
  const id = `o${n++}`;
  return prepareCard(cardFacts({ oracle_id: id, name: id, type_line, mana_cost: "{2}{G}", color_identity: ["G"], ...extra }), { gives, wants });
};

test("a token maker helps a token payoff, not the other way", () => {
  const maker = card("Sorcery", ["token"]), payoff = card("Enchantment", [], ["token!"]);
  assert.deepEqual(pairLinks(maker, payoff), [{ tag: "token", weight: 3, from: maker.id, to: payoff.id }]);
});
test("a want without ! is a weaker link, and a type can be wanted", () => {
  assert.equal(pairLinks(card("Creature — Elf Druid"), card("Creature — Elf", [], ["Elf"]))[0].weight, 2);
});
test("a flyer doesn't help another creature connect, an Aura that gives evasion does", () => {
  const payoff = card("Creature — Human", [], ["combatdmg!"]);
  assert.deepEqual(pairLinks(card("Creature — Bird", [], [], { keywords: ["Flying"] }), payoff), []);
  assert.equal(pairLinks(card("Enchantment — Aura", ["evasion"]), payoff).length, 1);
});
test("a minor want for something the card already does is dropped, a main one stays", () => {
  assert.deepEqual(card("Creature", ["counter"], ["counter"]).wants, []);
  assert.deepEqual(card("Creature", ["counter"], ["counter!"]).wants, [["counter", 3]]);
});
test("two-sided cards use the front face", () => {
  const f = cardFacts({ name: "A // B", keywords: [], color_identity: ["R", "W"], card_faces: [
    { oracle_id: "x1", type_line: "Creature — Elf", mana_cost: "{X}{1}{R}", power: "5" }, { type_line: "Land", mana_cost: "" }] });
  assert.deepEqual([f.id, f.types, f.mv, f.power, f.x, f.identity], ["x1", ["Creature", "Elf"], 2, 5, true, "RW"]);
  const split = cardFacts({ oracle_id: "x2", name: "Wear // Tear", type_line: "Instant // Instant", mana_cost: "{1}{R} // {W}" });
  assert.deepEqual([split.types, split.mv], [["Instant"], 2]);
});

const pool = Array.from({ length: 200 }, (_, i) => card("Creature", i % 10 ? [] : ["token"], i % 10 === 5 ? ["token"] : []));
const deck = [...Array.from({ length: 15 }, () => card("Sorcery", ["token"])), ...Array.from({ length: 15 }, () => card("Enchantment", [], ["token!"]))];
test("a linked deck beats random decks, and each card carries its links", () => {
  const r = createScorer(pool).score(deck, ["G"]);
  assert.equal(r.verdict, "tight");
  assert.equal(r.beats, 1);
  assert.equal(r.cards[0].links.length, 15);
});
test("the order of the cards doesn't change the result", () => {
  const s = createScorer(pool);
  assert.deepEqual(s.score(deck, ["G"]), s.score([...deck].reverse(), ["G"]));
});
test("too few cards in the deck's colours gives no comparison", () => {
  const r = createScorer(pool).score(deck, ["U"]);
  assert.deepEqual([r.random, r.beats, r.verdict], [null, null, null]);
});
test("map: each linked pair once, strongest reason, with its wording", () => {
  const [maker, other, payoff] = [card("Sorcery", ["token"]), card("Creature", ["token", "etb"]), card("Enchantment", [], ["token!", "etb"])];
  const r = createScorer(pool).map([maker, other, payoff, card("Artifact")]), at = (c) => r.cards.findIndex((x) => x.id === c.id);
  assert.equal(r.cards.length, 4);
  assert.deepEqual(r.links.map((l) => l.join()).sort(), [[at(maker), at(payoff), "token"].join(), [at(other), at(payoff), "token"].join()].sort());
  assert.deepEqual(r.words, { token: TAGS.token });
});
test("map: a theme needs real numbers on both sides, beyond what any deck has", () => {
  const s = createScorer(pool), many = (n, ...a) => Array.from({ length: n }, () => card(...a));
  const r = s.map([...many(8, "Sorcery", ["token"]), ...many(6, "Enchantment", [], ["token!"]), ...many(6, "Artifact")]);
  assert.deepEqual(r.themes.map((t) => [t.title, t.plan, t.supply.length, t.use.length]), [["Creature tokens", "creature tokens", 8, 6]]);
  assert.deepEqual(s.map([...many(2, "Sorcery", ["token"]), ...many(6, "Enchantment", [], ["token!"])]).themes, []);
  const drawing = createScorer(many(100, "Sorcery", ["draw"], ["draw!"])); // a pool where everything draws
  assert.deepEqual(drawing.map(many(20, "Sorcery", ["draw"], ["draw!"])).themes, []);
});
test("map: a kind of creature is its own theme; one the deck only has as tokens joins the tokens", () => {
  const s = createScorer(pool), many = (n, ...a) => Array.from({ length: n }, () => card(...a));
  assert.deepEqual(s.map([...many(9, "Creature — Elf"), ...many(5, "Enchantment", [], ["Elf!"])]).themes.map((t) => [t.title, t.plan]), [["Elf cards", "Elf cards"]]);
  const saps = s.map([...many(6, "Sorcery", ["token"]), ...many(5, "Enchantment", [], ["Saproling!"])]).themes;
  assert.deepEqual(saps.map((t) => [t.title, t.use.length]), [["Creature tokens", 5]]);
});
test("map: a creature that is only big itself doesn't count as helping attacks", () => {
  const big = Array.from({ length: 6 }, () => card("Creature", [], [], { power: "7" })), pay = Array.from({ length: 6 }, () => card("Enchantment", [], ["attack!"]));
  assert.deepEqual(createScorer(pool).map([...big, ...pay]).themes, []);
});
test("map: an empty deck gives empty lists", () => {
  assert.deepEqual(createScorer(pool).map([]), { cards: [], links: [], words: {}, themes: [] });
});
test("type links read as a sentence", () => {
  assert.equal(linkText("Elf", "A", "B"), "A is an Elf; B rewards Elf cards");
  assert.equal(linkText("Legendary", "A", "B"), "A is legendary; B rewards Legendary cards");
});
test("every tag has wording for both sides", () => {
  for (const [tag, words] of Object.entries(TAGS)) assert.ok(words.length === 2 && words.every(Boolean), tag);
});

await run("synergy");
