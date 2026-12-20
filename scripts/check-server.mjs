// Starts server.js on a free port with a throwaway DATA_DIR and checks the state and input-handling guarantees
// over HTTP. No AI keys are set, so nothing here spends money or calls an AI provider.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, run } from "./lib/tiny-test.mjs";

const freePort = () => new Promise((resolve) => {
  const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

async function startServer(dataDir, nodeArgs = []) {
  const port = await freePort();
  const env = { ...process.env, PORT: String(port), DATA_DIR: dataDir, ANTHROPIC_API_KEY: "", OPENAI_API_KEY: "" };
  const child = spawn(process.execPath, [...nodeArgs, "server.js"], { cwd: new URL("..", import.meta.url), env, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try { await fetch(`${base}/api/settings`); return { base, child, output: () => output, stop: () => child.kill() }; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error(`server didn't start:\n${output}`);
}

const json = (base, path, method = "GET", body) =>
  fetch(`${base}${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

const deckState = () => ({
  savedCards: [{ id: "a", name: "Sol Ring" }],
  folders: [{ id: "d1", name: "Deck", commanderId: null }],
  membership: { a: ["d1"] },
});

test("a settings save and a deck change at the same moment both survive", async () => {
  const dir = await mkdtemp(join(tmpdir(), "spellbook-server-"));
  const srv = await startServer(dir);
  try {
    const writes = [];
    for (let i = 0; i < 10; i++) {
      writes.push(json(srv.base, "/api/settings", "PUT", { playmatUrl: `https://p${i}.example` }));
      writes.push(json(srv.base, "/api/app-state/ops", "POST", { ops: [{ type: "setFolders", folders: [{ id: `f${i}`, name: `Deck ${i}` }] }] }));
    }
    await Promise.all(writes);
    const state = JSON.parse(await readFile(join(dir, "state.json"), "utf8"));
    assert.ok(state.folders.length >= 1, "the deck change was lost");
    assert.match(state.playmatUrl, /^https:\/\/p\d\.example$/);
  } finally { srv.stop(); }
});

test("an unreadable state.json falls back to the newest backup instead of failing", async () => {
  const dir = await mkdtemp(join(tmpdir(), "spellbook-server-"));
  await mkdir(join(dir, "backups"));
  await writeFile(join(dir, "backups", "state-2026-01-01.json"), JSON.stringify({ ...deckState(), folders: [{ id: "old", name: "Older" }] }));
  await writeFile(join(dir, "backups", "state-2026-01-02.json"), JSON.stringify(deckState()));
  await writeFile(join(dir, "state.json"), "{ half-written");
  const srv = await startServer(dir);
  try {
    const res = await json(srv.base, "/api/app-state");
    assert.equal(res.status, 200);
    const state = await res.json();
    assert.deepEqual(state.folders.map((f) => f.id), ["d1"]);
    // the broken file is kept for inspection
    assert.equal(await readFile(join(dir, `state.corrupt-${new Date().toISOString().slice(0, 10)}.json`), "utf8"), "{ half-written");
  } finally { srv.stop(); }
});

test("search and deck review survive an unreadable state.json with no backup (no crash)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "spellbook-server-"));
  await writeFile(join(dir, "state.json"), "{ broken");
  const srv = await startServer(dir);
  try {
    assert.equal((await json(srv.base, "/api/translate", "POST", { query: "goblins" })).status, 500);
    assert.equal((await json(srv.base, "/api/deck-review", "POST", { cards: [{ name: "Sol Ring" }] })).status, 500);
    assert.equal((await json(srv.base, "/api/settings")).status, 500); // still answering
    assert.equal(srv.child.exitCode, null, `server exited:\n${srv.output()}`);
  } finally { srv.stop(); }
});

test("searches over 1,000 characters are refused before any AI call", async () => {
  const dir = await mkdtemp(join(tmpdir(), "spellbook-server-"));
  const srv = await startServer(dir);
  try {
    const res = await json(srv.base, "/api/translate", "POST", { query: "x".repeat(1001) });
    assert.equal(res.status, 413);
    assert.equal((await json(srv.base, "/api/translate", "POST", { query: 42 })).status, 400);
  } finally { srv.stop(); }
});

test("cached searches and history are capped on the server", async () => {
  const dir = await mkdtemp(join(tmpdir(), "spellbook-server-"));
  const srv = await startServer(dir);
  try {
    const translateCache = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`q${i}`, { ts: i, data: {} }]));
    const searchHistory = Array.from({ length: 30 }, (_, i) => ({ q: `q${i}`, ts: 100 - i }));
    await json(srv.base, "/api/app-state/ops", "POST", { ops: [{ type: "setCaches", translateCache, searchHistory }] });
    const state = await (await json(srv.base, "/api/app-state")).json();
    assert.equal(Object.keys(state.translateCache).length, 60);
    assert.ok(state.translateCache.q99 && !state.translateCache.q0, "kept the oldest instead of the newest");
    assert.equal(state.searchHistory.length, 10);
  } finally { srv.stop(); }
});

