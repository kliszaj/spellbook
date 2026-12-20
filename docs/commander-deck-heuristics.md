# Commander deck heuristics

Rules for evaluating and optimizing a 100-card Commander deck.

- **[V]** comes from the video "Learn To Build A Commander Deck In Only 8 Minutes and 23 Seconds".
- **[+]** is an addition. Its thresholds are starting points based on judgment, not measured data.

Percentages are exact draw odds for a 99-card library: seven cards plus one draw per turn, including turn 1 (nobody skips that draw in multiplayer). They ignore mulligans and extra card draw.

## 1. The video's template

| Category | Cards | Detail |
|---|---|---|
| Commander | 1 | Defines the colors and the plan |
| Main plan | 24 | Must work together even without the commander |
| Card advantage | 12 | 8 at MV 4 or less (1–2 cards per turn cycle), 4 at MV 5+ (5 or more cards at once) |
| Ramp | 11 | Prefer pieces that also serve the plan |
| Interaction | 11 | 8 single-target, 3 board wipes |
| Lands | 38 | Mostly untapped multicolor, up to 10 with extra abilities |
| Win conditions | 3 | Chosen last, after goldfishing |

## 2. Evaluation

Check in this order. A failure early in the list makes later results unreliable.

### A. Plan

1. **One-sentence plan [V].** You can say what the deck repeatedly does, in terms narrower than the commander's text. "Cast two creature spells a turn" beats "cast two spells a turn".
2. **Plan density [V, extended].** At least 24 dedicated plan cards. Also count ramp, draw, interaction and finishers that advance the plan; aim for 30–35 in total [+]. With 24 you see about 2.9 by turn 5; with 35, about 4.2.
3. **Enablers and payoffs [+].** Split plan cards into those that make the thing happen and those that reward it. Start near 2:1. All payoffs does nothing; all enablers never wins.
4. **Commander-off test [V].** Hide the commander. Plan cards should still work with each other. If fewer than half do, the deck is commander-dependent and needs more protection (rule 13).
5. **Synergy over price [V].** A cheap card that fits beats an expensive one that doesn't. Price is never evidence of quality.

### B. Mana

6. **Lands [V].** Start at 38. Going lower needs a reason: low average MV and plenty of cheap ramp or draw [+]. Landfall and expensive decks go higher.

   | Lands | 4+ lands by turn 4 | 5+ lands by turn 5 |
   |---|---|---|
   | 34 | 56% | 39% |
   | 36 | 62% | 46% |
   | 38 | 68% | 52% |
   | 40 | 73% | 58% |

7. **Ramp [V, extended].** About 11. Most should cost 2 or less, and ramp should land before the commander [+]. Eleven cheap pieces give a 67% chance of seeing one by turn 2. A commander that costs 2–3 needs less; one that costs 6+ needs more.
8. **Land quality [V].** Prefer untapped dual lands. Count utility lands and spell-lands as lands only, never also as draw or removal. Ten is a ceiling, and colorless ones should be far fewer in a three-color deck [+].
9. **Color sources [+].** Check sources against the colored symbols in the cards, weighted toward cheap cards and double-symbol costs. The right number of lands in the wrong colors still fails.
10. **Curve [+].** Check the shape as well as the average: plays on turns 2 and 3, and few cards at MV 6+. Flag a pile-up at the commander's own mana value, since those cards compete with casting it.

### C. Function

11. **Card advantage [V].** About 12, split into cheap steady sources and a few big refills. Twelve give a 78% chance of seeing one by turn 4; eight give 62%. Count only net gains: replacing itself is not advantage. Decks with a low curve should use fewer than four expensive draw cards [+].
12. **Interaction [V, extended].** About 8 single-target plus up to 3 wipes. Then check what the count hides [+]:
    - **Coverage:** answers to creatures, artifacts, enchantments and, ideally, any permanent.
    - **Speed:** at least a third usable on opponents' turns.
    - **Cost:** most at MV 3 or less.
    - **Wipe fit:** creature decks want 1–2, preferably one-sided.
13. **Resilience [+].** About 3–5 protection pieces and 2–3 recursion pieces, more when rule 4 fails. Ask what happens after one board wipe.
14. **Win conditions [V, extended].** At least 3 ways to convert a normal board into a win. With exactly 3 and no tutors, the chance of seeing one by turn 8 is only 39%, so the main plan should be able to win too. A finisher that needs an already winning board is weaker than its count suggests.
15. **Graveyard hate [+].** One or two pieces, ideally on a land or a card already doing another job.

### D. Context

