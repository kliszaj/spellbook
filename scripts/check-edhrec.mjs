import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { test, run } from "./lib/tiny-test.mjs";
import { commanderSlug, parseCommanderPage, createEdhrecClient, EdhrecError } from "../lib/edhrec.js";

const FIXTURE = JSON.parse(readFileSync(new URL("../fixtures/edhrec/hei-bai-forest-guardian.json", import.meta.url), "utf8"));
const tempDir = () => mkdtemp(join(tmpdir(), "spellbook-edhrec-"));

// ── commanderSlug ────────────────────────────────────────────────────
test("commanderSlug: simple name", () => {
  assert.equal(commanderSlug("Hei Bai, Forest Guardian"), "hei-bai-forest-guardian");
});

test("commanderSlug: apostrophe is dropped, not dashed", () => {
  assert.equal(commanderSlug("Atraxa, Praetors' Voice"), "atraxa-praetors-voice");
});

test("commanderSlug: only the front face of a DFC name is used", () => {
  assert.equal(commanderSlug("Valki, God of Lies // Tibalt, Cosmic Impostor"), "valki-god-of-lies");
});

test("commanderSlug: apostrophe touching a letter doesn't leave a stray dash", () => {
  assert.equal(commanderSlug("K'rrik, Son of Yawgmoth"), "krrik-son-of-yawgmoth");
});

// ── parseCommanderPage ───────────────────────────────────────────────
test("parseCommanderPage: numDecks comes from container.json_dict.card.num_decks", () => {
  const { numDecks } = parseCommanderPage(FIXTURE);
  assert.equal(numDecks, 7174);
});

test("parseCommanderPage: inclusion is num_decks / potential_decks", () => {
  const { cards } = parseCommanderPage(FIXTURE);
  const sanctum = cards.find((c) => c.name === "Sanctum of All");
  assert.ok(sanctum);
  assert.equal(sanctum.numDecks, 6801);
  assert.ok(Math.abs(sanctum.inclusion - 6801 / 7174) < 1e-9);
  assert.ok(Math.abs(sanctum.synergy - 0.9054770430741654) < 1e-9);
});

test("parseCommanderPage: inclusion is 0 when potential_decks is 0 (never divides by zero)", () => {
  const json = {
    container: { json_dict: { card: { num_decks: 100 }, cardlists: [
      { header: "Top Cards", tag: "topcards", cardviews: [{ name: "Zero Potential", sanitized: "z", synergy: 0.1, num_decks: 0, potential_decks: 0 }] },
    ] } },
  };
  const { cards } = parseCommanderPage(json);
  assert.equal(cards[0].inclusion, 0);
});

test("parseCommanderPage: category is the first list header a card appears in, deduped by name", () => {
  const json = {
    container: { json_dict: { card: { num_decks: 10 }, cardlists: [
      { header: "High Synergy Cards", tag: "highsynergycards", cardviews: [{ name: "Dupe Card", sanitized: "d", synergy: 0.9, num_decks: 9, potential_decks: 10 }] },
      { header: "Creatures", tag: "creatures", cardviews: [
        { name: "Dupe Card", sanitized: "d", synergy: 0.1, num_decks: 1, potential_decks: 10 },
        { name: "Only Here", sanitized: "o", synergy: 0.4, num_decks: 4, potential_decks: 10 },
      ] },
    ] } },
  };
  const { cards } = parseCommanderPage(json);
  assert.equal(cards.length, 2); // "Dupe Card" counted once
  const dupe = cards.find((c) => c.name === "Dupe Card");
  assert.equal(dupe.category, "High Synergy Cards"); // first list wins
  assert.equal(dupe.synergy, 0.9); // first occurrence's stats, not the later one
  const onlyHere = cards.find((c) => c.name === "Only Here");
  assert.equal(onlyHere.category, "Creatures");
});

test("parseCommanderPage: covers every list header in the real fixture (24 cards, 6 categories)", () => {
  const { cards } = parseCommanderPage(FIXTURE);
  assert.equal(cards.length, 24);
  const categories = new Set(cards.map((c) => c.category));
  assert.deepEqual(categories, new Set(["High Synergy Cards", "Top Cards", "Creatures", "Instants", "Enchantments", "Lands"]));
});

