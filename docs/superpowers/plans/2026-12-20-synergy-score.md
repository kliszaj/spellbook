# Synergy Score Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** A Synergy tab in a deck's Details that scores how well the cards work together, with reasons, and has the app's AI tag new cards.

**Architecture:** `lib/synergy.js` is pure scoring. `lib/synergy-cards.json` ships the 1,795 tagged cards and is the pool random decks come from. `lib/card-tags.js` gets missing tags from the AI and stores them in `DATA_DIR`. `server.js` only wires one route; the tab lives in the existing client scripts.

**Tech Stack:** Node 22 (ESM), Express 4, vanilla JS/CSS, plain-Node checks (`scripts/check-*.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-20-synergy-score-design.md`

## Global Constraints
- No Forge code or data in `lib/`, `public/` or `server.js`.
- Scoring numbers: link strength 1 (built around) or 0.6; card value `1 - exp(-extra / 3)`; 60 random decks, fixed seed; pass = beats 95%; "Tightly connected" = pass and score 45 or more.
- At least 90% of nonland cards tagged before a score is shown.
- AI tagging starts only from the Synergy tab; up to `PROFILE_AUTO_LIMIT` (50) cards automatically, more needs a confirm. Usage is logged as `synergy`.
- The deck's grade, gap chips and suggested cuts don't change.
- Tests never call a real AI. Paid runs need the user's go-ahead each time.
- Works on desktop and phone (phone rules under 760px). The user checks the UI; no browser automation.
- Commit only when the user asks.

## Review Focus
- Two-sided and split cards (`Wear // Tear`) match by oracle id and use the front face. → Task 1
- A deck with fewer legal pool cards than it needs gives no score instead of a wrong one. → Task 1
- The same deck in a different card order gets the same result. → Task 1
- The AI leaves a card out, or invents a tag: the tag is dropped, the card stays missing, and it isn't paid for again automatically. → Task 3
- The deck changes or another deck is opened while tagging runs: the old answer isn't painted on the new deck. → Task 5

---

### Task 1: Scoring
**Files:** Create `lib/synergy.js`, `scripts/check-synergy.mjs`. Modify `package.json` (`test:synergy`, added to `test`).

**Produces:**
- `TAGS: { [tag]: [givesPhrase, wantsPhrase] }`
- `cardFacts(scryfallCard) -> { id, name, types, keywords, mv, power, x, colorless, identity }` (`id` = oracle id)
- `prepareCard(facts, tags) -> card` where `tags = { gives: string[], wants: string[] }`, a want ending in `!` is built around it
- `pairLinks(a, b) -> [{ tag, weight, from, to }]` both directions
- `createScorer(poolCards) -> { score(deckCards, colours) }` with `score -> { score, random, beats, verdict, cards: [{ id, name, value, links }] }`; `random`, `beats` and `verdict` are null when the pool is too small

- [x] Tests: a token maker links to a token payoff and not the other way; flying creatures don't help a combat-damage card but an evasion-granting Aura does; a want the card gives itself is dropped unless marked `!`; card order doesn't change the result; too small a pool gives `beats: null`; front face used for two-sided cards; every tag in `TAGS` has two phrases.
- [x] Run `npm run test:synergy`: fails, module missing.
- [x] Port the scoring from `prototypes/card-links/tag-links.mjs` and `score-precons.mjs`.
- [x] Run `npm run test:synergy`: passes.

### Task 2: Shipped card file and check 1
**Files:** Create `scripts/build-synergy-cards.mjs`, `lib/synergy-cards.json`, `scripts/check-synergy-precons.mjs`, `fixtures/synergy/precons-2020.json` (the 15 decks).

**Consumes:** `cardFacts`, `prepareCard`, `createScorer`.
**Produces:** `lib/synergy-cards.json`: `[{ ...facts, gives, wants }]`.

- [x] Build the file: look up the 1,795 names with `postCardCollection` (75 per request, 120 ms apart); fail if any name isn't found.
- [x] Check: 1,795 cards, no duplicate ids, every tag known.
- [x] Run the 15 decks against the full pool. **Gate: at least 12 pass.** If not, stop and tell the user.

### Task 3: Tags from the app's AI
**Files:** Create `lib/card-tags.js`, `scripts/check-card-tags.mjs`. Modify `lib/profiles.js` only if its job can take a prompt, schema and parser as options without changing what profiles do.

**Produces:** `TAG_PROMPT`, `TAG_SCHEMA`, `normalizeTags(raw) -> { gives, wants } | null`, `createCardTags({ shipped, dataDir, getAi, usageLog }) -> { lookup(cards), prepare(cards, { confirm }) }`, with the same reply shapes as `createDeckProfiles`.

- [x] Tests with a fake AI: shipped tags win and cost nothing; unknown tags dropped; a card with no tags counts as tagged; 51 missing cards without `confirm` return `needsConfirmation` and make no call; a card left out twice is `skipped` and not retried automatically; two calls at once tag a card once; the prompt names no card from a fair-test deck.
- [x] Implement; run `npm run test:synergy`.

### Task 4: Fair test for the app's AI (paid, ask first)
**Files:** Create `scripts/synergy-fair-test.mjs`, `fixtures/synergy/precons-ai.json`.

- [x] Freeze the prompt. Draw 15 of the 32 unused pre-2021 precons with a fixed seed, printing no names.
- [x] Show the card count and price. **Wait for the user's yes.**
- [x] Tag, score once. **Gate: at least 12 of 15.**
- [x] Over-tagging: random decks from the AI-tagged cards average at most 5 points above random decks from the shipped pool.
**Result, 2026-12-20 (Claude Sonnet 5.5, $0.38, run once):** first gate passed, 12 of 15. Second gate failed: random decks of AI-tagged cards average 34.6, shipped 19.6. Follow-up on the same decks: hand-tagged cards drawn the same way average 20.2, which I read as the AI tagging too generously (the retest below did not support that). Against random decks with the same share of AI-tagged cards (average 25.5), 12 of 15 still pass; that comparison was added after seeing the result.

**Retest, same day (Sonnet 5.5 also tagged the whole shipped pool, 15 other unused precons, $1.58, run once):** both gates failed. 9 of 15 pass; random decks of newly tagged cards average 32.1, the pool 18.3. One tagger for everything did not close the gap, and on the 787 nonland cards of the first 15 precons the AI's tags show no gap (-2.1). So the gap is not general over-tagging; the likelier cause, not tested, is that cards missing from the pool are mostly theme cards rather than shared staples. For comparison, the hand-tagged pool passes 13, 12 and 10 of 15 on the three deck sets and the AI-tagged pool 9, 11 and 9. Outcome: links only, hand-tagged pool kept.

- [x] If the first gate fails, the tab ships with links and no score. If only the second fails, ask before re-tagging the pool.

### Task 5: Route and tab
**As built (links only):** reply is `{ cards, missing, skipped, aiAvailable, estimate, needsConfirmation }`, with `cards` from `createScorer(pool).links(deck)`. No score, random decks, verdict or 90% rule. Cards tagged during the fair tests ship in `lib/synergy-ai-tags.json`.

**Files:** Modify `server.js` (`POST /api/synergy`), `public/js/07-analysis.js` (`DA_TABS`, tab drawing), `public/js/08-build.js` (pane), `public/styles.css`. Test: `scripts/check-synergy-ui.mjs`, `scripts/check-server.mjs`.

**Consumes:** `createScorer`, `createCardTags`.
**Produces:** request `{ cards, commander, prepare, confirm }`; reply `{ status: "ready", score, random, verdict, cards, missing }` or `{ status: "missing", missing, total, estimate, aiAvailable, skipped }`.

- [x] Tests: one request per deck; lands left out; a reply for another deck is ignored; links work without an AI key; over 50 waits for a click; errors keep the links; names are escaped.
- [x] Implement: top 8 "Holding it together", bottom 8 "Fewest links", up to 8 partners per chosen card, plus the tagging, confirm, error and no-key states.
- [ ] `npm test` passes (done). The user checks desktop and phone (open).

### Task 6: Notes
- [x] Add the Synergy tab to `README.md` and `HANDOFF.md`.
