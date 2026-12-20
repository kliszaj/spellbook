// Fair test for tags written by the app's AI, on precons nobody has tuned anything on.
//   node scripts/synergy-fair-test.mjs           draws 15 pre-2021 precons and prices the run. Free.
//   node scripts/synergy-fair-test.mjs --run     tags their new cards with the AI (PAID, stops at $3) and scores them.
// --round=2 is the retest: the AI also tags the whole shipped pool, and the decks are ones rounds 0 and 1 didn't use.
// --model=<id> picks the Claude model; otherwise the one saved in data/state.json.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createAiClient } from "../lib/ai-client.js";
import { createUsageLog } from "../lib/ai-usage.js";
import { TAG_KIND, TAG_PROMPT_VERSION } from "../lib/card-tags.js";
import { createProfileStore, estimateProfileUsd, oracleIdOf, runProfileJob } from "../lib/profiles.js";
import { postCardCollection } from "../lib/scryfall.js";
import { cardFacts, createScorer, prepareCard } from "../lib/synergy.js";

const LIMIT_USD = 3, FIRST = "data/synergy-fair-test.json"; // data/ stays out of git
const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const second = arg("round") === "2", DRAWN = second ? "data/synergy-fair-test-2.json" : FIRST;
const random = (seed) => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const draw = (xs, n, rnd) => {
  const a = [...xs];
  for (let i = 0; i < n; i++) { const j = i + Math.floor(rnd() * (a.length - i)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
};
const front = (n) => n.split(" // ")[0].toLowerCase();

async function lookUp(identifiers) {
  const cards = [];
  for (let i = 0; i < identifiers.length; i += 75) {
    if (i) await new Promise((r) => setTimeout(r, 120));
    cards.push(...((await postCardCollection(identifiers.slice(i, i + 75))).data || []));
  }
  const keep = ["oracle_id", "name", "type_line", "mana_cost", "oracle_text", "power", "toughness", "keywords", "color_identity", "card_faces"];
  return cards.map((c) => Object.fromEntries(keep.filter((k) => k in c).map((k) => [k, c[k]])));
}

async function drawDecks() {
  const api = "https://mtgjson.com/api/v5/";
  const get = async (p) => { const r = await fetch(api + p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return (await r.json()).data; };
  const used = new Set([...read("fixtures/synergy/precons-2020.json"), ...(second ? read(FIRST).decks : [])].map((d) => d.name));
  // Reprinted decks share a name, so only the first printing can be drawn.
  const list = [...new Map((await get("DeckList.json"))
    .filter((d) => d.type === "Commander Deck" && d.releaseDate < "2021-01-01" && !used.has(d.name))
    .sort((a, b) => (b.releaseDate + b.fileName < a.releaseDate + a.fileName ? -1 : 1))
    .map((d) => [d.name, d])).values()].sort((a, b) => (a.fileName < b.fileName ? -1 : 1));
  const rnd = random(2026);
  for (let i = 0; i < 100; i++) rnd();
  const decks = await Promise.all(draw(list, 15, rnd).map(async (d) => {
    const full = await get(`decks/${d.fileName}.json`);
    return {
      name: d.name, released: d.releaseDate,
      colours: [...new Set(full.commander.flatMap((c) => c.colorIdentity))].join(""),
      cards: [...new Set([...full.commander, ...full.mainBoard].map((c) => c.name))],
    };
  }));
  const cards = await lookUp([...new Set(decks.flatMap((d) => d.cards))].map((n) => ({ name: n.split(" // ")[0] })));
  const poolCards = second ? await lookUp(read("lib/synergy-cards.json").map((c) => ({ oracle_id: c.id }))) : undefined;
  writeFileSync(DRAWN, JSON.stringify({ from: list.length, decks, cards, poolCards }));
}

if (!existsSync(DRAWN)) await drawDecks();
const { from, decks, cards, poolCards = [] } = read(DRAWN), byName = new Map(cards.map((c) => [front(c.name), c]));
const lost = decks.flatMap((d) => d.cards).filter((n) => !byName.has(front(n)));
assert.equal(lost.length, 0, `not on Scryfall: ${lost.join("; ")}`);
const handTagged = read("lib/synergy-cards.json"), shipped = new Map(handTagged.map((c) => [c.id, c]));
if (second) assert.equal(new Set(poolCards.map(oracleIdOf)).size, handTagged.length, "pool cards not on Scryfall");
const spells = cards.filter((c) => !cardFacts(c).types.includes("Land"));
const fresh = spells.filter((c) => !shipped.has(oracleIdOf(c)));
const state = read("data/state.json"), model = arg("model") || state.anthropicModel;
const store = createProfileStore({ dataDir: "data", file: `synergy-fair-test-tags-${model}.json`, version: TAG_PROMPT_VERSION });
const todo = [];
for (const c of [...poolCards, ...fresh]) if (!(await store.get(oracleIdOf(c)))) todo.push(c);
const price = estimateProfileUsd(todo.length, model, { tokens: TAG_KIND.tokens });
console.log(`${decks.length} decks drawn from ${from}; ${spells.length} nonland cards, ${fresh.length} without shipped tags, ${todo.length} still to tag with ${model}: about $${price?.toFixed(2)}`);
if (!process.argv.includes("--run")) process.exit();

if (todo.length) {
  let usd = 0;
  const ai = createAiClient({ provider: "anthropic", apiKey: state.apiKey, model }), log = createUsageLog({ dataDir: "data" });
  const usageLog = { record: (e) => { usd += e.usd || 0; return log.record(e); } };
  const onProgress = () => { if (usd > LIMIT_USD) throw new Error(`Stopped at $${usd.toFixed(2)}`); };
  const jobs = second ? 8 : 4, size = Math.ceil(todo.length / (jobs * 25)) * 25;
  const parts = Array.from({ length: jobs }, (_, i) => todo.slice(i * size, (i + 1) * size)).filter((p) => p.length);
  const done = await Promise.allSettled(parts.map((p) => runProfileJob({ cards: p, store, ai, usageLog, kind: TAG_KIND, onProgress })));
  console.log(`spent $${usd.toFixed(2)}; left out by the AI: ${done.reduce((n, d) => n + (d.value?.failed.length || 0), 0)}`);
  const failed = done.find((d) => d.status === "rejected");
  if (failed) throw failed.reason; // run again to finish: tagged cards are kept
}

const poolTags = new Map();
for (const c of handTagged) { const tags = second ? await store.get(c.id) : c; if (tags) poolTags.set(c.id, { ...c, gives: tags.gives, wants: tags.wants }); }
const shippedList = [...poolTags.values()], pool = shippedList.map((c) => prepareCard(c, c)), scorer = createScorer(pool), ready = new Map(), aiCards = [];
for (const c of spells) {
  const oid = oracleIdOf(c), tags = poolTags.get(oid) || (await store.get(oid));
  if (!tags) continue;
  const card = prepareCard(cardFacts(c), tags);
  ready.set(front(c.name), card);
  if (!shipped.has(oid)) aiCards.push(card);
}
const rnd = random(7), mean = (xs) => xs.reduce((t, x) => t + x, 0) / xs.length;
const rows = decks.map((d) => {
  const own = d.cards.map((n) => ready.get(front(n))).filter(Boolean), r = scorer.score(own, [...d.colours]);
  // Random decks of AI-tagged cards should score like random decks of shipped ones. Higher means the AI tags too generously.
  const legal = aiCards.filter((c) => [...c.identity].every((x) => d.colours.includes(x)));
  const aiRandom = legal.length >= own.length * 1.5
    ? mean(Array.from({ length: 12 }, () => scorer.score(draw(legal, own.length, rnd), [...d.colours]).score)) : null;
  return { deck: d.name, score: r.score, random: r.random, beats: `${Math.round(r.beats * 100)}%`, pass: r.beats >= 0.95, aiRandom: aiRandom == null ? null : Math.round(aiRandom) };
});
console.table(rows);
const paired = rows.filter((r) => r.aiRandom != null), passed = rows.filter((r) => r.pass).length;
const perCard = (xs) => mean(xs.map((c) => c.gives.length + c.wants.length)).toFixed(1);
const aiTags = (await Promise.all(fresh.map((c) => store.get(oracleIdOf(c))))).filter(Boolean);
console.log(`passed ${passed} of ${rows.length} (12 needed)`);
console.log(paired.length
  ? `random decks: AI-tagged ${mean(paired.map((r) => r.aiRandom)).toFixed(1)} vs shipped ${mean(paired.map((r) => r.random)).toFixed(1)} over ${paired.length} decks (at most 5 higher allowed)`
  : "over-tagging check: too few AI-tagged cards per colour");
console.log(`tags per card: AI ${perCard(aiTags)}, shipped ${perCard(shippedList)}`);
