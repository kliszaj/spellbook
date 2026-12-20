// The fair test as a regression check: the shipped tags must still tell built decks from random ones.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createScorer, prepareCard } from "../lib/synergy.js";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const pool = read("../lib/synergy-cards.json").map((c) => prepareCard(c, c)), decks = read("../fixtures/synergy/precons-2020.json");
const front = (n) => n.split(" // ")[0], byName = new Map(pool.map((c) => [front(c.name), c])), scorer = createScorer(pool);
const rows = decks.map((d) => ({ deck: d.name, ...scorer.score([...new Set(d.cards.map((n) => byName.get(front(n))).filter(Boolean))], [...d.colours]) }));
const passed = rows.filter((r) => r.beats >= 0.95).length;
if (process.argv.includes("--table")) console.table(rows.map(({ deck, score, random, beats, verdict, cards }) => ({ deck, cards: cards.length, score, random, beats: `${Math.round(beats * 100)}%`, verdict })));
assert.ok(passed >= 12, `only ${passed} of 15 precons beat random decks; 12 needed`);
// Each of these was sold as a deck about one thing, so that has to be among its themes.
const ABOUT = { "Arm for Battle": "Equipment and Auras", "Nature's Vengeance": "Lands", "Wade into Battle": "Giant cards", "Ruthless Regiment": "Human cards", "Eternal Bargain": "Life gain", "Timeless Wisdom": "Discard", "Symbiotic Swarm": "Counters", "Arcane Maelstrom": "Spells", "Call the Spirits": "Enchantments", "Forged In Stone": "Equipment and Auras" };
const themed = createScorer(pool), cardByName = new Map(pool.map((c) => [c.name.split(" // ")[0], c]));
for (const [name, theme] of Object.entries(ABOUT)) {
  const d = decks.find((x) => x.name === name), titles = themed.map(d.cards.map((n) => cardByName.get(n.split(" // ")[0])).filter(Boolean)).themes.map((t) => t.title);
  if (!titles.includes(theme)) { console.error(`${name}: expected ${theme}, got ${titles.join(", ")}`); process.exitCode = 1; }
}
console.log(`synergy precons: ${passed} of ${rows.length} beat random decks.`);
