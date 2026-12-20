// The optional AI deck review (POST /api/deck-review): the prompt and its schema, the text that describes the
// deck, the request for each provider, and the clean-up of what comes back. No network here; server.js makes the call.
const oneLine = (v, max) => String(v || "").replace(/\s+/g, " ").trim().slice(0, max);
const BRACKET_LABELS = { 1: "Exhibition", 2: "Battlecruiser", 3: "Clash", 4: "High-Power", 5: "Unlimited" };

export const DECK_IDENTITY_TAGS = [
  "+1/+1 Counters", "-1/-1 Counters", "Affinity", "Aggro", "Aikido", "Aristocrats", "Artifacts", "Attractions", "Auras", "Battlecruiser", "Birthing Pod / Pod", "Blink / Flicker", "Blue Moon", "Budget", "Burn", "Cascade", "Casual", "cEDH", "Chaos", "Clones", "Coin Flips", "Combo", "Control", "Cycling", "Death & Taxes", "Defender", "Delver", "Devotion", "Discard", "Discover", "Donation", "Dredge", "Dungeons", "Eggs", "Enchantments", "Energy", "Equipment", "Extra Combats", "Extra Turns", "Farm", "Flying", "Formula X-1", "Goad", "Goodstuff", "Group Hug", "Group Slug", "Hatebears", "Help Wanted", "Historic", "Infect", "Jank", "Kindred", "Land Destruction", "Lands Matter", "Legends Matter", "Life Bargain", "Life Gain", "Maverick", "Midrange", "Mill", "Miracles", "Modified", "Modular", "Monarch", "Morph", "Mutate", "Pillowfort", "Poison", "Primer", "Prison", "Ramp", "Reanimator", "Rock", "Rule Zero", "Snow", "Spellslinger", "Stax", "Stoneblade", "Storm", "Super Friends", "Tempo", "Thieves", "Tokens", "Toolbox", "Tron", "Turbo", "Unmaintained", "Vehicles", "Voltron", "Vorthos", "Webcam Friendly", "Wheels", "X Spells", "Zoo",
  "Combat Damage", "ETB", "Graveyard", "Landfall", "Power Matters", "Sacrifice", "Saprolings", "Treasure", "Typal: Fungi", "Typal: Saproling",
];
const DECK_IDENTITY_LOOKUP = new Map(DECK_IDENTITY_TAGS.map((tag) => [tag.toLowerCase(), tag]));

const REVIEW_ROLES = ["ramp", "draw", "removal", "wipes", "tutors", "interaction", "graveyardHate", "protection"];

