// Two commanders: which cards may lead a deck together, how a saved deck resolves to its commander(s), what the
// crown does, and what an imported list sets. Evaluates the pure blocks from the web client. The card texts are
// Scryfall's, shortened only inside reminder brackets.
import assert from "node:assert/strict";
import { test, run } from "./lib/tiny-test.mjs";
import { readAppSource } from "./lib/app-source.mjs";
import { commanderSlug } from "../lib/edhrec.js";

const src = readAppSource();
const block = (name) => {
  const [begin, end] = [`// @testable ${name} begin`, `// @testable ${name} end`];
  if (!src.includes(begin) || !src.includes(end)) throw new Error(`${name} markers not found in the web client source`);
  return src.split(begin)[1].split(end)[0];
};
const h = Function(`${block("commanders")}; ${block("import-helpers")}; return { partnerAbilities, canBeCommander, commanderPairing, canHaveSecondCommander, secondCommanderQuery, secondCommanderLabel, pairCommanders, commanderParts, isCommanderIn, deckCommander, orderedPair, crownResult, crownLabel, importedCommanders, parseImportList };`)();

const CREATURE = "Legendary Creature — Human";
const card = (name, oracle_text, type_line = CREATURE, extra = {}) => ({ id: name, name, oracle_text, type_line, color_identity: [], legalities: { commander: "legal" }, power: "2", ...extra });
const tymna = card("Tymna the Weaver", "Lifelink\nPartner (You can have two commanders if both have partner.)", CREATURE, { color_identity: ["W", "B"] });
const thrasios = card("Thrasios, Triton Hero", "{4}: Scry 1.\nPartner (You can have two commanders if both have partner.)", "Legendary Creature — Merfolk Wizard", { color_identity: ["G", "U"] });
const akroma = card("Akroma, Vision of Ixidor", "Flying, first strike\nPartner");
const pir = card("Pir, Imaginative Rascal", "Partner with Toothy, Imaginary Friend (When this creature enters, target player may put Toothy into their hand.)");
const toothy = card("Toothy, Imaginary Friend", "Partner with Pir, Imaginative Rascal (When this creature enters, target player may put Pir into their hand.)");
const will = card("Will, Scion of Peace", "Vigilance");
const willWalker = card("Will Kenrith", "+2: Draw.\nPartner with Rowan Kenrith (…)\nWill Kenrith can be your commander.", "Legendary Planeswalker — Will", { power: undefined });
const rowanWalker = card("Rowan Kenrith", "+2: Burn.\nPartner with Will Kenrith (…)\nRowan Kenrith can be your commander.", "Legendary Planeswalker — Rowan", { power: undefined });
const cecily = card("Cecily, Haunted Mage", "Partner—Friends forever (You can have two commanders if both have this ability.)");
const elmar = card("Elmar, Ulvenwald Informant", "Partner—Friends forever (You can have two commanders if both have this ability.)");
const oldFriend = card("Othelm, Sigardian Outcast", "Friends forever (You can have two commanders if both have friends forever.)");
const leo = card("Leonardo, the Balance", "Partner—Character select (You can have two commanders if both have this ability.)");
const kratos = card("Kratos, Stoic Father", "Partner—Father & son (You can have two commanders if both have this ability.)");
const atreus = card("Atreus, Impulsive Son", "Partner—Father & son (You can have two commanders if both have this ability.)");
const wilson = card("Wilson, Refined Grizzly", "Ward {2}\nChoose a Background (You can have a Background as a second commander.)", "Legendary Creature — Bear Warrior", { color_identity: ["G"] });
const giants = card("Raised by Giants", "Commander creatures you own have base power and toughness 10/10.", "Legendary Enchantment — Background", { power: undefined, color_identity: ["G"] });
const faceless = card("Faceless One", "If Faceless One is your commander, choose a color before the game begins.\nChoose a Background", "Legendary Enchantment Creature — Background");
const dan = card("Dan Lewis", "Each noncreature artifact you control is equipment.\nDoctor's companion (You can have two commanders if the other is the Doctor.)");
const doctor = card("The War Doctor", "Whenever…", "Legendary Creature — Time Lord Doctor");
const humanDoctor = card("Martha's Colleague", "", "Legendary Creature — Human Doctor");
const timeLordOther = card("The Other", "", "Legendary Creature — Time Lord Doctor Rogue");
const amy = card("Amy Pond", "Partner with Rory Williams\nWhenever Amy Pond deals combat damage, …\nDoctor's companion");
const rory = card("Rory Williams", "Partner with Amy Pond\nDoctor's companion");
const krenko = card("Krenko, Mob Boss", "{T}: Create X Goblins.", "Legendary Creature — Goblin Warrior", { color_identity: ["R"] });

