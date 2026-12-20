// The optional AI deck review: what is sent, the same for both providers, and the check on the card names that
// come back. No AI is called: the OpenAI client gets a fake fetch, the Anthropic one a fake SDK.
import assert from "node:assert/strict";
import { test, run } from "./lib/tiny-test.mjs";
import { createAiClient } from "../lib/ai-client.js";
import { buildReviewContext, checkReviewNames, deckReviewSchema, normalizeDeckReview, reviewRequest, DECK_IDENTITY_TAGS } from "../lib/deck-review.js";

const body = (extra = {}) => ({
  commander: "Wilhelt, the Rotcleaver",
  commanderText: "Legendary Creature :: Whenever another Zombie you control dies…",
  colorIdentity: ["U", "B"],
  bracket: 3,
  deckSize: 106,
  cards: [
    { name: "Wilhelt, the Rotcleaver", type_line: "Legendary Creature — Zombie Warrior", cmc: 4, summary: "Makes decayed Zombies" },
    { name: "Gravecrawler", type_line: "Creature — Zombie", cmc: 1, oracle_text: "Cast from your graveyard", pinned: true },
    { name: "Mind Stone", type_line: "Artifact", cmc: 2, summary: "Two-mana rock" },
    { name: "Brazen Borrower // Petty Theft", type_line: "Creature — Faerie", cmc: 3, summary: "Bounce and a flyer" },
    { name: "Island", type_line: "Basic Land — Island", cmc: 0 },
  ],
  targets: [{ label: "Ramp", value: "14", range: "8–12", status: "high" }, { label: "Board wipes", value: "0", range: "3–5", status: "low" }],
  gaps: ["Cut 6 cards", "Add 3 board wipes"],
  owned: [{ job: "Board wipes", names: ["Toxic Deluge", "Crux of Fate"] }],
  ...extra,
});

test("context: carries the app's targets, its to-do list, deck size, pins and owned cards", () => {
  const text = buildReviewContext(body());
  assert.match(text, /Ramp 14 \(target 8–12, too many\)/);
  assert.match(text, /Board wipes 0 \(target 3–5, too few\)/);
  assert.match(text, /Cut 6 cards; Add 3 board wipes/);
  assert.match(text, /Deck size: 106 of 100/);
  assert.match(text, /Board wipes: Toxic Deluge, Crux of Fate/);
  assert.match(text, /- Gravecrawler \[Creature — Zombie\] \(MV 1\) \(pinned\) ::/);
  assert.doesNotMatch(text, /Mind Stone[^\n]*pinned/);
});

test("context: without targets or a collection it says so, and malformed fields are ignored", () => {
  const text = buildReviewContext(body({ targets: "x", gaps: [null, 5, {}], owned: [{ job: "Ramp" }, null], deckSize: "many" }));
  assert.match(text, /targets: not available/i);
  assert.match(text, /to fix: nothing/i);
  assert.match(text, /already owns: unknown/i);
  assert.doesNotMatch(text, /undefined|NaN|\[object/);
});

test("context: the owned list stays small whatever the client sends", () => {
  const names = Array.from({ length: 500 }, (_, i) => `Owned Card ${i}`);
  const text = buildReviewContext(body({ owned: Array.from({ length: 50 }, (_, i) => ({ job: `Job ${i}`, names })) }));
  assert.ok((text.match(/Owned Card/g) || []).length <= 60);
});

// What each provider is really sent, through the shared client.
async function sent(provider) {
  let call;
  const reply = { verdict: "ok" };
  const fetchImpl = async (url, init) => { call = JSON.parse(init.body); return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(reply) } }] }) }; };
  const anthropic = { messages: { create: async (args) => { call = args; return { content: [{ type: "text", text: JSON.stringify(reply) }], usage: {} }; } } };
  await createAiClient({ provider, apiKey: "k", model: provider === "openai" ? "gpt-6.1-sol" : "claude-sonnet-5-5", fetchImpl, anthropic }).json(reviewRequest({ provider, context: "THE DECK" }));
  return call;
}

test("request: OpenAI is asked for the same fields as Anthropic, with the allowed tags", async () => {
  const [openai, anthropic] = [await sent("openai"), await sent("anthropic")];
  const system = openai.messages[0].content;
  const schema = anthropic.output_config.format.schema;
  assert.deepEqual(schema, deckReviewSchema());
  assert.deepEqual(JSON.parse(system.slice(system.indexOf('{"type":"object"'))), schema);
  assert.ok(system.includes(DECK_IDENTITY_TAGS[0]));
  for (const text of [openai.messages[1].content, anthropic.messages[0].content]) assert.match(text, /THE DECK/);
});