// The app grades role counts itself (from per-card profiles, with archetype-adjusted
// targets), so the review is only asked for what it uniquely adds: the deck's identity, a
// verdict, short role notes, and concrete adds/cuts. Kept stable so it can be prompt-cached.
export const DECK_REVIEW_PROMPT = `You review Magic: The Gathering Commander (EDH) decks for a deck-building app. The app already counts each role (ramp, draw, removal, board wipes, tutors, interaction, graveyard hate, protection) from per-card data and grades them against targets tuned to the deck's archetype — so you don't count or grade. Your job is the judgment a count can't make: what this deck is trying to do, how well its cards serve that plan, and the few changes that would matter most.

Take the app's numbers as given. You get its count and target for each check, and the list of what it is telling the owner to fix. Never dispute a count or a target, and never advise against that list: no adds for a role marked too many, and no cuts from a role marked too few unless the add does the same job. Where the deck is too few in something, prefer swaps that fix it. Swaps are one for one, so they don't change the deck's size; the app handles that separately.

You'll get the commander (with its rules text), or two commanders that lead the deck together and both start in the command zone, the deck's color identity, its estimated bracket (December 2026 rules: 1 Exhibition and 2 Battlecruiser allow no Game Changers; 3 Clash up to 3, none of them fast mana; 4 High-Power up to 6, at most 3 fast mana; 5 Unlimited has no limits and includes cEDH. Brackets 1–3 also exclude two-card combos and more than one extra-turn card; mass land denial is bracket 5 only), the owner's own game plan when they wrote one, heuristic win-condition signals, some cards the owner already has, and the card list: name, type, mana value, and either a short summary of what the card does ("≈ …") or its rules text. Treat the owner's game plan as the intended strategy. Judge cards by what they do, not by keywords. When more than 100 cards are listed, it's a pool being trimmed to 100: describe the direction the pool points and name the clearest cuts.

Be concise everywhere — the owner reads this on a phone. Fill the response schema:
- identityTags: 2–8 labels from the allowed list that describe the deck's actual engine, plan, or payoff. Do not use Aristocrats merely because a deck sacrifices or recurs creatures; reserve it for recurring creature-death payoffs (drain, damage, death-value engines). Skip status labels (Budget, Primer, Help Wanted, Rule Zero, Unmaintained, Webcam Friendly) unless the input clearly shows them.
- verdict: one sentence under 140 characters on where the deck stands and its most meaningful improvement. Missing board wipes are rarely the headline — tokens, aristocrats and graveyard decks often run few on purpose — unless the app lists them as something to fix.
- planRead: 2–3 sentences on how this deck actually wins and what its engine is, naming the key cards.
- strengths / weaknesses: up to 3 each, one line apiece (under 90 characters), naming the cards involved.
- keyCards: 5–8 exact card names from the list that make the deck work.
- roleNotes: for each role where this deck's cards are notably strong, thin, or unusual for its plan, a note under 55 characters naming 1–3 example cards, with your confidence (0–1) that the note is right. Skip roles with nothing worth saying.
- swaps: 3–6 pairs. cut is an exact card name from the list (the weakest or most redundant for this plan), never a commander, a card marked (pinned) or a basic land; add is a real, exactly spelled card legal in the stated color identity, suited to the plan, not raising the bracket, not already in the list. When a card the owner already has does the job about as well, pick it. Use each card in one swap only. reason: one line under 110 characters on why the swap helps.
- mulligan: 1–2 sentences on what a keepable opening hand needs for this deck.`;

export function deckReviewSchema() {
  return {
    type: "object",
    properties: {
      identityTags: { type: "array", items: { type: "string", enum: DECK_IDENTITY_TAGS } },
      verdict: { type: "string" },
      roleNotes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            role: { type: "string", enum: REVIEW_ROLES },
            note: { type: "string" },
            confidence: { type: "number" },
          },
          required: ["role", "note", "confidence"],
          additionalProperties: false,
        },
      },
      planRead: { type: "string" },
      strengths: { type: "array", items: { type: "string" } },
      weaknesses: { type: "array", items: { type: "string" } },
      keyCards: { type: "array", items: { type: "string" } },
      swaps: {
        type: "array",
        items: {
          type: "object",
          properties: { cut: { type: "string" }, add: { type: "string" }, reason: { type: "string" } },
          required: ["cut", "add", "reason"],
          additionalProperties: false,
        },
      },
      mulligan: { type: "string" },
    },
    required: ["identityTags", "verdict", "planRead", "strengths", "weaknesses", "keyCards", "roleNotes", "swaps", "mulligan"],
    additionalProperties: false,
  };
}

