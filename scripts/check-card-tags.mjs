import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, run } from "./lib/tiny-test.mjs";
import { TAG_PROMPT, createCardTags, normalizeTags } from "../lib/card-tags.js";
import { TAGS } from "../lib/synergy.js";

const card = (i) => ({ oracle_id: `o${i}`, name: `Card ${i}`, type_line: "Creature", oracle_text: "text" });
const cards = (n) => Array.from({ length: n }, (_, i) => card(i));
async function setup({ shipped = [], leaveOut = () => false } = {}) {
  const calls = [], used = [], dataDir = await mkdtemp(join(tmpdir(), "spellbook-tags-"));
  const ai = { provider: "anthropic", model: "claude-sonnet-5-5", json: async (req) => {
    const ids = [...req.user.matchAll(/^(c\d+): (Card \d+)/gm)];
    calls.push(ids.map((m) => m[2]));
    return { data: { cards: ids.filter((m) => !leaveOut(m[2])).map((m) => ({ id: m[1], gives: ["token", "nonsense"], wants: ["flicker!"] })) }, usage: { inputTokens: 1, outputTokens: 1 }, usd: 0.01 };
  } };
  const tags = createCardTags({ shipped, dataDir, getAi: async () => ai, usageLog: { record: async (e) => used.push(e.feature) } });
  return { tags, calls, used, dataDir };
}

test("unknown tags are dropped, types are allowed as wants only", () => {
  assert.deepEqual(normalizeTags({ gives: ["token", "Goblin", "win"], wants: ["Goblin!", "Goblin", "sac", "bad tag"] }), { gives: ["token"], wants: ["Goblin!", "sac"] });
  assert.equal(normalizeTags({ gives: "token" }), null);
  assert.deepEqual(normalizeTags({ gives: ["constructor"], wants: [] }), { gives: [], wants: [] });
});
test("shipped tags win and cost nothing; the rest are tagged once, saved and logged as synergy", async () => {
  const { tags, calls, used, dataDir } = await setup({ shipped: [{ id: "o0", gives: ["life"], wants: [] }] });
  const r = await tags.prepare(cards(3));
  assert.deepEqual(r.profiles.o0, { gives: ["life"], wants: [] });
  assert.deepEqual(r.profiles.o1, { gives: ["token"], wants: ["flicker!"], model: "claude-sonnet-5-5" });
  await tags.prepare(cards(3));
  assert.deepEqual(calls, [["Card 1", "Card 2"]]);
  assert.deepEqual(used, ["synergy"]);
  assert.ok(JSON.parse(await readFile(join(dataDir, "card-tags.json"), "utf8")).profiles.o2);
});
test("a card with no tags counts as tagged", async () => {
  const { tags } = await setup({ shipped: [{ id: "o0", gives: [], wants: [] }] });
  assert.deepEqual((await tags.lookup(cards(1))).missing, []);
});
test("more than 50 cards wait for a confirm, with a price", async () => {
  const { tags, calls } = await setup();
  const r = await tags.prepare(cards(51));
  assert.equal(r.needsConfirmation, true);
  assert.equal(r.missing, 51);
  assert.ok(r.estimate.usd > 0);
  assert.equal(calls.length, 0);
  assert.equal((await tags.prepare(cards(51), { confirm: true })).missing.length, 0);
});
test("a card the AI leaves out twice isn't retried on its own", async () => {
  const { tags, calls } = await setup({ leaveOut: (n) => n === "Card 1" });
  const r = await tags.prepare(cards(2));
  assert.deepEqual([r.missing, r.skipped], [["o1"], 1]);
  const before = calls.length;
  await tags.prepare(cards(2));
  assert.equal(calls.length, before);
});
test("two requests at once tag a card once", async () => {
  const { tags, calls } = await setup();
  await Promise.all([tags.prepare(cards(2)), tags.prepare(cards(2))]);
  assert.equal(calls.length, 1);
});
test("the prompt covers every tag and names no real card", () => {
  for (const tag of Object.keys(TAGS)) assert.match(TAG_PROMPT, new RegExp(`\\b${tag}\\b`), tag);
  const known = JSON.parse(readFileSync(new URL("../lib/synergy-cards.json", import.meta.url), "utf8"));
  for (const c of known) if (c.name.includes(" ")) assert.ok(!TAG_PROMPT.includes(c.name), c.name);
});

await run("card tags");