// ── createEdhrecClient (fake fetch, no network) ─────────────────────
function fakeFetch(json, { ok = true, status = 200 } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return { ok, status, json: async () => json };
  };
  return { fetchImpl, calls };
}

test("createEdhrecClient: caches in memory within the TTL (second call doesn't refetch)", async () => {
  const dataDir = await tempDir();
  const { fetchImpl, calls } = fakeFetch(FIXTURE);
  let now = 0;
  const client = createEdhrecClient({ dataDir, fetchImpl, now: () => now, ttlMs: 1000 });
  const first = await client.getCommander("Hei Bai, Forest Guardian");
  assert.equal(first.numDecks, 7174);
  now += 500;
  const second = await client.getCommander("Hei Bai, Forest Guardian");
  assert.deepEqual(second, first);
  assert.equal(calls.length, 1);
});

test("createEdhrecClient: refetches once the TTL has passed", async () => {
  const dataDir = await tempDir();
  const { fetchImpl, calls } = fakeFetch(FIXTURE);
  let now = 0;
  const client = createEdhrecClient({ dataDir, fetchImpl, now: () => now, ttlMs: 1000 });
  await client.getCommander("Hei Bai, Forest Guardian");
  now += 2000;
  await client.getCommander("Hei Bai, Forest Guardian");
  assert.equal(calls.length, 2);
});

test("createEdhrecClient: requests the expected URL with the right headers", async () => {
  const dataDir = await tempDir();
  const { fetchImpl, calls } = fakeFetch(FIXTURE);
  const client = createEdhrecClient({ dataDir, fetchImpl });
  await client.getCommander("Atraxa, Praetors' Voice");
  assert.equal(calls[0].url, "https://json.edhrec.com/pages/commanders/atraxa-praetors-voice.json");
  assert.equal(calls[0].init.headers["User-Agent"], "Spellbook/0.1");
  assert.equal(calls[0].init.headers.Accept, "application/json");
});

// Two commanders: EDHREC keeps one page per pair and redirects the other order to it.
const PAIR = "Noble Heritage + Volo, Itinerant Scholar", AT = "https://json.edhrec.com/pages/commanders";
function pagesFetch(pages) {
  const calls = [];
  const fetchImpl = async (url) => { calls.push(url.slice(AT.length + 1)); const page = pages[url.slice(AT.length + 1)]; return { ok: Boolean(page), status: page ? 200 : 403, json: async () => page }; };
  return { calls, fetchImpl };
}

test("a pair in the other order follows EDHREC's redirect, also for a budget page, and is cached", async () => {
  const { calls, fetchImpl } = pagesFetch({
    "noble-heritage-volo-itinerant-scholar.json": { redirect: "/commanders/volo-itinerant-scholar-noble-heritage" }, "volo-itinerant-scholar-noble-heritage.json": FIXTURE,
    "noble-heritage-volo-itinerant-scholar/budget.json": { redirect: "/commanders/volo-itinerant-scholar-noble-heritage/budget" }, "volo-itinerant-scholar-noble-heritage/budget.json": FIXTURE });
  const client = createEdhrecClient({ dataDir: await tempDir(), fetchImpl });
  assert.equal((await client.getCommander(PAIR)).numDecks, 7174);
  assert.equal((await client.getCommander(PAIR, { page: "budget" })).numDecks, 7174);
  await client.getCommander(PAIR);
  assert.equal(calls.length, 4);
});

test("a redirect is followed once and only to a commander page", async () => {
  const loop = pagesFetch({ "a-b.json": { redirect: "/commanders/b-a" }, "b-a.json": { redirect: "/commanders/a-b" } });
  await createEdhrecClient({ dataDir: await tempDir(), fetchImpl: loop.fetchImpl }).getCommander("A + B").catch(() => {});
  assert.deepEqual(loop.calls, ["a-b.json", "b-a.json"]);
  const away = pagesFetch({ "a-b.json": { redirect: "/commanders/../../secret" } });
  await createEdhrecClient({ dataDir: await tempDir(), fetchImpl: away.fetchImpl }).getCommander("A + B").catch(() => {});
  assert.deepEqual(away.calls, ["a-b.json"]);
});