// Maps the schema's roleNotes array back to the { role: note } / { role: confidence }
// objects the client reads. An object is accepted too: OpenAI's JSON mode doesn't enforce the schema.
export function normalizeDeckReview(parsed = {}) {
  const roleNotes = {};
  const confidence = {};
  const clean = (v) => String(v).replace(/\s+/g, " ").trim().slice(0, 90);
  if (Array.isArray(parsed.roleNotes)) {
    for (const r of parsed.roleNotes) {
      if (!r || !REVIEW_ROLES.includes(r.role)) continue;
      roleNotes[r.role] = clean(r.note || "");
      if (typeof r.confidence === "number") confidence[r.role] = Math.max(0, Math.min(1, r.confidence));
    }
  } else if (parsed.roleNotes && typeof parsed.roleNotes === "object") {
    for (const [k, v] of Object.entries(parsed.roleNotes)) if (REVIEW_ROLES.includes(k)) roleNotes[k] = clean(v);
    if (parsed.confidence && typeof parsed.confidence === "object") Object.assign(confidence, parsed.confidence);
  }
  const swaps = Array.isArray(parsed.swaps)
    ? parsed.swaps.slice(0, 6)
      .map((s) => ({ cut: oneLine(s?.cut, 80).replace(/^-\s*/, ""), add: oneLine(s?.add, 80), reason: oneLine(s?.reason, 160) }))
      .filter((s) => s.cut && s.add)
    : [];
  return {
    roleNotes,
    confidence,
    identityTags: Array.isArray(parsed.identityTags)
      ? [...new Set(parsed.identityTags.map((tag) => DECK_IDENTITY_LOOKUP.get(String(tag).trim().toLowerCase())).filter(Boolean))].slice(0, 8)
      : [],
    verdict: typeof parsed.verdict === "string" ? parsed.verdict.slice(0, 200) : "",
    planRead: typeof parsed.planRead === "string" ? oneLine(parsed.planRead, 600) : "",
    strengths: lines(parsed.strengths, 3, 140),
    weaknesses: lines(parsed.weaknesses, 3, 140),
    keyCards: lines(parsed.keyCards, 8, 80),
    swaps,
    mulligan: typeof parsed.mulligan === "string" ? oneLine(parsed.mulligan, 300) : "",
  };
}
function lines(v, max, len) {
  return Array.isArray(v) ? v.slice(0, max).map((s) => oneLine(s, len)).filter(Boolean) : [];
}

// What the model is told about the deck. Everything comes from the browser, so each field is capped and checked.
export function buildReviewContext(b = {}) {
  const strings = (v, max, len) => lines(Array.isArray(v) ? v.filter((x) => typeof x === "string") : [], max, len);
  const objects = (v, max) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object").slice(0, max) : []);
  const cards = objects(b.cards, 250);
  const two = objects(b.commanders, 2).filter((c) => c.name);
  const lead = (name, text) => `${oneLine(name, 120) || "Unknown"}${oneLine(text, 600) ? ` — ${oneLine(text, 600)}` : ""}`;
  const colors = Array.isArray(b.colorIdentity) ? b.colorIdentity.map(String).filter((c) => /^[WUBRG]$/.test(c)) : [];
  const bracket = Number.isInteger(b.bracket) && BRACKET_LABELS[b.bracket] ? `${b.bracket} (${BRACKET_LABELS[b.bracket]}), the lowest its Game Changers, extra turns and land denial allow` : "unknown";
  const verdicts = { low: ", too few", high: ", too many" };
  const targets = objects(b.targets, 30).filter((t) => t.label && t.range)
    .map((t) => `${oneLine(t.label, 40)} ${oneLine(t.value, 10) || 0} (target ${oneLine(t.range, 20)}${verdicts[t.status] || ""})`);
  const owned = objects(b.owned, 12).map((g) => ({ job: oneLine(g.job, 50), names: strings(g.names, 12, 80) })).filter((g) => g.job && g.names.length);
  let room = 60; // the owned list is a hint, not a second card list
  const ownedText = owned.map((g) => { const names = g.names.slice(0, room); room -= names.length; return names.length ? `${g.job}: ${names.join(", ")}` : ""; }).filter(Boolean);
  return [
    ...(two.length === 2 ? two.map((c, i) => `Commander ${i + 1} of 2: ${lead(c.name, c.text)}`) : [`Commander: ${lead(b.commander, b.commanderText)}`]),
    `Color identity: ${colors.length ? colors.join("") : "colorless"}`,
    `Bracket: ${bracket}`,
    `Owner's game plan: ${oneLine(b.gamePlan, 1500) || "none written"}`,
    ...(Number.isInteger(b.deckSize) ? [`Deck size: ${b.deckSize} of 100`] : []),
    `Cards listed: ${cards.length}${cards.length > 100 ? " (an oversized pool being trimmed to 100)" : ""}`,
    `The app's counts and targets: ${targets.join("; ") || "not available"}`,
    `What the app tells the owner to fix: ${strings(b.gaps, 20, 80).join("; ") || "nothing, every target is met"}`,
    `Heuristic win-condition signals: ${strings(b.winConditions, 12, 120).join(", ") || "none detected; infer the likely plan from the deck"}`,
    ownedText.length ? `Cards the owner already owns that aren't in the deck (a short selection):\n${ownedText.join("\n")}` : "Cards the owner already owns: unknown",
    "",
    ...cards.map((c) => `- ${oneLine(c.name, 120)} [${oneLine(c.type_line, 120)}] (MV ${Number(c.cmc) || 0})${c.pinned ? " (pinned)" : ""} :: ${c.summary ? `≈ ${oneLine(c.summary, 220)}` : oneLine(c.oracle_text, 240)}`),
  ].join("\n");
}

