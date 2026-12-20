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
console.log(`synergy precons: ${passed} of ${rows.length} beat random decks.`);
