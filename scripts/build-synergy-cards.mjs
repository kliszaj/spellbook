// node scripts/build-synergy-cards.mjs
// Looks up every hand-tagged card on Scryfall and writes lib/synergy-cards.json, the tags and card facts the app ships.
import { readFileSync, writeFileSync } from "node:fs";
import { postCardCollection } from "../lib/scryfall.js";
import { TAGS, cardFacts } from "../lib/synergy.js";

const tags = JSON.parse(readFileSync("prototypes/card-links/decks/tags.json", "utf8")), names = Object.keys(tags);
const front = (n) => n.split(" // ")[0].toLowerCase(), found = new Map();
for (let i = 0; i < names.length; i += 75) {
  if (i) await new Promise((r) => setTimeout(r, 120));
  const { data = [] } = await postCardCollection(names.slice(i, i + 75).map((name) => ({ name: name.split(" // ")[0] })));
  for (const card of data) found.set(front(card.name), card);
}
const missing = names.filter((n) => !found.has(front(n)));
if (missing.length) { console.error("Not on Scryfall:", missing.join("; ")); process.exit(1); }
const cards = names.map((n) => ({ ...cardFacts(found.get(front(n))), gives: tags[n].gives, wants: tags[n].wants }));
const byId = new Map();
for (const c of cards) { if (!c.id || byId.has(c.id)) console.log("same card twice, kept once:", c.name); else byId.set(c.id, c); }
const unknown = new Set(cards.flatMap((c) => [...c.gives, ...c.wants]).map((t) => t.replace("!", "")).filter((t) => !/^[A-Z]/.test(t) && !TAGS[t]));
if (unknown.size) { console.error("Unknown tags:", [...unknown].join(" ")); process.exit(1); }
writeFileSync("lib/synergy-cards.json", `[\n${[...byId.values()].map((c) => JSON.stringify(c)).join(",\n")}\n]\n`);
console.log(byId.size, "cards written");