test("request: both providers are told to take the app's numbers as given and never cut pinned cards", async () => {
  const [openai, anthropic] = [await sent("openai"), await sent("anthropic")];
  for (const prompt of [openai.messages[0].content, anthropic.system.map((b) => b.text).join("\n")]) {
    assert.match(prompt, /you don't count or grade/);
    assert.match(prompt, /take the app's numbers as given/i);
    assert.match(prompt, /never .*pinned/i);
  }
});

const checked = (swaps, extra = {}) => checkReviewNames(normalizeDeckReview({ swaps: swaps.map(([cut, add]) => ({ cut, add, reason: "r" })), ...extra }), body());
const pairs = (review) => review.swaps.map((s) => [s.cut, s.add]);

test("names: a cut must be in the deck, not the commander, not pinned and not a basic land", () => {
  assert.deepEqual(pairs(checked([
    ["Sol Ring", "Toxic Deluge"], ["Wilhelt, the Rotcleaver", "Toxic Deluge"], ["Gravecrawler", "Toxic Deluge"], ["Island", "Toxic Deluge"], ["Mind Stone", "Toxic Deluge"],
  ])), [["Mind Stone", "Toxic Deluge"]]);
});

test("two commanders: both are sent with their text, and neither can be cut", () => {
  const pair = body({ commander: "Wilhelt, the Rotcleaver + Mind Stone", commanders: [{ name: "Wilhelt, the Rotcleaver", text: "Zombies" }, { name: "Mind Stone", text: "Rocks" }] });
  const text = buildReviewContext(pair);
  assert.match(text, /Commander 1 of 2: Wilhelt, the Rotcleaver — Zombies\nCommander 2 of 2: Mind Stone — Rocks/);
  const r = checkReviewNames(normalizeDeckReview({ swaps: ["Wilhelt, the Rotcleaver", "Mind Stone", "Brazen Borrower"].map((cut, i) => ({ cut, add: `Add ${i}`, reason: "r" })) }), pair);
  assert.deepEqual(r.swaps.map((s) => s.cut), ["Brazen Borrower // Petty Theft"]);
  assert.match(buildReviewContext(body()), /^Commander: Wilhelt, the Rotcleaver — Legendary Creature/m); // one commander reads as before
});

test("names: an add already in the deck is dropped, also by its front face", () => {
  assert.deepEqual(pairs(checked([["Mind Stone", "brazen borrower"], ["Mind Stone", "Gravecrawler"]])), []);
});

test("names: case, curly quotes and a missing back face still match, and the deck's spelling is kept", () => {
  assert.deepEqual(pairs(checked([["- brazen BORROWER", "Crux of Fate"]])), [["Brazen Borrower // Petty Theft", "Crux of Fate"]]);
  const r = checkReviewNames({ swaps: [{ cut: "Urza’s Saga", add: "Opt", reason: "" }], keyCards: [] }, { cards: [{ name: "Urza's Saga", type_line: "Land" }] });
  assert.equal(r.swaps[0].cut, "Urza's Saga");
});

test("names: a missing accent or comma still matches", () => {
  const r = checkReviewNames({ swaps: [{ cut: "Lim-Dul's Vault", add: "Opt", reason: "" }, { cut: "Wilhelt the Rotcleaver", add: "Ponder", reason: "" }], keyCards: [] }, body({ cards: [...body().cards, { name: "Lim-Dûl's Vault", type_line: "Instant" }] }));
  assert.deepEqual(r.swaps.map((s) => s.cut), ["Lim-Dûl's Vault"]);
});

test("names: no card is cut or added twice", () => {
  assert.deepEqual(pairs(checked([["Mind Stone", "Toxic Deluge"], ["Mind Stone", "Crux of Fate"], ["Brazen Borrower", "Toxic Deluge"]])), [["Mind Stone", "Toxic Deluge"]]);
});

test("names: key cards have to be in the deck", () => {
  assert.deepEqual(checked([], { keyCards: ["gravecrawler", "Not A Card", "Gravecrawler"] }).keyCards, ["Gravecrawler"]);
});

test("normalize: an object of role notes still works, and unknown tags and roles are dropped", () => {
  const r = normalizeDeckReview({ roleNotes: { ramp: "fine", nonsense: "x" }, identityTags: ["graveyard", "Made Up"], planRead: "Wins." });
  assert.deepEqual([r.roleNotes, r.identityTags, r.planRead], [{ ramp: "fine" }, ["Graveyard"], "Wins."]);
});

await run("Deck review");