test("a pair nobody has built falls back to both commanders' own pages, each card at its higher play rate", async () => {
  const page = (rows) => ({ container: { json_dict: { card: { num_decks: 100 }, cardlists: [{ header: "Top Cards", cardviews: rows.map(([name, n]) => ({ name, num_decks: n, potential_decks: 100, synergy: 0 })) }] } } });
  const { fetchImpl } = pagesFetch({ "a.json": page([["Sol Ring", 80], ["Only A", 10]]), "b.json": page([["Sol Ring", 90]]) });
  const client = createEdhrecClient({ dataDir: await tempDir(), fetchImpl });
  const data = await client.getCommander("A + B");
  assert.deepEqual(data.cards.map((c) => [c.name, c.inclusion, c.from]).sort(), [["Only A", 0.1, "A"], ["Sol Ring", 0.9, "B"]]);
  assert.deepEqual([data.numDecks, data.themes], [0, []]);
  await assert.rejects(client.getCommander("C + D"), /no page/);
});

test("createEdhrecClient: the on-disk cache survives a new client instance", async () => {
  const dataDir = await tempDir();
  const { fetchImpl, calls } = fakeFetch(FIXTURE);
  let now = 0;
  const clientA = createEdhrecClient({ dataDir, fetchImpl, now: () => now, ttlMs: 1000 });
  await clientA.getCommander("Hei Bai, Forest Guardian");
  assert.equal(calls.length, 1);

  // Second instance, empty in-memory cache, same on-disk cache directory.
  const clientB = createEdhrecClient({ dataDir, fetchImpl, now: () => now, ttlMs: 1000 });
  const data = await clientB.getCommander("Hei Bai, Forest Guardian");
  assert.equal(data.numDecks, 7174);
  assert.equal(calls.length, 1); // still fresh on disk — no network call

  const raw = JSON.parse(await readFile(join(dataDir, "edhrec-cache.json"), "utf8"));
  assert.ok(raw["hei-bai-forest-guardian"]);
});

test("createEdhrecClient: a fetch throw becomes 'Couldn't reach EDHREC.'", async () => {
  const dataDir = await tempDir();
  const fetchImpl = async () => { throw new Error("network down"); };
  const client = createEdhrecClient({ dataDir, fetchImpl });
  await assert.rejects(client.getCommander("Hei Bai, Forest Guardian"), (err) => {
    assert.ok(err instanceof EdhrecError);
    assert.equal(err.message, "Couldn't reach EDHREC.");
    return true;
  });
});

test("createEdhrecClient: a non-OK, non-404 status becomes 'Couldn't reach EDHREC.'", async () => {
  const dataDir = await tempDir();
  const { fetchImpl } = fakeFetch({}, { ok: false, status: 500 });
  const client = createEdhrecClient({ dataDir, fetchImpl });
  await assert.rejects(client.getCommander("Hei Bai, Forest Guardian"), (err) => {
    assert.ok(err instanceof EdhrecError);
    assert.equal(err.message, "Couldn't reach EDHREC.");
    return true;
  });
});

test("createEdhrecClient: a 404 becomes the no-page message", async () => {
  const dataDir = await tempDir();
  const { fetchImpl } = fakeFetch({}, { ok: false, status: 404 });
  const client = createEdhrecClient({ dataDir, fetchImpl });
  await assert.rejects(client.getCommander("Nobody, The Unbuilt"), (err) => {
    assert.ok(err instanceof EdhrecError);
    assert.equal(err.message, "EDHREC has no page for this commander.");
    return true;
  });
});

test("createEdhrecClient: an unwritable disk cache doesn't fail a successful fetch", async () => {
  const parent = await tempDir();
  // A plain file sitting where the cache directory needs to be forces the atomic
  // write's mkdir to fail — simulating an unwritable disk cache without needing to
  // inject the fs module.
  const dataDir = join(parent, "blocked");
  await writeFile(dataDir, "not a directory", "utf8");
  const { fetchImpl, calls } = fakeFetch(FIXTURE);
  const client = createEdhrecClient({ dataDir, fetchImpl });
  const data = await client.getCommander("Hei Bai, Forest Guardian");
  assert.equal(data.numDecks, 7174);
  assert.equal(calls.length, 1);
});

