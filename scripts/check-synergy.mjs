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
test("links lists each card's partners once, strongest first, with a reason", () => {
  const [maker, other, payoff] = [card("Sorcery", ["token"]), card("Creature", ["token", "etb"]), card("Enchantment", [], ["token!", "etb"])];
  const r = createScorer(pool).links([maker, other, payoff, card("Artifact")], 1);
  assert.deepEqual([r[0].name, r[0].count, r[0].partners.length], [payoff.name, 2, 1]);
  assert.match(r[0].partners[0].text, /makes creature tokens; .* rewards having many creatures$/);
  assert.equal(r.find((c) => c.count === 0).partners.length, 0);
});
test("type links read as a sentence", () => {
  assert.equal(linkText("Elf", "A", "B"), "A is an Elf; B rewards Elf cards");
  assert.equal(linkText("Legendary", "A", "B"), "A is legendary; B rewards Legendary cards");
});
test("every tag has wording for both sides", () => {
  for (const [tag, words] of Object.entries(TAGS)) assert.ok(words.length === 2 && words.every(Boolean), tag);
});

await run("synergy");
