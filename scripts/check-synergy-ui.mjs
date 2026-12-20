// Evaluates the Synergy tab block from the web client with a fake page and a fake server.
import assert from "node:assert/strict";
import { test, run } from "./lib/tiny-test.mjs";
import { readAppSource } from "./lib/app-source.mjs";

const block = readAppSource().split("// @testable synergy begin")[1].split("// @testable synergy end")[0];
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function page(answers) {
  const parts = {}, part = (q) => (parts[q] ||= { innerHTML: "" });
  const pane = { innerHTML: "", querySelector: part, querySelectorAll: () => [], classList: { toggle() {} } }, calls = [], ctx = { folderId: "d1", cards: [{ id: 1 }] };
  const env = {
    esc, escAttr: esc, $: () => pane, daCurveCtx: ctx, keepPanelPlace: (f) => f(), cardOracleId: (c) => c.oracle_id, getCardImage: (c) => c.img,
    nonBasicCards: (c) => c, deckProfilesSig: (f, cards) => `${f}|${cards.map((c) => c.id)}`,
    postJson: async (url, body) => { calls.push({ prepare: body.prepare, confirm: body.confirm }); return answers.shift()(ctx); },
  };
  const api = Function(...Object.keys(env), `${block}; return { ensureSynergy, synergyHtml, synHeadline, synThin, synWhy, synPartners, pressSynergy, syn: () => syn };`)(...Object.values(env));
  return { ...api, pane, calls, ctx, why: () => part("#syn-why").innerHTML };
}
const theme = (over = {}) => ({ title: "Creature tokens", plan: "creature tokens", supplyText: "make creatures", useText: "get better with creatures", supply: ["a"], use: ["b"], ...over });
const deck = (over = {}) => ({ cards: ["a", "b", "c"].map((id) => ({ id, name: `Card ${id}` })), links: [[0, 1, "token"]], words: { token: ["makes creature tokens", "rewards having many creatures"] }, themes: [theme()], ...over });
const reply = (over = {}) => () => ({ ok: true, data: { ...deck(), missing: 0, skipped: 0, aiAvailable: true, needsConfirmation: false, estimate: null, ...over } });

test("a fully tagged deck asks once, and not again for the same deck", async () => {
  const p = page([reply()]);
  await p.ensureSynergy();
  await p.ensureSynergy();
  assert.deepEqual(p.calls, [{ prepare: false, confirm: false }]);
  assert.match(p.pane.innerHTML, /Built on creature tokens/);
  assert.match(p.pane.innerHTML, /1 make creatures.*1 get better with creatures/s);
  assert.match(p.pane.innerHTML, /1 card outside these themes/);
});
test("missing cards are read on their own; over the limit a button with the price waits for a click", async () => {
  const p = page([reply({ missing: 60 }), reply({ missing: 60, needsConfirmation: true, estimate: { usd: 0.06 } }), reply()]);
  await p.ensureSynergy();
  assert.equal(p.calls.length, 2);
  assert.match(p.pane.innerHTML, /60 cards aren't included yet\. <button[^>]+data-syn-go="confirm">Read them \(≈ \$0\.06\)/);
  await p.ensureSynergy("confirm");
  assert.deepEqual(p.calls[2], { prepare: true, confirm: true });
  assert.doesNotMatch(p.pane.innerHTML, /included yet/);
});
test("cards the AI already failed on aren't sent again by themselves", async () => {
  const p = page([reply({ missing: 1, skipped: 1 })]);
  await p.ensureSynergy();
  assert.equal(p.calls.length, 1);
  assert.match(p.pane.innerHTML, /1 card isn't included yet\..*Try it again/);
});
test("no AI key: links still show, nothing is sent to the AI", async () => {
  const p = page([reply({ missing: 2, aiAvailable: false })]);
  await p.ensureSynergy();
  assert.equal(p.calls.length, 1);
  assert.match(p.pane.innerHTML, /Add an AI key in Settings to include them/);
});
test("an AI error keeps the links and offers Try again", async () => {
  const p = page([reply({ missing: 2 }), () => ({ ok: false, data: { error: "Overloaded <b>" } }), reply()]);
  await p.ensureSynergy();
  assert.match(p.pane.innerHTML, /Overloaded &lt;b&gt; <button[^>]+data-syn-go="auto">Try again/);
  assert.match(p.pane.innerHTML, /Built on creature tokens/);
  await p.ensureSynergy("auto");
  assert.deepEqual(p.calls[2], { prepare: true, confirm: false });
});
test("a failed first request can be tried again", async () => {
  const p = page([() => ({ ok: false, data: {} }), reply()]);
  await p.ensureSynergy();
  assert.match(p.pane.innerHTML, /Couldn't work out the links\./);
  await p.ensureSynergy("auto");
  assert.deepEqual(p.calls[1], { prepare: false, confirm: false });
  assert.match(p.pane.innerHTML, /Built on creature tokens/);
});
test("an answer for a deck that changed meanwhile is dropped", async () => {
  let release;
  const p = page([() => new Promise((r) => { release = () => r(reply({ themes: [theme({ plan: "old" })] })()); }), reply()]);
  const first = p.ensureSynergy();
  p.ctx.cards = [{ id: 2 }];
  await p.ensureSynergy();
  release();
  await first;
  assert.equal(p.syn().data.themes[0].plan, "creature tokens");
});
test("pressing a card says what it works with, and pressing a linked one says why", async () => {
  const p = page([reply()]);
  await p.ensureSynergy();
  assert.match(p.why(), /Press a card/);
  p.pressSynergy("a");
  assert.match(p.why(), /<b>Card a<\/b> works with 1 card/);
  p.pressSynergy("b");
  assert.match(p.why(), /Card a makes creature tokens; Card b rewards having many creatures\..*Show Card b/s);
  p.pressSynergy("c"); // not linked: becomes the pressed card
  assert.match(p.why(), /<b>Card c<\/b> isn't linked to anything else here/);
  p.pressSynergy("c");
  assert.equal(p.syn().me, null);
});
test("headline and thin sides", () => {
  const p = page([]), t = (plan, s = 5, u = 5) => theme({ plan, supply: Array(s).fill("x"), use: Array(u).fill("x") });
  assert.equal(p.synHeadline([t("creature tokens"), t("graveyard"), t("sacrifice"), t("Fungus cards")]), "Built on creature tokens, graveyard and sacrifice");
  assert.deepEqual([p.synThin(t("x", 4, 9)), p.synThin(t("x", 9, 4)), p.synThin(t("x", 7, 8))], ["Only 4 supply it", "Only 4 use it", ""]);
});
test("a deck with no theme still shows its cards", () => {
  const html = page([]).synergyHtml({ phase: "ready", theme: 0, data: { ...deck({ themes: [] }), missing: 0 } });
  assert.match(html, /No theme stands out yet/);
  assert.equal(html.match(/data-syn-pick/g).length, 3);
});
test("card names and theme names are escaped", () => {
  const bad = '<img src="x">', html = page([]).synergyHtml({ phase: "ready", theme: 0, data: { ...deck({ cards: [{ id: "a", name: bad }, { id: "b", name: "B" }], themes: [theme({ title: bad, plan: bad })] }), missing: 0 } });
  assert.doesNotMatch(html, /<img/);
});

await run("synergy tab");
