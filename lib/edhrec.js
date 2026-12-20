// EDHREC (unofficial JSON API) client: commander page fetch + parse, with an
// in-memory + on-disk cache so repeat lookups for the same commander don't hit
// the network every render.
import { join } from "path";
import { readJson, writeJsonAtomic } from "./json-file.js";

export class EdhrecError extends Error {}
class EdhrecMissingPage extends EdhrecError {}

const EDHREC_TTL_MS = 1000 * 60 * 60 * 24; // 24h

// Front face of a " // " name, lowercased, apostrophes dropped, then every run of
// non-alphanumeric characters collapsed to a single dash and trimmed.
// "Atraxa, Praetors' Voice" -> "atraxa-praetors-voice"; "K'rrik, Son of Yawgmoth" -> "krrik-son-of-yawgmoth".
// Two commanders are named "A + B", which gives EDHREC's slug for the pair: "a-b".
export function commanderSlug(name) {
  return String(name || "")
    .split(" // ")[0]
    .trim()
    .toLowerCase()
    .replace(/'/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Parses a raw `json.edhrec.com/pages/commanders/<slug>[/<page>].json` response into
// { numDecks, cards: [{ name, category, synergy, inclusion, numDecks }], themes }.
// themes: the commander's EDHREC theme links [{ slug, name, count }] (empty on sub-pages).
// A card can appear on more than one list (e.g. "High Synergy Cards" and
// "Creatures") — only the first list it appears in is kept as its category.
export function parseCommanderPage(json) {
  const dict = json?.container?.json_dict || {};
  const numDecks = dict.card?.num_decks || 0;
  const cardlists = Array.isArray(dict.cardlists) ? dict.cardlists : [];
  const seen = new Set();
  const cards = [];
  for (const list of cardlists) {
    const category = list?.header || "";
    const cardviews = Array.isArray(list?.cardviews) ? list.cardviews : [];
    for (const cv of cardviews) {
      const name = cv?.name;
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const potential = cv.potential_decks || 0;
      cards.push({
        name,
        category,
        synergy: typeof cv.synergy === "number" ? cv.synergy : 0,
        inclusion: potential ? (cv.num_decks || 0) / potential : 0,
        numDecks: cv.num_decks || 0,
      });
    }
  }
  const themes = (Array.isArray(json?.panels?.taglinks) ? json.panels.taglinks : [])
    .filter((t) => t && typeof t.slug === "string" && /^[a-z0-9-]+$/.test(t.slug))
    .map((t) => ({ slug: t.slug, name: String(t.value || t.slug), count: Number(t.count) || 0 }));
  return { numDecks, cards, themes };
}

// For two commanders nobody has built together: what each one's own decks play. A card on both lists keeps the
// higher play rate; `from` names the commander it comes from. No themes, since their pages belong to one commander.
export function combinePages(pages) {
  const best = new Map();
  for (const { name, data } of pages) {
    for (const c of data.cards || []) {
      if (!best.has(c.name) || best.get(c.name).inclusion < c.inclusion) best.set(c.name, { ...c, from: name });
    }
  }
  return { numDecks: 0, cards: [...best.values()], themes: [] };
}

// A theme or budget sub-page slug ("spellslinger", "budget").
export const isEdhrecPageSlug = (p) => typeof p === "string" && /^[a-z0-9-]{1,60}$/.test(p);

const EDHREC_DISK_MAX = 300; // commander and theme pages kept on disk

export function createEdhrecClient({ dataDir, fetchImpl = fetch, now = () => Date.now(), ttlMs = EDHREC_TTL_MS } = {}) {
  const cachePath = join(dataDir, "edhrec-cache.json");
  const memory = new Map(); // slug -> { ts, data }

  // The disk cache is a nice-to-have: one that can't be read (unparseable, or its folder is missing or a file)
  // is treated as empty, so EDHREC is fetched instead of the lookup failing.
  async function readDisk() {
    try {
      const disk = await readJson(cachePath, {});
      return disk && typeof disk === "object" && !Array.isArray(disk) ? disk : {};
    } catch {
      return {};
    }
  }

  async function readDiskEntry(slug) {
    return (await readDisk())[slug];
  }

  // Writes go one at a time (two lookups for the same commander often land together), and only the newest
  // EDHREC_DISK_MAX pages are kept so the file doesn't grow forever.
  let writeChain = Promise.resolve();
  function writeDiskEntry(slug, entry) {
    const run = writeChain.then(async () => {
      const disk = await readDisk();
      disk[slug] = entry;
      const keys = Object.keys(disk);
      if (keys.length > EDHREC_DISK_MAX) {
        keys.sort((a, b) => (disk[a]?.ts || 0) - (disk[b]?.ts || 0)).slice(0, keys.length - EDHREC_DISK_MAX).forEach((k) => delete disk[k]);
      }
      await writeJsonAtomic(cachePath, disk);
    });
    writeChain = run.catch(() => {});
    return run;
  }

  async function fetchCommander(key, redirected = false) {
    let res;
    try {
      res = await fetchImpl(`https://json.edhrec.com/pages/commanders/${key}.json`, {
        headers: { "User-Agent": "Spellbook/0.1", Accept: "application/json" },
      });
    } catch {
      throw new EdhrecError("Couldn't reach EDHREC.");
    }
    // Its file store answers 403 for a page that doesn't exist.
    if (res.status === 404 || res.status === 403) throw new EdhrecMissingPage("EDHREC has no page for this commander.");
    if (!res.ok) throw new EdhrecError("Couldn't reach EDHREC.");
    let json;
    try {
      json = await res.json();
    } catch {
      throw new EdhrecError("Couldn't reach EDHREC.");
    }
    // A pair has one page, under the order EDHREC prefers; the other order answers { redirect: "/commanders/<slug>" }.
    const to = /^\/commanders\/([a-z0-9-]+(?:\/[a-z0-9-]+)?)$/.exec(typeof json?.redirect === "string" ? json.redirect : "")?.[1];
    if (to && to !== key && !redirected) return fetchCommander(to, true);
    return parseCommanderPage(json);
  }

  // The page of a commander or of a pair ("A + B"). A pair without one falls back to its two commanders' own pages.
  async function fetchPage(name, slug, page) {
    const names = String(name).split(" + ").map((n) => n.trim()).filter(Boolean);
    try {
      return await fetchCommander(slug);
    } catch (err) {
      if (!(err instanceof EdhrecMissingPage) || names.length !== 2 || page) throw err;
      const pages = await Promise.all(names.map((n) => getCommander(n).then((data) => ({ name: n, data }), () => null)));
      if (!pages.some(Boolean)) throw err;
      return combinePages(pages.filter(Boolean));
    }
  }

  // page: optional theme/budget sub-page ("spellslinger", "budget"); cached separately.
  async function getCommander(name, { page = null } = {}) {
    if (page != null && !isEdhrecPageSlug(page)) throw new EdhrecError("Unknown EDHREC page.");
    const slug = page ? `${commanderSlug(name)}/${page}` : commanderSlug(name);
    // Entries cached before themes were parsed lack them; refetch those main pages.
    const fresh = (e) => e && now() - e.ts < ttlMs && (page || Array.isArray(e.data?.themes));
    const fromMemory = memory.get(slug);
    if (fresh(fromMemory)) return fromMemory.data;

    const fromDisk = await readDiskEntry(slug);
    if (fresh(fromDisk)) {
      memory.set(slug, fromDisk);
      return fromDisk.data;
    }

    // Expired but still around — a refetch failure below falls back to this instead of
    // throwing, since a stale answer beats none.
    const stale = fromMemory || fromDisk;
    try {
      const data = await fetchPage(name, slug, page);
      const entry = { ts: now(), data };
      memory.set(slug, entry);
      // Best-effort: an unwritable disk cache (full disk, permissions) must not fail a
      // fetch that otherwise succeeded — the in-memory cache still serves it this run.
      try { await writeDiskEntry(slug, entry); } catch { /* disk cache is a nice-to-have */ }
      return data;
    } catch (err) {
      if (stale) { memory.set(slug, stale); return stale.data; }
      throw err;
    }
  }

  return { getCommander };
}