16. **Power level [+].** Agree on the bracket first. Check Game Changers, fast mana, tutors, two-card combos, extra turns and land denial against it.
17. **Archetype adjustment [+].** The template is a midrange default. Adjust it before judging:

    | Deck | Usual shift |
    |---|---|
    | Creatures / tokens | Fewer wipes, more protection and team pumps |
    | Spellslinger | More cheap draw and instant-speed interaction, fewer creatures |
    | Control | More wipes and draw, fewer plan cards |
    | Landfall / ramp | More lands and ramp |
    | Combo | More tutors and protection, fewer generic finishers |
    | Voltron | More protection and evasion, fewer wipes |

## 3. Counting rules

1. Give every card one **primary** role. Primary roles must add up to exactly 100.
2. Record **secondary** roles separately, at half credit. A creature that destroys something on entry can be interaction first and plan second.
3. Give no extra credit for the same function twice. A counterspell is not both "removal" and "interaction".
4. Discount conditional cards. Draw that needs three creatures in play is half a draw card.
5. Treat targets as ranges. Being off by one is noise; off by three or more is a finding.

## 4. Optimization

1. **Fix in order:** legality and bracket, lands and colors, curve, draw and ramp, plan density, interaction, finishers.
2. **Rate each nonland card 0–2** on: advances the plan, good without the commander, good when behind, castable on time, fills a second role. Cut from the bottom.
3. **Never cut a role below its range** unless the replacement fills it.
4. **Swap like for like first.** Replace generic draw with draw that triggers off the plan. This raises plan density without changing role counts, and is the video's most useful idea [V].
5. **Cut these first:** win-more cards, payoffs without enough enablers, expensive cards with no immediate effect, tapped lands, one-off pet synergies.
6. **Goldfish at least 10 hands [V, extended].** Choose a target turn. Record the turn the commander lands, missed land drops, dead cards, cards left in hand, and the turn you could win.
7. **Change 3–5 cards at a time, then test again [+].** Goldfishing measures speed and consistency only. Real games show whether interaction and resilience are right.

| Symptom | Look at first |
|---|---|
| Stuck on mana | Lands, then cheap ramp |
| Has mana, can't cast | Color sources, tapped lands |
| Empty hand by turn 6 | Cheap repeatable draw |
| Full hand, no impact | Curve, enabler/payoff ratio |
| Folds when the commander dies | Commander-off test, protection |
| Folds to a board wipe | Recursion, draw, overcommitting |
| Big board, no win | Finishers, evasion |
| Loses to one specific permanent | Interaction coverage |

## 5. What the video leaves out

**Missing topics**, most important first:

1. Mana curve, including how it should change the land and ramp counts
2. Adjusting the numbers by archetype and commander cost
3. Protection, recursion and recovery from a wipe
4. Removal coverage, speed and cost
5. Cards that fill several roles, and how to count them
6. Enablers versus payoffs
7. Color sources beyond "play dual lands"
8. Brackets and table expectations
9. Mulligans, tutors, combos and graveyard hate
10. What to cut, and how to improve the deck after the first draft

**Advice to qualify:**

- **"Pick a commander you think is cool"** is good motivation, but its cost and how much the deck needs it should change the template.
- **Three wipes everywhere** works against the video's own example, a deck built on casting creatures.
- **Three finishers** are seen too rarely to be the only way to win.
- **Four draw spells at MV 5+** is heavy once expensive plan cards and finishers are added.
- **Up to 10 utility lands** is safe only if they enter untapped and make your colors.

## 6. How Spellbook applies this

Updated 2026-12-20. The code is in `public/js/07-analysis.js`: `deckPlan`, `planChecks`, `isWinconText`.

| Heuristic | Spellbook |
|---|---|
| Lands, ramp, draw | Graded: 36–38, 8–12 and 10+ by default, so the video's 38 / 11 / 12 all pass |
| Wipes | Graded at 3–5 by default, lower for some archetypes |
| Archetype, color sources, protection, graveyard hate | Graded |
| Plan density | Graded at 24+. The plan is read from the commander's text and the deck's tags; at most two themes count. Skipped when fewer than 12 cards match |
| Payoffs, commander-off test | Graded together: 6+ payoffs, not counting the commander |
| Win conditions | Graded at 3+, or 1+ for Voltron, Infect and combo decks, once most of the deck has AI card profiles. Before that they are only listed, because rules text misses many finishers |
| Curve | Average MV, plus 16+ cheap plays (MV 0–2) and at most 9 expensive cards (MV 6+, scaled by archetype) |
| Overlapping roles | Instant-speed answers still show under both removal and interaction, but the interaction check has half weight. Counterspells count as interaction only. Other cards with several roles still get full credit in each |
| Opening odds | Include the turn-1 draw, as in multiplayer. The one-on-one goldfish mode still skips it |
| Cheap versus expensive draw, removal coverage | Not graded |