test("pairs: every kind the rules allow, either way round", () => {
  const legal = [[tymna, thrasios, "Partner"], [tymna, akroma, "Partner"], [pir, toothy, "Partner with"], [willWalker, rowanWalker, "Partner with"], [cecily, elmar, "Friends forever"],
    [cecily, oldFriend, "Friends forever"], [kratos, atreus, "Father & son"], [wilson, giants, "Choose a Background"], [wilson, faceless, "Choose a Background"], [dan, doctor, "Doctor's companion"], [amy, rory, "Partner with"], [amy, doctor, "Doctor's companion"]];
  for (const [a, b, kind] of legal) {
    assert.equal(h.commanderPairing(a, b), kind, `${a.name} + ${b.name}`);
    assert.equal(h.commanderPairing(b, a), kind, `${b.name} + ${a.name}`);
  }
});

test("pairs: different abilities don't combine, and near misses are refused", () => {
  const illegal = [[tymna, pir], [tymna, cecily], [cecily, leo], [pir, thrasios], [amy, dan], [tymna, krenko], [krenko, will], [wilson, tymna], [giants, krenko], [giants, giants], [dan, humanDoctor], [dan, timeLordOther], [doctor, krenko], [tymna, { ...tymna, id: "another printing" }]];
  for (const [a, b] of illegal) {
    assert.equal(h.commanderPairing(a, b), null, `${a.name} + ${b.name}`);
    assert.equal(h.commanderPairing(b, a), null, `${b.name} + ${a.name}`);
  }
  assert.equal(h.commanderPairing(tymna, { ...thrasios, legalities: { commander: "banned" } }), null);
  assert.equal(h.commanderPairing(tymna, null), null);
});

test("a commander alone: creatures, vehicles, spacecraft with power and cards that say so, but no Background", () => {
  for (const c of [krenko, willWalker, faceless, card("Vehicle", "Crew 3", "Legendary Artifact — Vehicle"), card("Ship", "Station", "Legendary Artifact — Spacecraft")]) assert.ok(h.canBeCommander(c), c.name);
  for (const c of [giants, card("Station", "", "Legendary Artifact — Spacecraft", { power: undefined }), card("Bear", "", "Creature — Bear"), card("Ring", "", "Legendary Artifact")]) assert.ok(!h.canBeCommander(c), c.name);
});

test("a second commander is offered only where the rules have one, and searched by ability", () => {
  assert.deepEqual([tymna, wilson, dan, doctor, amy, krenko, giants].map(h.canHaveSecondCommander), [true, true, true, true, true, false, false]);
  assert.equal(h.secondCommanderQuery(pir), '(!"Toothy, Imaginary Friend")');
  assert.equal(h.secondCommanderQuery(cecily), '(o:"partner—friends forever")');
  assert.equal(h.secondCommanderQuery(amy), '(!"Rory Williams" or t:"time lord doctor")');
  assert.equal(h.secondCommanderQuery(krenko), "");
  assert.deepEqual([pir, tymna, wilson, dan, doctor, amy].map(h.secondCommanderLabel), ["Add Toothy, Imaginary Friend", "Add a partner", "Add a Background", "Add a Doctor", "Add a companion", "Add a second commander"]);
});

test("a pair reads as one commander: joined name, EDHREC's slug, combined colours and rules text", () => {
  const p = h.pairCommanders(tymna, thrasios);
  assert.equal(p.name, "Tymna the Weaver + Thrasios, Triton Hero");
  assert.equal(commanderSlug(p.name), "tymna-the-weaver-thrasios-triton-hero");
  assert.deepEqual(p.color_identity, ["W", "U", "B", "G"]);
  assert.match(p.oracle_text, /Lifelink[\s\S]*Scry 1/);
  assert.deepEqual(h.commanderParts(p), [tymna, thrasios]);
  assert.deepEqual([tymna, thrasios, krenko, null].map((c) => h.isCommanderIn(p, c)), [true, true, false, false]);
});

test("a saved deck: one commander stays the card itself, and leftovers never break it", () => {
  const cards = [krenko, tymna, thrasios, giants];
  const of = (commanderId, partnerId) => h.deckCommander({ commanderId, partnerId }, cards);
  assert.equal(h.deckCommander({ commanderId: krenko.id }, cards), krenko);
  assert.deepEqual(h.commanderParts(of(tymna.id, thrasios.id)), [tymna, thrasios]);
  assert.equal(of(krenko.id, thrasios.id), krenko);      // an older page changed the first one only
  assert.equal(of("removed", thrasios.id), thrasios);    // the first one left the deck
  assert.equal(of(tymna.id, "removed"), tymna);
  assert.equal(of("removed", giants.id), null);          // a Background can't lead alone
  assert.deepEqual([h.deckCommander({ commanderId: null }, cards), h.deckCommander(null, cards)], [null, null]);
});