test("createEdhrecClient: a refetch failure after the TTL expires serves the stale entry instead of throwing", async () => {
  const dataDir = await tempDir();
  let now = 0;
  let fail = false;
  const fetchImpl = async () => {
    if (fail) throw new Error("network down");
    return { ok: true, status: 200, json: async () => FIXTURE };
  };
  const client = createEdhrecClient({ dataDir, fetchImpl, now: () => now, ttlMs: 1000 });
  const first = await client.getCommander("Hei Bai, Forest Guardian");
  now += 2000; // expire the cache
  fail = true;
  const second = await client.getCommander("Hei Bai, Forest Guardian");
  assert.deepEqual(second, first); // served stale instead of throwing
});

test("createEdhrecClient: a refetch failure falls back to a stale disk entry, even with empty in-memory cache", async () => {
  const dataDir = await tempDir();
  let now = 0;
  let fail = false;
  const fetchImpl = async () => {
    if (fail) throw new Error("network down");
    return { ok: true, status: 200, json: async () => FIXTURE };
  };
  const clientA = createEdhrecClient({ dataDir, fetchImpl, now: () => now, ttlMs: 1000 });
  await clientA.getCommander("Hei Bai, Forest Guardian");
  now += 2000;
  fail = true;
  const clientB = createEdhrecClient({ dataDir, fetchImpl, now: () => now, ttlMs: 1000 }); // fresh memory
  const data = await clientB.getCommander("Hei Bai, Forest Guardian");
  assert.equal(data.numDecks, 7174);
});


// ── themes + sub-pages (Autofill) ────────────────────────────────────
test("parseCommanderPage: themes come from panels.taglinks; bad slugs are dropped", () => {
  const page = { ...FIXTURE, panels: { taglinks: [
    { count: 163, slug: "spellslinger", value: "Spellslinger" },
    { count: 18, slug: "storm", value: "Storm" },
    { count: 3, slug: "../evil", value: "Evil" },
  ] } };
  assert.deepEqual(parseCommanderPage(page).themes, [
    { slug: "spellslinger", name: "Spellslinger", count: 163 },
    { slug: "storm", name: "Storm", count: 18 },
  ]);
  assert.deepEqual(parseCommanderPage(FIXTURE).themes, []);
});

test("getCommander({ page }): fetches the sub-page URL and caches it separately", async () => {
  const urls = [];
  const fetchImpl = async (url) => { urls.push(url); return { ok: true, status: 200, json: async () => FIXTURE }; };
  const client = createEdhrecClient({ dataDir: await tempDir(), fetchImpl });
  await client.getCommander("Hei Bai, Forest Guardian", { page: "spellslinger" });
  await client.getCommander("Hei Bai, Forest Guardian", { page: "spellslinger" });
  await client.getCommander("Hei Bai, Forest Guardian", { page: "budget" });
  assert.deepEqual(urls, [
    "https://json.edhrec.com/pages/commanders/hei-bai-forest-guardian/spellslinger.json",
    "https://json.edhrec.com/pages/commanders/hei-bai-forest-guardian/budget.json",
  ]);
  await assert.rejects(client.getCommander("Hei Bai, Forest Guardian", { page: "../x" }), EdhrecError);
});

test("createEdhrecClient: an unparseable disk cache is treated as empty, not as an EDHREC failure", async () => {
  const dataDir = await tempDir();
  await writeFile(join(dataDir, "edhrec-cache.json"), "{ not json", "utf8");
  const { fetchImpl, calls } = fakeFetch(FIXTURE);
  const client = createEdhrecClient({ dataDir, fetchImpl });
  const data = await client.getCommander("Hei Bai, Forest Guardian");
  assert.equal(data.numDecks, 7174);
  assert.equal(calls.length, 1);
  // and the next save writes a good file again
  const disk = JSON.parse(await readFile(join(dataDir, "edhrec-cache.json"), "utf8"));
  assert.ok(Object.keys(disk).length >= 1);
});

test("createEdhrecClient: two pages saved at once both end up in the disk cache", async () => {
  const dataDir = await tempDir();
  const { fetchImpl } = fakeFetch(FIXTURE);
  const client = createEdhrecClient({ dataDir, fetchImpl });
  await Promise.all([client.getCommander("Hei Bai, Forest Guardian"), client.getCommander("Hei Bai, Forest Guardian", { page: "budget" })]);
  const disk = JSON.parse(await readFile(join(dataDir, "edhrec-cache.json"), "utf8"));
  assert.equal(Object.keys(disk).length, 2, Object.keys(disk).join(", "));
});

await run("EDHREC client");