// The arguments for the shared AI client. Both providers get the same prompt, tags and fields: Anthropic as a
// cached system block plus an enforced schema; OpenAI, called in JSON mode, has the schema written out.
export function reviewRequest({ provider, context }) {
  const prompt = `${DECK_REVIEW_PROMPT}\n\nAllowed identityTags: ${DECK_IDENTITY_TAGS.join(" | ")}`;
  const openai = provider === "openai";
  return {
    system: openai ? `${prompt}\n\nReturn only one valid JSON object with every field of this JSON schema:\n${JSON.stringify(deckReviewSchema())}` : "Commander deck review.",
    cachedContext: openai ? "" : prompt,
    user: `Review this Commander deck.\n\n${context}`,
    maxTokens: 12000,
    effort: "low", // it gets profiles, counts and the game plan — little left to work out
    schema: openai ? undefined : deckReviewSchema(),
  };
}

// Front face only, without accents, punctuation or case, which models don't always copy exactly.
const nameKey = (name) => String(name || "").split(" // ")[0].normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toLowerCase();

// Drops what the model got wrong about the deck itself: a cut that isn't in it, or is a commander, pinned or a
// basic land (cutting one takes every copy); an add that's already in it; a card used twice; a key card that
// isn't there. Names come back in the deck's spelling. Whether an add exists, is legal and fits the colours
// needs Scryfall, so the browser checks that when it loads the card (swapStatus in 07-analysis.js).
export function checkReviewNames(review, body = {}) {
  const deck = new Map((Array.isArray(body.cards) ? body.cards : []).filter((c) => c?.name).map((c) => [nameKey(c.name), c]));
  const commanders = new Set([body.commander, ...(Array.isArray(body.commanders) ? body.commanders : []).map((c) => c?.name)].filter(Boolean).map(nameKey));
  const used = new Set();
  const swaps = (review.swaps || []).flatMap((s) => {
    const cut = deck.get(nameKey(s.cut)), addKey = nameKey(s.add);
    if (!cut || cut.pinned || commanders.has(nameKey(cut.name)) || /^Basic\b.*\bLand\b/.test(cut.type_line || "")) return [];
    if (!addKey || deck.has(addKey) || used.has(addKey) || used.has(nameKey(cut.name))) return [];
    used.add(addKey).add(nameKey(cut.name));
    return [{ ...s, cut: cut.name }];
  });
  const keyCards = [...new Set((review.keyCards || []).map((n) => deck.get(nameKey(n))?.name).filter(Boolean))];
  return { ...review, swaps, keyCards };
}