test("the crown: adds a legal second, replaces what doesn't fit, and removes either one", () => {
  const pair = h.pairCommanders(tymna, thrasios), bears = h.pairCommanders(wilson, giants);
  const press = (now, c) => { const r = h.crownResult(now, c); return r && [r.action, ...r.cards.map((x) => x.name)]; };
  assert.deepEqual(press(null, tymna), ["set", tymna.name]);
  assert.deepEqual(press(tymna, thrasios), ["pair", tymna.name, thrasios.name]);
  assert.deepEqual(press(tymna, krenko), ["set", krenko.name]);
  assert.deepEqual(press(pair, akroma), ["swap", tymna.name, akroma.name]);
  assert.equal(h.crownLabel(pair, akroma), `Replace ${thrasios.name} as commander`);
  assert.deepEqual(press(pair, krenko), ["set", krenko.name]);
  assert.deepEqual(press(pair, tymna), ["unset", thrasios.name]);
  assert.deepEqual(press(pair, thrasios), ["unset", tymna.name]);
  assert.deepEqual(press(bears, giants), ["unset", wilson.name]);
  assert.deepEqual(press(bears, wilson), ["unset"]);     // the Background can't stay alone
  assert.equal(press(null, giants), null);               // no crown on a Background without its commander
  assert.equal(press(krenko, giants), null);
  assert.deepEqual([h.crownLabel(null, giants), h.crownLabel(tymna, thrasios), h.crownLabel(krenko, krenko)], ["", "Add as second commander", "Unset commander"]);
});

const marked = (text) => h.parseImportList(text).filter((x) => x.commander).map((x) => x.name);

test("import: commanders are read from a heading or a tag, and headings aren't cards", () => {
  const list = h.parseImportList("Commander\n1 Tymna the Weaver\n1 Thrasios, Triton Hero\n\nDeck\n1 Sol Ring\n14 Forest");
  assert.deepEqual(list, [{ name: "Tymna the Weaver", qty: 1, commander: true }, { name: "Thrasios, Triton Hero", qty: 1, commander: true }, { name: "Sol Ring", qty: 1 }, { name: "Forest", qty: 14 }]);
  assert.deepEqual(marked("Commanders (2):\n1x Pir, Imaginative Rascal (BBD) 11\n1x Toothy, Imaginary Friend\nDeck\n1 Opt"), [pir.name, toothy.name]);
  assert.deepEqual(marked("// Commander\n\n1 Krenko, Mob Boss\n\n1 Sol Ring"), [krenko.name]);
  assert.deepEqual(marked("1 Krenko, Mob Boss *CMDR*\n1 Sol Ring"), [krenko.name]);
  assert.deepEqual(marked("1 Krenko, Mob Boss # !Commander\n1 Sol Ring"), [krenko.name]);
  assert.deepEqual(h.parseImportList("1 Commander's Sphere\n1x Opt\n# note\n// note\nopt"), [{ name: "Commander's Sphere", qty: 1 }, { name: "Opt", qty: 2 }]);
});

test("import: a legal pair leads the deck; an illegal one or a deck that has a commander is left as it is", () => {
  const ids = (r) => r.cards && r.cards.map((c) => c.name);
  assert.deepEqual(ids(h.importedCommanders([tymna, thrasios], null)), [tymna.name, thrasios.name]);
  assert.deepEqual(ids(h.importedCommanders([giants, wilson], null)), [wilson.name, giants.name]); // the Background goes second
  const bad = h.importedCommanders([krenko, tymna], null);
  assert.deepEqual(ids(bad), [krenko.name]);
  assert.match(bad.note, /can't be commanders together/);
  assert.deepEqual(ids(h.importedCommanders([tymna, thrasios], tymna)), [tymna.name, thrasios.name]);
  const reprint = { ...tymna, id: "reprint" };
  assert.deepEqual(h.importedCommanders([reprint, thrasios], tymna).cards, [tymna, thrasios]); // the deck's own printing stays
  assert.deepEqual(h.importedCommanders([reprint], tymna), { cards: null, note: "" });
  const other = h.importedCommanders([tymna, thrasios], krenko);
  assert.equal(other.cards, null);
  assert.match(other.note, /Kept Krenko/);
  assert.deepEqual(h.importedCommanders([], null), { cards: null, note: "" });
});

await run("Commanders");