test("an invalid Playmat address is refused and nothing is saved", async () => {
  const dir = await mkdtemp(join(tmpdir(), "spellbook-server-"));
  const srv = await startServer(dir);
  try {
    assert.equal((await json(srv.base, "/api/settings", "PUT", { playmatUrl: "javascript:alert(1)" })).status, 400);
    assert.equal((await (await json(srv.base, "/api/settings")).json()).playmatUrl, "");
    const ok = await (await json(srv.base, "/api/settings", "PUT", { playmatUrl: "10.0.0.240:8443" })).json();
    assert.equal(ok.playmatUrl, "https://10.0.0.240:8443");
  } finally { srv.stop(); }
});

test("synergy links work without an AI key: lands left out, untagged cards counted, bad input survived", async () => {
  const srv = await startServer(await mkdtemp(join(tmpdir(), "spellbook-server-")));
  try {
    const shipped = JSON.parse(await readFile(new URL("../lib/synergy-cards.json", import.meta.url), "utf8"));
    const pick = (f) => { const c = shipped.find(f); return { oracle_id: c.id, name: c.name, type_line: c.types.join(" ") }; };
    const cards = [pick((c) => c.gives.includes("token") && !c.types.includes("Land")), pick((c) => c.wants.includes("token!") && !c.types.includes("Land")),
      { oracle_id: "land", name: "Forest", type_line: "Basic Land — Forest" }, { oracle_id: "new", name: "Brand New", type_line: "Creature" }, null, { oracle_id: "x" }];
    const r = await (await json(srv.base, "/api/synergy", "POST", { cards, prepare: true, confirm: true })).json();
    assert.deepEqual([r.cards.length, r.missing, r.aiAvailable, r.needsConfirmation], [2, 1, false, false]);
    assert.equal(r.links.length, 1);
    assert.ok(r.words[r.links[0][2]] && Array.isArray(r.themes));
    assert.deepEqual((await (await json(srv.base, "/api/synergy", "POST", {})).json()).cards, []);
  } finally { srv.stop(); }
});

