// Evaluates the Synergy tab block from the web client with a fake page and a fake server.
import assert from "node:assert/strict";
import { test, run } from "./lib/tiny-test.mjs";
import { readAppSource } from "./lib/app-source.mjs";

const block = readAppSource().split("// @testable synergy begin")[1].split("// @testable synergy end")[0];
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function page(answers) {
  const pane = { innerHTML: "", contains: () => false }, calls = [], ctx = { folderId: "d1", cards: [{ id: 1 }] };
  const env = {
    esc, escAttr: esc, $: () => pane, document: { activeElement: null }, CSS: { escape: String }, daCurveCtx: ctx,
    nonBasicCards: (c) => c, deckProfilesSig: (f, cards) => `${f}|${cards.map((c) => c.id)}`,
    postJson: async (url, body) => { calls.push({ prepare: body.prepare, confirm: body.confirm }); return answers.shift()(ctx); },
  };
  const api = Function(...Object.keys(env), `${block}; return { ensureSynergy, synergyHtml, synergyLists, syn: () => syn };`)(...Object.values(env));
  return { ...api, pane, calls, ctx };
}
const card = (id, count, extra, partners = []) => ({ id, name: `Card ${id}`, count, extra, partners });
const reply = (over = {}) => () => ({ ok: true, data: { cards: [card("a", 3, 2, [{ name: "B", text: "B helps" }])], missing: 0, skipped: 0, aiAvailable: true, needsConfirmation: false, estimate: null, ...over } });

test("a fully tagged deck asks once, and not again for the same deck", async () => {
  const p = page([reply()]);
  await p.ensureSynergy();
  await p.ensureSynergy();
  assert.deepEqual(p.calls, [{ prepare: false, confirm: false }]);
  assert.match(p.pane.innerHTML, /works with 3/);
  assert.match(p.pane.innerHTML, /And 2 more/);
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
  assert.match(p.pane.innerHTML, /works with 3/);
  await p.ensureSynergy("auto");
  assert.deepEqual(p.calls[2], { prepare: true, confirm: false });
});
test("a failed first request can be tried again", async () => {
  const p = page([() => ({ ok: false, data: {} }), reply()]);
  await p.ensureSynergy();
  assert.match(p.pane.innerHTML, /Couldn't work out the links\./);
  await p.ensureSynergy("auto");
  assert.deepEqual(p.calls[1], { prepare: false, confirm: false });
  assert.match(p.pane.innerHTML, /works with 3/);
});
test("an answer for a deck that changed meanwhile is dropped", async () => {
  let release;
  const p = page([() => new Promise((r) => { release = () => r(reply({ cards: [card("old", 1, 1)] })()); }), reply()]);
  const first = p.ensureSynergy();
  p.ctx.cards = [{ id: 2 }];
  await p.ensureSynergy();
  release();
  await first;
  assert.equal(p.syn().data.cards[0].id, "a");
});
test("lists: strongest first, fewest links next to it, no card in both", () => {
  const cards = [...Array.from({ length: 10 }, (_, i) => card(`t${i}`, 20 - i, 10 - i)), card("x", 4, -1), card("y", 0, -3)];
  const { top, few } = page([]).synergyLists(cards);
  assert.deepEqual([top.length, top[0].id], [8, "t0"]);
  assert.deepEqual(few.map((c) => c.id), ["y", "x", "t9", "t8"]);
});
test("card names are escaped", () => {
  const html = page([]).synergyHtml({ phase: "ready", data: { cards: [{ ...card("a", 1, 1), name: '<img src="x">' }], missing: 0 } });
  assert.doesNotMatch(html, /<img/);
});

await run("synergy tab");
