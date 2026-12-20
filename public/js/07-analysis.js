    // ── Deck analysis ─────────────────────────────────────────────────
    const dA = $("#deck-analysis");
    const ANALYSIS_MIN_CARDS = 60; // below this, a deck is too incomplete to judge against 100-card targets
    const LAND_TARGET = [36, 38];
    const MV_TARGET = [3.0, 3.5];
    const BASE_ROLE_TARGETS = {
      ramp: [8, 12], draw: [10, null], removal: [6, 10], wipes: [3, 5],
      tutors: [2, 8], interaction: [8, null], graveyardHate: [1, null], protection: [3, null],
    };
    const AI_TARGETS = BASE_ROLE_TARGETS;
    const AI_LABEL = {
      ramp: "Ramp", draw: "Card draw", removal: "Removal", wipes: "Board wipes",
      tutors: "Tutors", interaction: "Responsive interaction", graveyardHate: "Graveyard hate", protection: "Protection",
    };
    const ROLE_WEIGHTS = {
      ramp: 1.25, draw: 1.35, removal: 1.2, wipes: 0.75,
      tutors: 0.55, interaction: 1.0, graveyardHate: 0.45, protection: 0.75,
    };
    const DECK_STYLE_PROFILES = {
      default: {
        label: "Default",
        note: "Generic Commander defaults",
        roleTargets: BASE_ROLE_TARGETS,
        landTarget: LAND_TARGET,
        mvTarget: MV_TARGET,
        roleWeights: ROLE_WEIGHTS,
      },
      graveyard: {
        label: "Graveyard",
        note: "Values engines and recursion over generic hate",
        roleTargets: { ...BASE_ROLE_TARGETS, draw: [9, null], wipes: [1, 3], tutors: [3, 8], protection: [4, null], graveyardHate: [0, null] },
        landTarget: [35, 38],
        mvTarget: [2.9, 3.6],
        roleWeights: { ...ROLE_WEIGHTS, wipes: 0.4, graveyardHate: 0.15, protection: 0.95, tutors: 0.75 },
      },
      spellslinger: {
        label: "Spellslinger",
        note: "Rewards cheap draw and instant-speed play",
        roleTargets: { ...BASE_ROLE_TARGETS, ramp: [7, 11], draw: [11, null], wipes: [2, 4], interaction: [10, null], protection: [2, null] },
        landTarget: [34, 37],
        mvTarget: [2.6, 3.25],
        roleWeights: { ...ROLE_WEIGHTS, draw: 1.5, interaction: 1.25, wipes: 0.55 },
      },
      aristocrats: {
        label: "Aristocrats",
        note: "Allows lower wipes if the deck wins through engines",
        roleTargets: { ...BASE_ROLE_TARGETS, draw: [10, null], removal: [7, 11], wipes: [1, 3], interaction: [6, null], protection: [2, null] },
        landTarget: [35, 38],
        mvTarget: [2.8, 3.45],
        roleWeights: { ...ROLE_WEIGHTS, draw: 1.45, removal: 1.25, wipes: 0.5 },
      },
      battlecruiser: {
        label: "Battlecruiser",
        note: "Needs more mana and protection for expensive threats",
        roleTargets: { ...BASE_ROLE_TARGETS, ramp: [10, 14], draw: [10, null], interaction: [6, null], protection: [4, null] },
        landTarget: [37, 40],
        mvTarget: [3.2, 4.15],
        roleWeights: { ...ROLE_WEIGHTS, ramp: 1.55, protection: 1.05, interaction: 0.75 },
      },
      aggro: {
        label: "Aggro",
        note: "Lower curve, fewer wipes, more early pressure",
        roleTargets: { ...BASE_ROLE_TARGETS, ramp: [7, 10], draw: [9, null], removal: [7, 11], wipes: [1, 3], interaction: [6, null] },
        landTarget: [34, 37],
        mvTarget: [2.4, 3.2],
        roleWeights: { ...ROLE_WEIGHTS, removal: 1.3, wipes: 0.35, draw: 1.2 },
      },
      casual: {
        label: "Precon/Casual",
        note: "Softer targets for relaxed or upgraded-precon decks",
        roleTargets: { ...BASE_ROLE_TARGETS, ramp: [7, 11], draw: [8, null], removal: [5, 9], wipes: [2, 4], tutors: [0, 5], interaction: [5, null], protection: [2, null] },
        landTarget: [35, 39],
        mvTarget: [2.9, 3.75],
        roleWeights: { ...ROLE_WEIGHTS, tutors: 0.2, graveyardHate: 0.25 },
      },
      cedh: {
        label: "High-power",
        note: "More interaction and tutors; fewer lands can be normal",
        roleTargets: { ...BASE_ROLE_TARGETS, ramp: [10, 16], draw: [11, null], removal: [7, 11], wipes: [1, 3], tutors: [5, 12], interaction: [12, null], protection: [3, null] },
        landTarget: [28, 34],
        mvTarget: [1.8, 2.9],
        roleWeights: { ...ROLE_WEIGHTS, tutors: 1.0, interaction: 1.45, ramp: 1.35, wipes: 0.25 },
      },
    };
    // Identity is supplied by the AI review. Only tags that materially change healthy
    // Commander targets are mapped to an internal lens; every other label remains descriptive.
    const IDENTITY_TAG_LENSES = {
      "Graveyard": "graveyard", "Reanimator": "graveyard", "Dredge": "graveyard", "Sacrifice": "aristocrats", "Aristocrats": "aristocrats", "Tokens": "aristocrats", "Saprolings": "aristocrats", "Typal: Fungi": "aristocrats", "Typal: Saproling": "aristocrats",
      "Spellslinger": "spellslinger", "Storm": "spellslinger", "Burn": "spellslinger", "Wheels": "spellslinger",
      "Aggro": "aggro", "Voltron": "aggro", "Combat Damage": "aggro", "Power Matters": "aggro", "Equipment": "aggro", "Auras": "aggro", "Extra Combats": "aggro", "Infect": "aggro",
      "Battlecruiser": "battlecruiser", "Lands Matter": "battlecruiser", "Landfall": "battlecruiser", "Ramp": "battlecruiser",
      "cEDH": "cedh", "Combo": "cedh", "Turbo": "cedh", "Farm": "cedh",
      "Casual": "casual", "Budget": "casual", "Jank": "casual",
    };
    const isLandCard = (c) => cardTypes(c).has("land");

    function computeDeckStats(cards, folderId) {
      const qty = (c) => cardQty(folderId, c.id); // 1 for everything but multi-count basics
      const nonland = cards.filter((c) => !isLandCard(c));
      const curve = [0, 0, 0, 0, 0, 0, 0, 0]; // buckets 0..6, index 7 = 7+
      nonland.forEach((c) => { curve[Math.min(7, Math.max(0, Math.round(c.cmc || 0)))] += qty(c); });
      const nonlandCount = nonland.reduce((s, c) => s + qty(c), 0);
      const avgMv = nonlandCount ? nonland.reduce((s, c) => s + (c.cmc || 0) * qty(c), 0) / nonlandCount : 0;
      const price = cards.reduce((s, c) => s + (priceNum(c) || 0) * qty(c), 0);
      const typeCounts = {};
      CARD_TYPES.forEach((t) => (typeCounts[t] = 0));
      cards.forEach((c) => cardTypes(c).forEach((t) => { if (typeCounts[t] !== undefined) typeCounts[t] += qty(c); }));
      const total = cards.reduce((s, c) => s + qty(c), 0);
      return { total, lands: total - nonlandCount, curve, avgMv, price, typeCounts };
    }

    const meterStatus = (v, lo, hi) => (v < lo ? "low" : (hi != null && v > hi ? "high" : "ok"));

    // Summary tile that also carries its target + status (folds the old check meters in).
    function statTile(num, cap, value, lo, hi) {
      const hasT = lo != null && value != null;
      const stt = hasT ? meterStatus(value, lo, hi) : "";
      const tgt = hasT ? (hi != null ? `${lo}–${hi}` : `${lo}+`) : "";
      return `<div class="da-tile ${stt}"><span class="da-num">${num}</span><span class="da-cap">${cap}</span>${hasT ? `<span class="da-tgt"><span class="dot ${stt}"></span>${tgt}</span>` : ""}</div>`;
    }

    // What the dashed line targets: the finished 100-card deck's spells, or — when the view
    // is filtered to a single card type — that type's typical count in a 100-card deck.
    // Other filters (colors, text) get the selection's share of the deck's spells.
    function curveTarget(viewCards, deckCards, spellsTarget, typeTargets) {
      const spells = (list) => list.filter((c) => !isLandCard(c));
      const view = spells(viewCards);
      if (!view.length) return { n: 0, label: "" };
      const mid = (r) => Math.round((r[0] + r[1]) / 2);
      const has = (c, t) => cardTypes(c).has(t);
      const onlyType = [
        ["creature", "creatures", (c) => has(c, "creature")],
        ["spells", "instants + sorceries", (c) => has(c, "instant") || has(c, "sorcery")],
        ["artifact", "artifacts", (c) => has(c, "artifact")],
        ["enchantment", "enchantments", (c) => has(c, "enchantment")],
        ["planeswalker", "planeswalkers", (c) => has(c, "planeswalker")],
      ].find(([, , test]) => view.every(test));
      if (view.length === spells(deckCards).length) return { n: spellsTarget, label: `Target for a 100-card deck (~${spellsTarget} spells)` };
      if (onlyType) {
        const n = mid(typeTargets[onlyType[0]]);
        return { n, label: `Target for ~${n} ${onlyType[1]} in a 100-card deck` };
      }
      const n = Math.max(1, Math.round((spellsTarget * view.length) / Math.max(1, spells(deckCards).length)));
      return { n, label: `Target for this share of a 100-card deck (~${n} spells)` };
    }

    // mvOnly: when the MV chips narrow the view, only those columns are live; the rest dim.
    function curveHtml(curve, target, mvOnly = null) {
      const n = curve.reduce((a, b) => a + b, 0);
      const ideal = typicalCurve(target.n);
      const max = Math.max(1, ...curve, ...ideal);
      const peak = Math.max(...curve);
      const labels = ["0", "1", "2", "3", "4", "5", "6", "7+"];
      // Heights are a share of the track minus the count label (≈18px) above each bar.
      const h = (v) => `calc((100% - 18px) * ${(v / max).toFixed(4)})`;
      const cols = curve.map((c, i) => {
        const live = !mvOnly || mvOnly.has(i);
        const tgt = Math.round(ideal[i]);
        const over = target.n ? c - tgt : 0;
        const tip = `MV ${labels[i]}: ${c} card${c === 1 ? "" : "s"}${target.n ? ` · target ≈ ${tgt}${over >= 2 ? ` · cut ~${over}` : over <= -2 ? ` · room for ~${-over}` : ""}` : ""}`;
        return `
        <div class="curve-col${live ? "" : " dim"}" title="${live ? tip : `MV ${labels[i]}: not in the selected mana values`}">
          <span class="curve-track">
            <span class="curve-count${over >= 2 ? " over" : ""}">${c}</span>
            <span class="curve-bar ${c === peak && c > 0 ? "peak" : ""}" style="height:${h(c)}"></span>
            ${target.n && live ? `<span class="curve-ideal" style="bottom:${h(ideal[i])}"></span>` : ""}
          </span>
          <span class="curve-x">${labels[i]}</span>
        </div>`;
      }).join("");
      const legend = n
        ? `<span class="curve-legend-line"></span>${esc(target.label)} · hover a column for cuts`
        : "No nonland cards in this selection";
      return `<div class="curve">${cols}</div><div class="curve-legend">${legend}</div>`;
    }

    // A light, honest read of the curve against a typical *midrange* Commander deck.
    // Not a verdict (curve quality is archetype-specific) — the AI review judges the real plan.
    function curveReadHtml(s) {
      const n = s.curve.reduce((a, b) => a + b, 0);
      if (n < 10) return `<div class="curve-read muted"><span class="dot"></span>Add a few more cards to assess the curve.</div>`;
      const topShare = (s.curve[5] + s.curve[6] + s.curve[7]) / n; // MV 5+
      const cheapShare = (s.curve[0] + s.curve[1] + s.curve[2]) / n; // MV ≤2
      let st = "ok", msg = "Healthy midrange curve";
      if (s.avgMv >= 3.6 || topShare > 0.30) { st = "high"; msg = "Leans top-heavy — may be slow to start"; }
      else if (cheapShare < 0.25) { st = "low"; msg = "Light on cheap plays (MV ≤ 2)"; }
      else if (s.avgMv <= 2.5) { msg = "Low, aggressive curve"; }
      return `<div class="curve-read"><span class="dot ${st}"></span>${msg}</div>
        <div class="curve-note">vs a typical midrange deck — the AI review judges your actual plan.</div>`;
    }

    function typeBarHtml(typeCounts) {
      const total = CARD_TYPES.reduce((s, t) => s + typeCounts[t], 0) || 1;
      const segs = CARD_TYPES.filter((t) => typeCounts[t] > 0);
      const bar = segs.map((t) => `<span class="type-seg type-${t}" style="width:${(typeCounts[t] / total) * 100}%" title="${CARD_TYPE_LABEL[t]}: ${typeCounts[t]}"></span>`).join("");
      const legend = segs.map((t) => `<span class="type-leg"><span class="type-dot type-${t}"></span>${CARD_TYPE_LABEL[t]} ${typeCounts[t]}</span>`).join("");
      return `<div class="type-bar">${bar}</div><div class="type-legend">${legend}</div>`;
    }

    function colorCheckHtml(commander, cards) {
      if (!commander) return "";
      const ci = new Set(commander.color_identity || []);
      const pips = ["W", "U", "B", "R", "G"].filter((x) => ci.has(x));
      const pipHtml = pips.length ? pips.map((x) => `<span class="pip">${MANA_SVG[x.toLowerCase()]}</span>`).join("") : `<span class="pip-c">Colorless</span>`;
      const offenders = cards.filter((c) => !isCommanderIn(commander, c) && (c.color_identity || []).some((x) => !ci.has(x)));
      const status = offenders.length ? `<span class="ci-warn">⚠ ${offenders.length} outside identity</span>` : `<span class="ci-ok">All cards on-identity</span>`;
      const list = offenders.length ? `<div class="ci-list">${offenders.slice(0, 15).map((c) => esc(c.name)).join(", ")}${offenders.length > 15 ? "…" : ""}</div>` : "";
      return `<div class="da-block da-ci"><div class="da-h">Color identity <span class="ci-pips">${pipHtml}</span></div>${status}${list}</div>`;
    }

    // ═══ Deck Analysis 2.0 helpers ═══════════════════════════════════
    const WUBRG = ["W", "U", "B", "R", "G"];
    const COLOR_FULL = { W: "White", U: "Blue", B: "Black", R: "Red", G: "Green" };
    const STATUS_COLOR = { ok: "#16A34A", low: "#D97706", high: "#DC2626" };
    const BRACKET_NAMES = { 1: "Exhibition", 2: "Battlecruiser", 3: "Clash", 4: "High-Power", 5: "Unlimited" };
    const GRADE_SCALE = [[0.92, "A"], [0.85, "A−"], [0.78, "B+"], [0.70, "B"], [0.62, "B−"], [0.54, "C+"], [0.45, "C"], [0.32, "C−"], [0, "D"]];
    // WUBRG-ordered color-combo names (guilds / shards / wedges / nephilim / 5c).
    const COLOR_COMBO_NAMES = {
      "": "Colorless", W: "Mono-White", U: "Mono-Blue", B: "Mono-Black", R: "Mono-Red", G: "Mono-Green",
      WU: "Azorius", WB: "Orzhov", WR: "Boros", WG: "Selesnya", UB: "Dimir", UR: "Izzet", UG: "Simic", BR: "Rakdos", BG: "Golgari", RG: "Gruul",
      WUB: "Esper", WUR: "Jeskai", WUG: "Bant", WBR: "Mardu", WBG: "Abzan", WRG: "Naya", UBR: "Grixis", UBG: "Sultai", URG: "Temur", BRG: "Jund",
      WUBR: "Yore-Tiller", WUBG: "Witch-Maw", WURG: "Ink-Treader", WBRG: "Dune-Brood", UBRG: "Glint-Eye", WUBRG: "Five-Color",
    };
    function colorComboName(colors) { const k = WUBRG.filter((c) => colors.includes(c)).join(""); return COLOR_COMBO_NAMES[k] || k || "Colorless"; }
    function deckColors(cards, commander) {
      if (commander && Array.isArray(commander.color_identity)) return commander.color_identity.slice();
      const s = new Set(); cards.forEach((c) => (c.color_identity || []).forEach((x) => s.add(x))); return [...s];
    }
    function manaPipsHtml(colors) { return `<span class="da2-pips">${WUBRG.filter((c) => colors.includes(c)).map((c) => `<span class="da2-pip da2-sb-${c.toLowerCase()}">${MANA_SVG[c.toLowerCase()]}</span>`).join("")}</span>`; }
    // A deck is rarely a single archetype — blend the profiles of every archetype its
    // tags imply into one composite lens: targets are averaged, weights taken at their max
    // (so if any archetype leans hard on a role, the blended lens still cares about it).
    function identityLensKeys(tags) {
      return [...new Set((tags || []).map((tag) => IDENTITY_TAG_LENSES[tag]).filter((k) => k && k !== "default"))];
    }
    function blendProfiles(tags) {
      const lensKeys = [...new Set((tags || [])
        .map((tag) => IDENTITY_TAG_LENSES[tag])
        .filter((k) => k && DECK_STYLE_PROFILES[k] && k !== "default"))];
      if (!lensKeys.length) return DECK_STYLE_PROFILES.default;
      const profiles = lensKeys.map((k) => DECK_STYLE_PROFILES[k]);
      const label = lensKeys.map((k) => DECK_STYLE_PROFILES[k].label).join(" + ");
      if (profiles.length === 1) return { ...profiles[0], label };
      const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
      const blendRange = (field, decimals) => {
        const lo = avg(profiles.map((p) => p[field][0]));
        const open = profiles.some((p) => p[field][1] == null);
        const hi = open ? null : avg(profiles.map((p) => p[field][1]));
        const r = (x) => (decimals ? Math.round(x * 10) / 10 : Math.round(x));
        return [r(lo), hi == null ? null : r(hi)];
      };
      const roleTargets = {};
      Object.keys(BASE_ROLE_TARGETS).forEach((role) => {
        const ranges = profiles.map((p) => (p.roleTargets || BASE_ROLE_TARGETS)[role]);
        const hiOpen = ranges.some((t) => t[1] == null);
        roleTargets[role] = [Math.round(avg(ranges.map((t) => t[0]))), hiOpen ? null : Math.round(avg(ranges.map((t) => t[1])))];
      });
      const roleWeights = {};
      Object.keys(ROLE_WEIGHTS).forEach((role) => {
        roleWeights[role] = Math.max(...profiles.map((p) => (p.roleWeights || ROLE_WEIGHTS)[role] || 0));
      });
      return {
        label,
        note: `Blended from ${profiles.length} archetypes`,
        roleTargets,
        roleWeights,
        landTarget: blendRange("landTarget", false),
        mvTarget: blendRange("mvTarget", true),
      };
    }
    function effectiveDeckProfile(identityTags = []) {
      return blendProfiles(identityTags);
    }
    function deckIdentityHtml(identityTags, analyzed) {
      if (!analyzed) return "";
      const chips = identityTags.length
        ? identityTags.map((tag) => `<span class="da2-tag-chip">${esc(tag)}</span>`).join("")
        : `<span class="da2-tag-chip"><span>No clear identity returned</span></span>`;
      return `<div class="da2-tags"><span class="da2-tags-label">Deck identity</span>${chips}<span class="da2-approx">AI-derived</span></div>`;
    }

    function cardProduces(card) {
      if (Array.isArray(card.produced_mana)) return card.produced_mana;
      if (Array.isArray(card.card_faces)) { const s = new Set(); card.card_faces.forEach((f) => (f.produced_mana || []).forEach((m) => s.add(m))); return [...s]; }
      return [];
    }
    function cardManaCost(card) {
      if (card.mana_cost) return card.mana_cost;
      if (Array.isArray(card.card_faces)) return card.card_faces.map((f) => f.mana_cost || "").join("");
      return "";
    }
    function coloredPipCounts(card) {
      const pips = { W: 0, U: 0, B: 0, R: 0, G: 0 };
      (cardManaCost(card).match(/\{[^}]+\}/g) || []).forEach((sym) => {
        WUBRG.forEach((col) => { if (sym.includes(col)) pips[col] += 1; });
      });
      return pips;
    }

    // Per color: weighted sources you have vs. what pip-demand suggests you need.
    // Lands count most; mana rocks/dorks count, but less because they need a setup turn.
    function colorSourceStats(cards, folderId, colors) {
      const have = { W: 0, U: 0, B: 0, R: 0, G: 0 }, rawHave = { W: 0, U: 0, B: 0, R: 0, G: 0 };
      const pips = { W: 0, U: 0, B: 0, R: 0, G: 0 }, earlyPips = { W: 0, U: 0, B: 0, R: 0, G: 0 };
      let lands = 0;
      cards.forEach((c) => {
        const q = cardQty(folderId, c.id);
        const isLand = isLandCard(c);
        if (isLand) lands += q;
        const oracle = getOracleText(c);
        const isFetchLand = isLand && /search your library for (a|an).*land|search your library for.*basic land/i.test(oracle);
        const sourceWeight = isLand
          ? (isFetchLand ? 0.7 : (/enters? the battlefield tapped|enters? tapped/i.test(oracle) ? 0.85 : 1))
          : 0.55;
        const produced = new Set(cardProduces(c));
        if (isFetchLand) colors.forEach((m) => produced.add(m));
        produced.forEach((m) => {
          if (have[m] !== undefined) {
            rawHave[m] += q;
            have[m] += q * sourceWeight;
          }
        });
        if (!isLand) {
          const cps = coloredPipCounts(c);
          WUBRG.forEach((col) => {
            pips[col] += cps[col] * q;
            if ((c.cmc || 0) <= 2) earlyPips[col] += cps[col] * q;
          });
        }
      });
      const totalPips = WUBRG.reduce((s, c) => s + pips[c], 0) || 1;
      return WUBRG.filter((c) => colors.includes(c)).map((c) => {
        const share = pips[c] / totalPips;
        const splash = share > 0 && share < 0.16 && earlyPips[c] <= 1;
        const baseNeed = Math.round(lands * (0.12 + share * 0.5));
        const earlyNeed = earlyPips[c] >= 8 ? 3 : (earlyPips[c] >= 4 ? 2 : (earlyPips[c] >= 2 ? 1 : 0));
        const floor = pips[c] > 0 ? (splash ? 3 : 5) : 0;
        const need = Math.max(floor, baseNeed + earlyNeed);
        const weightedHave = Math.round(have[c] * 10) / 10;
        const status = weightedHave >= need ? "ok" : (weightedHave >= need - 2 ? "low" : "high");
        return { c, have: weightedHave, rawHave: rawHave[c], need, status, pips: pips[c], earlyPips: earlyPips[c], splash };
      });
    }
    const ROLE_KEYS = ["ramp", "draw", "removal", "wipes", "tutors", "interaction", "graveyardHate", "protection"];
    // oracle_id (or the front face's, for a DFC) — the key both the profile store and the
    // deck-profiles API index by.
    function cardOracleId(card) { return card?.oracle_id || card?.card_faces?.[0]?.oracle_id || null; }

    // The ledger intentionally keeps the heuristic's card-level evidence, even after an AI
    // review refines a count. That makes the AI adjustment visible rather than opaque.
    function classifyRoleCard(c) {
      const tl = (c.type_line || "").toLowerCase();
      const ot = getOracleText(c).toLowerCase();
      const isLand = tl.includes("land");
      const isInstant = tl.includes("instant") || /\bflash\b|cast .* as though .* flash|activate only as an instant/.test(ot);
      const isActivatedAnswer = !tl.includes("sorcery") && /\}[^\n]*:\s*(destroy|exile|return|counter)/.test(ot);
      const removal = /destroy target|exile target|return target .*to (its|their) owner|put target .* on (the top|bottom) of|deals? \d+ damage to (target|any target)|fights? target|target creature gets -/.test(ot); // counterspells are interaction, as in rolesFromProfile
      const massRemoval = /(?:destroy|exile|return) all (creatures|nonland permanents|artifacts|enchantments)|(?:destroy|exile) each (creature|nonland permanent)|deals? \d+ damage to each (other )?creature|deals? damage equal to .* to each (other )?creature|all creatures get -|each player sacrifices (all|two|three|\d+)|sacrifice all/.test(ot);
      const friendlyMassEffect = /(exile|return|phase out) (each|all|any number of) creatures? you control/.test(ot);
      const setupDependent = /\bsacrifice\b|\btoken\b|combat damage|\battacks?\b|\bdies\b|whenever (another |a )?creature|if .* died|each player draws|exile.*graveyard/.test(ot);
      const roles = {};
      const add = (role, conditional = false, note = "", extra = {}) => { roles[role] = { conditional, note, ...extra }; };
      if (!isLand && (/\badd \{/.test(ot) || /whenever .* add \{/.test(ot) || /mana of any (one )?color/.test(ot) || /search your library for .*\bland\b/.test(ot) || /put .*\bland[s]?\b.*onto the battlefield/.test(ot) || /lands? you control.*add[s]? an additional/.test(ot) || /treasure token/.test(ot))) add("ramp", setupDependent, setupDependent ? "Setup or one-shot mana" : "Reliable mana source");
      if (/draw (a|one|two|three|four|x|\w+) cards?/.test(ot) || /whenever .*draw a card/.test(ot) || /you may play .*from (the top of|your graveyard)/.test(ot) || /look at the top card .* you may (cast|play)/.test(ot)) add("draw", setupDependent, setupDependent ? "Needs board state or setup" : "Direct card access");
      if (removal) add("removal", false, "Opponent-facing answer", { instant: isInstant, targets: [...removalTargetTypes(ot)] });
      if (massRemoval && !friendlyMassEffect) add("wipes", false, "Mass removal");
      if (/search your library for (a|an|up to)/.test(ot) && !/basic land/.test(ot)) add("tutors", false, "Finds a specific card");
      if (removal && (isInstant || isActivatedAnswer) || /counter target spell|counter target activated|counter target triggered/.test(ot)) add("interaction", false, "Reactive opponent-facing answer");
      if (/exile.*graveyard|graveyard.*exile|from a graveyard|can't leave graveyards|cards in graveyards can't|graveyards? are exiled/.test(ot)) add("graveyardHate", false, "Disrupts graveyards");
      if (/hexproof|indestructible|protection from|\bward\b|\bshroud\b|can't be countered|phase out|prevent all damage|regenerate|can't lose the game|return .* you control .* to (its|their) owner's hand/.test(ot)) add("protection", false, "Protects your board or commander");
      return roles;
    }

    // AI card profiles are canonical when available (fixes flicker counted as removal,
    // "draw cards equal to …" missed, narrow win-condition text matching); a card with no
    // profile falls back to the rule-based classifier. `profiles` is keyed by oracle id.
    function detectRoleDetails(cards, folderId, profiles = null) {
      const details = Object.fromEntries(ROLE_KEYS.map((key) => [key, { count: 0, cards: [] }]));
      cards.forEach((c) => {
        if (isBasicLand(c)) return;
        const q = cardQty(folderId, c.id);
        const profile = profiles ? profiles[cardOracleId(c)] : null;
        const roles = profile ? rolesFromProfile(c, profile) : classifyRoleCard(c);
        const source = profile ? "ai" : "rules";
        Object.entries(roles).forEach(([role, meta]) => {
          details[role].count += q;
          details[role].cards.push({ name: c.name, qty: q, cmc: Number(c.cmc || 0), source, ...meta });
        });
      });
      return details;
    }

    function countsFromRoleDetails(details) {
      return Object.fromEntries(ROLE_KEYS.map((key) => [key, details[key].count]));
    }

    function detectRoles(cards, folderId) { return countsFromRoleDetails(detectRoleDetails(cards, folderId)); }

    function cardFlowStats(details) {
      const out = { total: 0, early: 0, conditional: 0, late: 0 };
      (details.draw?.cards || []).forEach((card) => {
        out.total += card.qty;
        if (card.conditional) out.conditional += card.qty;
        else if (card.cmc <= 3) out.early += card.qty;
        else out.late += card.qty;
      });
      return out;
    }
    function detectMassLandDenial(cards) {
      return cards.some((c) => /destroy all lands|each player sacrifices? (a|all|two|three|\w+) lands?|destroy target land.*for each/.test(getOracleText(c).toLowerCase()));
    }
    // Only cards that actively END the game in your favor. "can't lose the game"
    // (Platinum Angel, Cloudsteel Kirin) is protection/stall, and "you lose the game"
    // is a drawback (Demonic Pact) — neither is a win condition. Union of the text match
    // (isWinconText: win/lose the game, scaling drains, big team pumps) and any profiled card tagged
    // wincon (broader — the AI judges by function, e.g. infinite-damage or mill-out combos).
    function detectWinCons(cards, profiles = null) {
      const names = [];
      cards.forEach((c) => {
        if (isBasicLand(c)) return;
        const profile = profiles ? profiles[cardOracleId(c)] : null;
        const textMatch = isWinconText(getOracleText(c));
        if (textMatch || isWincon(profile)) names.push(c.name);
      });
      return [...new Set(names)];
    }

    function fmtScoreNum(n) {
      return Number.isInteger(n) ? String(n) : Number(n).toFixed(1);
    }
    function targetLabel(lo, hi) {
      if ((lo === 0 || lo == null) && hi != null) return `<=${fmtScoreNum(hi)}`;
      return hi != null ? `${fmtScoreNum(lo)}-${fmtScoreNum(hi)}` : `${fmtScoreNum(lo)}+`;
    }
    function scoreCheck(value, lo, hi) {
      if (lo != null && value < lo) {
        const score = lo ? Math.max(0, value / lo) : 1;
        return { score, status: "low", pass: false, severity: score < 0.5 ? "critical" : (score < 0.75 ? "major" : "minor") };
      }
      if (hi != null && value > hi) {
        const overBy = value - hi;
        const score = Math.max(0, 1 - overBy / Math.max(4, hi * 0.35));
        return { score, status: "high", pass: false, severity: score < 0.65 ? "major" : "minor" };
      }
      return { score: 1, status: "ok", pass: true, severity: "ok" };
    }
    function computeGrade(counts, sources, s, profile = DECK_STYLE_PROFILES.default, extra = {}) {
      const items = [];
      const add = ({ group, key, label, value, lo, hi, weight, valueLabel, note }) => {
        const result = scoreCheck(value, lo, hi);
        items.push({
          group, key, label, value, lo, hi, weight, status: result.status, severity: result.severity, pass: result.pass,
          score: result.score, valueLabel: valueLabel || fmtScoreNum(value), target: targetLabel(lo, hi),
          note: note || (result.pass ? "On target" : (result.status === "low" ? `Short by ${fmtScoreNum(lo - value)}` : `Above target by ${fmtScoreNum(value - hi)}`)),
        });
      };
      add({ group: "Core", key: "lands", label: "Lands", value: s.lands, lo: profile.landTarget[0], hi: profile.landTarget[1], weight: 1.6, note: "Main deck mana base" });
      add({ group: "Core", key: "curve", label: "Average MV", value: s.avgMv, lo: 0, hi: profile.mvTarget[1], weight: 0.8, valueLabel: s.avgMv.toFixed(1), note: "Curve pressure, not power level" });
      sources.forEach((src) => {
        if (src.need <= 0) return;
        const colorName = COLOR_FULL[src.c];
        add({
          group: "Core", key: `source-${src.c}`, label: `${colorName} sources`,
          value: src.have, lo: src.need, hi: null, weight: src.splash ? 0.65 : 1.1,
          valueLabel: fmtScoreNum(src.have),
          note: src.splash ? "Light splash allowance" : `${src.earlyPips || 0} early pip${src.earlyPips === 1 ? "" : "s"} considered`,
        });
      });
      const targets = profile.roleTargets || BASE_ROLE_TARGETS;
      const weights = profile.roleWeights || ROLE_WEIGHTS;
      Object.keys(targets).forEach((k) => {
        const [lo, hi] = targets[k];
        const group = ["ramp", "draw", "removal", "interaction"].includes(k) ? "Core roles" : "Support roles";
        add({ group, key: k, label: AI_LABEL[k], value: counts[k] || 0, lo, hi, weight: roleGradeWeight(k, weights) });
      });
      planChecks({ ...extra, curve: s.curve, mvMax: profile.mvTarget[1] }).forEach(add);
      const totalWeight = items.reduce((sum, item) => sum + item.weight, 0) || 1;
      const rawPct = items.reduce((sum, item) => sum + item.score * item.weight, 0) / totalWeight;
      const critical = items.filter((item) => item.severity === "critical" && item.weight >= 0.7).length;
      const majorCore = items.filter((item) => item.severity === "major" && item.weight >= 1).length;
      let pct = rawPct - critical * 0.045 - majorCore * 0.03;
      if (critical >= 2 && majorCore >= 1) pct = Math.min(pct, 0.74);
      else if (critical >= 2) pct = Math.min(pct, 0.78);
      pct = Math.max(0, Math.min(1, pct));
      const passed = items.filter((item) => item.pass).length;
      return {
        letter: GRADE_SCALE.find((g) => pct >= g[0])[1],
        passed,
        total: items.length,
        pct,
        score: Math.round(pct * 100),
        rawScore: Math.round(rawPct * 100),
        items,
        profileLabel: profile.label,
        profileNote: profile.note,
      };
    }
    function gradeTone(letter) {
      const first = String(letter || "").charAt(0);
      if (first === "A") return "grade-a";
      if (first === "B") return "grade-b";
      if (first === "C") return "grade-c";
      return "grade-d";
    }

    // ═══ Analysis UI helpers (pure) ═══════════════════════════════════
    // No DOM, no dependency on anything outside this block — evaluated in isolation by
    // scripts/check-analysis-ui.mjs. Two groups: role-source mapping (getOracleText through
    // isWincon), consumed by detectRoleDetails/detectWinCons; and grade-item formatting
    // (fmtGapNum through rankAdds), consumed by the gap chips and Details.
    // @testable analysis-helpers begin
    function getOracleText(card) {
      if (card.oracle_text) return card.oracle_text;
      if (card.card_faces) return card.card_faces.map((f) => f.oracle_text || "").join("\n---\n");
      return "";
    }
    const REMOVAL_TARGET_TYPES = ["creature", "artifact", "enchantment", "planeswalker"];
    // Scans every "target ..." clause (a fixed window after each occurrence, not a single
    // greedy regex) so compound phrasing like "target creature or planeswalker" or
    // "target artifact, creature, or enchantment" still finds every type named.
    function removalTargetTypes(ot) {
      const types = new Set();
      let from = 0;
      for (let i = ot.indexOf("target ", from); i >= 0; i = ot.indexOf("target ", from)) {
        const window = ot.slice(i, i + 60);
        if (/\bpermanent\b/.test(window)) REMOVAL_TARGET_TYPES.forEach((t) => types.add(t));
        else REMOVAL_TARGET_TYPES.forEach((t) => { if (new RegExp(`\\b${t}\\b`).test(window)) types.add(t); });
        from = i + 7;
      }
      if (/\bany target\b/.test(ot)) types.add("creature");
      return types;
    }
    // Maps an AI card profile (lib/profiles.js MECHANICS tags) to the same role shape
    // classifyRoleCard returns, so detectRoleDetails can use either source interchangeably.
    // Instant-speed / removal-target detection still reads the card itself (mirrors
    // classifyRoleCard's checks) since the profile carries no type line or rules text.
    function rolesFromProfile(card, profile) {
      const mechanics = new Set(Array.isArray(profile?.mechanics) ? profile.mechanics : []);
      const tl = (card?.type_line || "").toLowerCase();
      const ot = getOracleText(card || {}).toLowerCase();
      const isInstant = tl.includes("instant") || /\bflash\b|cast .* as though .* flash|activate only as an instant/.test(ot);
      const isActivatedAnswer = !tl.includes("sorcery") && /\}[^\n]*:\s*(destroy|exile|return|counter)/.test(ot);
      const roles = {};
      const add = (role, extra = {}) => { roles[role] = { conditional: false, note: profile?.summary || "", ...extra }; };
      if (mechanics.has("ramp") || mechanics.has("fast-mana")) add("ramp");
      if (mechanics.has("card-draw")) add("draw");
      const isRemoval = mechanics.has("spot-removal") || mechanics.has("bounce");
      if (isRemoval) add("removal", { instant: isInstant, targets: [...removalTargetTypes(ot)] });
      if (mechanics.has("board-wipe")) add("wipes");
      if (mechanics.has("tutor")) add("tutors");
      if (mechanics.has("counterspell") || (isRemoval && (isInstant || isActivatedAnswer))) add("interaction");
      if (mechanics.has("graveyard-hate")) add("graveyardHate");
      if (mechanics.has("protection")) add("protection");
      return roles;
    }
    function isWincon(profile) {
      return Boolean(profile && Array.isArray(profile.mechanics) && profile.mechanics.includes("wincon"));
    }
    function fmtGapNum(n) { return Number.isInteger(n) ? String(n) : Number(n).toFixed(1); }
    // ── Gap chips: what's off target, in the order to fix it ────────────
    // One entry per check that a card swap can fix. `add` / `cut` is the one-line reason shown
    // in the open chip; a check without one of them never asks for that direction.
    const GAP_COPY = {
      lands: { label: "Lands", one: "land", many: "lands", add: "Too few lands and you'll miss land drops.", cut: "More lands than this deck needs." },
      ramp: { label: "Ramp", one: "ramp card", many: "ramp cards", add: "Gets your bigger cards out sooner.", cut: "More ramp than you need. Late in the game it does very little." },
      draw: { label: "Card draw", one: "draw card", many: "draw cards", add: "Without enough draw you run out of cards mid-game.", cut: "More card draw than you need." },
      removal: { label: "Removal", one: "removal spell", many: "removal spells", add: "Ways to deal with one problem card.", cut: "More removal than you need, at the cost of your own plan." },
      wipes: { label: "Board wipes", one: "board wipe", many: "board wipes", add: "Resets the table when you're losing the board.", cut: "More board wipes than you need." },
      tutors: { label: "Tutors", one: "tutor", many: "tutors", add: "Finds the card you need.", cut: "More tutors than you need." },
      interaction: { label: "Instant answers", one: "instant answer", many: "instant answers", add: "Cheap answers on other players' turns.", cut: "More instant answers than you need." },
      graveyardHate: { label: "Graveyard hate", one: "graveyard hate card", many: "graveyard hate cards", add: "Keeps graveyard decks honest.", cut: "More graveyard hate than you need." },
      protection: { label: "Protection", one: "protection card", many: "protection cards", add: "Keeps your commander and best cards alive.", cut: "More protection than you need." },
      cheap: { label: "Cheap plays", one: "cheap play", many: "cheap plays", add: "Something to do on your first turns, for 2 mana or less." },
      expensive: { label: "Expensive cards", one: "expensive card", many: "expensive cards", cut: "Cards at 6 mana or more get stuck in your hand early on." },
    };
    const COLOUR_WORD = { W: "white", U: "blue", B: "black", R: "red", G: "green" };
    // The to-do chips for a deck: { key, kind: "cut" | "add" | "mana", n, want, label, title, why }.
    // Over 100, the cut comes first and "too many of X" isn't its own chip: it's why those cards
    // are the ones to cut. Then the shortfalls, furthest from target first.
    function deckGaps(items, total) {
      const over = total - 100, adds = [], cuts = [], colours = [];
      items.forEach((it) => {
        if (it.pass) return;
        if (String(it.key).startsWith("source-")) { colours.push(it.key.slice(7)); return; }
        const copy = GAP_COPY[it.key];
        if (!copy) return;
        const low = it.status === "low";
        const n = Math.ceil(low ? it.lo - it.value : it.value - it.hi);
        const what = n === 1 ? copy.one : copy.many;
        if (low && copy.add) adds.push({ key: it.key, kind: "add", n, want: it.lo, label: copy.label, title: `Add ${n} ${what}`, why: copy.add, gap: n / it.lo });
        else if (!low && copy.cut && over === 0) cuts.push({ key: it.key, kind: "cut", n, want: it.hi, label: copy.label, title: `Cut ${n} ${what}`, why: copy.cut });
      });
      const out = [];
      if (over > 0) out.push({ key: "cut", kind: "cut", n: over, want: 100, label: "Too many cards", title: `Cut ${over} card${over === 1 ? "" : "s"}`, why: "" });
      out.push(...adds.sort((a, b) => b.gap - a.gap), ...cuts);
      if (colours.length) out.push({ key: "colours", kind: "mana", n: 0, label: colours.length > 2 ? `Short on ${colours.length} colours` : `Short on ${colours.map((c) => COLOUR_WORD[c]).join(" and ")} mana` });
      if (over < 0) out.push({ key: "fill", kind: "add", n: -over, want: 100, label: "Cards to go", title: `Add ${-over} more card${over === -1 ? "" : "s"}`, why: "The cards this commander's decks play most that you don't have in yet." });
      return out;
    }
    // { ok, all }: the per-colour mana checks count as one, as they do in the chips.
    function targetCount(items) {
      const isColour = (it) => String(it.key).startsWith("source-");
      const rest = items.filter((it) => !isColour(it)), colours = items.filter(isColour);
      return { ok: rest.filter((it) => it.pass).length + (colours.length && colours.every((it) => it.pass) ? 1 : 0), all: rest.length + (colours.length ? 1 : 0) };
    }
    function targetRange(lo, hi) {
      if (hi == null) return `${fmtGapNum(lo)}+`;
      if (!lo) return `up to ${fmtGapNum(hi)}`;
      return lo === hi ? fmtGapNum(lo) : `${fmtGapNum(lo)}–${fmtGapNum(hi)}`;
    }
    // Checks that are off target but that no single kind of card fixes (the curve, the plan, too much of a role while
    // the deck is under 100). Over 100 cards, "too many of X" is already part of the cut.
    function otherChecks(items, gaps, total) {
      const shown = new Set(gaps.map((g) => g.key));
      return items.filter((it) => !it.pass && !shown.has(it.key) && !String(it.key).startsWith("source-") && !(total > 100 && it.status !== "low" && GAP_COPY[it.key]));
    }
    // The cards to keep on screen while a fix is open: the ones already offered stay in place, done or not, so nothing
    // moves under your finger; new suggestions fill up the end. `isDone` says whether a card was added or cut.
    function keepOffered(before, fresh, isDone, want) {
      const byId = new Map(fresh.map((x) => [x.card.id, x]));
      const out = before.map((x) => (isDone(x.card) ? x : byId.get(x.card.id))).filter(Boolean), have = new Set(out.map((x) => x.card.id));
      let open = out.filter((x) => !isDone(x.card)).length;
      for (const x of fresh) { if (open >= want) break; if (!have.has(x.card.id)) { out.push(x); open++; } }
      return out;
    }
    // The one land change most worth making: a colour that is short, else basics that don't match the spells.
    function manaAdvice({ sources, balance, basics }) {
      const LAND = { W: "Plains", U: "Island", B: "Swamp", R: "Mountain", G: "Forest" }, pct = (p) => `${Math.round(p * 100)}%`;
      if (!sources.length) return { title: "No coloured mana needed.", text: "Any land works in this deck." };
      const short = sources.filter((s) => s.status !== "ok").sort((a, b) => a.have / a.need - b.have / b.need)[0];
      if (short) {
        const n = Math.max(1, Math.ceil(short.need - short.have));
        return { title: `Add ${n} more ${COLOUR_WORD[short.c]} source${n === 1 ? "" : "s"}.`, text: `You have ${fmtGapNum(short.have)} and need ${short.need}.` };
      }
      if (basics?.total) {
        const diff = Object.keys(basics.have).map((c) => ({ c, n: basics.have[c] - (basics.split[c] || 0) })).sort((a, b) => b.n - a.n);
        const from = diff[0], to = diff[diff.length - 1], n = Math.min(from.n, -to.n), src = sources.find((s) => s.c === from.c);
        if (n > 0 && (!src || src.have - n >= src.need)) {
          const b = balance.find((x) => x.c === from.c);
          return {
            title: `Swap ${n} ${LAND[from.c]} for ${n} ${LAND[to.c]}.`,
            text: b && b.srcShare > b.pipShare ? `${COLOUR_WORD[from.c][0].toUpperCase()}${COLOUR_WORD[from.c].slice(1)} is ${pct(b.pipShare)} of your mana symbols but ${pct(b.srcShare)} of your land colours.` : "That fits what your spells cost better.",
          };
        }
      }
      return { title: "Your lands fit your spells.", text: "Every colour has enough sources." };
    }
    // How many pictures an open chip shows: a couple more than it asks for, so there's a choice.
    function gapTileCount(gap) { return gap.kind === "cut" ? Math.max(gap.n + 2, 6) : Math.min(12, Math.max(gap.n + 2, 4)); }
    // Suggested adds, best first: cards you own, then by how often this commander's decks play
    // them. Without EDHREC numbers (a plain search) the incoming order, popularity, is kept.
    function rankAdds(list) {
      const score = (x) => (x.e ? (x.e.inclusion || 0) * 100 + (x.e.synergy || 0) * 40 : -1);
      return list.map((x, i) => ({ x, i })).sort((a, b) => Number(b.x.owned) - Number(a.x.owned) || score(b.x) - score(a.x) || a.i - b.i).map(({ x }) => x);
    }

    // ── The AI review: what it's told, and whether a swap it suggests still holds ──
    // The same checks and to-do titles the chips show, so the advice can't argue with them.
    function reviewNumbers(items, gaps) {
      return {
        targets: items.map((it) => ({ label: GAP_COPY[it.key]?.label || it.label, value: String(it.valueLabel ?? it.value), range: targetRange(it.lo, it.hi), status: it.status })),
        gaps: gaps.map((g) => g.title || g.label),
      };
    }
    // The owned cards worth telling it about: a few for each job the deck is short on, then what
    // this commander's decks often play. At most 40 names, each once. `playRate` is null when
    // EDHREC doesn't list the card.
    function ownedForReview(cards, gaps, { fills, playRate }) {
      const rows = cards.map((card) => ({ card, rate: playRate(card) }))
        .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || (a.card.edhrec_rank || 1e9) - (b.card.edhrec_rank || 1e9));
      const used = new Set(), out = [];
      const take = (job, max, want) => {
        const names = rows.filter((r) => !used.has(r.card.name) && want(r)).slice(0, Math.min(max, 40 - used.size)).map((r) => r.card.name);
        names.forEach((n) => used.add(n));
        if (names.length) out.push({ job, names });
      };
      gaps.filter((g) => g.kind === "add" && g.key !== "fill").forEach((g) => take(g.label, 8, (r) => fills(g.key, r.card)));
      take("Often played with this commander", 12, (r) => r.rate != null);
      return out;
    }
    // Front face only, without accents, punctuation or case: models don't always copy a name exactly.
    function looseName(name) { return String(name || "").split(" // ")[0].normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toLowerCase(); }
    // Checks one suggested swap against the deck as it is now. `lookup(name)` gives the Scryfall
    // card, null when there is no such card, or undefined while it isn't loaded.
    // state: "ready", "loading", "done" (already swapped) or "drop" (don't show it).
    function swapStatus(swap, { main, maybe, commander, isPinned, colors, lookup }) {
      const find = (list, name) => list.find((c) => looseName(c.name) === looseName(name)) || null;
      const drop = { state: "drop" };
      const cut = find(main, swap.cut), there = find(main, swap.add);
      if (there) { const was = find(maybe, swap.cut); return !cut && was ? { state: "done", cut: was, add: there } : drop; }
      if (!cut || isCommanderIn(commander, cut) || isPinned(cut.id) || /^Basic\b.*\bLand\b/.test(cut.type_line || "")) return drop;
      const waiting = find(maybe, swap.add);
      const add = waiting || lookup(swap.add);
      if (add === undefined) return { state: "loading", cut };
      if (!add || find(main, add.name) || add.legalities?.commander !== "legal" || !(add.color_identity || []).every((c) => colors.includes(c))) return drop;
      return { state: "ready", cut, add, fromCandidates: Boolean(waiting) };
    }

    // ── Game plan, win conditions and curve shape ───────────────────────
    // What the deck is built around, read from the commander's rules text and the identity
    // tags, then matched against each card. `en` cards make the plan happen, `pay` cards
    // reward it; a card can be both. Mechanics come from the AI card profiles when present.
    // See docs/commander-deck-heuristics.md for where the targets come from.
    const PLAN_THEMES = [
      { key: "graveyard", label: "Graveyard", tags: ["Graveyard", "Reanimator", "Dredge"], cmd: /(from|in|into) your graveyard|\bmills?\b/,
        en: /\bmills?\b|surveil|discard (a|two|three|your)\b|into your graveyard|entomb/, pay: /(from|in) your graveyard|\b(dredge|flashback|escape|unearth|disturb|delve|encore|embalm)\b/, enMech: ["self-mill"], payMech: ["reanimation", "recursion"] },
      { key: "sacrifice", label: "Sacrifice", tags: ["Aristocrats", "Sacrifice"], cmd: /sacrifice (a|an|another|x|two|three|one or more)\b|whenever [^.]*\bdies\b/,
        en: /sacrifice (a|an|another|x|two|three|any number of) [^.]*(creature|permanent|token)|create [^.]*creature tokens?/, pay: /whenever [^.]*\bdies\b|whenever you sacrifice|creatures? (that )?died/, enMech: ["sacrifice-outlet"], payMech: ["death-trigger"] },
      { key: "tokens", label: "Tokens", tags: ["Tokens", "Saprolings", "Typal: Saproling"], cmd: /create [^.]*creature tokens?|tokens you control/,
        en: /create [^.]*creature tokens?|populate/, pay: /(creatures|tokens) you control (get|gain|have)|for each (creature|token) you control|number of creatures you control|twice that many [^.]*tokens|whenever [^.]*(creatures?|tokens?) [^.]*enters?/, enMech: [], payMech: ["anthem"] },
      { key: "artifacts", label: "Artifacts", tags: ["Artifacts", "Affinity", "Treasure", "Vehicles", "Eggs"], cmd: /\bartifacts?\b|treasure/,
        enType: /artifact/, en: /create [^.]*(treasure|clue|food|blood|artifact)[^.]*tokens?/, pay: /artifacts? (spells? )?you (control|cast)|whenever [^.]*(artifact|treasure)|affinity for artifacts|sacrifice an artifact|for each (artifact|treasure)|twice that many/, enMech: [], payMech: ["artifact-matters"] },
      { key: "enchantments", label: "Enchantments", tags: ["Enchantments"], cmd: /\benchantments?\b/,
        enType: /enchantment/, en: null, pay: /enchantments? (spells? )?you (control|cast)|whenever [^.]*enchantment|constellation|for each enchantment|enchantment spells?/, enMech: [], payMech: ["enchantment-matters"] },
      { key: "spells", label: "Spellslinger", tags: ["Spellslinger", "Storm", "Burn", "Delver"], cmd: /instant (or|and|and\/or) sorcery|instants? and sorcer|noncreature spell/,
        enType: /instant|sorcery/, en: null, pay: /instant (or|and|and\/or) sorcery|instants? and sorcer|noncreature spell|whenever you cast (a|an|your)\b|\b(magecraft|prowess|storm)\b/, enMech: [], payMech: ["spellslinger"] },
      { key: "multispell", label: "Casting two spells a turn", tags: [], cmd: /second spell|two or more spells/,
        enCheap: 2, en: /spells? you cast [^.]*costs? [^.]*less/, pay: /second spell|two or more spells|whenever you cast (a|an|your|another)\b/, enMech: ["cost-reduction"], payMech: [] },
      { key: "lands", label: "Lands", tags: ["Landfall", "Lands Matter"], cmd: /landfall|whenever a land|additional land|land cards?|lands? you control/,
        en: /additional lands?|land cards?[^.]*onto the battlefield|search your library for [^.]*\b(land|forest|plains|island|swamp|mountain)\b|play lands? (cards )?from/, pay: /landfall|whenever (a|one or more) lands?|lands you control|for each land/, enMech: [], payMech: ["landfall"] },
      { key: "lifegain", label: "Life gain", tags: ["Life Gain"], cmd: /whenever you gain life|you gained|you gain [^.]*life/,
        en: /gains? [^.]*\blife\b|lifelink/, pay: /whenever you gain life|you('d| would)? gain(ed)? [^.]*life[^.]*(instead|this turn)|life total/, enMech: ["lifegain"], payMech: [] },
      { key: "counters", label: "+1/+1 counters", tags: ["+1/+1 Counters", "Modified", "Modular"], cmd: /\+1\/\+1 counters?|proliferate/,
        en: /\+1\/\+1 counters?|proliferate/, pay: /(with|has|have|had) [^.]*counters? on|(that many|twice that many|additional)[^.]*counters?|whenever [^.]*counters? [^.]*put|for each [^.]*counter|double the number/, enMech: ["plus-one-counters"], payMech: [] },
      { key: "etb", label: "Enters effects", tags: ["Blink / Flicker", "ETB", "Clones"], cmd: /exile [^.]*(you control|another)[^]*return|whenever [^.]*(creature|permanent)s?[^.]* enters?/,
        en: /exile [^.]*(you control|another)[^]*return (it|that card|them|those cards)/, pay: /\bwhen (?!a |another )[^.]* enters\b|enters?[^.]*triggers? an additional time|whenever [^.]*(creature|permanent)s? [^.]*enters?/, enMech: ["flicker", "copy"], payMech: ["etb-value", "trigger-doubling"] },
      { key: "gear", label: "Voltron", tags: ["Voltron", "Equipment", "Auras"], cmd: /\bequip(ped|ment)?\b|\bauras?\b/,
        enType: /equipment|aura\b/, en: /target creature gets? \+|double strike|can't be blocked/, pay: /equipment|\bauras?\b|equipped|enchanted creature|additional combat|combat damage to/, enMech: ["evasion", "combat-trick"], payMech: [] },
      { key: "combat", label: "Combat", tags: ["Combat Damage", "Aggro", "Extra Combats", "Infect", "Goad", "Power Matters"], cmd: /combat damage to|whenever [^.]*attacks?\b|additional combat/,
        en: /(creatures? you control|target creature|equipped creature|it|they) [^.]*(can't be blocked|flying|menace|trample|haste|double strike)|\bgoad/, pay: /combat damage to|whenever [^.]*attacks?\b|additional combat|\bpower\b[^.]*(or greater|equal)/, enMech: ["evasion"], payMech: [] },
      { key: "wheels", label: "Discard and wheels", tags: ["Wheels", "Discard"], cmd: /(player|opponent)s? [^.]*discards?|whenever [^.]*discards?/,
        en: /(player|opponent)s? [^.]*discards?|draws? seven/, pay: /whenever [^.]*(discards?|draws? (a|their|your))|cards? in (their|that player's) hand|discarded/, enMech: [], payMech: [] },
    ];
    const KINDRED_TAGS = ["Kindred"];
    const PLAN_TARGET = { cards: 24, payoffs: 6 }; // 24 from the template; payoffs at 1 per 3 enablers
    const CHEAP_PLAYS_MIN = 16;    // MV 2 or less: about a quarter of a typical deck's spells
    const EXPENSIVE_CARDS_MAX = 9; // MV 6+: typical is ~6; scaled by the archetype's average-MV ceiling
    const PLAN_MIN_SUPPORT = 12;   // fewer matches than this and we can't tell what the plan is

    // Rules text without reminder text, so "(…except by artifact creatures)" isn't an artifact theme.
    function planText(card) { return getOracleText(card || {}).toLowerCase().replace(/\([^)]*\)/g, ""); }

    function subtypesOf(card) {
      const tl = card.type_line || "";
      return tl.split(" // ").flatMap((f) => (/creature|kindred|tribal/i.test(f) ? (f.split("—")[1] || "").trim().split(/\s+/) : [])).filter(Boolean);
    }
    // The creature type the deck is built on: the commander (or a typal tag) has to point at
    // it, and at least 10 other cards have to have it.
    function kindredType(cards, qtyOf, commander, tags) {
      const n = new Map();
      cards.forEach((c) => { if (!isCommanderIn(commander, c)) new Set(subtypesOf(c)).forEach((t) => n.set(t, (n.get(t) || 0) + qtyOf(c))); });
      const text = planText(commander);
      const tagged = (tags || []).filter((t) => /^Typal: /.test(t)).map((t) => t.slice(7).toLowerCase());
      const anyKindred = (tags || []).some((t) => KINDRED_TAGS.includes(t));
      return [...n].filter(([t, k]) => k >= 10 && (anyKindred || tagged.includes(t.toLowerCase()) || subtypeRe(t).test(text)))
        .sort((a, b) => b[1] - a[1]).map(([t]) => t)[0] || null;
    }
    function subtypeRe(type) {
      const t = type.toLowerCase().replace(/[^a-z'-]/g, "");
      const stem = t.endsWith("f") ? `${t.slice(0, -1)}(f|ves)` : t.endsWith("y") ? `${t.slice(0, -1)}(y|ies)` : `${t}(s|es)?`;
      return new RegExp(`\\b${stem}\\b`);
    }
    // { themes: [label], cards, enablers: [name], payoffs: [name] } for the deck's plan, or
    // null when neither the commander nor the tags point at one that enough cards support. At most the
    // two best-supported themes count: a deck that does a bit of everything has no plan.
    // Lands and the commander are left out, so it also shows what is left without the commander.
    function deckPlan({ cards, commander = null, tags = [], qtyOf = () => 1, profileOf = () => null }) {
      const cmdText = planText(commander);
      const pool = cards.filter((c) => !isCommanderIn(commander, c) && !/\bland\b/i.test((c.type_line || "").split(" // ")[0]))
        .map((c) => ({ name: c.name, q: qtyOf(c), cmc: Number(c.cmc || 0), tl: (c.type_line || "").toLowerCase(), ot: planText(c), mech: profileOf(c)?.mechanics || [] }));
      const themes = PLAN_THEMES.filter((t) => t.tags.some((x) => tags.includes(x)) || (cmdText && t.cmd.test(cmdText))).map((t) => {
        const has = (c, list) => list.some((m) => c.mech.includes(m));
        const en = new Set(), pay = new Set();
        pool.forEach((c) => {
          if ((t.en && t.en.test(c.ot)) || (t.enType && t.enType.test(c.tl)) || (t.enCheap != null && c.cmc <= t.enCheap) || has(c, t.enMech)) en.add(c);
          if (t.pay.test(c.ot) || has(c, t.payMech)) pay.add(c);
        });
        return { label: t.label, en, pay };
      });
      const kin = kindredType(cards, qtyOf, commander, tags);
      if (kin) {
        const re = subtypeRe(kin);
        const isKin = (c) => re.test(c.tl);
        themes.push({
          label: `${kin} typal`, en: new Set(pool.filter(isKin)),
          pay: new Set(pool.filter((c) => re.test(c.ot.replaceAll(c.name.toLowerCase(), "")) || /chosen type|choose a creature type|creature type of your choice/.test(c.ot))),
        });
      }
      const qty = (set) => [...set].reduce((n, c) => n + c.q, 0);
      const size = (t) => qty(new Set([...t.en, ...t.pay]));
      const top = themes.sort((a, b) => size(b) - size(a)).filter((t, i) => size(t) >= (i ? 8 : PLAN_MIN_SUPPORT)).slice(0, 2);
      if (!top.length || size(top[0]) < PLAN_MIN_SUPPORT) return null;
      const en = new Set(top.flatMap((t) => [...t.en])), pay = new Set(top.flatMap((t) => [...t.pay]));
      return {
        themes: top.map((t) => t.label), cards: qty(new Set([...en, ...pay])), payoffCount: qty(pay),
        enablers: [...en].filter((c) => !pay.has(c)).map((c) => c.name), payoffs: [...pay].map((c) => c.name),
      };
    }

    // Cards that end the game in your favour by their rules text: "you win the game", drains
    // and burn that scale, and team pumps of +3/+3 or more (or +X/+X).
    function isWinconText(oracle) {
      const t = String(oracle || "").toLowerCase();
      return /you win the game|wins the game|each opponent loses the game|target player loses the game/.test(t)
        || /each opponent loses (x life|life equal|half)|each opponent loses \d+ life for each/.test(t)
        || /repeat the following process x times/.test(t)
        || /deals? (x damage|damage equal to [^.]*) to each opponent/.test(t)
        || /creatures you control (get|gain)[^.]*\+(x\/\+x|[3-9]\/\+[3-9])/.test(t);
    }

    // Instant-speed answers already earn credit as removal, so as their own check they only
    // weigh half: it asks how fast your answers are, not how many you have.
    const SAME_CARD_WEIGHT = { interaction: 0.5 };
    function roleGradeWeight(role, weights) { return (weights[role] || 0.6) * (SAME_CARD_WEIGHT[role] || 1); }

    // The plan, finisher and curve-shape checks, as arguments for computeGrade's add().
    // Kept under the weight where a miss counts as critical: they read rules text, so they can
    // miss a card. No recognised plan means no plan check rather than a failing one, and the caller
    // passes wincons only when AI card profiles back them up.
    function planChecks({ plan = null, wincons = null, curve = null, tags = [], mvMax = 3.5 }) {
      const out = [];
      if (plan) {
        const name = plan.themes.join(" + ");
        out.push({ group: "Plan", key: "plan", label: "Plan cards", value: plan.cards, lo: PLAN_TARGET.cards, hi: null, weight: 0.65, note: `Cards that serve ${name}, without the commander` });
        out.push({ group: "Plan", key: "payoffs", label: "Plan payoffs", value: plan.payoffCount, lo: PLAN_TARGET.payoffs, hi: null, weight: 0.4, note: `Cards that reward ${name} even when the commander is gone` });
      }
      if (wincons) {
        const few = ["Voltron", "Infect", "Combo", "cEDH"].some((t) => tags.includes(t)); // the plan itself is the kill
        out.push({ group: "Plan", key: "wincons", label: "Win conditions", value: wincons.length, lo: few ? 1 : 3, hi: null, weight: 0.5, note: "Cards that turn a good board into a win" });
      }
      if (curve) {
        out.push({ group: "Core", key: "cheap", label: "Cheap plays (0–2 mana)", value: curve[0] + curve[1] + curve[2], lo: CHEAP_PLAYS_MIN, hi: null, weight: 0.4, note: "Something to do on the first turns" });
        out.push({ group: "Core", key: "expensive", label: "Expensive cards (6+ mana)", value: curve[6] + curve[7], lo: 0, hi: Math.round((EXPENSIVE_CARDS_MAX * mvMax) / 3.5), weight: 0.4, note: "Too many leave you with a hand you can't cast" });
      }
      return out;
    }

    // ── Opening-hand odds (hypergeometric) ──────────────────────────────
    // Exact hypergeometric via log-factorials, so C(99, k)-scale terms never overflow.
    function logFactorial(n) {
      let s = 0;
      for (let i = 2; i <= n; i++) s += Math.log(i);
      return s;
    }
    function logChoose(n, k) {
      if (k < 0 || k > n || n < 0) return -Infinity;
      return logFactorial(n) - logFactorial(k) - logFactorial(n - k);
    }
    // P(X ≥ k) drawing n cards from a population of N with K successes, no replacement.
    function hypergeomAtLeast(N, K, n, k) {
      if (k <= 0) return 1;
      const maxK = Math.min(n, K);
      if (k > maxK) return 0;
      const logDenom = logChoose(N, n);
      let p = 0;
      for (let i = k; i <= maxK; i++) p += Math.exp(logChoose(K, i) + logChoose(N - K, n - i) - logDenom);
      return Math.min(1, Math.max(0, p));
    }
    // Opening-hand odds for a library of size N with K_L lands and K_R ramp pieces (both
    // quantity-weighted, commander excluded). In multiplayer nobody skips the first draw, so
    // you have seen 7 + t cards on turn t. commanderMv, when given, is the
    // commander's mana value — commanderOnCurve is an approximation that pools lands + ramp
    // into one "mana source" count, since a ramp piece isn't literally a land.
    function openingHandOdds({ N, lands, ramp, commanderMv }) {
      const out = {
        landsIn7: hypergeomAtLeast(N, lands, 7, 3),
        keepableLands: Math.max(0, hypergeomAtLeast(N, lands, 7, 2) - hypergeomAtLeast(N, lands, 7, 6)),
        rampByT2: hypergeomAtLeast(N, ramp, 9, 1), // opening 7 + the draws on turns 1 and 2
      };
      const mv = Math.round(commanderMv); // a fractional mv (average of split costs etc.) doesn't map to a turn
      if (mv >= 1) {
        const seenBy = 7 + mv;
        out.commanderOnCurve = hypergeomAtLeast(N, lands + ramp, seenBy, mv);
      }
      return out;
    }
    // Typical Commander nonland curve (MV 0..6, 7+) for a ~63-spell midrange deck —
    // avg MV ≈ 3.1. Stored as shares so it scales to any selection (e.g. just creatures).
    const TYPICAL_CURVE = [1, 10, 15, 14, 10, 7, 4, 2];
    function typicalCurve(n) {
      const total = TYPICAL_CURVE.reduce((a, b) => a + b, 0);
      return TYPICAL_CURVE.map((v) => (v / total) * n);
    }
    // Typical card-type counts for a 100-card Commander deck — the Commander version of a
    // prerelease "15–18 creatures, 17 lands" sheet. Archetypes shift them (see typeTargetsFor).
    const TYPE_TARGETS = { creature: [25, 30], spells: [10, 15], artifact: [5, 10], enchantment: [3, 8], planeswalker: [0, 3] };
    const TYPE_TARGET_OVERRIDES = {
      spellslinger: { creature: [8, 15], spells: [25, 35] },
      aggro: { creature: [30, 38], spells: [8, 14] },
      aristocrats: { creature: [28, 35] },
      battlecruiser: { creature: [22, 30] },
      cedh: { creature: [10, 20], spells: [20, 30], artifact: [8, 15] },
    };
    // Averages the ranges of every archetype lens the deck's tags map to (like blendProfiles).
    function typeTargetsFor(lensKeys = []) {
      const lenses = lensKeys.filter((k) => TYPE_TARGET_OVERRIDES[k]);
      const out = {};
      Object.keys(TYPE_TARGETS).forEach((t) => {
        const ranges = lenses.length ? lenses.map((k) => TYPE_TARGET_OVERRIDES[k][t] || TYPE_TARGETS[t]) : [TYPE_TARGETS[t]];
        const avg = (i) => Math.round(ranges.reduce((s, r) => s + r[i], 0) / ranges.length);
        out[t] = [avg(0), avg(1)];
      });
      return out;
    }
    // Splits n basic lands across colors by their share of colored mana symbols (largest
    // remainder, so the parts always add up to n). Colors with no symbols get none.
    function suggestBasicSplit(pips, n) {
      const cols = Object.keys(pips).filter((c) => pips[c] > 0);
      const total = cols.reduce((s, c) => s + pips[c], 0);
      const out = {};
      if (!total || n <= 0) return out;
      const raw = cols.map((c) => ({ c, v: (pips[c] / total) * n }));
      raw.forEach((r) => { out[r.c] = Math.floor(r.v); });
      let left = n - raw.reduce((s, r) => s + out[r.c], 0);
      raw.sort((a, b) => (b.v - Math.floor(b.v)) - (a.v - Math.floor(a.v)) || pips[b.c] - pips[a.c]);
      for (let i = 0; left > 0; i = (i + 1) % raw.length, left--) out[raw[i].c] += 1;
      return out;
    }
    // Trim planner: per category, how a >100-card pool compares with the final deck's
    // targets. Categories overlap (a ramp creature counts twice), so the per-row cuts are
    // guidance; the headline is total - 100. hi == null means "no upper limit" (never cut).
    function trimBudget(rows, total) {
      const out = rows.map((r) => {
        const cut = r.hi != null && r.have > r.hi ? r.have - r.hi : 0;
        const add = r.have < r.lo ? r.lo - r.have : 0;
        return { ...r, action: cut ? "cut" : add ? "add" : "ok", n: cut || add };
      });
      const rank = { cut: 0, add: 1, ok: 2 };
      out.sort((a, b) => rank[a.action] - rank[b.action] || b.n - a.n);
      return { toCut: Math.max(0, total - 100), rows: out };
    }
    // Keep-score for ranking cut candidates (higher = keep). EDHREC inclusion (0..1) and
    // synergy (-1..1) for this commander when known, a bonus per extra role the card fills,
    // and a small mana-value penalty (a pricier card doing the same job cuts first).
    function cutKeepScore({ inclusion = null, synergy = 0, roles = 0, cmc = 0 }) {
      return (inclusion == null ? 0.15 : inclusion) * 60 + synergy * 25 + Math.max(0, roles - 1) * 10 - cmc * 2.5;
    }
    // Scales a count from an N-card library to a 99-card one (projected odds for a pool).
    // 98 cards when two commanders start outside it.
    function projectToLibrary(count, N, size = 99) {
      return N > size ? Math.round((count * size) / N) : count;
    }
    // ── Turns 1–5 simulator (Monte Carlo) ─────────────────────────────
    // Plays the first `turns` turns of `trials` random multiplayer games (you draw on turn 1 too): one land per turn
    // when the hand has one, then casts ramp greedily (cheapest first); every ramp piece
    // (rock, dork, land-fetch spell) adds one mana from the next turn.
    // `library` items: { land: bool, ramp: bool, cmc: number }.
    // `commanderMvs`: each commander's mana value. Both wait in the command zone, so each gets its own odds in
    // `commanders`: { mv, onCurve, byNext }, the chance of enough mana for it by that turn and by the next.
    function simulateTurns({ library, commanderMvs = [], trials = 4000, turns = 5, rng = Math.random, spells = [] }) {
      // library items: { land, ramp, cmc, produces?: ["U","R"], tapped?: bool }.
      // spells: cheap-spell colour requirements { cmc, req: { U: 2, R: 1 } } to test on curve.
      const COLORS = ["W", "U", "B", "R", "G"];
      const out = {
        trials, avgMana: Array(turns).fill(0), commanders: commanderMvs.map((mv) => ({ mv: Math.round(mv), onCurve: null, byNext: null })), missedDrop: 0, avgLandsT5: 0,
        colorByT2: {}, doubleByT3: {}, spellsOnCurve: null,
      };
      COLORS.forEach((c) => { out.colorByT2[c] = 0; out.doubleByT3[c] = 0; });
      if (!library.length) return out;
      const cheap = spells.filter((s) => s.cmc >= 1 && s.cmc <= turns);
      const cast = out.commanders.map(() => ({ onCurve: 0, byNext: 0 }));
      let spellHits = 0;
      const deck = library.slice();
      for (let t = 0; t < trials; t++) {
        // (A >99-card pool needs no down-sampling: the first cards of a shuffled pool are
        // distributed like the first cards of a random 99-card deck drawn from it.)
        const need = Math.min(deck.length, 7 + turns);
        for (let i = 0; i < need; i++) {
          const j = i + Math.floor(rng() * (deck.length - i));
          [deck[i], deck[j]] = [deck[j], deck[i]];
        }
        const hand = deck.slice(0, 7);
        let next = 7, ramp = 0, pendingRamp = 0, missed = false;
        const ready = []; // lands usable this turn
        let entering = null; // a tapped land played this turn — usable from the next
        const perTurn = []; // { mana, sources } after each turn's land drop
        for (let turn = 1; turn <= turns; turn++) {
          if (next < deck.length) hand.push(deck[next++]);
          ramp += pendingRamp; pendingRamp = 0;
          if (entering) { ready.push(entering); entering = null; }
          // Prefer an untapped land when there's a choice.
          let li = hand.findIndex((c) => c.land && !c.tapped);
          if (li < 0) li = hand.findIndex((c) => c.land);
          if (li >= 0) {
            const land = hand.splice(li, 1)[0];
            if (land.tapped) entering = land; else ready.push(land);
          } else if (turn <= 4) missed = true;
          const available = ready.length + ramp;
          const sources = {};
          COLORS.forEach((c) => { sources[c] = 0; });
          ready.forEach((l) => (l.produces || []).forEach((c) => { if (c in sources) sources[c]++; }));
          perTurn.push({ mana: available, sources });
          out.avgMana[turn - 1] += available;
          let spend = available;
          hand.filter((c) => c.ramp && !c.land).sort((a, b) => a.cmc - b.cmc).forEach((c) => {
            if (c.cmc <= spend) { spend -= c.cmc; pendingRamp++; hand.splice(hand.indexOf(c), 1); }
          });
        }
        out.commanders.forEach(({ mv }, i) => {
          const turn = mv > 0 ? perTurn.findIndex((t) => t.mana >= mv) + 1 : 0; // 0: never
          if (turn && turn <= mv) cast[i].onCurve++;
          if (turn && turn <= mv + 1) cast[i].byNext++;
        });
        if (missed) out.missedDrop++;
        out.avgLandsT5 += ready.length + (entering ? 1 : 0);
        if (turns >= 2) COLORS.forEach((c) => { if (perTurn[1].sources[c] >= 1) out.colorByT2[c]++; });
        if (turns >= 3) COLORS.forEach((c) => { if (perTurn[2].sources[c] >= 2) out.doubleByT3[c]++; });
        // Could each cheap spell be cast on the turn matching its mana value?
        for (const sp of cheap) {
          const st = perTurn[sp.cmc - 1];
          if (st.mana >= sp.cmc && Object.entries(sp.req).every(([c, n]) => st.sources[c] >= n)) spellHits++;
        }
      }
      out.avgMana = out.avgMana.map((m) => m / trials);
      out.missedDrop /= trials;
      out.avgLandsT5 /= trials;
      COLORS.forEach((c) => { out.colorByT2[c] /= trials; out.doubleByT3[c] /= trials; });
      if (cheap.length) out.spellsOnCurve = spellHits / (trials * cheap.length);
      out.commanders.forEach((c, i) => {
        if (c.mv > 0 && c.mv <= turns) c.onCurve = cast[i].onCurve / trials;
        if (c.mv > 0 && c.mv + 1 <= turns) c.byNext = cast[i].byNext / trials;
      });
      return out;
    }

    // Whether a land usually enters tapped in the early turns. Shocklands ("If you don't,
    // it enters tapped") count as untapped — you pay the life. Check/fast lands ("unless you
    // control…") are untapped early; slow lands (need two or more other lands) are tapped early.
    function landEntersTapped(oracle) {
      const t = String(oracle || "").toLowerCase();
      if (!/enters (the battlefield )?tapped/.test(t)) return false;
      if (/if you don't, (it|this land) enters (the battlefield )?tapped/.test(t)) return false;
      if (/unless you control two or more other lands/.test(t)) return true;
      if (/unless/.test(t)) return false;
      return true;
    }

    // Supply vs demand per colour: each colour's share of the deck's coloured mana symbols
    // next to its share of the lands' colour sources. A gap of 8+ points is flagged.
    function colorBalance({ pips, landSources }) {
      const cols = Object.keys(pips).filter((c) => pips[c] > 0 || landSources[c] > 0);
      const pipTotal = cols.reduce((s, c) => s + (pips[c] || 0), 0) || 1;
      const srcTotal = cols.reduce((s, c) => s + (landSources[c] || 0), 0) || 1;
      return cols.map((c) => {
        const pipShare = (pips[c] || 0) / pipTotal;
        const srcShare = (landSources[c] || 0) / srcTotal;
        const delta = srcShare - pipShare;
        return { c, pips: pips[c] || 0, sources: landSources[c] || 0, pipShare, srcShare, delta, status: delta <= -0.08 ? "short" : delta >= 0.08 ? "over" : "ok" };
      }).sort((a, b) => b.pipShare - a.pipShare);
    }

    // Lands to cut for a better colour mix: the ones whose colours lean most toward the
    // over-supplied side, tapped lands first. Lands that make any colour are never cut.
    function suggestLandCuts(lands, balance, max = 5) {
      const byColor = Object.fromEntries(balance.map((b) => [b.c, b.delta]));
      return lands
        .filter((l) => l.produces.length > 0 && l.produces.length < 5)
        .map((l) => ({ ...l, score: l.produces.reduce((s, c) => s + (byColor[c] || 0), 0) / l.produces.length + (l.tapped ? 0.03 : 0) }))
        .filter((l) => l.score > 0.02)
        .sort((a, b) => b.score - a.score)
        .slice(0, max);
    }

    // Pairs each land cut with an in-budget replacement that makes the short colours.
    // Budget per swap: up to 1.5x the cut's price + €1; owned lands and basics count as
    // free. Candidates { name, produces, tapped, eur, owned, basic }; better candidates
    // make more of the short colours, enter untapped (strongly preferred), are owned, then cost less.
    function pairLandSwaps(cuts, candidates, balance) {
      const shortness = Object.fromEntries(balance.map((b) => [b.c, Math.max(0, -b.delta)]));
      // A tapped land arrives a turn late, so it counts half — a tapped dual rarely beats an untapped basic.
      const value = (c) => c.produces.reduce((s, col) => s + (shortness[col] || 0), 0) * (c.tapped ? 0.5 : 1) + (c.owned ? 0.02 : 0);
      const pool = candidates.filter((c) => value(c) > 0).sort((a, b) => value(b) - value(a) || (a.eur || 0) - (b.eur || 0));
      const used = new Set();
      return cuts.map((cut) => {
        const budget = (cut.eur || 0) * 1.5 + 1;
        const cost = (c) => (c.owned || c.basic ? 0 : (c.eur || 0));
        let pick = pool.find((c) => (c.basic || !used.has(c.name)) && cost(c) <= budget);
        const overBudget = !pick;
        if (!pick) pick = pool.find((c) => !used.has(c.name)) || null;
        if (pick && !pick.basic) used.add(pick.name);
        return { cut, add: pick, overBudget: Boolean(pick) && overBudget };
      });
    }

    // ── One-click staples ─────────────────────────────────────────────
    const STAPLE_UNIVERSAL = ["Sol Ring", "Arcane Signet", "Swiftfoot Boots", "Lightning Greaves"];
    const STAPLE_MULTICOLOR = ["Command Tower", "Exotic Orchard", "Fellwar Stone"];
    // Signet + Talisman per color pair (keys in WUBRG order).
    const STAPLE_PAIR_ROCKS = {
      WU: ["Azorius Signet", "Talisman of Progress"], WB: ["Orzhov Signet", "Talisman of Hierarchy"],
      WR: ["Boros Signet", "Talisman of Conviction"], WG: ["Selesnya Signet", "Talisman of Unity"],
      UB: ["Dimir Signet", "Talisman of Dominance"], UR: ["Izzet Signet", "Talisman of Creativity"],
      UG: ["Simic Signet", "Talisman of Curiosity"], BR: ["Rakdos Signet", "Talisman of Indulgence"],
      BG: ["Golgari Signet", "Talisman of Resilience"], RG: ["Gruul Signet", "Talisman of Impulse"],
    };
    // Land cycles in priority order (Scryfall `is:` names). Triomes only matter at 3+ colors.
    // ── Commander brackets (Wizards, December 14, 2026 update) ─────────
    // The official "Permanent Fast Mana" category of the Game Changers list. Scryfall has the
    // list but not its categories, so these names are kept here; check them when Wizards
    // updates the list (2027: March 8, June 21, October 4, December 13).
    const FAST_MANA_GCS = new Set(["ancient tomb", "chrome mox", "gaea's cradle", "gemstone caverns", "grim monolith", "lion's eye diamond", "mana vault", "mishra's workshop", "mox amber", "mox diamond", "mox opal", "serra's sanctum"]);
    const isFastManaGc = (name) => FAST_MANA_GCS.has(String(name || "").split(" // ")[0].trim().toLowerCase());
    // Most Game Changers (and fast-mana ones among them), and extra-turn cards, per bracket.
    const BRACKET_LIMITS = {
      1: { gc: 0, fast: 0, turns: 1 },
      2: { gc: 0, fast: 0, turns: 1 },
      3: { gc: 3, fast: 0, turns: 1 },
      4: { gc: 6, fast: 3, turns: Infinity },
      5: { gc: Infinity, fast: Infinity, turns: Infinity },
    };
    // Cards that give you extra turns; "that player takes an extra turn" (Emrakul, the
    // Promised End) hands one to an opponent.
    const isExtraTurnText = (text) => /(?<!that player )\btakes? (?:an|two|three|x|that many) extra turns?\b/i.test(String(text || ""));
    // The lowest bracket (2–5) whose limits the deck fits. Bracket 1 is about theme, and
    // two-card combos aren't checked, so the real bracket can be higher.
    function estimateBracket({ gcNames = [], extraTurns = 0, massLandDenial = false }) {
      const gc = gcNames.length;
      const fast = gcNames.filter(isFastManaGc).length;
      const fits = (b) => gc <= BRACKET_LIMITS[b].gc && fast <= BRACKET_LIMITS[b].fast && extraTurns <= BRACKET_LIMITS[b].turns;
      const bracket = massLandDenial ? 5 : [2, 3, 4].find(fits) || 5;
      return { bracket, gc, fast };
    }
    // How many more Game Changers / fast mana / extra-turn cards fit without raising the bracket.
    function bracketRoom(bracket, { gcNames = [], extraTurns = 0 } = {}) {
      const lim = BRACKET_LIMITS[bracket] || BRACKET_LIMITS[2];
      return {
        gc: Math.max(0, lim.gc - gcNames.length),
        fast: Math.max(0, lim.fast - gcNames.filter(isFastManaGc).length),
        turns: Math.max(0, lim.turns - extraTurns),
      };
    }
    const STAPLE_LAND_CYCLES = ["tricycleland", "shockland", "pathway", "checkland", "bondland", "painland", "fastland", "slowland"];
    // Picks the staples a deck is missing, in priority order. `landsByCycle` maps a cycle to
    // the names Scryfall returned for this color identity; `edhrec` is the commander's card
    // list; `pipWeight` orders color pairs by how much the deck uses them. Game Changers are
    // skipped once `gcAllowance` runs out (0 for bracket 1–2 decks); fast-mana ones also
    // need `fastAllowance`.
    function pickStaples({ colors = [], inDeck = new Set(), edhrec = [], landsByCycle = {}, gameChangers = new Set(), gcAllowance = 0, fastAllowance = 0, pipWeight = {}, maxRocks = 4, maxLands = 10, maxEdhrec = 6 }) {
      const picked = [];
      const seen = new Set(inDeck);
      let gcLeft = gcAllowance, fastLeft = fastAllowance;
      const take = (name) => {
        const key = name.toLowerCase();
        if (seen.has(key)) return false;
        if (gameChangers.has(key)) {
          const fast = isFastManaGc(name);
          if (gcLeft <= 0 || (fast && fastLeft <= 0)) return false;
          gcLeft--;
          if (fast) fastLeft--;
        }
        seen.add(key);
        picked.push(name);
        return true;
      };
      STAPLE_UNIVERSAL.forEach(take);
      if (colors.length >= 2) STAPLE_MULTICOLOR.forEach(take);
      const order = "WUBRG";
      const pairs = [];
      for (let i = 0; i < colors.length; i++) for (let j = i + 1; j < colors.length; j++) {
        const [a, b] = [colors[i], colors[j]].sort((x, y) => order.indexOf(x) - order.indexOf(y));
        pairs.push({ key: a + b, w: (pipWeight[a] || 0) + (pipWeight[b] || 0) });
      }
      pairs.sort((x, y) => y.w - x.w);
      let rocks = 0;
      for (const p of pairs) {
        for (const name of STAPLE_PAIR_ROCKS[p.key] || []) { if (rocks < maxRocks && take(name)) rocks++; }
      }
      let lands = 0;
      for (const cycle of STAPLE_LAND_CYCLES) {
        if (cycle === "tricycleland" && colors.length < 3) continue;
        for (const name of landsByCycle[cycle] || []) { if (lands < maxLands && take(name)) lands++; }
      }
      edhrec
        .filter((c) => c.inclusion >= 0.35 && !/land/i.test(c.category || ""))
        .sort((a, b) => b.inclusion - a.inclusion)
        .slice(0, maxEdhrec * 3)
        .reduce((n, c) => (n < maxEdhrec && take(c.name) ? n + 1 : n), 0);
      return picked;
    }
    // ── Autofill planner ───────────────────────────────────────────────
    // Fills steps in order (ramp → draw → removal → wipes → themes → rest → lands). Each
    // step has a `need` and a `pool` of candidates { name, eur, owned, score, gc }, best
    // first. A card is taken once across all steps. Owned cards cost nothing (and, with
    // ownedFirst, rank first); a card over the per-card cap or the remaining total budget
    // is skipped and the next one (a "spare") takes its place. Game Changers are allowed
    // only while `gcAllowance` lasts (fast-mana ones also need `fastAllowance`), and
    // extra-turn cards (`turn`) while `turnAllowance` lasts. A card with no known price (eur null) is only taken
    // when owned. The budget is paced: each step may spend its share of what's left, in
    // proportion to how many cards it still needs, so early steps can't starve the lands.
    // Returns per-step picks plus totals.
    // backfill: optional { label, pool } — after the steps, the slots non-land steps left
    // empty are filled from this pool with whatever budget remains (so a short step adds
    // other good spells instead of leaving the gap to basic lands).
    function planAutofill({ steps, budget = Infinity, cap = Infinity, onlyOwned = false, ownedFirst = true, gcAllowance = 0, fastAllowance = 0, turnAllowance = Infinity, taken = new Set(), backfill = null }) {
      const used = new Set([...taken].map((n) => n.toLowerCase()));
      let spent = 0, gcLeft = gcAllowance, fastLeft = fastAllowance, turnsLeft = turnAllowance;
      let needLeft = steps.reduce((n, s) => n + s.need, 0);
      const out = steps.map((step) => {
        const stepBudget = budget === Infinity ? Infinity : (budget - spent) * (step.need / Math.max(1, needLeft));
        needLeft -= step.need;
        let stepSpent = 0;
        const pool = step.pool.slice().sort((a, b) =>
          (ownedFirst ? Number(b.owned) - Number(a.owned) : 0) || b.score - a.score);
        const picks = [];
        for (const c of pool) {
          if (picks.length >= step.need) break;
          const key = c.name.toLowerCase();
          if (used.has(key)) continue;
          if (onlyOwned && !c.owned) continue;
          if (!c.owned && c.eur == null) continue; // unknown price: never assume it's free
          const cost = c.owned ? 0 : c.eur;
          if (!c.owned && cost > cap) continue;
          if (stepSpent + cost > stepBudget + 1e-9) continue;
          const fast = c.gc && isFastManaGc(c.name);
          if ((c.gc && gcLeft <= 0) || (fast && fastLeft <= 0) || (c.turn && turnsLeft <= 0)) continue;
          if (c.gc) gcLeft--;
          if (fast) fastLeft--;
          if (c.turn) turnsLeft--;
          used.add(key);
          spent += cost;
          stepSpent += cost;
          picks.push({ ...c, cost });
        }
        return { key: step.key, label: step.label, target: step.target || "", need: step.need, picks, short: Math.max(0, step.need - picks.length) };
      });
      const gap = out.reduce((n, s, i) => n + (steps[i].land ? 0 : s.short), 0);
      if (backfill && gap > 0) {
        const more = planAutofill({ steps: [{ key: "backfill", label: backfill.label || "Backfill", need: gap, pool: backfill.pool }], budget: budget === Infinity ? Infinity : Math.max(0, budget - spent), cap, onlyOwned, ownedFirst, gcAllowance: gcLeft, fastAllowance: fastLeft, turnAllowance: turnsLeft, taken: used });
        if (more.added) { out.push(more.steps[0]); spent += more.spent; }
      }
      const all = out.flatMap((s) => s.picks);
      return { steps: out, spent, added: all.length, owned: all.filter((c) => c.owned).length };
    }
    // How many cards each autofill step should add, from the deck's current counts and its
    // targets. Spells fill to 100 minus the land target; themes get ~8 each from what's left.
    function autofillNeeds({ total, lands, counts, profile, themeCount = 0 }) {
      const mid = (r) => Math.round((r[0] + (r[1] ?? r[0])) / 2);
      const landTarget = mid(profile.landTarget);
      const spellRoom = Math.max(0, 100 - landTarget - (total - lands));
      const t = profile.roleTargets;
      const want = {
        ramp: Math.max(0, mid(t.ramp) - (counts.ramp || 0)),
        draw: Math.max(0, (t.draw[1] ?? t.draw[0] + 2) - (counts.draw || 0)),
        removal: Math.max(0, (t.removal[1] ?? t.removal[0]) - (counts.removal || 0)),
        wipes: Math.max(0, t.wipes[0] - (counts.wipes || 0)),
      };
      let room = spellRoom;
      const take = (n) => { const k = Math.min(n, room); room -= k; return k; };
      const out = { ramp: take(want.ramp), draw: take(want.draw), removal: take(want.removal), wipes: take(want.wipes) };
      out.theme = take(themeCount * 8);
      out.rest = room;
      out.lands = Math.max(0, landTarget - lands);
      out.landTarget = landTarget;
      return out;
    }
    // [good, borderline] floors per opening-hand stat, calibrated on a 99-card library:
    // 36 lands → 3+ lands 50%, keepable 79%; 10 ramp → ramp by T2 63%; 36 lands + 10 ramp
    // → a 3-drop commander on curve 93%. Below the borderline floor reads as bad.
    const ODDS_BANDS = {
      landsIn7: [0.48, 0.35],
      keepableLands: [0.75, 0.6],
      rampByT2: [0.55, 0.35],
      commanderOnCurve: [0.75, 0.55],
    };
    function oddsTone(stat, p) {
      const [good, ok] = ODDS_BANDS[stat] || [0.6, 0.4];
      return p >= good ? "good" : p >= ok ? "ok" : "bad";
    }
    // Fisher–Yates partial shuffle — draws min(n, cards.length) distinct elements uniformly
    // without replacement. `rng` is injectable so callers/tests can seed it.
    function drawRandom(cards, n, rng = Math.random) {
      const pool = cards.slice();
      const count = Math.min(n, pool.length);
      for (let i = 0; i < count; i++) {
        const j = i + Math.floor(rng() * (pool.length - i));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      return pool.slice(0, count);
    }

    // ── EDHREC × collection ──────────────────────────────────────────
    // Import-free copy of lib/edhrec.js's commanderSlug — the client needs the same slug
    // (for the footnote link) without pulling in a server module; scripts/check-analysis-ui.mjs
    // asserts this copy and the server's stay in lockstep.
    function commanderSlug(name) {
      return String(name || "")
        .split(" // ")[0]
        .trim()
        .toLowerCase()
        .replace(/'/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    }
    // Front face, case-insensitive — local to this block (mirrors the outer frontFaceName)
    // so the block stays evaluable in isolation.
    function edhrecNameKey(name) {
      return String(name || "").split(" // ")[0].trim().toLowerCase();
    }
    // Escapes a string for safe interpolation inside a double-quoted HTML attribute (e.g.
    // title="..."). esc() (the DOM textContent→innerHTML round-trip used for element text)
    // escapes &, <, > but not quotes — fine for text nodes, not for an attribute value: AI-
    // or card-derived text containing a `"` would otherwise break out of the attribute and
    // inject markup. Self-contained (no DOM) so it can live in this pure block.
    function escAttr(str) {
      return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }
    // @testable analysis-helpers end

    function compactNote(note, max = 96) {
      const clean = String(note || "").replace(/\s+/g, " ").trim();
      if (clean.length <= max) return clean;
      return clean.slice(0, max - 1).replace(/\s+\S*$/, "") + "…";
    }
    function applyAiGradeContext(grade, data) {
      if (!data || !data.roleNotes) return grade;
      return {
        ...grade,
        aiRead: true,
        items: grade.items.map((item) => {
          const note = data.roleNotes[item.key];
          const conf = data.confidence && data.confidence[item.key];
          if (!note && conf == null) return item;
          const confidence = conf == null ? "" : ` · AI confidence ${Math.round(Number(conf) * 100)}%`;
          return { ...item, note: `${compactNote(note || item.note, 78)}${confidence}` };
        }),
      };
    }

    // Game Changers list (for the bracket) — fetched once, cached.
    let gameChangersPromise = null;
    function loadGameChangers() {
      if (!gameChangersPromise) gameChangersPromise = fetch("/api/game-changers")
        .then((r) => (r.ok ? r.json() : { names: [] }))
        .then((d) => new Set((d.names || []).map((n) => frontFaceName(n).toLowerCase())))
        .catch(() => new Set());
      return gameChangersPromise;
    }
    // folderId -> { sig, data } — persisted so an AI review survives reloads; the stored
    // sig is compared to the live deck signature on render, so it self-invalidates on edits.
    const DECK_REVIEW_CACHE_VERSION = 3;
    const deckReviewCache = JSON.parse(localStorage.getItem("deck_reviews") || "{}");
    function persistDeckReviews() { try { lsSet("deck_reviews", JSON.stringify(deckReviewCache)); } catch (e) { /* quota — keep the in-memory copy */ } }
    let daCtx = null; // current panel context — lets AI extras recompute grade/gaps/drawer
    // folderIds currently running a POST /api/deck-review — one in-flight review per deck,
    // and a different deck's review may run concurrently. While a folderId is in this set,
    // renderDeckAnalysis paints that deck's Analyze button disabled with an in-progress
    // label and a pending note instead of a fresh clickable button — an async re-render
    // triggered by something else (profiles/EDHREC loading) while a review is in flight
    // must not resurrect a clickable "Analyze" (a second click would be a second paid
    // review) or drop the pending note.
    const daReviewInFlight = new Set();
    // Role key whose detail panel is open (see wireDeckAnalysisChips), or null. Remembered
    // so an incidental re-render (profiles/EDHREC loading, grade recompute) reopens it
    // instead of silently closing it.
    let daOpenRole = null;
    function deckSig(cards, folderId, commanderName = "") { return `${DECK_REVIEW_CACHE_VERSION}|${commanderName}|${cards.map((c) => c.id + ":" + cardQty(folderId, c.id)).sort().join("|")}`; }

    // ═══ Deck card profiles (AI role source) ══════════════════════════
    // In-memory cache of AI card profiles by oracle id — populated from /api/deck-profiles
    // and read synchronously by detectRoleDetails/detectWinCons on every render.
    const profileCache = new Map();
    function cacheProfiles(profiles) { Object.entries(profiles || {}).forEach(([oid, p]) => profileCache.set(oid, p)); }
    function nonBasicCards(cards) { return cards.filter((c) => !isBasicLand(c)); }
    function profilesFromCache(cards) {
      const out = {};
      nonBasicCards(cards).forEach((c) => { const oid = cardOracleId(c); if (oid && profileCache.has(oid)) out[oid] = profileCache.get(oid); });
      return out;
    }
    function deckProfilesSig(folderId, cards) {
      const ids = [...new Set(nonBasicCards(cards).map(cardOracleId).filter(Boolean))].sort();
      return `${folderId}|${ids.join(",")}`;
    }
    async function postJson(url, body) {
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data };
    }
    // Re-renders the deck analysis panel for `folderId` with the deck's current cards —
    // never a `cards` array some earlier caller captured before an await, which could be
    // stale by the time an async re-render (profile prepare, EDHREC load) actually runs.
    function rerenderDeckAnalysisIfActive(folderId) {
      if (state.activeFolder !== folderId) return; // deck switched while this was in flight
      const activeDeck = state.folders.find((f) => f.id === folderId);
      if (!activeDeck) return;
      renderDeckAnalysis(activeDeck, getFolderCards(folderId).filter((c) => !isMaybe(folderId, c.id)));
    }
    // Current profile line state, scoped to the folder it's for (so switching decks while
    // one is in flight doesn't flash the previous deck's status): null, or
    // { folderId, phase: "profiling" | "awaiting-confirm" | "skipped" | "error", missing, estimate, skipped, error }.
    let daProfileStatus = null;
    // The oracle-id-set signature ensureDeckProfiles last acted on — re-render for the same
    // deck (no card-set change) is a no-op; a changed set (or Retry, which clears this) redoes it.
    let daProfileSig = null;
    function daProfileLineHtml(folderId) {
      const st = daProfileStatus && daProfileStatus.folderId === folderId ? daProfileStatus : null;
      if (!st) return "";
      const n = (count) => `${count} card${count === 1 ? "" : "s"}`;
      if (st.phase === "profiling") return `<div class="da2-vsub" id="da2-profile-line">Profiling ${n(st.missing)}…</div>`;
      if (st.phase === "awaiting-confirm") {
        const price = st.estimate?.usd != null ? ` (≈ $${st.estimate.usd.toFixed(2)})` : "";
        return `<div class="da2-vsub" id="da2-profile-line">Profile ${n(st.missing)} for accurate roles${price} <button class="da2-chip muted cta" id="da2-profile-btn" type="button" style="margin-left:6px">Profile</button></div>`;
      }
      // The AI failed to profile these cards (omitted them twice) — never auto-retried;
      // only this manual Retry (a confirm prepare) tries them again.
      if (st.phase === "skipped") return `<div class="da2-vsub" id="da2-profile-line">${n(st.skipped)} couldn't be profiled <button class="da2-chip muted cta" id="da2-profile-skip-retry-btn" type="button" style="margin-left:6px">Retry</button></div>`;
      if (st.phase === "error") return `<div class="da2-vsub" id="da2-profile-line">${esc(st.error)} <button class="da2-chip muted cta" id="da2-profile-retry-btn" type="button" style="margin-left:6px">Retry</button></div>`;
      return "";
    }
    function wireDeckProfileLine(deck, cards, folderId) {
      $("#da2-profile-btn")?.addEventListener("click", () => {
        const missingCount = (daProfileStatus?.folderId === folderId && daProfileStatus.missing) || nonBasicCards(cards).length;
        runDeckProfilePrepare(folderId, cards, deckProfilesSig(folderId, cards), nonBasicCards(cards), { confirm: true, missingCount });
      });
      $("#da2-profile-skip-retry-btn")?.addEventListener("click", () => {
        const missingCount = (daProfileStatus?.folderId === folderId && daProfileStatus.skipped) || nonBasicCards(cards).length;
        runDeckProfilePrepare(folderId, cards, deckProfilesSig(folderId, cards), nonBasicCards(cards), { confirm: true, missingCount });
      });
      $("#da2-profile-retry-btn")?.addEventListener("click", () => {
        daProfileSig = null; // force ensureDeckProfiles to redo the lookup (and prepare, if still needed)
        ensureDeckProfiles(deck, cards, folderId);
      });
    }
    async function runDeckProfilePrepare(folderId, cards, sig, nonBasic, { confirm, missingCount }) {
      daProfileStatus = { folderId, phase: "profiling", missing: missingCount };
      rerenderDeckAnalysisIfActive(folderId);
      const res = await postJson("/api/deck-profiles/prepare", { cards: nonBasic, confirm }).catch((err) => ({ ok: false, data: { error: err.message } }));
      if (daProfileSig !== sig) return; // deck changed again while this was in flight
      if (res.ok) {
        cacheProfiles(res.data.profiles);
        daProfileStatus = res.data.skipped ? { folderId, phase: "skipped", skipped: res.data.skipped } : null;
      } else if (res.data?.needsConfirmation) {
        daProfileStatus = { folderId, phase: "awaiting-confirm", missing: res.data.missing, estimate: res.data.estimate };
      } else {
        daProfileStatus = { folderId, phase: "error", error: res.data?.error || "Profiling failed" };
      }
      rerenderDeckAnalysisIfActive(folderId);
    }
    // Looks up profiles for the deck's non-basic main-deck cards, caching them by oracle id
    // (skipped when the same set was already checked — a re-render alone never refetches).
    // Missing ≤ the auto limit and AI available: profiles automatically (the server enforces
    // the limit, so the client never needs to know its value) — cards the AI has already
    // failed to profile are excluded from that auto-profile, so they never get silently
    // retried on every deck edit; they surface as the "couldn't be profiled" status instead.
    // Missing over the limit: shows a "Profile N cards (≈ $X)" line with a manual Profile
    // button. No AI: no line, and detectRoleDetails/detectWinCons fall back to the
    // rule-based classifier per card.
    async function ensureDeckProfiles(deck, cards, folderId) {
      const nonBasic = nonBasicCards(cards);
      const sig = deckProfilesSig(folderId, cards);
      if (sig === daProfileSig) return;
      daProfileSig = sig;
      if (!nonBasic.length) { daProfileStatus = null; return; }
      const lookupRes = await postJson("/api/deck-profiles/lookup", { cards: nonBasic }).catch((err) => ({ ok: false, data: { error: err.message } }));
      if (daProfileSig !== sig) return;
      if (!lookupRes.ok) {
        daProfileStatus = { folderId, phase: "error", error: lookupRes.data?.error || "Couldn't check card profiles" };
        rerenderDeckAnalysisIfActive(folderId);
        return;
      }
      const { profiles, missing, aiAvailable } = lookupRes.data;
      const learnedNew = Object.keys(profiles || {}).length > 0; // some cards were already profiled server-side
      cacheProfiles(profiles);
      if (!missing.length || !aiAvailable) {
        daProfileStatus = null;
        if (learnedNew || !missing.length) rerenderDeckAnalysisIfActive(folderId);
        return;
      }
      await runDeckProfilePrepare(folderId, cards, sig, nonBasic, { confirm: false, missingCount: missing.length });
    }

    const deckBracket = {}; // folderId -> estimated minimum bracket (2–5)
    async function enhanceBracket(cards, folderId) {
      const gc = await loadGameChangers();
      const el = $("#da2-bracket");
      if (!el || state.activeFolder !== folderId) return; // deck switched while loading
      const hits = cards.filter((c) => gc.has(frontFaceName(c.name).toLowerCase())).map((c) => c.name);
      const mld = detectMassLandDenial(cards);
      const turns = cards.filter((c) => isExtraTurnText(getOracleText(c))).map((c) => c.name);
      const { bracket, fast } = estimateBracket({ gcNames: hits, extraTurns: turns.length, massLandDenial: mld });
      deckBracket[folderId] = bracket; // sent with the AI review as power-level context
      const hb = $("#dh-bracket"); if (hb) { hb.textContent = `Bracket ${bracket}`; hb.hidden = false; }
      const why = [`${hits.length} Game Changer${hits.length === 1 ? "" : "s"}${fast ? ` (${fast} fast mana)` : ""}`, turns.length ? `${turns.length} extra-turn card${turns.length === 1 ? "" : "s"}` : "", mld ? "mass land denial" : ""].filter(Boolean).join(", ");
      const note = `At least Bracket ${bracket} (${BRACKET_NAMES[bracket]}): ${why}.${bracket < 4 ? " Two-card combos aren't checked; they make it Bracket 4 or higher." : ""}`;
      el.textContent = note;
      el.title = hits.join(", ");
    }
    const comboCountCache = {}; // commander name(s), lowercased -> { n, hasMore }
    async function enhanceCombos(commander, folderId) {
      const names = commanderParts(commander).map((c) => frontFaceName(c.name)), key = names.join(" + ").toLowerCase();
      const apply = (info) => {
        const el = $("#da2-combos");
        if (!el || state.activeFolder !== folderId || !info || !info.n) return;
        el.style.display = "flex";
        el.innerHTML = `<span class="dot" style="background:#FF9F1C"></span>${info.n}${info.hasMore ? "+" : ""} combo line${info.n === 1 ? "" : "s"} with ${esc(names.join(" or "))} — open the Combos button ${names.length > 1 ? "on either card " : ""}to see them`;
      };
      if (comboCountCache[key]) return apply(comboCountCache[key]);
      try {
        const res = await fetch(`/api/combos?${names.map((n) => `commander=${encodeURIComponent(n)}`).join("&")}&offset=0`);
        if (!res.ok) return;
        const d = await res.json();
        const info = { n: (d.combos || []).length, hasMore: Boolean(d.hasMore) };
        comboCountCache[key] = info;
        apply(info);
      } catch (e) { /* offline / no combos — leave hidden */ }
    }

    // Add/Trim card chip — clicking opens that card in the focus panel.
    function fixCardChip(raw, kind) {
      const name = String(raw).replace(/^[\s+\-–—]+/, "").trim();
      return `<span class="da2-chip ${kind} da2-card-chip" data-card="${esc(name)}" role="button" tabindex="0" title="Show ${esc(name)}">${esc(kind === "trim" ? "− " + name : name)}</span>`;
    }
    function fixRowsHtml(data) {
      // Reviews since the "full analysis" prompt carry paired swaps with reasons; older
      // cached reviews only have add/trim name lists.
      // The swaps are filled in by renderSwaps once the tab is open.
      if (Array.isArray(data.swaps) && (data.swaps.length || data.planRead)) {
        const list = (title, xs) => (xs?.length ? `<section><h3>${title}</h3><ul>${xs.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></section>` : "");
        const read = list("What works", data.strengths) + list("What doesn't", data.weaknesses);
        return `${read ? `<div class="ai-read">${read}</div>` : ""}<div class="sw" id="da2-swaps"></div>${fullAnalysisHtml(data)}`;
      }
      const add = Array.isArray(data.add) ? data.add : [];
      const trim = Array.isArray(data.trim) ? data.trim : [];
      const addChips = add.length ? add.map((n) => fixCardChip(n, "add")).join("") : `<span class="da2-chip muted">no clear adds</span>`;
      const trimChips = trim.length ? trim.map((n) => fixCardChip(n, "trim")).join("") : `<span class="da2-chip muted">no obvious cuts</span>`;
      return `<div class="da2-fix" id="da2-add-row"><span class="da2-fixlbl add">Add</span>${addChips}</div>
        <div class="da2-fix" id="da2-trim-row"><span class="da2-fixlbl trim">Trim</span>${trimChips}</div>
        <div class="da2-vsub" style="margin-top:8px">Run the AI review again for the full read with reasons.</div>`;
    }
    // Normalized names you own, built once per collection index (for "Owned" on suggestions).
    let ownedNames = { index: null, names: new Set() };
    function ownsCardNamed(name) {
      if (!collectionIndex) return false;
      if (ownedNames.index !== collectionIndex) {
        ownedNames = { index: collectionIndex, names: new Set(collectionIndex.list.map((it) => edhrecNameKey(it.card.name))) };
      }
      return ownedNames.names.has(edhrecNameKey(name));
    }
    // ── The AI review's swaps, as pictures ──────────────────────────────
    // The server already dropped cuts that aren't in the deck; here the new cards are loaded from
    // Scryfall the first time the tab is open, and swapStatus hides any that don't exist, aren't
    // legal or don't fit the deck as it is now.
    const swapCards = new Map(); // looseName -> Scryfall card, or null when there is no such card
    let swapLoad = "";           // "" | "loading" | "error"
    let swapShown = [];          // the swaps on screen, in order: { swap, state, cut, add, fromCandidates }
    async function loadSwapCards(names) {
      swapLoad = "loading";
      try {
        const found = await scryfallByNames(names, { strict: true });
        const byLoose = new Map([...found.values()].map((c) => [looseName(c.name), c]));
        names.forEach((n) => swapCards.set(looseName(n), byLoose.get(looseName(n)) || null));
        swapLoad = "";
      } catch (e) { swapLoad = "error"; }
      keepPanelPlace(renderSwaps);
    }
    function currentSwaps() {
      const { folderId, commander, colors, swaps } = gapCtx;
      const all = getFolderCards(folderId);
      const ctx = {
        main: all.filter((c) => !isMaybe(folderId, c.id)), maybe: all.filter((c) => isMaybe(folderId, c.id)),
        commander, isPinned: (id) => isPinned(folderId, id), colors, lookup: (n) => swapCards.get(looseName(n)),
      };
      return swaps.map((swap) => {
        const x = { swap, ...swapStatus(swap, ctx) };
        const owned = x.add && ownedQty(collectionIndex, x.add) > 0;
        // Add the printing you own, unless a copy is already waiting in Candidates.
        return { ...x, owned, add: (x.state === "ready" && owned && !x.fromCandidates && collectionIndex.byOracle.get(cardOracleId(x.add))?.card) || x.add };
      }).filter((x) => x.state !== "drop");
    }
    function swapsHtml() {
      const tile = (x, i, side) => {
        const card = x[side], what = side === "cut" ? "Cut" : "Add";
        if (!card) return `<div class="fx-sk" role="status" aria-label="Finding ${escAttr(x.swap.add)}"></div>`;
        return `<button type="button" class="dt-card ${side}" data-swap-card="${i}:${side}" aria-label="${what} ${escAttr(card.name)}: show the card"><img src="${escAttr(getCardImage(card))}" alt="" loading="lazy"></button>`;
      };
      const failed = swapLoad === "error" && swapShown.some((x) => x.state === "loading");
      const rows = swapShown.filter((x) => !(failed && x.state === "loading")).map((x) => {
        const i = swapShown.indexOf(x);
        return `<li class="sw-row${x.state === "done" ? " done" : ""}"><div class="sw-cards">${tile(x, i, "cut")}<span class="sw-arrow" aria-hidden="true">→</span>${tile(x, i, "add")}</div>
          <div class="sw-text"><h4>${esc(frontFaceName(x.add?.name || x.swap.add))} for ${esc(frontFaceName(x.cut?.name || x.swap.cut))}</h4><p>${esc(x.swap.reason)}${x.owned ? ` <span class="own">You own it.</span>` : ""}</p>${x.state === "done" ? `<span class="sw-done">${icon("check")}Swapped</span>`
            : `<button type="button" class="gc-btn sw-go" data-swap-go="${i}" ${x.state === "ready" ? `aria-label="Swap ${escAttr(x.cut.name)} for ${escAttr(x.add.name)}"` : "disabled"}>Swap</button>`}</div></li>`;
      }).join("");
      return `<h3>Suggested swaps</h3>
        ${rows ? `<ul class="sw-list">${rows}</ul>` : failed ? "" : `<p class="gc-why">No suggested swap fits the deck as it is now.</p>`}
        ${failed ? `<div class="gc-err" role="alert">Couldn't load the suggested cards.<button type="button" class="da2-hand-btn" data-swap-retry>Try again</button></div>` : ""}
        ${rows ? `<span class="gc-note">Cuts go to Candidates</span>` : ""}`;
    }
    function renderSwaps() {
      const el = $("#da2-swaps");
      if (!el || !gapCtx || gapCtx.folderId !== state.activeFolder || daDetails !== "ai") return;
      swapShown = currentSwaps();
      const missing = swapShown.filter((x) => x.state === "loading").map((x) => x.swap.add);
      if (missing.length && !swapLoad) loadSwapCards(missing);
      el.innerHTML = swapsHtml();
    }
    function applySwap(i) {
      const x = swapShown[i], { folderId } = gapCtx;
      if (x?.state !== "ready") return;
      const set = (on) => {
        setMaybe(folderId, x.cut.id, on);
        if (x.fromCandidates) setMaybe(folderId, x.add.id, !on); else setCardFolder(x.add, folderId, on);
      };
      hideCardPreview();
      set(true);
      renderSavedCards();
      (dA.querySelector("[data-swap-go]:not(:disabled)") || $("#da-review-btn"))?.focus({ preventScroll: true });
      showToast(`Swapped ${frontFaceName(x.cut.name)} for ${frontFaceName(x.add.name)}`, { actionLabel: "Undo", ms: 7000, onAction: () => { set(false); renderSavedCards(); } });
    }
    let daFullOpen = false; // keeps "More from this review" open across re-renders
    function fullAnalysisHtml(data) {
      if (!data.planRead) return "";
      const notes = Object.entries(data.roleNotes || {}).filter(([, n]) => n)
        .map(([k, n]) => `<li><b>${esc(AI_LABEL[k] || k)}</b> — ${esc(n)}</li>`).join("");
      const keyCards = (data.keyCards || []).map((n) => fixCardChip(n, "key")).join("");
      return `<details class="da2-full" id="da2-full"${daFullOpen ? " open" : ""}>
        <summary>More from this review</summary>
        <div class="da2-full-body">
          <div class="da2-full-sec"><div class="da-h">How it wins</div><p>${esc(data.planRead)}</p></div>
          ${keyCards ? `<div class="da2-full-sec"><div class="da-h">Key cards <span class="da2-approx">· good ones to pin</span></div><div class="da2-role-cards">${keyCards}</div></div>` : ""}
          ${notes ? `<div class="da2-full-sec"><div class="da-h">Role notes</div><ul class="da2-full-list">${notes}</ul></div>` : ""}
          ${data.mulligan ? `<div class="da2-full-sec"><div class="da-h">Keep or mulligan</div><p>${esc(data.mulligan)}</p></div>` : ""}
        </div>
      </details>`;
    }
    // Resolve a card by name (saved cards first, then Scryfall) and open its focus panel.
    async function openCardByName(name) {
      if (!name) return;
      const key = String(name).toLowerCase();
      let card = state.savedCards.find((c) => frontFaceName(c.name).toLowerCase() === key || (c.name || "").toLowerCase() === key);
      if (!card) {
        try {
          let res = await fetch(`https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}`);
          if (!res.ok) res = await fetch(`https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(name)}`);
          if (res.ok) card = await res.json();
        } catch (e) { /* not found / offline */ }
      }
      if (card) showDetail(card);
    }

    // Content of the shared role-detail panel opened by a role chip: its evidence cards
    // (heuristic or AI-refined — daCtx.roleDetails always carries the heuristic evidence),
    // the setup-dependent legend once, and — for Draw only — the card-flow split.
    function roleDetailHtml(key) {
      if (!daCtx) return "";
      const detail = daCtx.roleDetails[key] || { count: 0, cards: [] };
      const cards = detail.cards.slice(0, 24).map((card) => `<span class="da2-chip role${card.conditional ? " conditional" : ""} da2-card-chip" data-card="${esc(card.name)}" role="button" tabindex="0" title="Show ${esc(card.name)} in card focus">${esc(card.name)}${card.qty > 1 ? ` ×${card.qty}` : ""}</span>`).join("");
      const remaining = detail.cards.length - 24;
      const conditional = detail.cards.some((c) => c.conditional);
      const flowLine = (key === "draw" && daCtx.flow.total)
        ? `<div class="da2-role-detail-flow">${daCtx.flow.early} early · ${daCtx.flow.conditional} conditional · ${daCtx.flow.late} late</div>` : "";
      return `<div class="da2-role-detail-head"><b>${esc(AI_LABEL[key] || key)}</b><span>${detail.count} card${detail.count === 1 ? "" : "s"} found</span></div>
        ${flowLine}
        <div class="da2-role-cards">${cards || `<span class="da2-chip muted">No matches yet</span>`}${remaining > 0 ? `<span class="da2-chip muted">+${remaining} more</span>` : ""}</div>
        ${conditional ? `<div class="da2-role-key">Dashed cards are temporary, setup-dependent, or board-state dependent.</div>` : ""}`;
    }
    // Role lines in What to fix ("Show every check") open the cards behind their count (one at a time), and
    // those cards open the card focus. daOpenRole keeps the list open across re-renders.
    function wireTargetRows() {
      const list = $("#da2-targets"), detail = $("#da2-role-detail");
      if (!list || !detail) return;
      const show = (key) => {
        daOpenRole = key;
        list.querySelectorAll("[data-role-key]").forEach((b) => b.setAttribute("aria-expanded", String(b.dataset.roleKey === key)));
        detail.hidden = !key;
        detail.innerHTML = key ? roleDetailHtml(key) : "";
      };
      list.querySelectorAll("[data-role-key]").forEach((b) => b.addEventListener("click", () => show(daOpenRole === b.dataset.roleKey ? null : b.dataset.roleKey)));
      detail.addEventListener("click", (e) => {
        const chip = e.target.closest(".da2-card-chip");
        if (chip) { e.stopPropagation(); openCardByName(chip.dataset.card); }
      });
      detail.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const chip = e.target.closest(".da2-card-chip");
        if (chip) { e.preventDefault(); openCardByName(chip.dataset.card); }
      });
      if (daOpenRole) show(daOpenRole);
    }
    // Per deck color: "W 1/5", shortfalls in the existing warning color.
    function colorsLineHtml(sources) {
      if (!sources.length) return `<div class="da2-vsub" style="margin-top:6px">Colorless — no colored sources needed.</div>`;
      const items = sources.map((s) => {
        const lc = s.c.toLowerCase();
        const style = s.status === "ok" ? "" : ` style="color:${STATUS_COLOR[s.status]}"`;
        return `<span class="da2-color-chip"${style}><span class="da2-srcpip da2-sb-${lc}">${MANA_SVG[lc]}</span>${s.c} ${fmtScoreNum(s.have)}/${s.need}</span>`;
      }).join("");
      return `<div class="da2-colors-line">${items}</div>`;
    }
    // Candidate cards for one trim category: main-deck cards in it, minus the commander and
    // pinned cards, weakest (lowest keep-score) first.
    function trimCandidates(key, ctx) {
      const { cards, folderId, commander, roleDetails, edhrecByName } = ctx;
      let inCat;
      if (key === "__all") inCat = cards.filter((c) => !isLandCard(c) || (ctx.landsOver && !isBasicLand(c)));
      else if (key === "lands") inCat = cards.filter((c) => isLandCard(c) && !isBasicLand(c));
      else if (ROLE_KEYS.includes(key)) {
        const names = new Set((roleDetails[key]?.cards || []).map((c) => c.name));
        inCat = cards.filter((c) => names.has(c.name));
      } else if (key === "spells") inCat = cards.filter((c) => { const t = cardTypes(c); return t.has("instant") || t.has("sorcery"); });
      else inCat = cards.filter((c) => cardTypes(c).has(key) && !isLandCard(c));
      const roleCount = new Map();
      ROLE_KEYS.forEach((k) => (roleDetails[k]?.cards || []).forEach((c) => roleCount.set(c.name, (roleCount.get(c.name) || 0) + 1)));
      return inCat
        .filter((c) => !isCommanderIn(commander, c) && !isPinned(folderId, c.id))
        .map((c) => {
          const e = edhrecByName ? edhrecByName.get(edhrecNameKey(c.name)) : null;
          const roles = roleCount.get(c.name) || 0;
          const cmc = Number(c.cmc || 0);
          const why = [
            e ? `in ${Math.round(e.inclusion * 100)}% of decks` : (edhrecByName ? "not on EDHREC's list" : null),
            e && e.synergy ? `${e.synergy > 0 ? "+" : ""}${Math.round(e.synergy * 100)}% synergy` : null,
            `${roles} role${roles === 1 ? "" : "s"}`,
            `MV ${cmc}`,
          ].filter(Boolean).join(" · ");
          return { card: c, score: cutKeepScore({ inclusion: e ? e.inclusion : (edhrecByName ? 0 : null), synergy: e ? e.synergy : 0, roles, cmc }), why };
        })
        .sort((a, b) => a.score - b.score);
    }
    function trimInRow(key, c, ctx) {
      if (key === "lands") return isLandCard(c) && !isBasicLand(c);
      if (ROLE_KEYS.includes(key)) return (ctx.roleDetails[key]?.cards || []).some((x) => x.name === c.name);
      const t = cardTypes(c);
      if (key === "spells") return t.has("instant") || t.has("sorcery");
      return t.has(key) && !isLandCard(c);
    }
    function trimSuggested(budget, ctx) {
      const short = budget.rows.filter((r) => r.action === "add");
      const over = budget.rows.filter((r) => r.action === "cut");
      const all = trimCandidates("__all", { ...ctx, landsOver: over.some((r) => r.key === "lands") });
      return all.map((x) => {
        const s = short.filter((r) => trimInRow(r.key, x.card, ctx));
        const o = over.filter((r) => trimInRow(r.key, x.card, ctx));
        const why = [o.length ? `${o.map((r) => r.label.toLowerCase()).join(", ")} over target` : null, x.why, s.length ? `you're short on ${s.map((r) => r.label.toLowerCase()).join(", ")}` : null].filter(Boolean).join(" · ");
        return { ...x, score: x.score + s.length * 14 - o.length * 8, why };
      }).sort((a, b) => a.score - b.score);
    }
    const TYPE_GUIDE_ROWS = [
      ["creature", "Creatures"], ["spells", "Instants + sorceries"], ["artifact", "Artifacts"],
      ["enchantment", "Enchantments"], ["planeswalker", "Planeswalkers"],
    ];
    const BASIC_NAMES = { W: "Plains", U: "Island", B: "Swamp", R: "Mountain", G: "Forest" };
    // The deck's basics and how they'd be split by coloured-symbol share; with no basics, the lands it's short of its target.
    function basicsPlan(cards, folderId, sources, landTargetLo, landCount) {
      const have = { W: 0, U: 0, B: 0, R: 0, G: 0 };
      let total = 0;
      cards.forEach((c) => {
        const tl = c.type_line || "";
        if (!/Basic/.test(tl) || !/Land/.test(tl)) return;
        const q = cardQty(folderId, c.id);
        total += q;
        WUBRG.forEach((col) => { if (tl.includes(BASIC_NAMES[col])) have[col] += q; });
      });
      const n = total || Math.max(0, landTargetLo - landCount), pips = {};
      sources.forEach((s) => { pips[s.c] = s.pips; });
      return { total, n, have, split: sources.length && n ? suggestBasicSplit(pips, n) : {} };
    }
    function basicsSuggestionHtml({ total, n, have, split }, sources, landTargetLo) {
      if (!sources.length || !n) return "";
      const parts = sources.filter((s) => split[s.c] || have[s.c]).map((s) => {
        const want = split[s.c] || 0;
        const diff = total && have[s.c] !== want ? ` <span class="da2-basic-have">(now ${have[s.c]})</span>` : "";
        return `<span class="da2-basic"><span class="da2-srcpip da2-sb-${s.c.toLowerCase()}">${MANA_SVG[s.c.toLowerCase()]}</span>${want} ${BASIC_NAMES[s.c]}${diff}</span>`;
      }).join("");
      const lead = total ? `Suggested split of your ${total} basics` : `Suggested basics to reach ${landTargetLo} lands`;
      return `<div class="da2-basics"><div class="da2-basics-lead" title="Split by how many mana symbols of each color your spells need.">${lead}</div><div class="da2-basics-line">${parts}</div></div>`;
    }
    // The plan the Plan checks judged, with the cards behind the count one tap away.
    function planLineHtml(plan) {
      if (!plan) return `<div class="da2-wc-line">Game plan: not clear yet. Too few cards match what the commander asks for.</div>`;
      const list = (label, names) => (names.length ? `<div><b>${label} (${names.length})</b> ${names.map(esc).join(", ")}</div>` : "");
      return `<details class="da2-plan"><summary class="da2-wc-line">Game plan: ${esc(plan.themes.join(" + "))} · ${plan.cards} cards</summary>
        ${list("Payoffs", plan.payoffs)}${list("Enablers", plan.enablers)}</details>`;
    }
    function winConditionsLineHtml(wincons) {
      return wincons.length ? `Win conditions: ${wincons.slice(0, 8).map((w) => esc(w)).join(", ")}` : "Win conditions: none detected";
    }

    // ═══ Opening hand ═══════════════════════════════════════════════
    // The library: main deck minus its commander(s), basic lands expanded to their real
    // quantity (cardQty), matching what you'd actually shuffle up and draw from. Reads
    // state via cardQty, so — unlike hypergeomAtLeast/openingHandOdds/drawRandom — it isn't
    // in the pure @testable block.
    function openingHandLibrary(cards, folderId, commander) {
      return cards.filter((c) => !isCommanderIn(commander, c)).flatMap((c) => Array(cardQty(folderId, c.id)).fill(c));
    }
    // Ramp count for the odds model: the analysis' own ramp role count (AI-profile or
    // rule-based, whichever detectRoleDetails used), minus any land or the commander that
    // slipped in under that role — the library excludes both.
    function rampCountForLibrary(roleDetails, cards, commander) {
      const exclude = new Set(cards.filter(isLandCard).map((c) => c.name));
      commanderParts(commander).forEach((c) => exclude.add(c.name));
      return (roleDetails.ramp?.cards || []).reduce((n, rc) => n + (exclude.has(rc.name) ? 0 : rc.qty), 0);
    }

    // Per-panel opening-hand demo state — reset whenever the underlying deck sig changes
    // (see renderDeckAnalysis), preserved across incidental re-renders (AI profile loads,
    // grade recompute) so a drawn hand doesn't vanish out from under the user.
    let handState = null; // { hand: Card[], mulligans: number }
    let handStateSig = null;

    function openingHandSectionHtml(odds, { projected = false } = {}) {
      const pct = (p) => `${Math.round(p * 100)}%`, hand = handState?.hand || [], lands = hand.filter(isLandCard).length;
      return `
        <h3>Opening hand</h3>
        <p class="dt-sub">${hand.length ? `${lands} land${lands === 1 ? "" : "s"}.${handState.mulligans ? ` Mulligan ${handState.mulligans}: put ${handState.mulligans} card${handState.mulligans > 1 ? "s" : ""} on the bottom.` : ""}`
          : `${pct(odds.keepableLands)} of hands have 2–5 lands, and ${pct(odds.rampByT2)} see ramp by turn 2.${projected ? " Judged as if the deck were already cut to 100." : ""}`}</p>
        ${hand.length ? `<div class="da2-hand-cards">${hand.map((c) => `<button class="da2-hand-card" type="button" data-id="${escAttr(c.id)}" title="${escAttr(c.name)}"><img src="${escAttr(getCardImage(c))}" alt="${escAttr(c.name)}" loading="lazy"></button>`).join("")}</div>` : ""}
        <div class="dt-acts">
          <button class="${hand.length ? "dt-alt" : "gc-btn"}" type="button" id="da2-hand-sample">${hand.length ? "New hand" : "Draw a hand"}</button>
          ${hand.length ? `<button class="dt-alt" type="button" id="da2-hand-mulligan">Mulligan</button>` : ""}
          <button class="dt-alt" type="button" data-gf-open>Goldfish this deck</button>
        </div>`;
    }

    function renderOpeningHandSection(library, odds, opts = {}) {
      const section = $("#da2-opening-hand");
      if (!section) return;
      if (!library.length) { section.hidden = true; section.innerHTML = ""; return; }
      section.hidden = false;
      section.innerHTML = openingHandSectionHtml(odds, opts);
      const redraw = (id) => { renderOpeningHandSection(library, odds, opts); $(id)?.focus({ preventScroll: true }); };
      $("#da2-hand-sample").addEventListener("click", () => {
        handState = { hand: drawRandom(library, 7), mulligans: 0 };
        redraw("#da2-hand-sample");
      });
      $("#da2-hand-mulligan")?.addEventListener("click", () => {
        if (!handState) return;
        handState = { hand: drawRandom(library, 7), mulligans: handState.mulligans + 1 };
        redraw("#da2-hand-mulligan");
      });
      section.querySelectorAll(".da2-hand-card").forEach((btn) => {
        btn.addEventListener("click", () => {
          const card = handState?.hand.find((c) => c.id === btn.dataset.id);
          if (card) showDetail(card);
        });
      });
    }

    // ── EDHREC × collection ("From your collection") ────────────────────
    // Session-only cache keyed by commander slug — fetched once no matter how many
    // decks/renders share a commander; picks recompute from this cache on every render
    // (deck/collection changes never trigger a refetch).
    // slug -> { status: "loading" | "ready" | "error", data, error, waiters }. `waiters` (only
    // populated while loading) holds the folderId of every deck currently rendering this
    // commander, so every one of them repaints once the shared fetch resolves — not just
    // whichever deck happened to start it.
    const edhrecCache = new Map();
    function ensureEdhrecLoaded(commanderName, folderId) {
      const slug = commanderSlug(commanderName);
      const existing = edhrecCache.get(slug);
      if (existing) {
        // Another deck sharing this commander may be rendering while the first deck's
        // fetch is still in flight — register it so it also repaints on resolve, instead
        // of only the deck that happened to trigger the fetch.
        if (existing.status === "loading") existing.waiters.add(folderId);
        return existing;
      }
      const entry = { status: "loading", waiters: new Set([folderId]) };
      edhrecCache.set(slug, entry);
      fetch(`/api/edhrec/commander?name=${encodeURIComponent(commanderName)}`)
        .then(async (r) => {
          const data = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(data.error || "Couldn't reach EDHREC.");
          entry.status = "ready";
          entry.data = data;
        })
        .catch((err) => {
          entry.status = "error";
          entry.error = err.message || "Couldn't reach EDHREC.";
        })
        .then(() => {
          const waiters = entry.waiters;
          entry.waiters = new Set();
          waiters.forEach((waitFolderId) => rerenderDeckAnalysisIfActive(waitFolderId));
          // The deck list view shows EDHREC inclusion % per row.
          if (deckView === "list" && state.activeTab === "saved" && waiters.has(state.activeFolder)) renderSavedCards({ filtersOnly: true });
        });
      return entry;
    }




    // ═══ Colour balance + land swaps (Mana tab) ═══════════════════════
    const BASIC_OF = { W: "Plains", U: "Island", B: "Swamp", R: "Mountain", G: "Forest" };
    // A card you can play as your land drop. Transforming cards (Growing Rites of Itlimoc)
    // only flip into a land later, so they count only when the front face is a land;
    // modal double-faced cards (Emeria's Call) can be played as their land side.
    function playableAsLand(c) {
      if (!isLandCard(c)) return false;
      if (c.layout !== "transform") return true;
      return /\bLand\b/.test(String(c.card_faces?.[0]?.type_line || c.type_line || "").split(" // ")[0]);
    }
    // The deck's lands with the colours they make and whether they enter tapped early.
    // Fetch lands count as every deck colour; basics are expanded to their quantity.
    function deckLandInfo(cards, folderId, colors) {
      return cards.filter(playableAsLand).flatMap((c) => {
        const oracle = getOracleText(c);
        const fetches = /search your library for (a|an).*land|search your library for.*basic land/i.test(oracle);
        const produces = fetches ? colors.slice() : [...new Set(cardProduces(c).filter((m) => WUBRG.includes(m)))];
        const info = { name: c.name, id: c.id, produces, tapped: landEntersTapped(oracle), eur: priceNum(c) || 0, card: c };
        return Array(isBasicLand(c) ? cardQty(folderId, c.id) : 1).fill(info);
      });
    }
    function colorBalanceFor(cards, folderId, colors, sources) {
      const lands = deckLandInfo(cards, folderId, colors);
      const landSources = {};
      colors.forEach((c) => { landSources[c] = 0; });
      lands.forEach((l) => l.produces.forEach((c) => { if (c in landSources) landSources[c]++; }));
      const pips = {};
      sources.forEach((s) => { pips[s.c] = s.pips; });
      return { lands, balance: colorBalance({ pips, landSources }) };
    }
    function colorsTableHtml(sources, balance) {
      if (!sources.length) return `<div class="da2-vsub">Colourless: no coloured sources needed.</div>`;
      const byC = Object.fromEntries(balance.map((b) => [b.c, b]));
      const rows = sources.map((s) => {
        const b = byC[s.c];
        const st = s.status === "ok" ? "good" : s.status === "low" ? "warn" : "bad";
        const label = st === "good" ? "OK" : st === "warn" ? "Low" : "Short";
        return `<tr>
          <td><span class="da2-srcpip da2-sb-${s.c.toLowerCase()}">${MANA_SVG[s.c.toLowerCase()]}</span></td>
          <td class="ct-n">${fmtScoreNum(s.have)}</td>
          <td class="ct-need">${s.need}</td>
          <td>${b ? `<div class="ct-share" title="${Math.round(b.pipShare * 100)}% of your mana symbols · ${Math.round(b.srcShare * 100)}% of your land colour sources"><i class="need" style="width:${(b.pipShare * 100).toFixed(1)}%"></i><i class="have ${b.status}" style="width:${(b.srcShare * 100).toFixed(1)}%"></i></div>` : ""}</td>
          <td><span class="da2-odds da2-odds-${st === "good" ? "good" : st === "warn" ? "ok" : "bad"}">${label}</span></td>
        </tr>`;
      }).join("");
      const worst = balance.filter((b) => b.status === "short").sort((a, b) => a.delta - b.delta)[0];
      const name = { W: "White", U: "Blue", B: "Black", R: "Red", G: "Green" };
      const note = worst ? `<div class="cb-msg warn">${name[worst.c]} is ${Math.round(worst.pipShare * 100)}% of your mana symbols but only ${Math.round(worst.srcShare * 100)}% of your land colour sources.</div>` : "";
      return `<table class="ct"><thead><tr><th></th><th>Sources</th><th>Need</th><th>Symbols / lands</th><th></th></tr></thead><tbody>${rows}</tbody></table>${note}`;
    }
    function colorBalanceHtml(balance) {
      if (balance.length < 2) return "";
      const rows = balance.map((b) => `
        <div class="cb-row">
          <span class="da2-srcpip da2-sb-${b.c.toLowerCase()}">${MANA_SVG[b.c.toLowerCase()]}</span>
          <div class="cb-bars">
            <div class="cb-bar"><i class="need" style="width:${(b.pipShare * 100).toFixed(1)}%"></i></div>
            <div class="cb-bar"><i class="have ${b.status}" style="width:${(b.srcShare * 100).toFixed(1)}%"></i></div>
          </div>
          <span class="cb-nums">${Math.round(b.pipShare * 100)}% <span>/</span> ${Math.round(b.srcShare * 100)}%</span>
        </div>`).join("");
      const worst = balance.filter((b) => b.status === "short").sort((a, b) => a.delta - b.delta)[0];
      const over = balance.filter((b) => b.status === "over").sort((a, b) => b.delta - a.delta)[0];
      const name = { W: "White", U: "Blue", B: "Black", R: "Red", G: "Green" };
      const msg = worst
        ? `${name[worst.c]} is ${Math.round(worst.pipShare * 100)}% of your mana symbols but only ${Math.round(worst.srcShare * 100)}% of your land colour sources${over ? `, while ${name[over.c].toLowerCase()} gets ${Math.round(over.srcShare * 100)}% for ${Math.round(over.pipShare * 100)}% of the symbols` : ""}.`
        : "Your lands' colours match what your spells ask for.";
      return `<div class="cb">
        <div class="da-h" style="margin:0 0 6px">Colour balance</div>
        <div class="cb-legend"><span><i class="need"></i>share of mana symbols</span><span><i class="have ok"></i>share of land colour sources</span></div>
        ${rows}
        <div class="cb-msg ${worst ? "warn" : ""}">${esc(msg)}</div>
        <div id="da2-land-swaps"></div>
      </div>`;
    }

    // Replacement candidates for the short colours: dual/tri land cycles from Scryfall
    // (one search, cached per identity + short colours) plus the basics of those colours.
    const landSwapCache = new Map();
    async function landSwapCandidates(colors, shortColors, inDeck) {
      const ci = colors.join("").toLowerCase();
      const key = `${ci}|${shortColors.join("")}`;
      if (!landSwapCache.has(key)) {
        const cycles = ["shockland", "checkland", "fastland", "painland", "slowland", "tricycleland", "pathway", "bondland", "gainland", "scryland"];
        const q = `t:land -t:basic id<=${ci} (${shortColors.map((c) => `produces:${c.toLowerCase()}`).join(" or ")}) (${cycles.map((c) => `is:${c}`).join(" or ")}) game:paper`;
        const p = fetch(`https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&order=eur&dir=asc`)
          .then((r) => (r.ok ? r.json() : { data: [] }))
          .then((d) => (d.data || []).map((c) => ({
            name: c.name, card: c, basic: false,
            produces: [...new Set((c.produced_mana || []).filter((m) => WUBRG.includes(m)))],
            tapped: landEntersTapped(c.oracle_text || (c.card_faces || []).map((f) => f.oracle_text).join("\n")),
            eur: Number(c.prices?.eur || c.prices?.eur_foil || 0) || 0,
          })))
          .catch(() => []);
        landSwapCache.set(key, p);
      }
      const fetched = (await landSwapCache.get(key)).filter((c) => !inDeck.has(c.name.toLowerCase()));
      const basics = shortColors.map((c) => ({ name: BASIC_OF[c], basic: true, produces: [c], tapped: false, eur: 0 }));
      return [...fetched, ...basics].map((c) => ({ ...c, owned: c.basic || ownsCardNamed(c.name) }));
    }
    async function renderLandSwaps(folderId, cards, colors, lands, balance) {
      const el = $("#da2-land-swaps");
      if (!el) return;
      const shortColors = balance.filter((b) => b.status === "short").map((b) => b.c);
      if (!shortColors.length) { el.innerHTML = ""; return; }
      const cuts = suggestLandCuts([...new Map(lands.map((l) => [l.name, l])).values()], balance);
      if (!cuts.length) { el.innerHTML = ""; return; }
      el.innerHTML = `<div class="da2-vsub" style="margin-top:10px">Finding better lands…</div>`;
      const inDeck = new Set(cards.map((c) => c.name.toLowerCase()));
      const candidates = await landSwapCandidates(colors, shortColors, inDeck);
      const target = $("#da2-land-swaps");
      if (!target || state.activeFolder !== folderId) return;
      const pairs = pairLandSwaps(cuts, candidates, balance).filter((p) => p.add);
      const eur = (v) => `€${(v || 0).toFixed(2)}`;
      const price = (c) => (c.basic ? "basic" : c.owned ? "owned" : eur(c.eur));
      target.innerHTML = pairs.length ? `
        <div class="da-h" style="margin:14px 0 8px">Land swaps · similar budget</div>
        <div class="ls-list">${pairs.map(({ cut, add, overBudget }) => `
          <div class="ls-row">
            <span class="da2-chip trim da2-card-chip" data-card="${esc(cut.name)}" role="button" tabindex="0">− ${esc(cut.name)}</span>
            <span class="ls-price">${eur(cut.eur)}${cut.tapped ? " · tapped" : ""}</span>
            <span class="da2-swap-arrow" aria-hidden="true">→</span>
            <span class="da2-chip add da2-card-chip" data-card="${esc(add.name)}" role="button" tabindex="0">${esc(add.name)}</span>
            <span class="ls-price${add.owned ? " own" : ""}">${price(add)}${add.tapped ? " · tapped" : ""}${overBudget ? " · over budget" : ""}</span>
          </div>`).join("")}</div>
        <div class="sim-note">Cuts are lands whose colours lean toward what you have too much of; each replacement makes your short colours and costs at most about 1.5× the land it replaces. Lands you own and basics count as free.</div>` : "";
      target.querySelectorAll(".da2-card-chip").forEach((chip) => {
        chip.addEventListener("click", () => openCardByName(chip.dataset.card));
        chip.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openCardByName(chip.dataset.card); } });
      });
    }

    // ═══ New deck dialog: choose a commander ════════════════════════════
    // Opened by "+ New deck" (creates a deck) or the empty-deck screen (sets the commander of
    // that deck). Commanders you own come first; the search covers every legal commander on
    // Scryfall, most popular first. A commander that may have a second one shows two places; the list then offers
    // only cards that legally pair with the first. Also opened by "Change" under the deck's name.
    let ndCtx = null; // { deck, query, ownedOnly, results, picked, partner, slot: "first" | "second", had, themes, numDecks, name, seq }
    const ndFits = (c) => (ndCtx.slot === "second" ? Boolean(commanderPairing(ndCtx.picked, c)) : c?.legalities?.commander === "legal" && canBeCommander(c));
    const ndCommander = () => (ndCtx.picked && ndCtx.partner ? pairCommanders(ndCtx.picked, ndCtx.partner) : ndCtx.picked);
    function ndLocal(cards, query) {
      const q = query.trim().toLowerCase();
      return cards.filter((c) => ndFits(c) && (!q || c.name.toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name));
    }
    const ownedCommanders = (query) => (collectionIndex ? ndLocal(collectionIndex.list.map((it) => it.card), query).slice(0, 12) : []);
    const deckSeconds = (query) => (ndCtx.deck && ndCtx.slot === "second" ? ndLocal(getFolderCards(ndCtx.deck.id), query) : []);
    async function searchCommanders(query, first = null) {
      const q = first ? `${secondCommanderQuery(first)} f:commander game:paper${query.trim() ? ` (${query.trim()})` : ""}`
        : `is:commander f:commander game:paper${query.trim() ? ` ${query.trim()}` : ""}`;
      const r = await fetch(`https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&order=edhrec&unique=cards`);
      if (r.status === 404) return [];
      if (!r.ok) throw new Error("Couldn't reach Scryfall.");
      // is:commander includes Backgrounds, which can't lead a deck alone
      const list = ((await r.json()).data || []).filter((c) => (first ? commanderPairing(first, c) : !isBackgroundCard(c) || canBeCommander(c)));
      return list.slice(0, first ? 60 : 24);
    }
    function ndTile(c) {
      const owned = ownedQty(collectionIndex, c) > 0;
      const sel = [ndCtx.picked, ndCtx.partner].some((x) => x && commanderKey(x.name) === commanderKey(c.name));
      return `<button type="button" class="nd-cmd${sel ? " sel" : ""}" data-nd-pick="${esc(c.id)}">
        <span class="nd-art"><img src="${getCardImage(c)}" alt="" loading="lazy">${owned ? `<span class="owned-inline nd-own">Owned</span>` : ""}</span>
        <span class="nd-meta"><b>${esc(frontFaceName(c.name))}</b>${(c.color_identity || []).join("") || "C"}</span>
      </button>`;
    }
    // One of the two places in the picker: press it to choose that card from the list.
    function ndSlotHtml(which, c) {
      const on = ndCtx.slot === which, label = which === "second" ? secondCommanderLabel(ndCtx.picked) : "Choose a commander";
      return `<div class="nd-slot${on ? " on" : ""}">
        <button type="button" class="nd-slot-card" data-nd-slot="${which}" aria-pressed="${on}" aria-label="${c ? `Change ${escAttr(c.name)}` : escAttr(label)}">${c ? `<img src="${escAttr(getCardImage(c))}" alt="">` : `<span>${icon("plus")}${esc(label)}</span>`}</button>
        ${c ? `<button type="button" class="nd-slot-x" data-nd-remove="${which}" aria-label="Remove ${escAttr(c.name)}">Remove</button>` : `<small>Optional</small>`}</div>`;
    }
    function renderNewDeck() {
      const body = $("#nd-body");
      if (!body || !ndCtx) return;
      const second = ndCtx.slot === "second", one = second ? "a second commander" : "a commander";
      $("#nd-title").textContent = ndCtx.deck ? `Choose ${one} for ${ndCtx.deck.name}` : `New deck · choose ${one}`;
      const owned = ownedCommanders(ndCtx.query);
      const results = ndCtx.ownedOnly ? [] : ndCtx.results;
      const inDeck = deckSeconds(ndCtx.query), count = second ? "second commanders" : "commanders";
      const p = ndCommander(), pairs = canHaveSecondCommander(ndCtx.picked);
      const canFill = p && !(ndCtx.deck && deckMainTotal(ndCtx.deck.id) >= 100);
      const side = p ? `
          ${pairs ? `<div class="nd-pair" role="group" aria-label="Commanders">${ndSlotHtml("first", ndCtx.picked)}${ndSlotHtml("second", ndCtx.partner)}</div>`
            : `<span class="nd-art nd-side-art"><img src="${getCardImage(p)}" alt="${esc(p.name)}"></span>`}
          <h3>${esc(p.name)}</h3>
          <div class="da2-vsub">${(p.color_identity || []).join("") || "Colourless"}${ndCtx.numDecks ? ` · ${ndCtx.numDecks.toLocaleString()} decks on EDHREC` : ""}${p.parts ? ((n) => (n ? ` · you own ${n === 2 ? "both" : "one"}` : ""))(p.parts.filter((c) => ownedQty(collectionIndex, c) > 0).length) : ownedQty(collectionIndex, p) > 0 ? " · you own it" : ""}</div>
          ${ndCtx.themes.length ? `<div class="nd-themes">${ndCtx.themes.slice(0, 6).map((t) => `<span>${esc(t.name)} <em>${t.count}</em></span>`).join("")}</div>` : ""}
          ${ndCtx.deck ? "" : `<label class="nd-name">Deck name<input id="nd-name" value="${esc(ndCtx.name)}" maxlength="80"></label>`}`
        : `<div class="nd-side-empty"><div class="deck-start-crown" aria-hidden="true">${icon("crown")}</div><b>Pick a commander</b><span>Click a card on the left to see it here.</span></div>`;
      body.innerHTML = `
        <div class="nd-layout">
          <div class="nd-main">
            <div class="nd-search"><span aria-hidden="true">⌕</span><input id="nd-q" type="search" placeholder="${second ? `Search cards that pair with ${escAttr(commanderFront(ndCtx.picked))}…` : "Search commanders… e.g. Codie, Atraxa, t:dragon"}" value="${esc(ndCtx.query)}" autocomplete="off"></div>
            <div class="nd-filters"><div class="nd-seg" role="group" aria-label="Which commanders">
              <button type="button" data-nd-owned="0" class="${ndCtx.ownedOnly ? "" : "on"}">All ${count}</button>
              <button type="button" data-nd-owned="1" class="${ndCtx.ownedOnly ? "on" : ""}">I own</button></div></div>
            ${inDeck.length ? `<div class="da-h nd-h">Already in this deck</div><div class="nd-results">${inDeck.map(ndTile).join("")}</div>` : ""}
            ${owned.length ? `<div class="da-h nd-h">From your collection</div><div class="nd-results">${owned.map(ndTile).join("")}</div>` : (ndCtx.ownedOnly ? `<div class="da2-vsub">No owned ${count} match.${hasCollection() ? "" : " Upload your collection on the Collection tab."}</div>` : "")}
            ${ndCtx.ownedOnly ? "" : `<div class="da-h nd-h">${ndCtx.searching ? "Searching…" : "Most popular first"}</div>
              ${ndCtx.error ? `<div class="da2-vsub">${esc(ndCtx.error)}</div>` : `<div class="nd-results">${results.map(ndTile).join("") || `<span class="da2-vsub">No ${count} match.</span>`}</div>`}`}
          </div>
          <aside class="nd-side${p && pairs ? " two" : ""}" aria-live="polite">
            <div class="nd-side-card">${side}</div>
            <div class="nd-side-actions">
              ${p && !canFill ? "" : `<button class="af-primary" type="button" data-nd-create="fill" ${p ? "" : "disabled"}>${ndCtx.deck ? "Set & Autofill" : "Create & Autofill"}</button>`}
              <button class="${p && !canFill ? "af-primary" : "btn-plain"}" type="button" data-nd-create="plain" ${p || ndCtx.had ? "" : "disabled"}>${!ndCtx.deck ? "Create deck" : p?.parts ? "Set both commanders" : p || !ndCtx.had ? "Set commander" : "Save without a commander"}</button>
              <button class="btn-plain" type="button" data-nd-close>Cancel</button>
              <span class="da2-vsub">You can change the commander later with the crown.</span>
            </div>
          </aside>
        </div>`;
    }
    let ndSearchTimer = null;
    function ndRunSearch() {
      const seq = ++ndCtx.seq;
      ndCtx.searching = true; ndCtx.error = "";
      renderNewDeck();
      refocusNdSearch();
      searchCommanders(ndCtx.query, ndCtx.slot === "second" ? ndCtx.picked : null)
        .then((list) => { if (ndCtx && seq === ndCtx.seq) { ndCtx.results = list; ndCtx.searching = false; renderNewDeck(); refocusNdSearch(); } })
        .catch((err) => { if (ndCtx && seq === ndCtx.seq) { ndCtx.error = err.message; ndCtx.searching = false; renderNewDeck(); refocusNdSearch(); } });
    }
    function refocusNdSearch() {
      const input = $("#nd-q");
      if (input && ndCtx?.typing) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
    }
    function openNewDeck({ deck = null } = {}) {
      const [picked = null, partner = null] = commanderParts(deckCommanderOf(deck));
      ndCtx = { deck, query: "", ownedOnly: false, results: [], picked, partner, slot: canHaveSecondCommander(picked) ? "second" : "first", had: Boolean(picked), themes: [], numDecks: 0, name: "", seq: 0, searching: false, error: "", typing: false };
      $("#nd-dialog").hidden = false;
      ndRunSearch();
      if (picked) ndLoadThemes();
      setTimeout(() => $("#nd-q")?.focus(), 0);
    }
    function closeNewDeck() { $("#nd-dialog").hidden = true; ndCtx = null; }
    // Which of the two places the list fills. The list changes with it, so it starts a fresh search.
    function ndSetSlot(slot) {
      ndCtx.typing = false;
      if (ndCtx.slot !== slot) { ndCtx.slot = slot; ndCtx.query = ""; ndCtx.results = []; ndRunSearch(); }
      $(`[data-nd-slot="${slot}"]`)?.focus({ preventScroll: true });
    }
    function ndRemove(which) {
      const left = which === "first" ? ndCtx.partner : ndCtx.picked;
      ndCtx.partner = null;
      ndCtx.picked = left && canBeCommander(left) ? left : null; // a Background can't stay alone
      ndCtx.slot = "";
      ndSetSlot(canHaveSecondCommander(ndCtx.picked) ? "second" : "first");
      ndLoadThemes();
    }
    function pickCommander(card) {
      const scroller = $(".nd-main");
      const keep = scroller ? scroller.scrollTop : 0;
      if (ndCtx.slot === "second") ndCtx.partner = card;
      else {
        ndCtx.picked = card;
        if (!commanderPairing(card, ndCtx.partner)) ndCtx.partner = null;
        ndCtx.name = frontFaceName(card.name).split(",")[0];
      }
      ndCtx.typing = false;
      const loading = ndLoadThemes();
      if ($(".nd-main")) $(".nd-main").scrollTop = keep;
      return loading;
    }
    async function ndLoadThemes() {
      const lead = ndCommander();
      ndCtx.themes = []; ndCtx.numDecks = 0;
      renderNewDeck();
      if (!lead) return;
      try {
        const d = await edhrecPage(lead.name);
        if (ndCtx && ndCommander()?.id === lead.id) {
          ndCtx.themes = (d.themes || []).filter((t) => !/companion/i.test(t.slug));
          ndCtx.numDecks = d.numDecks || 0;
          const s = $(".nd-main"), top = s ? s.scrollTop : 0;
          renderNewDeck();
          if ($(".nd-main")) $(".nd-main").scrollTop = top;
        }
      } catch { /* themes are a nice-to-have */ }
    }
    function createFromNewDeck(mode) {
      const picks = [ndCtx.picked, ndCtx.partner].filter(Boolean), card = picks[0];
      let deck = ndCtx.deck;
      if (!card && !ndCtx.had) return;
      if (!deck) {
        deck = createFolder(($("#nd-name")?.value || ndCtx.name || frontFaceName(card.name)).trim());
        if (!deck) return;
      }
      // A copy the deck already has (another printing, or one in Candidates) is used instead of adding a second.
      const here = getFolderCards(deck.id), before = commanderParts(deckCommanderOf(deck));
      const cards = picks.map((c) => here.find((x) => commanderKey(x.name) === commanderKey(c.name)) || c);
      cards.filter((c) => !here.includes(c)).forEach((c) => setCardFolder(c, deck.id, true));
      const out = before.filter((c) => !cards.some((x) => x.id === c.id));
      if (cards.map((c) => c.id).join() !== before.map((c) => c.id).join()) {
        setDeckCommanders(deck.id, cards, out.length ? `${out.map(commanderFront).join(" and ")} ${out.length > 1 ? "are no longer commanders and stay" : "is no longer a commander and stays"} in the deck.` : "");
      }
      state.activeFolder = deck.id;
      state.addingClosed = false;
      closeNewDeck();
      if (state.activeTab !== "saved") setActiveTab("saved");
      renderFolderRail();
      renderSavedCards();
      if (mode === "fill") openAutofill(deck, deckCommanderOf(deck));
    }
    document.addEventListener("click", (e) => {
      const dlg = $("#nd-dialog");
      if (!dlg || dlg.hidden || !ndCtx) return;
      const t = e.target;
      if (t === dlg || t.closest("[data-nd-close]")) { closeNewDeck(); return; }
      const own = t.closest("[data-nd-owned]");
      if (own) { ndCtx.ownedOnly = own.dataset.ndOwned === "1"; renderNewDeck(); return; }
      const pick = t.closest("[data-nd-pick]");
      if (pick) {
        const id = pick.dataset.ndPick;
        const card = [...ndCtx.results, ...ownedCommanders(ndCtx.query), ...deckSeconds(ndCtx.query)].find((c) => c.id === id);
        if (card) pickCommander(card);
        return;
      }
      const slot = t.closest("[data-nd-slot]"), remove = t.closest("[data-nd-remove]");
      if (slot) { ndSetSlot(slot.dataset.ndSlot); return; }
      if (remove) { ndRemove(remove.dataset.ndRemove); return; }
      const create = t.closest("[data-nd-create]");
      if (create && !create.disabled) createFromNewDeck(create.dataset.ndCreate);
    });
    document.addEventListener("input", (e) => {
      if (!ndCtx) return;
      if (e.target.id === "nd-name") { ndCtx.name = e.target.value; return; }
      if (e.target.id !== "nd-q") return;
      ndCtx.query = e.target.value;
      ndCtx.typing = true;
      clearTimeout(ndSearchTimer);
      ndSearchTimer = setTimeout(ndRunSearch, 350);
    });
    document.addEventListener("keydown", (e) => {
      const dlg = $("#nd-dialog");
      if (dlg && !dlg.hidden && e.key === "Escape") closeNewDeck();
    });

    // ═══ Autofill (dialog: setup → preview → add) ═══════════════════════
    // Candidates come from EDHREC (the commander page, chosen theme pages, and the budget
    // page), checked against Scryfall for colour identity, legality, price, Game Changer
    // status and role. Free: no AI.
    const AF_OPTS_KEY = "autofill_opts";
    const afOpts = (() => {
      const d = { themes: [], budget: 50, cap: "", ownedFirst: true, onlyOwned: false };
      try { return { ...d, ...JSON.parse(localStorage.getItem(AF_OPTS_KEY) || "{}"), themes: [] }; } catch { return d; }
    })();
    let afCtx = null; // { deck, commander, folderId, themes, plan, basics, stage }

    async function edhrecPage(commanderName, page = null) {
      const r = await fetch(`/api/edhrec/commander?name=${encodeURIComponent(commanderName)}${page ? `&page=${encodeURIComponent(page)}` : ""}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't reach EDHREC.");
      return d;
    }
    // `strict` throws when a request fails, so a missing name really means there is no such card.
    async function scryfallByNames(names, { strict = false } = {}) {
      const byName = new Map();
      const uniq = [...new Set(names)];
      for (let i = 0; i < uniq.length; i += 75) {
        const res = await fetch("https://api.scryfall.com/cards/collection", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifiers: uniq.slice(i, i + 75).map((n) => ({ name: n })) }),
        });
        if (!res.ok && strict) throw new Error("Scryfall didn't answer.");
        if (res.ok) ((await res.json()).data || []).forEach((c) => {
          byName.set(c.name.toLowerCase(), c);
          byName.set(frontFaceName(c.name).toLowerCase(), c);
        });
        if (i + 75 < uniq.length) await new Promise((r) => setTimeout(r, 110));
      }
      return byName;
    }
    function cardRoles(card) {
      const prof = profileCache.get(cardOracleId(card));
      return prof ? rolesFromProfile(card, prof) : classifyRoleCard(card);
    }

    async function buildAutofillPlan() {
      const { deck, commander, folderId } = afCtx;
      const all = getFolderCards(folderId);
      const main = all.filter((c) => !isMaybe(folderId, c.id));
      const colors = deckColors(main, commander);
      const s = computeDeckStats(main, folderId);
      const review = deckReviewCache[folderId]?.data;
      const profile = effectiveDeckProfile(Array.isArray(review?.identityTags) ? review.identityTags : []);
      const counts = countsFromRoleDetails(detectRoleDetails(main, folderId, profilesFromCache(main)));
      const needs = autofillNeeds({ total: s.total, lands: s.lands, counts, profile, themeCount: afOpts.themes.length });

      // EDHREC lists: commander page, chosen themes, and the budget page when money is tight.
      const pages = [{ page: null }, ...afOpts.themes.map((t) => ({ page: t, theme: t }))];
      if (Number(afOpts.budget) > 0 && Number(afOpts.budget) <= 150) pages.push({ page: "budget" });
      const lists = await Promise.all(pages.map((p) => edhrecPage(commander.name, p.page).then((d) => ({ ...p, cards: d.cards || [] })).catch(() => ({ ...p, cards: [] }))));
      const names = lists.flatMap((l) => l.cards.map((c) => c.name));
      const byName = await scryfallByNames(names);
      const gcSet = await loadGameChangers();
      const inDeck = new Set(all.map((c) => frontFaceName(c.name).toLowerCase()));

      // One candidate per (list, card); `fit` drops off-colour, illegal and in-deck cards.
      // Price: EUR (or foil), else USD converted; null = unknown (only taken when owned).
      const afPrice = (card) => {
        const eur = priceNum(card);
        if (eur != null) return eur;
        const usd = parseFloat(card.prices?.usd ?? card.prices?.usd_foil);
        return Number.isFinite(usd) ? usd * 0.92 : null;
      };
      const cand = (e, card, themed = false) => ({
        name: card.name, card, eur: afPrice(card), owned: ownedQty(collectionIndex, card) > 0,
        // Theme steps rank by synergy (theme-specific), others by how often it's played.
        score: themed ? (e.synergy || 0) * 100 + (e.inclusion || 0) * 30 : (e.inclusion || 0) * 100 + (e.synergy || 0) * 40,
        gc: card.game_changer === true || gcSet.has(frontFaceName(card.name).toLowerCase()),
        turn: isExtraTurnText(getOracleText(card)),
      });
      const bracket = deckBracket[folderId] || 2;
      const fit = (card) => card && card.legalities?.commander === "legal"
        && (card.color_identity || []).every((c) => colors.includes(c))
        && !inDeck.has(frontFaceName(card.name).toLowerCase()) && !isCommanderIn(commander, card)
        && (bracket >= 5 || !detectMassLandDenial([card]));
      const fromList = (l) => l.cards.map((e) => [e, byName.get(e.name.toLowerCase())]).filter(([, c]) => fit(c));
      const main_ = lists.filter((l) => !l.theme);
      const nonland = main_.flatMap(fromList).filter(([, c]) => !playableAsLand(c));
      const byRole = (role) => nonland.filter(([, c]) => cardRoles(c)[role]).map(([e, c]) => cand(e, c));

      const themeSteps = afOpts.themes.map((t, i) => {
        const l = lists.find((x) => x.theme === t);
        const per = Math.floor(needs.theme / afOpts.themes.length) + (i < needs.theme % afOpts.themes.length ? 1 : 0);
        const name = afCtx.themes.find((x) => x.slug === t)?.name || t;
        return { key: `theme:${t}`, label: `Theme · ${name}`, target: `${per}`, need: per, pool: l ? fromList(l).filter(([, c]) => !playableAsLand(c)).map(([e, c]) => cand(e, c, true)) : [] };
      });
      // Non-basic lands: the more colours, the more duals; basics fill the rest to 100.
      const nbShare = colors.length >= 3 ? 0.75 : colors.length === 2 ? 0.55 : 0.2;
      const landPool = lists.flatMap(fromList).filter(([, c]) => playableAsLand(c) && !isBasicLand(c))
        .map(([e, c]) => {
          const base = cand(e, c);
          const makesColour = landColors(c).size > 0; // fetches count as every colour
          return { ...base, score: base.score - (landEntersTapped(getOracleText(c)) ? 15 : 0) - (makesColour ? 0 : 40) };
        });
      const steps = [
        { key: "ramp", label: "Ramp", target: `+${needs.ramp}`, need: needs.ramp, pool: byRole("ramp") },
        { key: "draw", label: "Card draw", target: `+${needs.draw}`, need: needs.draw, pool: byRole("draw") },
        { key: "removal", label: "Removal", target: `+${needs.removal}`, need: needs.removal, pool: byRole("removal") },
        { key: "wipes", label: "Board wipes", target: `+${needs.wipes}`, need: needs.wipes, pool: byRole("wipes") },
        ...themeSteps,
        { key: "rest", label: "Rest · most played for this commander", target: `${needs.rest}`, need: needs.rest, pool: nonland.map(([e, c]) => cand(e, c)) },
        { key: "lands", label: "Non-basic lands", target: `${Math.round(needs.lands * nbShare)}`, need: Math.round(needs.lands * nbShare), pool: landPool, land: true },
      ].filter((st) => st.need > 0);
      const room = bracketRoom(bracket, {
        gcNames: main.filter((c) => gcSet.has(frontFaceName(c.name).toLowerCase())).map((c) => c.name),
        extraTurns: main.filter((c) => isExtraTurnText(getOracleText(c))).length,
      });
      const plan = planAutofill({
        steps,
        budget: Number(afOpts.budget) > 0 ? Number(afOpts.budget) : Infinity,
        cap: Number(afOpts.cap) > 0 ? Number(afOpts.cap) : Infinity,
        onlyOwned: afOpts.onlyOwned, ownedFirst: afOpts.ownedFirst,
        gcAllowance: room.gc, fastAllowance: room.fast, turnAllowance: room.turns,
        backfill: { label: "Backfill · other good fits", pool: [...nonland.map(([e, c]) => cand(e, c)), ...lists.filter((l) => l.theme).flatMap(fromList).filter(([, c]) => !playableAsLand(c)).map(([e, c]) => cand(e, c, true))] },
      });

      // Basics to reach 100, split by the colour symbols of the finished deck.
      const after = s.total + plan.added;
      const basicsNeed = colors.length ? Math.max(0, 100 - after) : 0;
      const pips = {};
      colors.forEach((c) => { pips[c] = 0; });
      [...main, ...plan.steps.flatMap((st) => st.picks.map((p) => p.card))].forEach((c) => {
        if (!playableAsLand(c)) Object.entries(coloredPipCounts(c)).forEach(([col, n]) => { if (col in pips) pips[col] += n; });
      });
      const split = suggestBasicSplit(pips, basicsNeed);
      const basicCards = Object.keys(split).length ? await scryfallByNames(Object.keys(split).map((c) => BASIC_OF[c])) : new Map();
      const basics = Object.entries(split).filter(([, n]) => n > 0).map(([c, n]) => ({ color: c, qty: n, card: basicCards.get(BASIC_OF[c].toLowerCase()) })).filter((b) => b.card);
      return { plan, basics, colors };
    }

    function afSetupHtml() {
      const strategy = afCtx.themes.filter((t) => !/companion/i.test(t.slug)).slice(0, 14);
      const restrict = afCtx.themes.filter((t) => /companion/i.test(t.slug));
      const bracketNote = {
        3: "Bracket 3 deck: up to 3 Game Changers in total, no fast mana.",
        4: "Bracket 4 deck: up to 6 Game Changers in total, 3 of them fast mana.",
        5: "Bracket 5 deck: no limit on Game Changers.",
      }[deckBracket[afCtx.folderId]] || "No Game Changers, so the deck stays bracket 2.";
      return `<div class="af">
        <div class="af-sec"><div class="da-h">Themes · from EDHREC decks for ${esc(frontFaceName(afCtx.commander.name))}</div>
          <div class="af-themes">${strategy.length ? strategy.map((t) => `<button type="button" class="af-theme${afOpts.themes.includes(t.slug) ? " on" : ""}" data-af-theme="${esc(t.slug)}">${esc(t.name)}<span>${t.count}</span></button>`).join("") : `<span class="da2-vsub">EDHREC has no themes for this commander yet.</span>`}</div>
          <div class="da2-vsub">Pick up to 3; each adds about 8 cards.${restrict.length ? ` Companion builds (not themes): ${restrict.map((t) => esc(t.name)).join(", ")}.` : ""}</div></div>
        <div class="af-sec"><div class="da-h">Budget · for cards you don't own</div>
          <div class="af-row2">
            <label class="af-field">Total<span class="af-money"><span>€</span><input id="af-budget" type="number" min="0" step="5" value="${esc(String(afOpts.budget))}" placeholder="no limit"></span></label>
            <label class="af-field">Max per card (optional)<span class="af-money"><span>€</span><input id="af-cap" type="number" min="0" step="1" value="${esc(String(afOpts.cap))}" placeholder="no cap"></span></label>
          </div></div>
        <div class="af-sec"><div class="da-h">Options</div><div class="af-toggles">
          ${(() => {
            const src = afOpts.onlyOwned ? "only" : afOpts.ownedFirst ? "first" : "any";
            const opt = (v, label) => `<button type="button" role="radio" aria-checked="${src === v}" tabindex="${src === v ? 0 : -1}" data-af-src="${v}">${label}</button>`;
            const help = { any: "Any card can be picked; your collection gets no preference.", first: "Cards you own count as free and are picked before others.", only: "Only cards from your collection; slots it can't fill stay open." }[src];
            return `<div class="af-src"><span class="af-src-l" id="af-src-l">Cards to use</span><div class="seg-control" role="radiogroup" aria-labelledby="af-src-l">${opt("any", "Any cards")}${opt("first", "Mine first")}${opt("only", "Only mine")}</div><small>${help}</small></div>`;
          })()}
          <div class="da2-vsub">${bracketNote}</div>
        </div></div>
      </div>`;
    }
    function afPreviewHtml() {
      const { plan, basics } = afCtx;
      const basicCount = basics.reduce((n, b) => n + b.qty, 0);
      const added = plan.added + basicCount;
      const rows = plan.steps.map((st, i) => `
        <div class="af-step" data-af-step="${i}" role="button" tabindex="0" aria-expanded="false">
          <span class="nm">${esc(st.label)}${st.short ? ` <span class="short">${st.short} short</span>` : ""}</span>
          <span class="own">${st.picks.filter((p) => p.owned).length} owned</span>
          <span class="ct">+${st.picks.length}</span>
        </div>
        <div class="af-step-cards" hidden>${st.picks.map((p) => `<span class="af-cc${p.owned ? " owned" : ""}" data-card="${esc(p.name)}">${esc(p.name)}<em>${p.owned ? "owned" : `€${p.cost.toFixed(2)}`}</em></span>`).join("") || `<span class="da2-vsub">Nothing fit the budget and filters.</span>`}</div>`).join("");
      const basicsRow = basicCount ? `<div class="af-step static"><span class="nm">Basic lands · ${basics.map((b) => `${b.qty} ${BASIC_OF[b.color]}`).join(", ")}</span><span class="own">basic</span><span class="ct">+${basicCount}</span></div>` : "";
      const budgetTxt = Number(afOpts.budget) > 0 ? `€${Number(afOpts.budget).toFixed(0)}` : "no limit";
      // Spell slots nothing filled (after backfill) end up as extra basic lands — say so.
      const spellGap = plan.steps.filter((st) => st.key !== "lands" && st.key !== "backfill").reduce((n, st) => n + st.short, 0)
        - (plan.steps.find((st) => st.key === "backfill")?.picks.length || 0);
      const shortNote = spellGap > 0
        ? `<div class="af-warn">${spellGap} spell slot${spellGap === 1 ? "" : "s"} couldn't be filled ${afOpts.onlyOwned ? "from your collection" : `within ${budgetTxt}`}, so they'll be extra basic lands. Raise the budget${afOpts.onlyOwned ? ", turn off Only cards I own," : ""} or add a theme for more options.</div>`
        : "";
      return `<div class="af">
        <div class="af-total"><div><span>Adds</span><b>${added}</b></div><div><span>Owned</span><b class="good">${plan.owned}</b></div><div><span>To buy</span><b>€${plan.spent.toFixed(2)}</b></div><div><span>Budget</span><b>${budgetTxt}</b></div></div>
        <div class="af-steps">${rows}${basicsRow}</div>
        ${shortNote}
        <div class="da2-vsub">Click a step to see its cards. Over-budget picks were replaced by the next-best card.</div>
      </div>`;
    }
    function renderAutofill() {
      const body = $("#af-body");
      if (!body || !afCtx) return;
      $("#af-stage").innerHTML = afCtx.stage === "setup" ? "<b>1 Setup</b> · 2 Preview" : "1 Setup · <b>2 Preview</b>";
      if (afCtx.stage === "loading") { body.innerHTML = `<div class="da2-vsub">${esc(afCtx.loadingText || "Loading…")}</div>`; return; }
      if (afCtx.stage === "error") { body.innerHTML = `<div class="da2-vsub">${esc(afCtx.error)}</div><div class="af-foot"><button class="btn-plain" type="button" data-af-close>Close</button></div>`; return; }
      const preview = afCtx.stage === "preview";
      const n = preview ? afCtx.plan.added + afCtx.basics.reduce((a, b) => a + b.qty, 0) : 0;
      body.innerHTML = (preview ? afPreviewHtml() : afSetupHtml()) + (preview
        ? `<div class="af-foot"><button class="btn-plain" type="button" data-af-go="setup">Back</button><button class="af-primary" type="button" data-af-apply ${n ? "" : "disabled"}>Add ${n} cards</button></div>`
        : `<div class="af-foot"><button class="btn-plain" type="button" data-af-close>Cancel</button><button class="af-primary" type="button" data-af-go="preview">Preview fill</button></div>`);
    }
    async function openAutofill(deck, commander) {
      const dlg = $("#af-dialog");
      if (!commander) { showToast("Set a commander first: press the crown on a card that can lead the deck."); return; }
      afCtx = { deck, commander, folderId: deck.id, themes: [], stage: "loading", loadingText: "Loading themes from EDHREC…" };
      afOpts.themes = [];
      dlg.hidden = false;
      renderAutofill();
      try {
        afCtx.themes = (await edhrecPage(commander.name)).themes || [];
        afCtx.stage = "setup";
      } catch (err) {
        afCtx.stage = "error"; afCtx.error = err.message;
      }
      renderAutofill();
      dlg.querySelector("button, [tabindex]")?.focus();
    }
    function closeAutofill() { $("#af-dialog").hidden = true; afCtx = null; }
    async function previewAutofill() {
      try { lsSet(AF_OPTS_KEY, JSON.stringify({ ...afOpts, themes: [] })); } catch {}
      afCtx.stage = "loading"; afCtx.loadingText = "Picking cards… (EDHREC + Scryfall)";
      renderAutofill();
      try {
        Object.assign(afCtx, await buildAutofillPlan());
        afCtx.stage = "preview";
      } catch (err) {
        afCtx.stage = "error"; afCtx.error = `Autofill failed: ${err.message || "network error"}`;
      }
      renderAutofill();
    }
    function applyAutofill() {
      const { plan, basics, folderId } = afCtx;
      const added = plan.steps.flatMap((st) => st.picks.map((p) => p.card)).filter((c) => !cardFolders(c.id).includes(folderId));
      added.forEach((c) => setCardFolder(c, folderId, true));
      const basicPrev = [];
      basics.forEach(({ card, qty }) => {
        const had = cardFolders(card.id).includes(folderId);
        const prevQty = had ? cardQty(folderId, card.id) : 0;
        basicPrev.push({ card, had, prevQty });
        if (!had) setCardFolder(card, folderId, true);
        setCardQty(folderId, card.id, prevQty + qty);
      });
      const n = added.length + basics.reduce((a, b) => a + b.qty, 0);
      const spent = plan.spent;
      closeAutofill();
      renderFolderRail();
      renderSavedCards();
      showToast(`Added ${n} cards (${plan.owned} owned · €${spent.toFixed(2)} to buy)`, {
        actionLabel: "Undo",
        ms: 12000,
        onAction: () => {
          added.forEach((c) => setCardFolder(c, folderId, false));
          basicPrev.forEach(({ card, had, prevQty }) => { if (had) setCardQty(folderId, card.id, prevQty); else setCardFolder(card, folderId, false); });
          renderFolderRail();
          renderSavedCards();
        },
      });
    }
    // Delegated dialog wiring (the dialog markup lives at the end of <body>).
    document.addEventListener("click", (e) => {
      const dlg = $("#af-dialog");
      if (!dlg || dlg.hidden || !afCtx) return;
      const t = e.target;
      if (t === dlg || t.closest("[data-af-close]")) { closeAutofill(); return; }
      const theme = t.closest("[data-af-theme]");
      if (theme) {
        const slug = theme.dataset.afTheme;
        if (afOpts.themes.includes(slug)) afOpts.themes = afOpts.themes.filter((x) => x !== slug);
        else if (afOpts.themes.length < 3) afOpts.themes = [...afOpts.themes, slug];
        renderAutofill();
        return;
      }
      const src = t.closest("[data-af-src]");
      if (src) { const v = src.dataset.afSrc; afOpts.onlyOwned = v === "only"; afOpts.ownedFirst = v !== "any"; renderAutofill(); dlg.querySelector(`[data-af-src="${v}"]`)?.focus(); return; }
      const go = t.closest("[data-af-go]");
      if (go) { if (go.dataset.afGo === "preview") previewAutofill(); else { afCtx.stage = "setup"; renderAutofill(); } return; }
      const step = t.closest("[data-af-step]");
      if (step) { const list = step.nextElementSibling; if (list) { list.hidden = !list.hidden; step.setAttribute("aria-expanded", String(!list.hidden)); } return; }
      const cc = t.closest(".af-cc[data-card]");
      if (cc) { openCardByName(cc.dataset.card); return; }
      if (t.closest("[data-af-apply]")) applyAutofill();
    });
    document.addEventListener("input", (e) => {
      if (e.target.id === "af-budget") afOpts.budget = e.target.value;
      if (e.target.id === "af-cap") afOpts.cap = e.target.value;
    });
    document.addEventListener("keydown", (e) => {
      const dlg = $("#af-dialog");
      if (!dlg || dlg.hidden) return;
      if (e.key === "Escape") { closeAutofill(); return; }
      if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-af-tg],[data-af-step]")) { e.preventDefault(); e.target.click(); }
    });

    // ═══ Gap chips and the Details panel ═════════════════════════════════
    // What's open, per deck. Full re-renders (profiles or EDHREC arriving, an edit) keep it.
    let daDeckId = null;
    let daDetails = null;   // open Details tab, or null
    let daOpenGap = null;   // key of the fix that is open in What to fix
    let daOffered = new Map(); // gap key -> the cards offered while that fix is open
    let daLastGap = null;   // { gap, at }: the open fix, so it stays in place once it's on target
    let daAllChecks = false, daManaMore = false; // the two "show more" sections
    let daTurnsOpen = new Set(); // turns whose full card list is showing
    let daTurnsPaint = null; // redraws the turns from the last simulation, so the numbers don't move
    let gapCtx = null;      // { deck, folderId, commander, colors, gaps, trim, items, total, swaps }
    const DA_TABS = [["fix", "What to fix"], ["mana", "Mana and draws"], ["synergy", "Synergy"], ["ai", "AI review"]];
    function resetDeckPanel(folderId) { daDeckId = folderId; daDetails = daOpenGap = daLastGap = null; daOffered = new Map(); daAllChecks = false; }

    function gapChipsHtml(gaps, items) {
      const chip = (g) => `<button type="button" class="gc-chip" data-gap="${g.key}" aria-controls="gc-details">${esc(g.label)}${g.n ? ` <b>${g.kind === "cut" ? "−" : "+"}${g.n}</b>` : ""}</button>`;
      const t = targetCount(items), all = t.ok === t.all;
      return `${gaps.map(chip).join("")}
        <button type="button" class="gc-chip gc-ok${all ? " all" : ""}" data-details="checks" aria-controls="gc-details">${icon("check")}${all ? "Every target met" : `${t.ok} of ${t.all} on target`}</button>
        <button type="button" class="gc-more" data-details="" aria-controls="gc-details">Details${icon("chevron-down")}</button>`;
    }

    // ── Cards for an "add" chip ─────────────────────────────────────────
    // This commander's EDHREC cards first, topped up with the most-played cards that do the
    // job. No AI. Loaded the first time a chip is opened, then kept for the session.
    const edhrecCardCache = new Map(); // commander slug -> promise of [{ e, card }]
    function edhrecFullCards(commanderName) {
      const slug = commanderSlug(commanderName);
      if (!edhrecCardCache.has(slug)) {
        const p = (async () => {
          const entry = edhrecCache.get(slug);
          const list = (entry?.status === "ready" ? entry.data : await edhrecPage(commanderName)).cards || [];
          const byName = await scryfallByNames(list.map((c) => c.name));
          const out = list.map((e) => ({ e, card: byName.get(String(e.name).toLowerCase()) })).filter((x) => x.card);
          if (list.length && !out.length) throw new Error("Couldn't load the cards.");
          return out;
        })();
        edhrecCardCache.set(slug, p);
        p.catch(() => edhrecCardCache.delete(slug));
      }
      return edhrecCardCache.get(slug);
    }
    const gapQuery = (key) => (key === "lands" ? "t:land -t:basic" : key === "cheap" ? "-t:land mv<=2" : key === "fill" ? "-t:land" : ROLE_SEARCH[key]);
    // Judged the same way the targets count cards, so adding one always moves its chip.
    function fillsGap(key, card) {
      if (isBasicLand(card)) return false;
      if (key === "lands") return playableAsLand(card);
      if (isLandCard(card)) return false;
      if (key === "fill") return true;
      if (key === "cheap") return Number(card.cmc || 0) <= 2;
      return Boolean(cardRoles(card)[key]);
    }
    const gapPools = new Map(); // "commander|colours|gap" -> { status, list }
    const gapPoolKey = (gap, ctx) => `${ctx.commander ? commanderSlug(ctx.commander.name) : ""}|${ctx.colors.join("")}|${gap.key}`;
    async function scryfallCards(q) {
      const r = await fetch(`https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&order=edhrec&unique=cards`);
      if (r.status === 404) return []; // no matches
      if (!r.ok) throw new Error("Scryfall didn't answer.");
      return (await r.json()).data || [];
    }
    async function loadGapPool(gap, ctx) {
      const q = `${gapQuery(gap.key)} id<=${ctx.colors.join("").toLowerCase() || "c"} f:commander game:paper`;
      const nameOf = (c) => edhrecNameKey(c.name);
      let failed = null;
      const quiet = (p) => p.catch((e) => { failed = e; return []; });
      const [popular, edh] = await Promise.all([quiet(scryfallCards(q)), ctx.commander ? quiet(edhrecFullCards(ctx.commander.name)) : []]);
      let list = edh.filter((x) => fillsGap(gap.key, x.card));
      if (ROLE_KEYS.includes(gap.key) && list.length) {
        // Reading a card's text alone mistakes some cards (a land search for a tutor), so a role
        // suggestion also has to carry that job's tag on Scryfall. Checks the best 40, by name.
        const have = new Set(getFolderCards(ctx.folderId).map(nameOf));
        const best = rankAdds(list.filter((x) => !have.has(nameOf(x.card))).map((x) => ({ ...x, owned: ownedQty(collectionIndex, x.card) > 0 }))).slice(0, 40);
        const names = best.map((x) => `!"${frontFaceName(x.card.name).replace(/"/g, "")}"`);
        const tagged = await Promise.all([names.slice(0, 20), names.slice(20)].filter((n) => n.length).map((n) => quiet(scryfallCards(`${gapQuery(gap.key)} (${n.join(" or ")})`))));
        const ok = new Set(tagged.flat().map(nameOf));
        list = best.filter((x) => ok.has(nameOf(x.card)));
      }
      const seen = new Set(list.map((x) => nameOf(x.card)));
      popular.forEach((card) => { if (!seen.has(nameOf(card)) && fillsGap(gap.key, card)) list.push({ e: null, card }); });
      if (!list.length && failed) throw failed;
      return list;
    }
    function gapPool(gap, ctx) {
      const key = gapPoolKey(gap, ctx);
      let pool = gapPools.get(key);
      if (!pool) {
        pool = { status: "loading", list: [] };
        gapPools.set(key, pool);
        loadGapPool(gap, ctx).then((list) => { pool.status = "ready"; pool.list = list; }, () => { pool.status = "error"; }).then(() => renderFixes());
      }
      return pool;
    }
    // { status, cards: [{ card, why, owned }] }, best first.
    function gapSuggestions(gap, ctx) {
      if (gap.kind === "cut") {
        const { budget } = ctx.trim;
        const list = gap.key === "cut" ? trimSuggested(budget, ctx.trim)
          : gap.key === "expensive" ? trimCandidates("__all", ctx.trim).filter((x) => Number(x.card.cmc || 0) >= 6)
          : trimCandidates(gap.key, ctx.trim);
        return { status: "ready", cards: list.filter((x) => !isBasicLand(x.card)) };
      }
      const pool = gapPool(gap, ctx);
      if (pool.status !== "ready") return { status: pool.status, cards: [] };
      const inDeck = new Set(getFolderCards(ctx.folderId).map((c) => edhrecNameKey(c.name))); // Candidates too
      const bracket = deckBracket[ctx.folderId] || 2;
      const fits = (c) => c.legalities?.commander === "legal" && !inDeck.has(edhrecNameKey(c.name))
        && (c.color_identity || []).every((x) => ctx.colors.includes(x))
        && (bracket >= 4 || c.game_changer !== true) && (bracket >= 5 || !detectMassLandDenial([c])); // never raise the bracket by surprise
      const ranked = rankAdds(pool.list.filter((x) => fits(x.card)).map((x) => ({ ...x, owned: ownedQty(collectionIndex, x.card) > 0 })));
      return { status: "ready", cards: ranked.map((x) => ({
        card: (x.owned && collectionIndex.byOracle.get(cardOracleId(x.card))?.card) || x.card,
        owned: x.owned,
        why: x.e ? `in ${Math.round((x.e.inclusion || 0) * 100)}% of ${x.e.from || frontFaceName(ctx.commander.name)} decks` : "widely played",
      })) };
    }
    // Why these cards: name the job you have too much of, when it explains most of the list.
    function cutReason(gap, shown, ctx) {
      if (gap.key !== "cut") return gap.why;
      const top = ctx.trim.budget.rows.filter((r) => r.action === "cut" && GAP_COPY[r.key])
        .map((r) => ({ r, m: shown.filter((x) => trimInRow(r.key, x.card, ctx.trim)).length })).sort((a, b) => b.m - a.m)[0];
      return top && top.m * 2 >= shown.length
        ? `You have ${top.r.have} ${GAP_COPY[top.r.key].many} and ${targetRange(top.r.lo, top.r.hi)} is plenty, so most of these are ${GAP_COPY[top.r.key].many}.`
        : "These help your plan least.";
    }
    function artCropOf(card) {
      const uris = card.image_uris || card.card_faces?.[0]?.image_uris;
      return uris ? cachedImg(uris.art_crop || (uris.normal || "").replace("/normal/", "/art_crop/")) || "" : "";
    }
    let gapShown = []; // the cards in the open fix, in order
    const gapDone = (gap, ctx) => (card) => (gap.kind === "cut" ? isMaybe(ctx.folderId, card.id) : cardFolders(card.id).includes(ctx.folderId) && !isMaybe(ctx.folderId, card.id));
    function gapTrayHtml(gap, ctx) {
      const { status, cards } = gapSuggestions(gap, ctx), cut = gap.kind === "cut", done = gapDone(gap, ctx);
      gapShown = keepOffered(daOffered.get(gap.key) || [], cards, done, gap.met ? 0 : gapTileCount(gap));
      daOffered.set(gap.key, gapShown);
      const open = gapShown.filter((x) => !done(x.card)).length, n = Math.min(gap.n, open);
      const extra = `${cut ? "" : `<button type="button" class="gc-link" data-gap-search>Search for others</button>`}${gap.key === "fill" ? `<button type="button" class="gc-link" data-gap-autofill>Autofill the rest</button><button type="button" class="gc-link" id="gc-staples" data-gap-staples>Add staples</button>` : ""}`;
      const foot = (go = "") => (go || extra ? `<div class="dt-acts">${go}${extra}${cut ? `<span class="gc-note">Cuts go to Candidates</span>` : ""}</div>` : "");
      if (!gapShown.length && status === "loading") return `<div class="gc-picks" role="status" aria-label="Finding cards">${Array.from({ length: 4 }, () => `<div class="fx-sk"></div>`).join("")}</div>`;
      if (!gapShown.length && status === "error") return `<div class="gc-err" role="alert">Couldn't load suggestions.<button type="button" class="dt-alt" data-gap-retry>Try again</button></div>${foot()}`;
      if (!gapShown.length) return `<p class="dt-sub">${cut ? "Nothing left to suggest. Pinned cards and your commander are never offered." : "You've used every suggestion here."}</p>${foot()}`;
      const verb = cut ? "Cut" : "Add";
      const tile = (x) => {
        const on = done(x.card), name = escAttr(x.card.name), price = priceNum(x.card);
        return `<div class="fx-card${on ? " on" : ""}">
          <button type="button" class="dt-card" data-pick="${escAttr(x.card.id)}" aria-label="Show ${name}"><img src="${escAttr(getCardImage(x.card))}" alt="" loading="lazy"></button>
          <b>${esc(frontFaceName(x.card.name))}</b>
          <p>${esc(x.why)}${cut ? "" : x.owned ? ` · <span class="own">you own it</span>` : price ? ` · €${price.toFixed(2)}` : ""}</p>
          <button type="button" class="${on ? "dt-alt" : "gc-btn"}" data-gap-one="${escAttr(x.card.id)}" aria-pressed="${on}" aria-label="${verb} ${name}"${cut && gap.met && !on ? " disabled" : ""}>${on ? `${icon("check")}${cut ? "Cut" : "Added"}` : verb}</button></div>`;
      };
      return `${cut ? `<p class="dt-sub fx-why">${esc(cutReason(gap, gapShown, ctx))}</p>` : ""}
        <div class="gc-picks">${gapShown.map(tile).join("")}</div>
        ${foot(!gap.met && n > 1 ? `<button type="button" class="dt-alt" data-gap-go>${verb} the first ${n}</button>` : "")}`;
    }
    // The open fix. Once it's on target it is no longer a gap, but it stays open so you can see and undo what you did.
    const currentGap = () => gapCtx?.gaps.find((g) => g.key === daOpenGap) || (daOpenGap && daLastGap?.gap.key === daOpenGap ? { ...daLastGap.gap, n: 0, met: true } : null);
    const countWord = (n) => ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"][n] || String(n);
    function fixesHtml(ctx) {
      const { gaps, items, total } = ctx, others = otherChecks(items, gaps, total), open = currentGap(), left = gaps.length + others.length;
      const at = gaps.findIndex((g) => g.key === daOpenGap);
      if (at >= 0) daLastGap = { gap: gaps[at], at };
      const rows = gaps.slice();
      if (open?.met) rows.splice(Math.min(daLastGap.at, rows.length), 0, open);
      const count = (g) => { const it = items.find((x) => x.key === g.key); return `${esc(it ? it.valueLabel : total)} / ${fmtGapNum(g.want)}`; };
      const row = (g) => {
        if (g.kind === "mana") return `<section class="fx"><button type="button" class="fx-head" data-go-tab="mana"><b>${esc(g.label)}</b><span>See which lands to change in Mana and draws.</span><em aria-hidden="true">›</em></button></section>`;
        const on = g.key === daOpenGap, why = g.kind === "cut" ? (g.key === "cut" ? "A Commander deck is exactly 100 cards." : g.why) : g.key === "fill" && !ctx.commander ? "The most-played cards in your colours that you don't have in yet." : g.why;
        return `<section class="fx${on ? " open" : ""}${g.met ? " done" : ""}">
          <button type="button" class="fx-head" data-need="${g.key}" aria-expanded="${on}"><b>${esc(g.met ? `${g.label}: on target` : g.title)}</b><span>${esc(why)}</span><em>${count(g)}</em></button>
          ${on ? `<div class="fx-body">${gapTrayHtml(g, ctx)}</div>` : ""}</section>`;
      };
      const both = ["interaction", "removal"].every((k) => gaps.some((g) => g.key === k && g.kind === "add"));
      return `<h2>${left ? `${countWord(left)} thing${left === 1 ? "" : "s"} to fix` : "Every target is met"}</h2>
        ${both ? `<p class="dt-sub">Instant removal counts towards two of these at once, so start there.</p>` : ""}
        <div class="fx-list">${rows.map(row).join("")}${others.map((it) => `<section class="fx"><div class="fx-head"><b>${esc(it.key === "curve" ? "Average mana value" : it.label)}</b><span>${esc(it.note || (it.status === "low" ? "Lower than this deck wants." : "Higher than this deck wants."))}</span><em>${esc(it.valueLabel)} / ${targetRange(it.lo || 0, it.hi)}</em></div></section>`).join("")}</div>`;
    }
    function renderFixes() {
      const el = $("#fx-needs");
      if (!el || !gapCtx || gapCtx.folderId !== state.activeFolder || daDetails !== "fix") return;
      if (!currentGap()) daOpenGap = null;
      keepPanelPlace(() => { el.innerHTML = fixesHtml(gapCtx); });
    }
    const firstFix = () => gapCtx?.gaps.find((g) => g.kind !== "mana")?.key || null;
    function openGap(key) {
      if (key !== daOpenGap) daOffered.delete(key); // opened afresh: cards you already added drop out
      daOpenGap = key;
      daDetails = "fix";
      syncDeckPanel();
    }
    // @testable synergy begin
    // Which cards work together (/api/synergy). Nothing is sent until the Synergy tab is open. Cards nobody has
    // tagged yet are read by the AI: a few on their own, more than the server's limit only after a click.
    let syn = null; // { sig, phase: "loading" | "tagging" | "ready", data, error, confirm, theme, me, last, more }
    const synCount = (n, what = "card") => `${n} ${what}${n === 1 ? "" : "s"}`;
    function synergyStatusHtml(st) {
      const d = st.data, go = (label, confirm) => ` <button type="button" class="da2-chip muted cta" data-syn-go="${confirm ? "confirm" : "auto"}">${label}</button>`;
      if (st.phase === "loading") return "Finding the links…";
      if (st.phase === "tagging") return `Reading ${synCount(d?.missing || 0, "new card")}…`;
      if (st.error) return `${esc(st.error)}${go("Try again", st.confirm)}`;
      if (!d?.missing) return "";
      const some = `${synCount(d.missing)} ${d.missing === 1 ? "isn't" : "aren't"} included yet.`;
      if (!d.aiAvailable) return `${some} Add an AI key in Settings to include ${d.missing === 1 ? "it" : "them"}.`;
      const price = d.estimate?.usd != null ? ` (≈ $${d.estimate.usd.toFixed(2)})` : "";
      return `${some}${go(`${d.needsConfirmation ? "Read" : "Try"} ${d.missing === 1 ? "it" : "them"}${d.needsConfirmation ? "" : " again"}${price}`, true)}`;
    }
    const synCard = (id) => daCurveCtx?.cards.find((c) => cardOracleId(c) === id) || null;
    // "Krenko makes creature tokens; Impact Tremors rewards having many creatures."
    function synWhy(d, a, b) {
      const at = (id) => d.cards.findIndex((c) => c.id === id), i = at(a), j = at(b), l = d.links.find(([x, y]) => (x === i && y === j) || (x === j && y === i));
      return l ? `${d.cards[l[0]].name} ${d.words[l[2]][0]}; ${d.cards[l[1]].name} ${d.words[l[2]][1]}.` : "";
    }
    function synPartners(d, id) {
      const i = d.cards.findIndex((c) => c.id === id);
      return new Set(d.links.filter((l) => l[0] === i || l[1] === i).map((l) => d.cards[l[0] === i ? l[1] : l[0]].id));
    }
    function synHeadline(themes) {
      const t = themes.slice(0, 3).map((x) => x.plan);
      return t.length ? `Built on ${t.length > 1 ? `${t.slice(0, -1).join(", ")} and ${t[t.length - 1]}` : t[0]}` : "No theme stands out yet";
    }
    // One side of a theme is thin when the other has at least half as many cards again.
    const synThin = (t) => (t.supply.length * 1.5 <= t.use.length ? `Only ${t.supply.length} supply it` : t.use.length * 1.5 <= t.supply.length ? `Only ${t.use.length} use it` : "");
    function synergyHtml(st) {
      if (!st) return "";
      const status = synergyStatusHtml(st), d = st.data, line = `<div class="dt-sub" id="syn-status" role="status"${status ? "" : " hidden"}>${status}</div>`;
      if (!d?.cards.length) return `${line}${st.phase === "ready" && !status ? `<p class="dt-sub">No cards to compare yet.</p>` : ""}`;
      const row = (ids, side) => `<div class="syn-row">${ids.map((id, i) => { const name = d.cards.find((c) => c.id === id)?.name || "", card = synCard(id);
        return `<button type="button" class="dt-card" data-syn-pick="${escAttr(id)}" data-syn-at="${side}${i}" aria-label="${escAttr(name)}" aria-pressed="false">${card ? `<img src="${escAttr(getCardImage(card))}" alt="" loading="lazy">` : `<span>${esc(name)}</span>`}</button>`; }).join("")}</div>`;
      const why = `<div class="syn-why" id="syn-why" role="status"></div>`, t = d.themes[st.theme] || d.themes[0];
      if (!t) return `${line}<h2>${synHeadline([])}</h2><p class="dt-sub">No plan has enough cards behind it. These are all your cards.</p>${why}${row(d.cards.map((c) => c.id), "a")}`;
      const used = new Set(d.themes.flatMap((x) => [...x.supply, ...x.use])), rest = d.cards.filter((c) => !used.has(c.id)).map((c) => c.id);
      return `${line}<h2>${esc(synHeadline(d.themes))}</h2>
        <div class="syn-themes" role="group" aria-label="Themes">${d.themes.map((x, i) => { const thin = synThin(x); return `<button type="button" data-syn-theme="${i}" aria-pressed="${x === t}"><b>${esc(x.title)}</b><span${thin ? ` class="thin"` : ""}>${thin || synCount(new Set([...x.supply, ...x.use]).size)}</span></button>`; }).join("")}</div>
        <div class="syn-flow"><section><h3>${t.supply.length} ${esc(t.supplyText)}</h3>${row(t.supply, "s")}</section><div class="syn-arrow" aria-hidden="true">→</div><section><h3>${t.use.length} ${esc(t.useText)}</h3>${row(t.use, "u")}</section></div>
        ${why}
        ${rest.length ? `<details class="dt-more" data-syn-more${st.more ? " open" : ""}><summary>${synCount(rest.length)} outside these themes</summary><p class="dt-sub">Mana, removal and card draw often land here, so this isn't a cut list.</p>${row(rest, "r")}</details>` : ""}`;
    }
    // Lights up what the pressed card works with, without redrawing the pictures.
    function markSynergy(pane) {
      const d = syn?.data, box = pane.querySelector("#syn-why");
      if (!d || !box) return;
      if (!d.cards.some((c) => c.id === syn.me)) syn.me = syn.last = null;
      const me = syn.me, mates = me ? synPartners(d, me) : new Set(), shown = new Set(), name = (id) => d.cards.find((c) => c.id === id).name;
      pane.classList.toggle("lit", Boolean(me));
      pane.querySelectorAll("[data-syn-pick]").forEach((b) => {
        const id = b.dataset.synPick, on = mates.has(id);
        b.classList.toggle("on", on); b.classList.toggle("me", id === me); b.setAttribute("aria-pressed", String(id === me));
        if (on && !b.closest("details:not([open])")) shown.add(id);
      });
      const open = syn.last || me, text = !me ? "Press a card to see what it works with."
        : syn.last ? esc(synWhy(d, me, syn.last))
        : mates.size ? `<b>${esc(name(me))}</b> works with ${synCount(mates.size)}${shown.size < mates.size ? `, ${shown.size} of them shown here` : ""}. Press a lit one to see why.`
        : `<b>${esc(name(me))}</b> isn't linked to anything else here. It may still earn its place by itself.`;
      box.innerHTML = `<p>${text}</p>${me ? `<button type="button" class="gc-link" data-syn-card="${escAttr(name(open))}">Show ${esc(name(open))}</button><button type="button" class="gc-link" data-syn-clear>Clear</button>` : ""}`;
    }
    function pressSynergy(id) {
      const linked = syn.me && syn.me !== id && synPartners(syn.data, syn.me).has(id);
      if (linked) syn.last = id; else { syn.me = syn.me === id ? null : id; syn.last = null; }
      markSynergy($("#da2-synergy"));
    }
    function paintSynergy() {
      const pane = $("#da2-synergy");
      if (!pane) return;
      keepPanelPlace(() => { pane.innerHTML = synergyHtml(syn); markSynergy(pane); });
    }
    // One request. An answer for a deck that has changed, or isn't open any more, is dropped.
    async function askSynergy(sig, cards, { prepare, confirm = false }) {
      const r = await postJson("/api/synergy", { cards, prepare, confirm }).catch((err) => ({ ok: false, data: { error: err.message } }));
      if (syn?.sig !== sig) return false;
      syn.phase = "ready";
      syn.confirm = confirm;
      if (r.ok) { syn.data = r.data; syn.error = null; } else syn.error = r.data?.error || "Couldn't work out the links.";
      paintSynergy();
      return r.ok;
    }
    async function tagSynergy(sig, cards, confirm) {
      syn.phase = "tagging"; syn.error = null;
      paintSynergy();
      return askSynergy(sig, cards, { prepare: true, confirm });
    }
    async function ensureSynergy(retry = null) {
      if (!daCurveCtx) return;
      const { folderId, cards: all } = daCurveCtx, sig = deckProfilesSig(folderId, all), cards = nonBasicCards(all);
      if (syn?.sig === sig && !retry) return;
      if (syn?.sig !== sig) {
        syn = { sig, phase: "loading", data: null, error: null, confirm: false, theme: 0, me: null, last: null, more: false };
        paintSynergy();
      } else if (syn.phase !== "ready") return;
      if (retry && syn.data) { await tagSynergy(sig, cards, retry === "confirm"); return; }
      syn.phase = "loading"; syn.error = null;
      paintSynergy();
      if (!(await askSynergy(sig, cards, { prepare: false }))) return;
      const d = syn.data;
      if (d.aiAvailable && d.missing > (d.skipped || 0)) await tagSynergy(sig, cards, false);
    }
    // @testable synergy end
    dA.addEventListener("click", (e) => {
      const at = (k) => e.target.closest(`[data-syn-${k}]`), go = at("go"), card = at("card"), pick = at("pick"), theme = at("theme");
      if (go) ensureSynergy(go.dataset.synGo);
      else if (card) openCardByName(card.dataset.synCard);
      else if (pick) pressSynergy(pick.dataset.synPick);
      else if (theme) { syn.theme = Number(theme.dataset.synTheme); syn.me = syn.last = null; paintSynergy(); }
      else if (at("clear")) { const back = syn.me; syn.me = syn.last = null; markSynergy($("#da2-synergy")); dA.querySelector(`[data-syn-pick="${CSS.escape(back)}"]`)?.focus({ preventScroll: true }); }
    });
    // "toggle" doesn't bubble, so listen in the capture phase; remembers what is open across repaints.
    dA.addEventListener("toggle", (e) => {
      if (e.target.id === "mn-more") daManaMore = e.target.open;
      else if (e.target.dataset?.synMore !== undefined && syn) syn.more = e.target.open;
    }, true);

    function openDetails(tab) {
      daDetails = tab;
      if (tab === "fix" && !currentGap()) daOpenGap = firstFix();
      syncDeckPanel();
    }
    function syncDeckPanel() {
      const fix = daDetails === "fix";
      dA.querySelectorAll(".gc-chip[data-gap]").forEach((b) => b.setAttribute("aria-expanded", String(b.dataset.gap === "colours" ? daDetails === "mana" : fix && b.dataset.gap === daOpenGap)));
      dA.querySelectorAll("[data-details]").forEach((b) => b.setAttribute("aria-expanded", String(b.dataset.details === "checks" ? fix && daAllChecks : Boolean(daDetails))));
      const box = $("#gc-details");
      if (!box) return;
      box.hidden = !daDetails;
      box.querySelectorAll("[data-da-tab]").forEach((b) => { const on = b.dataset.daTab === daDetails; b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; });
      box.querySelectorAll(".da2-pane").forEach((p) => { p.hidden = p.dataset.pane !== daDetails; });
      const checks = $("#fx-checks"), more = box.querySelector("[data-all-checks]");
      if (checks && more) { checks.hidden = !daAllChecks; more.setAttribute("aria-expanded", String(daAllChecks)); more.textContent = `${daAllChecks ? "Hide" : "Show"} every check`; }
      renderFixes();
      renderSwaps();
      if (daDetails === "synergy") ensureSynergy();
    }
    // Chips belong to the deck and its Candidates; the one-card cutter has its own list.
    function showDeckPanel() { dA.style.display = dA.innerHTML && deckSection !== "cut" ? "block" : "none"; }
    // A full repaint replaces every element, so put the keyboard focus and sideways scroll back.
    function keepPanelPlace(paint) {
      const a = dA.contains(document.activeElement) ? document.activeElement : null;
      const at = a && ["gap", "details", "need", "gapOne", "gapGo", "pick", "daTab", "allChecks", "roleKey", "swapGo", "swapCard", "synTheme", "synAt"].filter((k) => a.dataset[k] !== undefined).map((k) => `[data-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}="${CSS.escape(a.dataset[k])}"]`)[0];
      const scroll = [".gc-row", ".gc-picks", ".da2-tabs"].map((s) => [s, dA.querySelector(s)?.scrollLeft || 0]);
      paint();
      scroll.forEach(([s, x]) => { const el = dA.querySelector(s); if (el && x) el.scrollLeft = x; });
      if (at && !dA.contains(document.activeElement)) dA.querySelector(`button${at}`)?.focus({ preventScroll: true });
    }

    // Adds or cuts cards from the open fix, or puts one back.
    function actOnGap(cards, on = true) {
      const gap = currentGap(), { folderId } = gapCtx;
      if (!gap || !cards.length) return;
      const cut = gap.kind === "cut", set = (v) => cards.forEach((c) => (cut ? setMaybe(folderId, c.id, v) : setCardFolder(c, folderId, v)));
      hideCardPreview();
      set(on);
      renderSavedCards();
      if (!on) return;
      const what = cards.length === 1 ? frontFaceName(cards[0].name) : `${cards.length} cards`;
      showToast(cut ? `Moved ${what} to Candidates` : `Added ${what}`, { actionLabel: "Undo", ms: 7000, onAction: () => { set(false); renderSavedCards(); } });
    }
    dA.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || !gapCtx) return;
      const d = b.dataset, has = (k) => d[k] !== undefined, { deck, commander, colors } = gapCtx;
      const toTab = (tab) => { openDetails(tab); dA.querySelector(`[data-da-tab="${tab}"]`)?.focus({ preventScroll: true }); };
      const close = () => { daDetails = null; syncDeckPanel(); };
      if (b.classList.contains("gc-chip") && has("gap")) {
        if (b.getAttribute("aria-expanded") === "true") close();
        else if (d.gap === "colours") openDetails("mana");
        else openGap(d.gap);
      } else if (has("details")) {
        if (b.getAttribute("aria-expanded") === "true") close();
        else { if (d.details === "checks") daAllChecks = true; openDetails("fix"); }
      } else if (has("daTab")) openDetails(d.daTab);
      else if (has("goTab")) toTab(d.goTab);
      else if (has("allChecks")) { daAllChecks = !daAllChecks; syncDeckPanel(); }
      else if (has("need")) openGap(daOpenGap === d.need ? null : d.need);
      else if (has("pick")) { const card = pickCard(e); if (card) showDetail(card); }
      else if (has("gapOne")) {
        const gap = currentGap(), card = gapShown.find((x) => x.card.id === d.gapOne)?.card;
        if (gap && card) actOnGap([card], !gapDone(gap, gapCtx)(card));
      } else if (has("gapGo")) {
        const gap = currentGap(), done = gap && gapDone(gap, gapCtx);
        if (gap) actOnGap(gapShown.filter((x) => !done(x.card)).slice(0, gap.n).map((x) => x.card));
      } else if (has("gfOpen")) { if (deck) openGoldfish(deck); }
      else if (has("gapRetry")) { const gap = currentGap(); if (gap) { gapPools.delete(gapPoolKey(gap, gapCtx)); renderFixes(); } }
      else if (has("gapSearch")) { const gap = currentGap(); if (gap) guidedSearch(deck, { role: gap.key, label: gap.label, want: gap.want, query: `${gapQuery(gap.key)} id<=${colors.join("").toLowerCase() || "c"}` }); }
      else if (has("gapAutofill")) openAutofill(deck, commander);
      else if (has("gapStaples")) addStaplesToDeck(deck, commander);
      else if (has("swapGo")) applySwap(Number(d.swapGo));
      else if (has("swapRetry")) { swapLoad = ""; renderSwaps(); }
      else if (has("swapCard")) { const card = pickCard(e); if (card) showDetail(card); }
    });
    dA.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && daDetails) {
        e.preventDefault(); e.stopPropagation();
        hideCardPreview();
        daDetails = null;
        syncDeckPanel();
        dA.querySelector(`button[data-details=""]`)?.focus();
      } else if (["ArrowLeft", "ArrowRight"].includes(e.key) && e.target.matches("[data-da-tab]")) {
        e.preventDefault(); e.stopPropagation();
        const i = DA_TABS.findIndex(([k]) => k === daDetails);
        openDetails(DA_TABS[(i + (e.key === "ArrowRight" ? 1 : DA_TABS.length - 1)) % DA_TABS.length][0]);
        dA.querySelector(`[data-da-tab="${daDetails}"]`)?.focus();
      }
    });
    // The whole card on hover, and its menu (or details) on right-click or long-press.
    const pickCard = (e) => {
      const b = e.target.closest?.("[data-pick], [data-swap-card], [data-syn-pick]");
      if (!b) return null;
      if (b.dataset.synPick) return synCard(b.dataset.synPick);
      if (b.dataset.pick) return gapShown.find((x) => x.card.id === b.dataset.pick)?.card;
      const [i, side] = b.dataset.swapCard.split(":");
      return swapShown[i]?.[side];
    };
    dA.addEventListener("mousemove", (e) => { if (isPhoneNow()) return; const card = pickCard(e); if (card) showCardPreview(card, e.clientX, e.clientY); else hideCardPreview(); });
    dA.addEventListener("mouseleave", () => hideCardPreview());
    dA.addEventListener("contextmenu", (e) => {
      const card = pickCard(e);
      if (!card) return;
      e.preventDefault(); e.stopPropagation();
      hideCardPreview();
      const side = e.target.closest("[data-swap-card]")?.dataset.swapCard;
      if (side ? side.endsWith(":cut") : e.target.closest("[data-syn-pick]") || currentGap()?.kind === "cut") openCardContextMenu(card, e.clientX, e.clientY); else showDetail(card);
    });

    // ── What to fix: every check ────────────────────────────────────────────────
    // Every check as one line with a meter. Role lines open the cards behind the count.
    function targetsHtml(items) {
      return `<div class="tg">${items.map((it) => {
        const role = ROLE_KEYS.includes(it.key), lo = it.lo || 0, hi = it.hi;
        const max = Math.max(it.value, (hi || lo) * 1.35) || 1, pct = (n) => `${Math.min(100, (n / max) * 100).toFixed(1)}%`;
        const inner = `<span class="tg-l">${esc(it.key === "curve" ? "Average mana value" : GAP_COPY[it.key] && role ? GAP_COPY[it.key].label : it.label)}</span>
          <span class="tg-m${it.pass ? "" : " off"}" aria-hidden="true"><u style="left:${pct(lo)};width:${pct((hi ?? max) - lo)}"></u><i style="width:${pct(it.value)}"></i></span>
          <span class="tg-v"><b>${esc(it.valueLabel)}</b>${lo || hi == null ? " of " : ", "}${targetRange(lo, hi)}</span>`;
        const title = it.note ? ` title="${escAttr(it.note)}"` : "";
        return role ? `<button type="button" class="tg-row" data-role-key="${it.key}" aria-expanded="false" aria-controls="da2-role-detail"${title}>${inner}</button>` : `<div class="tg-row"${title}>${inner}</div>`;
      }).join("")}</div>`;
    }

    // Sticky bar above the deck: name, colors, stats, progress toward 100, grade.