test("the web client script is served joined as /app.js", async () => {
  const dir = await mkdtemp(join(tmpdir(), "spellbook-server-"));
  const srv = await startServer(dir);
  try {
    const res = await fetch(`${srv.base}/app.js`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /javascript/);
    const body = await res.text();
    assert.match(body, /public\/js\/01-core\.js/);
    assert.match(body, /async function doSearch\(/);
  } finally { srv.stop(); }
});

test("per-item changes from two devices don't undo each other", async () => {
  const dir = await mkdtemp(join(tmpdir(), "spellbook-server-"));
  const srv = await startServer(dir);
  try {
    const ops = (list) => json(srv.base, "/api/app-state/ops", "POST", { ops: list });
    await ops([{ type: "upsertFolder", folder: { id: "A", name: "Deck A" } }]);
    // phone: creates deck B and files a card in it
    await ops([{ type: "upsertFolder", folder: { id: "B", name: "Deck B" } }, { type: "setCardInFolder", id: "sol", folderId: "B", on: true, card: { id: "sol", name: "Sol Ring" } }]);
    // laptop (hadn't seen B): renames A and adds a card to it
    await ops([{ type: "upsertFolder", folder: { id: "A", name: "Deck A2" } }, { type: "setCardInFolder", id: "sol", folderId: "A", on: true, card: { id: "sol", name: "Sol Ring" } }]);
    const state = await (await json(srv.base, "/api/app-state")).json();
    assert.deepEqual(state.folders.map((f) => `${f.id}:${f.name}`).sort(), ["A:Deck A2", "B:Deck B"]);
    assert.deepEqual(state.membership.sol.sort(), ["A", "B"]);
  } finally { srv.stop(); }
});

test("deleting a deck on the server unsaves cards left in no deck and keeps the others", async () => {
  const dir = await mkdtemp(join(tmpdir(), "spellbook-server-"));
  const srv = await startServer(dir);
  try {
    const ops = (list) => json(srv.base, "/api/app-state/ops", "POST", { ops: list });
    await ops([
      { type: "upsertFolder", folder: { id: "A", name: "A" } }, { type: "upsertFolder", folder: { id: "B", name: "B" } },
      { type: "setCardInFolder", id: "x", folderId: "A", on: true, card: { id: "x", name: "Only in A" } },
      { type: "setCardInFolder", id: "y", folderId: "A", on: true, card: { id: "y", name: "In both" } },
      { type: "setCardInFolder", id: "y", folderId: "B", on: true, card: { id: "y", name: "In both" } },
      { type: "setQuantity", folderId: "A", id: "x", n: 4 }, { type: "setFlag", kind: "maybe", folderId: "A", id: "y", on: true },
      { type: "setDeckNote", folderId: "A", text: "go wide" },
    ]);
    await ops([{ type: "deleteFolder", id: "A" }]);
    const state = await (await json(srv.base, "/api/app-state")).json();
    assert.deepEqual(state.folders.map((f) => f.id), ["B"]);
    assert.deepEqual(state.savedCards.map((c) => c.id), ["y"]);
    assert.deepEqual(state.membership, { y: ["B"] });
    assert.deepEqual([state.quantities, state.maybeboard, state.deckNotes], [{}, {}, {}]);
  } finally { srv.stop(); }
});

test("a second commander is saved, survives an older page's changes, and can be cleared", async () => {
  const srv = await startServer(await mkdtemp(join(tmpdir(), "spellbook-server-")));
  try {
    const deck = async (...ops) => (await (await json(srv.base, "/api/app-state/ops", "POST", { ops })).json()).folders[0];
    const upsert = (folder) => ({ type: "upsertFolder", folder: { id: "d", name: "Deck", ...folder } });
    assert.deepEqual(await deck(upsert({ commanderId: "a" })), { id: "d", name: "Deck", commanderId: "a" }); // one commander: nothing new is stored
    assert.equal((await deck(upsert({ commanderId: "a", partnerId: "b" }))).partnerId, "b");
    assert.deepEqual(await deck(upsert({ name: "Renamed", commanderId: "a" })), { id: "d", name: "Renamed", commanderId: "a", partnerId: "b" });
    assert.equal((await deck({ type: "setFolders", folders: [{ id: "d", name: "Deck", commanderId: "a" }] })).partnerId, "b");
    assert.equal((await deck(upsert({ commanderId: "b" }))).partnerId, null);             // never the same card twice
    assert.equal((await deck(upsert({ commanderId: "a", partnerId: { bad: 1 } }))).partnerId, null);
    await deck(upsert({ commanderId: "a", partnerId: "b" }));
    assert.equal((await deck(upsert({ commanderId: "a", partnerId: null }))).partnerId, null);
  } finally { srv.stop(); }
});

test("combos: two commanders are searched together, one as before", async () => {
  const stub = `globalThis.fetch = async (url) => new Response(JSON.stringify({ results: [], next: null, asked: String(url) }), { status: String(url).includes("commanderspellbook") ? 200 : 500 });
    const real = Response.prototype.json; Response.prototype.json = async function () { const d = await real.call(this); if (d.asked) console.log("ASKED " + decodeURIComponent(d.asked.replace(/\\+/g, " "))); return d; };`;
  const srv = await startServer(await mkdtemp(join(tmpdir(), "spellbook-server-")), ["--import", `data:text/javascript,${encodeURIComponent(stub)}`]);
  try {
    for (const q of ["commander=Krenko", "commander=Tymna&commander=Thrasios", "commander=A%22&commander=&commander=B&commander=C"]) assert.equal((await fetch(`${srv.base}/api/combos?${q}&offset=0`)).status, 200, srv.output());
    assert.equal((await fetch(`${srv.base}/api/combos?commander=`)).status, 400);
    const asked = srv.output();
    assert.match(asked, /[^(]card:"Krenko"/);
    assert.match(asked, /\(card:"Tymna" or card:"Thrasios"\)/);
    assert.match(asked, /\(card:"A" or card:"B"\)/);
  } finally { srv.stop(); }
});

test("malformed ops are dropped, not saved", async () => {
  const dir = await mkdtemp(join(tmpdir(), "spellbook-server-"));
  const srv = await startServer(dir);
  try {
    const res = await json(srv.base, "/api/app-state/ops", "POST", { ops: [
      { type: "setFolders", folders: [null, 5, { name: "no id" }, { id: "ok", name: "Fine" }] },
      { type: "replaceMembership", membership: { a: "not-a-list", b: ["ok", 7, null] } },
      { type: "setQuantities", quantities: { ok: { b: "lots", c: 3 } } },
      { type: "setQuantity", folderId: "ok", id: { bad: 1 }, n: 3 },
      { type: "setCardInFolder", id: "new", folderId: "ok", on: true }, // no card data for a card the server lacks
    ] });
    assert.equal(res.status, 200);
    const state = await res.json();
    assert.deepEqual(state.folders, [{ id: "ok", name: "Fine", commanderId: null }]);
    assert.deepEqual(state.membership, { b: ["ok"] });
    assert.deepEqual(state.quantities, { ok: { c: 3 } });
    assert.equal(state.savedCards.length, 0);
  } finally { srv.stop(); }
});

test("a deck review sends the app's numbers to the provider and drops swaps the deck rules out", async () => {
  const dir = await mkdtemp(join(tmpdir(), "spellbook-server-"));
  await writeFile(join(dir, "state.json"), JSON.stringify({ ...deckState(), openaiApiKey: "test-key", preferredAiProvider: "openai" }));
  // Stands in for OpenAI inside the server process: no request leaves this machine. The verdict echoes the prompt check.
  const stub = `globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://api.openai.com/")) throw new Error("blocked");
    const user = JSON.parse(init.body).messages[1].content;
    const reply = { verdict: user.includes("Ramp 1 (target 8–12, too few)") ? "numbers received" : "numbers missing", planRead: "Wins.", swaps: [
      { cut: "Sol Ring", add: "Arcane Signet", reason: "pinned" }, { cut: "Opt", add: "Ponder", reason: "fine" }, { cut: "Boss", add: "Brainstorm", reason: "commander" } ] };
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply) } }], usage: {} }));
  };`;
  const srv = await startServer(dir, ["--import", `data:text/javascript,${encodeURIComponent(stub)}`]);
  try {
    const res = await json(srv.base, "/api/deck-review", "POST", {
      commander: "Boss", colorIdentity: ["U"], cards: [{ name: "Boss" }, { name: "Sol Ring", pinned: true }, { name: "Opt" }],
      targets: [{ label: "Ramp", value: "1", range: "8–12", status: "low" }], gaps: ["Add 7 ramp cards"],
    });
    const data = await res.json();
    assert.equal(res.status, 200, JSON.stringify(data));
    assert.equal(data.verdict, "numbers received");
    assert.deepEqual(data.swaps, [{ cut: "Opt", add: "Ponder", reason: "fine" }]);
  } finally { srv.stop(); }
});

await run("Server");
