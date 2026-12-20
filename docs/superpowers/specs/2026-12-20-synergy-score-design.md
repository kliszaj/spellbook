# Synergy score: design

Date: 2026-12-20
Status: Approved by the user, 2026-12-20. **Built without the score:** the AI-tagged version failed its fair test (9 of 15, 12 needed), so the tab shows links and reasons only. Where this document describes a score, verdict or 90% rule, that part was not shipped.

## Why
See how well a deck's cards work together, and which cards carry it. The link types themselves don't matter to the user; they are only the reason behind a link.

## What was tested
Prototype: `prototypes/card-links/`. Each card gets tags for what it gives and what it wants (`tag-list.md`). A link is one card giving what another wants. With tags written by Claude in a session, 13 of 15 unseen pre-2021 precons beat at least 95% of random decks in their colours (the bar was 12). It shows the score can tell a built deck from a random pile. It does not show that the score can rank two good decks.

That test drew its random decks from the same 15 decks' cards. The app will draw them from all 1,795 tagged cards, and against that larger pool the result is 12 of 15 (Forged in Stone drops to 88%). That is exactly the bar, with nothing to spare.

Not tested yet: tags written by the app's AI, and card data from Scryfall instead of Forge.

## Goals
- A Synergy tab in a deck's Details, on desktop and phone.
- Every score comes with its reasons.
- New cards are tagged by the app's AI, under the spending rule card profiles already use.

## Not goals
- No change to the deck's grade, the "what to fix" chips or the suggested cuts.
- No comparison of decks with each other, no power level.
- No Forge code or data in the app.
- No special weight for the commander.

## It has failed if
- It tells the user to cut good ramp or removal because few cards link to it.
- It shows a confident number for a deck it has barely read.
- It spends money on decks nobody opened.

## Approaches
1. **Claude tags cards in sessions, tags ship with the app.** Free and already tested, but new cards wait for a session and an app update.
2. **The app's AI tags cards (chosen by the user).** Always up to date. Costs a little and needs its own fair test.
3. **Reuse the AI card profiles.** Ruled out: they say what a card does, not reliably what it wants.

The 1,795 cards already tagged still ship with the app, as the starting set and as the pool random decks are drawn from.

## How it works

### Tags
- `lib/synergy-cards.json` (shipped): the 1,795 tagged cards with name, oracle id, tags, types, keywords, mana value, power and colour identity. Built once by a script from Scryfall data.
- `data/card-tags.json` (grows on the server): tags from the app's AI, by oracle id, with the model that wrote them. Shipped tags win when both exist.
- The prompt holds the tag list, the conventions used so far (a removal spell gives `death`; a creature with a good enters ability wants `flicker`; cycling counts as discarding) and a few example cards. Examples never come from a deck used in the fair test.
- Replies are checked against the tag list; unknown tags are dropped. A card may have no tags, and that counts as tagged.
- The job reuses what card profiles do: 25 cards a request, one retry, usage logged (as `synergy`), no double work on the same card.

### Spending
- Nothing is sent until the Synergy tab is opened for a deck.
- Up to 50 untagged cards: tagged automatically. More than 50: a button with the count and price.
- Each card is paid for once, ever. Expected cost with Claude Sonnet: about $0.20 for the 182 untagged cards in the five decks seen so far, plus any thinking the model does.

### Scoring
- `lib/synergy.js`, no network: the prototype's tag links and score, unchanged (nonland cards; link strength 1 or 0.6; minus what an average pool card would give).
- Compared with 60 random decks of the same size and colours from the shipped pool, with a fixed seed so the same deck always gets the same result.
- Runs on the server through one route, `POST /api/synergy`, and is remembered per deck contents and tag versions. The browser sends the deck's main-deck cards (not Candidates) and the commander, limited to 200 cards like card profiles. A reply is either a score with its reasons, or the missing count and price.
- The deck's colours are the commander's colour identity; without a commander, the colours of its cards. The deck's own cards are left out of its random decks.
- Two-sided cards match on oracle id, and use the front face's types and power, as in the prototype.

### What the tab shows
```
Synergy 61 · random decks in these colours score about 18
Tightly connected

Holding it together     Skullclamp · Grim Hireling · …
Few links found         Mind Stone · Swords to Plowshares · …
```
- Wording: "Tightly connected" = beats 95% of random decks and scores 45 or more; "Connected" = beats 95%; otherwise "Few links found", with a line saying the score can miss some plans.
- Top 8 and bottom 8 cards. Choosing a card lists up to 8 cards it works with, each with a reason in plain words ("makes tokens → rewards tokens").
- The score needs at least 90% of nonland cards tagged. Below that, the tab shows how many are missing and the button.
- Other states: tagging in progress; no AI key (shipped tags still work, missing cards listed); AI error with Try again.
- Phones: the tab joins the existing scrolling tab row; card lists stack in one column under 760px.

## Checks before it goes in
1. **Scryfall data:** re-run the same 15 decks with the session's tags on Scryfall data, against the full pool. Still needs 12 of 15.
2. **The app's AI, fair test:** freeze the prompt, then draw 15 new precons from the 32 pre-2021 ones not used yet. The app's AI tags the cards that have no shipped tags. Run once, against the full shipped pool as in the app. Needs 12 of 15.
3. **Generous tagging:** if the app's AI gives more tags than Claude did in sessions, every real deck would look better than the pool. So random decks are also built from the AI-tagged cards of step 2. Their average may be at most 5 points above random decks from the shipped pool. If it is higher, the app's AI re-tags the whole pool and steps 2 and 3 run again on new decks.
4. Tests in the repo's style for links, score, tag checking, spending rule and the route; `npm test` passes.

Steps 2 and 3 use the AI key: about 650 cards, roughly $1 with Claude Sonnet. Re-tagging the pool, if needed, is roughly $2 more. Both need the user's go-ahead first. The result holds for the model tested; a different model in Settings would need the same test.

If step 2 fails, the tab ships with links and reasons but no score.

## Order of work
1. Card file and scoring on Scryfall data, then check 1.
2. AI tagging, then checks 2 and 3.
3. The route and the tab.
4. The user checks it on desktop and phone.

## Calls made by Claude, not by the user
The 90% minimum, the 5-point limit, tagging only when the tab is opened, 8 cards per list, the wording, and leaving the grade alone.
