# Spellbook

A natural-language card search **and deck workshop** for Magic: The Gathering
Commander/EDH. Describe a card in plain English and Spellbook turns it into a
[Scryfall](https://scryfall.com) query — then save the results into decks and get an
honest, deckbuilding-focused analysis of what each deck is missing.

Single-page app: Node/Express backend (`server.js`), UI in `public/` (`index.html`,
`styles.css`, and the client script split across `public/js/`, which the server joins
into `/app.js`), no build step.

## Features

### Layout
- **Full-width tabs** — no permanent side panels. Recent searches drop down from the search
  field, and the All cards button on Collection opens the binder list.
- **Deck rail** — a slim strip of deck pictures (the commander's art, half each for two, or a gray planeswalker
  symbol if there's no commander) with **+** at the top for a new deck. The list button at the
  end opens all decks by name, to rename or delete. Hovering a deck shows a
  card with its art, name and size. On phones the strip runs along the top and the selected
  deck widens to show its name.
- **Card details** slide over from the right. **←/→** step through the cards, **Esc** closes,
  and the pin keeps them open beside the cards.

### Search
- **Natural-language search** — type "creatures that give all my creatures trample"
  instead of memorizing Scryfall syntax. Translated by an LLM (Anthropic or OpenAI).
- **Direct card-name fast path** — a bare card name resolves straight through Scryfall
  (exact, then fuzzy) with no LLM call, falling back to AI only if nothing matches.
- **Commander color identity** — pick your commander's colors (WUBRG) and results are
  constrained to legal cards. The server enforces `f:commander` / `id<=` / `game:paper`
  even if the model omits them. (Identity selection is session-only.)
- **Prices** — Cardmarket (EUR) shown on results and card details.

### Decks
- **Decks** — organize saved cards into decks; a card can live in several. Cross-device
  sync keeps them in step (see Persistence).
- **Commander** — press the crown on a card that can lead a deck, or pick one when you start it.
- **Two commanders** — decks can have any legal pair: Partner, Partner with, Friends forever and
  the other named kinds, a commander that chooses a Background plus that Background, or a Doctor
  and a companion. When the first commander allows a second, the deck's header and the New deck
  dialog offer it and list only cards that fit. The crown also adds a fitting card already in the
  deck. **Change** in the header swaps or removes either one. Colours, the 100-card count, odds,
  suggestions, combos, Goldfish and the AI review all use both.
- **Basic-land quantities** — a basic land carries a per-deck count (e.g. `Forest ×14`)
  via an editable badge, instead of storing duplicates. Counts feed deck size, land
  count, price, and export.
- **Import / export** — paste a decklist (quantities, set codes, comments, DFCs all
  handled) to build a deck; export the visible cards as a Cardmarket/Moxfield list, or the whole
  deck with its commanders marked. A list that marks its commanders, under a `Commander` heading
  or with `*CMDR*`, sets them when the deck has none.
- **EDHREC** — jump to a card's EDHREC page.
- **Download** — save a card's print-resolution image (Scryfall PNG, 745×1040 —
  roughly 300 DPI at real card size) for printing proxies. Double-faced cards
  download whichever face the detail panel is showing.

### Deck analysis
Under the deck's name, a row of small buttons shows only what's off target, such as
**Too many cards −6** or **Board wipes +3**. It's instant and uses no AI.
- **Open a button** to see the cards that fix it, with the right number already ticked.
  Untick any you don't want, then press the one button to cut or add them, with Undo. Hover a
  picture to see the whole card; right-click or long-press it for more. Cuts go to Candidates.
- **Where suggestions come from** — cuts are the cards that help least (EDHREC play rate,
  roles filled, mana value), protecting roles you're short on and cards you've pinned. Adds are
  your commander's EDHREC cards that Scryfall also tags for that job, cards you own first,
  then the most-played cards in your colours. They won't raise your bracket with Game Changers.
- **Details** opens everything else, in four tabs:
  - **What to fix** — everything off target, worst first. Open one to see cards that fix it and add
    or cut them one at a time or together. Press one again to undo it. **Show every check** lists
    each target against its range; press a role there to list the cards behind its count. Targets
    come from [the deck heuristics](docs/commander-deck-heuristics.md), adjusted to the deck's
    identity once you've run the AI review.
  - **Mana and draws** — the mana to expect on turns 1–5 from simulated games, which cards it pays
    for, the odds of your colours and commander, and the one land change most worth making. Draw a
    sample hand, goldfish the deck, or open the curve, colour sources and land swaps.
  - **Synergy** — the themes the deck is built on, with the cards that supply each one next to the
    cards that use it. Press a card to light up what it works with, then a lit card to see why.
    Below are the game plan, win conditions, combos and the lowest official Commander bracket the
    deck fits (December 2026 rules, from the Game Changers list, fast mana, extra turns and mass
    land denial; two-card combos aren't checked). Cards the app doesn't know yet are read by the AI
    once, up to 50 on their own; more than that waits for your click and shows the price. Without an
    AI key it uses the 2,770 cards built in.
  - **AI review** — optional. A verdict, swaps with reasons and the deck's identity. It works from
    the same targets as the buttons and favours cards you own. Swaps are shown as pictures; press
    **Swap** to move the cut to Candidates and add the new card, with Undo. Suggestions that
    aren't real, legal, in your colours or would cut your commander or a pinned card are left
    out. Saved per deck, so opening it again costs nothing.

Analysis starts at 60 cards. The deck's grade and bracket sit beside the mode buttons.

### Commander combos
- A **Combos** panel (in the card details) loads the top combos a card appears in from the
  [Commander Spellbook](https://commanderspellbook.com/) API — pieces, steps, and a
  link to the full combo.

### Collection & Swaps
- **Import your collection** — In ManaBox, open the Collection tab and use the
  top-right menu to export the whole collection as CSV (or export a single binder/list
  for new scans). In Spellbook's **Collection** tab, choose **Upload CSV** and pick the
  file. The preview offers two modes:
  - **Full collection** — Spellbook matches the file exactly (adds, updates, removes).
    Use this for whole-collection exports.
  - **New cards** — adds the file's cards on top and never removes anything. Use this
    for a freshly scanned binder. Rows already imported are skipped, so uploading the
    same file twice doesn't double-count.
  Card details are looked up on Scryfall (only new cards on later syncs); if Scryfall
  rate-limits, Spellbook waits and retries.
- **View Swaps** — Select any card and press **View Swaps** in the card details to see
  cards you own that could replace it, each with a match % and a one-line reason.
  Matches are budget stand-ins: a weaker card that does the same job still counts, and
  the % says how close it is. Inside a deck, matches respect the commander's colors and
  the deck's **Game plan** — paste the deck's primer (or describe how it wins) via the
  **Game plan** button on the deck (up to 20,000 characters).
- **Decks tab extras** — Cards you own show an **Owned** chip, the deck shows "Own X of
  Y", and a color filter (including Colorless) narrows the grid. Like the type chips,
  Export copies the visible cards; deck analysis always uses the whole deck.
- **AI cost** — Swaps use the AI provider and model from Settings (default
  `claude-sonnet-5-5`). Every card in the collection is profiled once (what it does, its
  mechanics, what it works with); Spellbook asks before profiling more than 50 cards
  and shows an estimate. Measured on Sonnet 5 (2026-09-27 pilot): about **$0.0012 per
  card**, so **≈ $2.40 for ~1,900 unique cards**, once. New pack scans (≤ 50 cards)
  are profiled automatically for a few cents. Each View Swaps ranking costs
  **≈ $0.015–0.03** and is cached per deck version and game plan. The Collection tab
  shows this month's AI spend. Without an API key, swaps fall back to text-based
  matching.
- **Local model** — Matching uses a small local embedding model
  (`Xenova/all-MiniLM-L6-v2`, ~23 MB) that downloads into the data folder (`models/`)
  on first use.

## AI providers

Both providers are supported; pick a preferred one in Settings.

| Provider  | Default model        | Key            |
|-----------|----------------------|----------------|
| Anthropic | `claude-sonnet-5-5`  | `ANTHROPIC_API_KEY` |
| OpenAI    | `gpt-6.1-sol`        | `OPENAI_API_KEY`    |

Environment variables override stored settings: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`,
`ANTHROPIC_MODEL`, `OPENAI_MODEL`. Keys stored via Settings are kept server-side in
`state.json` and are never returned by public state endpoints.

## Setup

```bash
npm install
npm start
```

Open `http://localhost:3000`, click **Settings**, choose a provider, and paste an API
key (or set the env var above). Run on another port with `PORT=3107 npm start`.

For development with auto-reload:

```bash
npm run dev
```

## Playtesting in Playmat

Spellbook can hand a deck to Playmat (a web client for XMage) so you can playtest it
straight away.

1. **Run Playmat** somewhere your browser can reach, for example on the same Unraid
   server (`https://10.0.0.240:8443`). Its version needs the deck import screen at
   `/import`, the same one its "Send to Playmat" bookmarklet uses.
2. **Tell Spellbook where it is.** Open Settings (the gear, top right) and paste
   Playmat's address into **Playmat**, then Save. Only the origin is kept (scheme, host
   and port), so `https://10.0.0.240:8443/anything` is stored as
   `https://10.0.0.240:8443`. Without a scheme, `https://` is assumed. Leave the field
   blank to turn the integration off.
3. **Playtest.** Open a deck and press **▶ Playtest** in the deck header. Playmat opens
   in a new tab with the deck in its import sheet; confirm it there. To play without
   Playmat, open **Details → Mana and draws → Goldfish this deck**, or press Ctrl K and type “goldfish”.

What gets sent:

- The commander (or both) and the main deck as a plain list with quantities (`1 Sol Ring`,
  `14 Forest`), under `Commander` and `Deck` headings.
  Candidates (cards set aside outside the 100) are left out.
- The list travels in the URL fragment (`/import#deck=…`, base64url JSON with the deck
  name and a link back to Spellbook). Browsers never send the fragment to a server, so
  the list goes from one tab to the other without passing through either backend.
- Decks over about 200 KB of list text are refused (Playmat's own limit); a normal
  100-card deck is a few KB.

If nothing opens, check that your browser allows pop-ups from Spellbook, and that the
Playmat address uses the same scheme (`http`/`https`) Playmat actually serves.

## Persistence & sync

Shared state lives in `DATA_DIR/state.json` (default `./data`): saved cards, decks,
membership, basic-land quantities, search history, cached translations, and
API/provider settings. The server is authoritative — clients send precise ops and
re-sync on focus/visibility/online plus a light poll — so multiple browsers/devices
stay consistent.

## Docker / Unraid

```bash
docker build -t kliszaj/spellbook:latest .
```

The image is based on `node:22-slim` (glibc, required by the local model runtime) and
is about **407 MB**; unused GPU and non-Linux model-runtime files are removed at build
time.

Mount a volume for the data dir so state survives restarts:

```yaml
volumes:
  - /mnt/user/appdata/spellbook/data:/app/data
```

The embedding model is cached under the data volume in `models/`, so it downloads only
once.

The container listens on `3000` unless `PORT` is set. Deploying changes to a running
container requires an image rebuild (`docker compose up -d --build`).

## Tech stack

- **Frontend** — vanilla JS in numbered files under `public/js/` (served joined as `/app.js`), no build step
- **Backend** — Node.js + Express (proxies the LLM/Scryfall/Spellbook APIs, owns state)
- **Data** — [Scryfall](https://scryfall.com/docs/api) (cards, `is:gamechanger`),
  [Commander Spellbook](https://commanderspellbook.com/) (combos), EDHREC (links only),
  Anthropic / OpenAI (query translation + deck review)

## Cost

A natural-language search is roughly a fraction of a cent; prompt caching drops repeat
queries further. Deck analysis is free by default — only the optional **AI Review**
button spends tokens, and its result is cached per deck. Scryfall and Commander
Spellbook are free.

## Credits

The symbol for decks without a commander (`public/commander-placeholder.svg`) is adapted from
[MTG (PW)](https://commons.wikimedia.org/wiki/File:MTG_(PW).svg) by RekonDog, licensed
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Changes: editor metadata
removed, shown in gray.
