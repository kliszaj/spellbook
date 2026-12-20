    // ── Double-faced cards ────────────────────────────────────────────
    // Only true two-image cards (transform/MDFC) get a flip button; split/adventure
    // cards share one image and have nothing to flip to.
    const ICON_FLIP = icon("refresh-cw");
    function isDoubleFaced(card) {
      return Boolean(card.card_faces?.length >= 2 && card.card_faces[0].image_uris?.normal && card.card_faces[1].image_uris?.normal);
    }
    function faceImage(card, face) {
      return cachedImg(card.card_faces?.[face]?.image_uris?.normal) || getCardImage(card);
    }
    // Highest-resolution image Scryfall serves for a face, for printing proxies:
    // png is 745×1040 (~300 DPI at the real 63×88mm card size); large/normal are
    // smaller JPEGs and only stand in when a printing has no png.
    function facePrintImage(card, face) {
      const uris = card.card_faces?.[face]?.image_uris || card.image_uris || card.card_faces?.[0]?.image_uris;
      return uris?.png || uris?.large || uris?.normal || "";
    }
    // Shared per-tile flip wiring: toggles the tile's img between the two faces.
    function wireFlipBtn(el, card) {
      el.querySelector(".flip-btn")?.addEventListener("click", (e) => {
        e.stopPropagation();
        const face = el.dataset.face === "1" ? 0 : 1;
        el.dataset.face = String(face);
        el.querySelector("img").src = faceImage(card, face);
      });
    }
    function flipBtnHtml(card) {
      return isDoubleFaced(card) ? `<button class="icon-btn flip-btn" title="Flip card" aria-label="Flip card">${ICON_FLIP}</button>` : "";
    }

    // Render results
    // ── Card-type filter chips ──────────────────────────────────────────────
    // Client-side view filter over already-loaded cards, driven by the actual
    // Scryfall type line (types + subtypes), not a fixed list.
    // Deck-analysis (type bar/legend) still uses this fixed primary-type set.
    const CARD_TYPES = ["creature", "artifact", "enchantment", "instant", "sorcery", "land", "planeswalker", "battle"];
    const CARD_TYPE_LABEL = { creature: "Creature", artifact: "Artifact", enchantment: "Enchantment", instant: "Instant", sorcery: "Sorcery", land: "Land", planeswalker: "Planeswalker", battle: "Battle" };
    const CARD_TYPE_RE = {};
    CARD_TYPES.forEach((t) => { CARD_TYPE_RE[t] = new RegExp("\\b" + t + "\\b"); });

    // Word-boundary match against the whole type line (covers both faces of a
    // DFC) so a subtype like "Island" never counts as the "land" type.
    function cardTypes(card) {
      const tl = (card.type_line || "").toLowerCase();
      const found = new Set();
      CARD_TYPES.forEach((t) => { if (CARD_TYPE_RE[t].test(tl)) found.add(t); });
      return found;
    }

    // @testable type-helpers begin
    const TYPE_ROW_ORDER = ["Creature", "Artifact", "Enchantment", "Instant", "Sorcery", "Land", "Planeswalker", "Battle", "Kindred", "Legendary"];
    const KNOWN_TYPE_WORDS = new Set(["Artifact", "Battle", "Creature", "Enchantment", "Instant", "Kindred", "Land", "Planeswalker", "Sorcery"]);
    const SUBTYPES_SHOWN = 12;

    // Splits a Scryfall type line ("Legendary Creature — Human Wizard") into
    // its supertype/type words (left of the em dash) and subtype words
    // (right of it). "Tribal" is normalized to "Kindred".
    function parseTypeLine(card) {
      const types = new Set();
      const subtypes = new Set();
      const faces = (card.card_faces && card.card_faces.length && card.card_faces[0].type_line)
        ? card.card_faces.map((f) => f.type_line || "")
        : (card.type_line || "").split(" // ");
      faces.forEach((line) => {
        const [left, right] = line.split(" — ");
        (left || "").trim().split(/\s+/).filter(Boolean).forEach((word) => {
          if (word === "Tribal") { types.add("Kindred"); return; }
          if (word === "Legendary") { types.add("Legendary"); return; }
          if (KNOWN_TYPE_WORDS.has(word)) types.add(word);
        });
        if (right) right.trim().split(/\s+/).filter(Boolean).forEach((word) => subtypes.add(word));
      });
      return { types, subtypes };
    }

    // Builds the chip facets (present values + counts) over a card list, one
    // count per card per value. Types are ordered per TYPE_ROW_ORDER; subtypes
    // are ordered by count desc, then name.
    function typeFacets(cards) {
      const typeCounts = new Map();
      const subtypeCounts = new Map();
      cards.forEach((card) => {
        const { types, subtypes } = parseTypeLine(card);
        types.forEach((t) => typeCounts.set(t, (typeCounts.get(t) || 0) + 1));
        subtypes.forEach((s) => subtypeCounts.set(s, (subtypeCounts.get(s) || 0) + 1));
      });
      const types = TYPE_ROW_ORDER.filter((t) => typeCounts.has(t)).map((value) => ({ value, count: typeCounts.get(value) }));
      const subtypes = [...subtypeCounts.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
      return { types, subtypes };
    }

    // OR within a row (types, subtypes), AND across rows. An empty filter passes everything.
    // After "Select all" (filter.excludeMode), the sets hold the *deselected* values
    // instead, and a card is hidden if it carries any of them.
    function matchesTypeFilter(card, filter) {
      const { types, subtypes } = parseTypeLine(card);
      if (filter.excludeMode) {
        return ![...filter.types].some((t) => types.has(t)) && ![...filter.subtypes].some((s) => subtypes.has(s));
      }
      const typeOk = !filter.types.size || [...filter.types].some((t) => types.has(t));
      const subtypeOk = !filter.subtypes.size || [...filter.subtypes].some((s) => subtypes.has(s));
      return typeOk && subtypeOk;
    }

    // Which subtype facets to render: the top `limit` by count/name, plus — when
    // collapsed — any selected subtype that fell outside that top slice, appended
    // in facet order, so an active filter never loses its visible chip.
    function visibleSubtypes(facets, selected, expanded, limit) {
      if (expanded) return facets;
      const top = facets.slice(0, limit);
      if (!selected || !selected.size) return top;
      const shown = new Set(top.map((f) => f.value));
      const extraSelected = facets.filter((f) => selected.has(f.value) && !shown.has(f.value));
      return extraSelected.length ? [...top, ...extraSelected] : top;
    }


    // Filter-drawer sections (Decks, Collection). Every section follows one rule:
    // mode "in" shows cards carrying any picked value (nothing picked = no filter);
    // mode "all" starts with every value on, `set` holds the values switched off,
    // and a card carrying any of them is hidden. Sections combine with AND.
    function makeSection() { return { mode: "in", set: new Set() }; }
    function sectionPasses(sec, keys) {
      if (sec.mode === "all") return ![...sec.set].some((k) => keys.has(k));
      return !sec.set.size || [...sec.set].some((k) => keys.has(k));
    }
    const sectionIsOn = (sec, value) => (sec.mode === "all" ? !sec.set.has(value) : sec.set.has(value));
    // @testable type-helpers end

    function makeTypeFilterState() { return { types: new Set(), subtypes: new Set(), expanded: false, excludeMode: false }; }
    const searchTypeFilter = makeTypeFilterState();

    function toggleSet(set, value) { set.has(value) ? set.delete(value) : set.add(value); }

    function typeChip(label, active, onClick, extraClass = "") {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "type-chip" + (extraClass ? ` ${extraClass}` : "") + (active ? " active" : "");
      chip.textContent = label;
      chip.setAttribute("aria-pressed", String(active));
      chip.addEventListener("click", onClick);
      return chip;
    }

    // Renders the two-row type/subtype chip panel for a view (Search, Decks,
    // Collection) into `container`, driven by `cards` (the view's list before
    // type filtering) and mutating `filter` ({types, subtypes, expanded}) in
    // place. `onChange` re-renders the owning view (results + chips); the
    // "+N more"/"Show less" chip only re-renders this panel.
    function renderTypeFilterChips(container, cards, filter, onChange) {
      const facets = typeFacets(cards);
      const presentTypes = new Set(facets.types.map((f) => f.value));
      const presentSubtypes = new Set(facets.subtypes.map((f) => f.value));
      [...filter.types].forEach((t) => { if (!presentTypes.has(t)) filter.types.delete(t); });
      [...filter.subtypes].forEach((s) => { if (!presentSubtypes.has(s)) filter.subtypes.delete(s); });

      const showTypesRow = facets.types.length > 1 || filter.types.size > 0;
      const showSubtypesRow = facets.subtypes.length > 0;
      container.replaceChildren();
      if (!showTypesRow && !showSubtypesRow) { container.style.display = "none"; return; }
      container.style.display = "flex";

      // In excludeMode the sets hold deselected values, so a chip is lit when absent.
      const isOn = (set, value) => filter.excludeMode ? !set.has(value) : set.has(value);
      const selectAllChip = typeChip(filter.excludeMode ? "Deselect all" : "Select all", false, () => {
        filter.excludeMode = !filter.excludeMode;
        filter.types.clear();
        filter.subtypes.clear();
        onChange();
      }, "type-chip-more");

      if (showTypesRow) {
        const row = document.createElement("div");
        row.className = "type-row";
        facets.types.forEach(({ value, count }) => {
          row.appendChild(typeChip(`${value} ${count}`, isOn(filter.types, value), () => { toggleSet(filter.types, value); onChange(); }));
        });
        row.appendChild(selectAllChip);
        container.appendChild(row);
      }

      if (showSubtypesRow) {
        const row = document.createElement("div");
        row.className = "type-row";
        const visible = visibleSubtypes(facets.subtypes, filter.subtypes, filter.expanded, SUBTYPES_SHOWN);
        visible.forEach(({ value, count }) => {
          row.appendChild(typeChip(`${value} ${count}`, isOn(filter.subtypes, value), () => { toggleSet(filter.subtypes, value); onChange(); }));
        });
        if (facets.subtypes.length > SUBTYPES_SHOWN) {
          const label = filter.expanded ? "Show less" : `+${facets.subtypes.length - SUBTYPES_SHOWN} more`;
          row.appendChild(typeChip(label, false, () => { filter.expanded = !filter.expanded; renderTypeFilterChips(container, cards, filter, onChange); }, "type-chip-more"));
        }
        if (!showTypesRow) row.appendChild(selectAllChip);
        container.appendChild(row);
      }
    }

    // Render the current search results honoring the active type/subtype chips.
    function renderSearchView() {
      if (state.mode === "cuts" && state.cutView) return renderCutView();
      renderBuildTarget();
      renderTypeFilterChips(typeFilterEl, state.results, searchTypeFilter, renderSearchView);
      renderResults(state.results.filter((c) => matchesTypeFilter(c, searchTypeFilter)), false);
    }

    function renderResults(cards, append) {
      if (!append) resultsEl.innerHTML = "";
      // looked up once per render, not once per tile
      const savedIds = new Set(state.savedCards.map((s) => s.id));
      const deck = state.addingClosed ? null : activeDeck();
      const ident = deck ? deckIdentity(deck) : null;
      cards.forEach((card) => {
        const el = document.createElement("div");
        el.className = "card-item";
        const imgUrl = getCardImage(card);
        const price = getPrice(card);
        const isSaved = savedIds.has(card.id);
        const offColor = ident && (card.color_identity || []).some((c) => !ident.has(c));
        if (offColor) el.classList.add("off-deck");

        el.innerHTML = `
          <img src="${imgUrl}" alt="${esc(card.name)}" loading="lazy">
          ${aiMark(card)}
          ${deck ? (offColor ? `<span class="off-deck-tag">Outside ${esc([...ident].join("/") || "colourless")}</span>` : `<button class="add-to-deck" type="button" data-id="${card.id}"></button>`) : ""}
          <div class="card-info">
            <div class="card-text">
              <div class="card-name" title="${esc(card.name)}">${esc(card.name)}</div>
              <div class="card-price ${price ? "" : "no-price"}">${price || "No price"}</div>
            </div>
            <div class="card-tools">
              ${flipBtnHtml(card)}
              <button class="icon-btn save-btn ${isSaved ? "saved" : ""}" data-id="${card.id}" title="${isSaved ? "Saved" : "Save"}" aria-label="${isSaved ? "Remove from saved" : "Save"}">${bookmarkIcon(isSaved)}</button>
              <button class="icon-btn detail-btn" data-id="${card.id}" title="Details" aria-label="Details">${ICON_DOTS}</button>
            </div>
          </div>`;

        wireFlipBtn(el, card);
        const atd = el.querySelector(".add-to-deck");
        if (atd) {
          setAddBtnState(atd, cardFolders(card.id).includes(deck.id));
          atd.addEventListener("click", (e) => { e.stopPropagation(); toggleInActiveDeck(card); });
        }
        el.querySelector(".save-btn").addEventListener("click", (e) => {
          e.stopPropagation();
          openSavePopover(card, e.currentTarget);
        });
        el.querySelector(".detail-btn").addEventListener("click", (e) => { e.stopPropagation(); showDetail(card); });
        el.addEventListener("click", (e) => { if (!e.target.closest("button, input, a, select")) showDetail(card); });
        el.addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); openCardContextMenu(card, e.clientX, e.clientY, { deckActions: false }); });
        el.dataset.cardId = card.id;
        resultsEl.appendChild(el);
      });
      scheduleTiltInit(resultsEl);
    }

    // ── Commander combos ──────────────────────────────────────────────
    const comboNorm = (s) => (s || "").toLowerCase().split("//")[0].trim();

    async function loadCombos(commander) {
      const prevScrollY = window.scrollY; // remember where we were for "Back to search"
      setActiveTab("search");
      // Snapshot the current view so "Back to search" can restore it.
      state.preCombo = {
        mode: state.mode,
        aiVisible: aiSummary.style.display !== "none",
        sortVisible: sortBar.style.display !== "none",
        queryVisible: queryDisplay.classList.contains("visible"),
        scrollY: prevScrollY,
      };
      state.mode = "combos";
      state.comboContext = { commander, offset: 0 };
      const runToken = ++comboRun;

      aiSummary.style.display = "none";
      sortBar.style.display = "none";
      paginationEl.style.display = "none";
      typeFilterEl.style.display = "none";
      queryDisplay.classList.remove("visible");
      resultsEl.innerHTML = "";
      comboListEl = null;
      comboMoreBtn = null;
      comboHeaderTitle.textContent = `Combos for ${commander}`;
      comboHeader.style.display = "flex";
      window.scrollTo(0, 0); // combos are a fresh view — start at the header
      showStatus("Loading combos…");

      try {
        const { combos, hasMore } = await fetchCombosPage(commander, 0);
        if (runToken !== comboRun) return;
        if (!combos.length) {
          hideStatus();
          resultsEl.innerHTML = `<div class="empty-state combo-msg" style="display:block"><p>No combos found</p><small>Commander Spellbook lists no combos for ${esc(commander)}.</small></div>`;
          return;
        }
        const cardMap = await enrichComboCards(combos);
        if (runToken !== comboRun) return;
        hideStatus();
        renderComboPanels(combos, cardMap, false);
        state.comboContext.offset = combos.length;
        setComboMore(hasMore, runToken);
      } catch (err) {
        if (runToken !== comboRun) return;
        hideStatus();
        resultsEl.innerHTML = `<div class="empty-state combo-msg" style="display:block"><p>Couldn't load combos</p><small>${esc(err.message || "Please try again.")}</small></div>`;
      }
    }

    async function fetchCombosPage(commander, offset) {
      const res = await fetch(`/api/combos?commander=${encodeURIComponent(commander)}&offset=${offset}`);
      if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.error || "Couldn't load combos"); }
      const data = await res.json();
      return { combos: data.combos || [], hasMore: Boolean(data.hasMore) };
    }

    async function loadMoreCombos(runToken) {
      if (runToken !== comboRun || !state.comboContext) return;
      const btn = comboMoreBtn;
      if (btn) { btn.disabled = true; btn.textContent = "Loading…"; }
      try {
        const { commander, offset } = state.comboContext;
        const { combos, hasMore } = await fetchCombosPage(commander, offset);
        if (runToken !== comboRun) return;
        if (combos.length) {
          const cardMap = await enrichComboCards(combos);
          if (runToken !== comboRun) return;
          renderComboPanels(combos, cardMap, true);
          state.comboContext.offset += combos.length;
        }
        setComboMore(hasMore && combos.length > 0, runToken);
      } catch (err) {
        if (runToken !== comboRun) return;
        if (btn) { btn.disabled = false; btn.textContent = "Try again"; }
      }
    }

    // The "Load more combos" button lives after the list; rebuilt each page.
    function setComboMore(hasMore, runToken) {
      if (comboMoreBtn) { comboMoreBtn.remove(); comboMoreBtn = null; }
      if (!hasMore) return;
      comboMoreBtn = document.createElement("button");
      comboMoreBtn.className = "combo-more-btn combo-msg";
      comboMoreBtn.textContent = "Load more combos";
      comboMoreBtn.addEventListener("click", () => loadMoreCombos(runToken));
      resultsEl.appendChild(comboMoreBtn);
    }

    // Resolve combo pieces to full Scryfall cards so they open the Focus panel and show real art.
    async function enrichComboCards(combos) {
      const map = new Map();
      const names = [...new Set(combos.flatMap((c) => c.cards.map((cd) => cd.name)).filter(Boolean))].slice(0, 75);
      if (!names.length) return map;
      try {
        const res = await fetch("https://api.scryfall.com/cards/collection", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifiers: names.map((n) => ({ name: n })) }),
        });
        if (res.ok) {
          const data = await res.json();
          (data.data || []).forEach((card) => map.set(comboNorm(card.name), card));
        }
      } catch { /* fall back to name-only pieces */ }
      return map;
    }

    function renderComboPanels(combos, cardMap, append) {
      if (!append || !comboListEl) {
        resultsEl.innerHTML = "";
        comboListEl = document.createElement("div");
        comboListEl.className = "combo-list";
        resultsEl.appendChild(comboListEl);
      }
      combos.forEach((combo) => comboListEl.appendChild(buildComboPanel(combo, cardMap)));
    }

    function buildComboPanel(combo, cardMap) {
      const panel = document.createElement("div");
      panel.className = "combo-panel";

      // ── fanned card stack: front card fully shown, the rest peek out to the right ──
      // Card width matches the search-results cards (grid max of 300px, 488/680 ratio).
      const CARD_W = 300, PEEK = 70, RATIO = 680 / 488;
      const n = combo.cards.length;
      const stack = document.createElement("div");
      stack.className = "combo-stack";
      stack.style.width = `${CARD_W + (n - 1) * PEEK}px`;
      stack.style.height = `${Math.round(CARD_W * RATIO)}px`;

      const nodes = combo.cards.map((piece) => {
        const full = cardMap.get(comboNorm(piece.name));
        const btn = document.createElement("button");
        btn.className = "combo-card" + (full ? "" : " unresolved");
        btn.title = piece.name;
        btn.style.width = `${CARD_W}px`;
        const img = full ? getCardImage(full) : "";
        btn.innerHTML = img
          ? `<img src="${img}" alt="${esc(piece.name)}" loading="lazy">`
          : `<span class="combo-card-ph"></span>`;
        stack.appendChild(btn);
        return { btn, full, piece };
      });

      let order = nodes.map((_, i) => i); // stack order, front to back
      const layout = () => order.forEach((idx, pos) => {
        nodes[idx].btn.style.transform = `translateX(${pos * PEEK}px)`;
        nodes[idx].btn.style.zIndex = String(n - pos);
      });
      layout();

      nodes.forEach((node, i) => {
        node.btn.addEventListener("click", () => {
          order = [i, ...order.filter((x) => x !== i)]; // one click: promote to front…
          layout();
          if (node.full) showDetail(node.full);          // …and focus it
          else window.open(`https://scryfall.com/search?q=${encodeURIComponent(`!"${node.piece.name}"`)}`, "_blank");
        });
      });

      // ── body ──
      const body = document.createElement("div");
      body.className = "combo-body";
      const names = combo.cards.map((c) => esc(c.name)).join('<span class="plus">+</span>');
      const pop = combo.popularity > 0 ? `<span class="combo-pop"><b>${combo.popularity.toLocaleString()}</b> decks</span>` : "";
      const stepsHtml = (combo.steps && combo.steps.length)
        ? `<div class="produces-label steps-label">Steps</div><ol class="combo-steps">${combo.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`
        : "";
      const notesHtml = combo.notes ? `<div class="combo-notes">${esc(combo.notes)}</div>` : "";
      body.innerHTML = `
        <div class="combo-topline">
          <span class="combo-title">${names}</span>
          ${pop}
        </div>
        <div class="produces-label">Produces</div>
        <div class="combo-chips"></div>
        ${stepsHtml}
        ${notesHtml}
        <div class="combo-foot"><a class="combo-link" href="${esc(combo.url)}" target="_blank" rel="noopener">View on Spellbook &rarr;</a></div>`;
      renderProduces(body.querySelector(".combo-chips"), combo.produces);

      panel.appendChild(stack);
      panel.appendChild(body);
      return panel;
    }

    function renderProduces(container, produces) {
      const MAX = 3;
      const addChips = (items) => items.forEach((p) => {
        const chip = document.createElement("span");
        chip.className = "combo-chip";
        chip.textContent = p;
        container.appendChild(chip);
      });
      container.innerHTML = "";
      addChips(produces.slice(0, MAX));
      if (produces.length > MAX) {
        const more = document.createElement("button");
        more.className = "combo-chip more";
        more.textContent = `+${produces.length - MAX} more`;
        more.addEventListener("click", () => { container.innerHTML = ""; addChips(produces); });
        container.appendChild(more);
      }
    }

    function exitCombos() {
      comboRun++; // cancel any in-flight combo load
      comboHeader.style.display = "none";
      hideStatus();
      const pre = state.preCombo || {};
      state.mode = pre.mode || "search";
      renderSearchView(); // rebuild #results from the preserved previous results
      sortBar.style.display = (pre.sortVisible && state.results.length) ? "flex" : "none";
      aiSummary.style.display = pre.aiVisible ? "flex" : "none";
      if (pre.queryVisible) queryDisplay.classList.add("visible");
      // Restore scroll after the results DOM is rebuilt, so the page is tall enough.
      const y = pre.scrollY || 0;
      requestAnimationFrame(() => window.scrollTo(0, y));
    }

    // Set by renderSavedCards: the filtered main-deck cards on screen, which the deck
    // analysis's mana curve follows (so "Creatures only" shows where the creatures sit).
    let deckCurveView = null; // { folderId, cards, filtered }
    // Mana-value buckets 0..6, 7 = 7+.
    const mvBucket = (c) => Math.min(7, Math.max(0, Math.round(Number(c.cmc || 0))));

    // Land-colour chips (shown while the type filter is on Lands). One colour = every land
    // that makes it; several = lands that make all of them (e.g. U+R finds Izzet duals and
    // Triomes); ◇ = lands that make no coloured mana (exclusive, like the identity pickers).
    // Fetch lands count as every colour — they can find any basic.
    function landColors(card) {
      if (/search your library for (a|an).*land|search your library for.*basic land/i.test(getOracleText(card))) return new Set(WUBRG);
      return new Set(cardProduces(card).filter((m) => WUBRG.includes(m)));
    }
    function landColorMatches(card, selected) {
      if (!selected.length) return true;
      if (!isLandCard(card)) return false;
      const made = landColors(card);
      if (selected.includes("C")) return made.size === 0;
      return selected.every((c) => made.has(c));
    }
    function renderLandChips(el, cards, { on, selected, onChange }) {
      if (!el) return;
      el.hidden = !on;
      if (!on) { el.replaceChildren(); return; }
      const lands = cards.filter(isLandCard);
      el.innerHTML = ["W", "U", "B", "R", "G", "C"].map((c) => {
        const n = lands.filter((l) => landColorMatches(l, [c])).length;
        const active = selected.includes(c);
        const label = c === "C" ? "Colourless only" : { W: "White", U: "Blue", B: "Black", R: "Red", G: "Green" }[c];
        return `<button type="button" class="color-toggle land-chip${active ? " active" : ""}" data-color="${c.toLowerCase()}" data-land="${c}" aria-pressed="${active}" title="${label} · ${n} land${n === 1 ? "" : "s"}">${MANA_SVG[c.toLowerCase()]}</button>`;
      }).join("");
      el.querySelectorAll("[data-land]").forEach((b) => b.addEventListener("click", () => {
        const next = toggleIdentityColor(selected, b.dataset.land);
        selected.splice(0, selected.length, ...next);
        onChange();
      }));
    }

    // ── Filter drawer (Decks, Collection) ──────────────────────────────
    // A "Filters" button opens a drawer of labelled sections (Mana value, Type, Subtype,
    // and Lands while Type is on Land). Active filters, colours included, show as removable
    // pills beside the button, so nothing is hidden while the drawer is closed.
    const DRAWER_SUBTYPES = 8;
    const MV_LABELS = ["0", "1", "2", "3", "4", "5", "6", "7+"];
    const COLOR_PILL = { W: "White", U: "Blue", B: "Black", R: "Red", G: "Green", C: "Colorless" };
    function makeDrawerFilter(key) {
      let open = false;
      try { open = localStorage.getItem(`filters_open_${key}`) === "true"; } catch {}
      return { key, open, mv: makeSection(), type: makeSection(), sub: makeSection(), lands: [], subQuery: "", ctx: null };
    }
    const savedDrawer = makeDrawerFilter("saved");
    const collectionDrawer = makeDrawerFilter("collection");
    const typeLineCache = new WeakMap();
    function typeLineOf(card) {
      let v = typeLineCache.get(card);
      if (!v) { v = parseTypeLine(card); typeLineCache.set(card, v); }
      return v;
    }
    // Lands have no real mana value, so they carry no MV key: picking an MV hides them.
    const mvKeys = (c) => (isLandCard(c) ? new Set() : new Set([mvBucket(c)]));
    const DRAWER_KEYS = { mv: mvKeys, type: (c) => typeLineOf(c).types, sub: (c) => typeLineOf(c).subtypes };
    const drawerLandsOn = (f) => f.type.mode === "in" && f.type.set.has("Land");
    // skip: a section left out, so its own chips can count what picking them would show.
    function drawerMatch(card, f, skip = null) {
      for (const k of ["mv", "type", "sub"]) if (k !== skip && !sectionPasses(f[k], DRAWER_KEYS[k](card))) return false;
      return skip === "lands" || landColorMatches(card, f.lands);
    }
    // The MV buckets the deck curve should highlight, or null when MV isn't filtered.
    function drawerMvSelection(f) {
      if (!f.mv.set.size) return null;
      return new Set(MV_LABELS.map((_, i) => i).filter((i) => sectionIsOn(f.mv, i)));
    }
    function resetDrawer(f) { f.mv = makeSection(); f.type = makeSection(); f.sub = makeSection(); f.lands.length = 0; f.subQuery = ""; }
    const syncColorPicker = (picker) => picker?.querySelectorAll(".color-toggle").forEach((b) => b._sync?.());

    // ctx: { f, cards (the view's list before the drawer), pruneFrom (every card the view
    // could show), btn, count, drawer, pills, colors: { set, picker }, onChange }
    function renderFilterUi(ctx) {
      const { f } = ctx;
      f.ctx = ctx;
      // Drop picks no card in this deck/collection has (e.g. after switching decks).
      ["mv", "type", "sub"].forEach((k) => {
        const present = new Set();
        ctx.pruneFrom.forEach((c) => DRAWER_KEYS[k](c).forEach((v) => present.add(v)));
        [...f[k].set].forEach((v) => { if (!present.has(v)) f[k].set.delete(v); });
        if (f[k].mode === "all" && !f[k].set.size && !present.size) f[k].mode = "in";
      });
      if (!drawerLandsOn(f)) f.lands.length = 0;
      ctx.btn.setAttribute("aria-expanded", String(f.open));
      ctx.btn.classList.toggle("open", f.open);
      renderDrawerPills(ctx);
      renderDrawerBody(ctx);
    }

    function wireFiltersButton(btn, f) {
      btn.addEventListener("click", () => {
        f.open = !f.open;
        lsSet(`filters_open_${f.key}`, String(f.open));
        if (f.ctx) renderFilterUi(f.ctx);
      });
    }

    function renderDrawerPills(ctx) {
      const { f, pills } = ctx;
      pills.replaceChildren();
      let n = 0;
      const add = (label, struck, remove) => {
        n += 1;
        const pill = document.createElement("span");
        pill.className = "filter-pill" + (struck ? " not" : "");
        pill.textContent = struck ? `Not ${label}` : label;
        if (struck) pill.title = `Hiding every ${label} card`;
        const x = document.createElement("button");
        x.type = "button";
        x.innerHTML = icon("x");
        x.setAttribute("aria-label", `Remove the ${label} filter`);
        x.addEventListener("click", () => { remove(); ctx.onChange(); });
        pill.appendChild(x);
        pills.appendChild(pill);
      };
      const removeFrom = (sec, v) => { sec.set.delete(v); if (sec.mode === "all" && !sec.set.size) sec.mode = "in"; };
      ["W", "U", "B", "R", "G", "C"].filter((k) => ctx.colors.set.has(k)).forEach((k) => add(COLOR_PILL[k], false, () => { ctx.colors.set.delete(k); syncColorPicker(ctx.colors.picker); }));
      [...f.mv.set].sort((a, b) => a - b).forEach((v) => add(`MV ${MV_LABELS[v]}`, f.mv.mode === "all", () => removeFrom(f.mv, v)));
      f.type.set.forEach((v) => add(v, f.type.mode === "all", () => removeFrom(f.type, v)));
      f.sub.set.forEach((v) => add(v, f.sub.mode === "all", () => removeFrom(f.sub, v)));
      f.lands.forEach((c) => add(c === "C" ? "Colorless lands" : `${COLOR_PILL[c]} lands`, false, () => f.lands.splice(f.lands.indexOf(c), 1)));
      if (n) {
        const clear = document.createElement("button");
        clear.type = "button";
        clear.className = "fd-link";
        clear.textContent = "Clear all";
        clear.addEventListener("click", () => { ctx.colors.set.clear(); syncColorPicker(ctx.colors.picker); resetDrawer(f); ctx.onChange(); });
        pills.appendChild(clear);
      }
      ctx.count.hidden = !n;
      ctx.count.textContent = String(n);
    }

    function drawerCounts(ctx, key) {
      const m = new Map();
      ctx.cards.forEach((c) => { if (drawerMatch(c, ctx.f, key)) DRAWER_KEYS[key](c).forEach((v) => m.set(v, (m.get(v) || 0) + 1)); });
      ctx.f[key].set.forEach((v) => { if (!m.has(v)) m.set(v, 0); }); // a pick never loses its chip
      return m;
    }

    function drawerSection(ctx, title, { all, clear, active }) {
      const row = document.createElement("div");
      row.className = "fd-sec";
      const head = document.createElement("div");
      head.className = "fd-head";
      head.innerHTML = `<span class="fd-label">${esc(title)}</span><span class="fd-acts"></span>`;
      const acts = head.querySelector(".fd-acts");
      const link = (label, fn, hint) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "fd-link"; b.textContent = label; b.title = hint;
        b.addEventListener("click", () => { fn(); ctx.onChange(); });
        acts.appendChild(b);
      };
      if (all) link("All", all, `Select every ${title.toLowerCase()}, then click one to hide it`);
      if (active) link("Clear", clear, `Clear the ${title.toLowerCase()} filter`);
      const chips = document.createElement("div");
      chips.className = "fd-chips";
      row.append(head, chips);
      return { row, chips };
    }

    function sectionChip(ctx, sec, value, label, count) {
      const on = sectionIsOn(sec, value);
      const b = document.createElement("button");
      b.type = "button";
      b.className = "type-chip" + (on ? " active" : "") + (sec.mode === "all" && !on ? " off" : "");
      b.setAttribute("aria-pressed", String(on));
      b.textContent = label;
      const n = document.createElement("small");
      n.textContent = String(count);
      b.appendChild(n);
      b.addEventListener("click", () => { sec.set.has(value) ? sec.set.delete(value) : sec.set.add(value); ctx.onChange(); });
      return b;
    }

    function addSection(ctx, el, title, key, values) {
      const sec = ctx.f[key];
      const { row, chips } = drawerSection(ctx, title, {
        all: () => { sec.mode = "all"; sec.set.clear(); },
        clear: () => { sec.mode = "in"; sec.set.clear(); },
        active: sec.mode === "all" || sec.set.size > 0,
      });
      values.forEach(([value, label, count]) => chips.appendChild(sectionChip(ctx, sec, value, label, count)));
      el.appendChild(row);
      return chips;
    }

    function renderDrawerBody(ctx) {
      const { f, drawer: el } = ctx;
      el.hidden = !f.open;
      el.replaceChildren();
      if (!f.open) return;

      const mv = drawerCounts(ctx, "mv");
      addSection(ctx, el, "Mana value", "mv", MV_LABELS.map((label, i) => [i, label, mv.get(i) || 0]).filter(([i, , n]) => n || f.mv.set.has(i)));

      const ty = drawerCounts(ctx, "type");
      addSection(ctx, el, "Type", "type", TYPE_ROW_ORDER.filter((t) => ty.has(t)).map((t) => [t, t, ty.get(t)]));

      if (drawerLandsOn(f)) {
        const { row, chips } = drawerSection(ctx, "Lands", { clear: () => { f.lands.length = 0; }, active: f.lands.length > 0 });
        const wrap = document.createElement("div");
        wrap.className = "land-chips";
        renderLandChips(wrap, ctx.cards.filter((c) => drawerMatch(c, f, "lands")), { on: true, selected: f.lands, onChange: ctx.onChange });
        const hint = document.createElement("span");
        hint.className = "fd-hint";
        hint.textContent = "by the colours they make";
        chips.append(wrap, hint);
        el.appendChild(row);
      }

      const sb = drawerCounts(ctx, "sub");
      if (!sb.size) return;
      const sorted = [...sb.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const q = f.subQuery.trim().toLowerCase();
      const shown = q ? sorted.filter(([v]) => v.toLowerCase().includes(q)).slice(0, 24) : sorted.slice(0, DRAWER_SUBTYPES);
      f.sub.set.forEach((v) => { if (!shown.some(([x]) => x === v)) shown.push([v, sb.get(v) || 0]); });
      const chips = addSection(ctx, el, "Subtype", "sub", shown.map(([v, n]) => [v, v, n]));
      if (sorted.length > DRAWER_SUBTYPES) {
        const find = document.createElement("input");
        find.type = "search";
        find.className = "fd-find";
        find.id = `fd-find-${f.key}`;
        find.placeholder = `Find among ${sorted.length}…`;
        find.setAttribute("aria-label", "Find a subtype");
        find.value = f.subQuery;
        // Typing only narrows the chips shown, so repaint the drawer, not the whole view.
        find.addEventListener("input", () => {
          f.subQuery = find.value;
          const pos = find.selectionStart;
          renderDrawerBody(ctx);
          const again = document.getElementById(find.id);
          again?.focus();
          again?.setSelectionRange(pos, pos);
        });
        chips.appendChild(find);
        if (q && !sorted.some(([v]) => v.toLowerCase().includes(q))) {
          const none = document.createElement("span");
          none.className = "fd-hint";
          none.textContent = "No subtype matches";
          chips.appendChild(none);
        }
      }
    }
    let trimOpenKey = null; // trim-planner category whose cut list is open
    let trimShowAll = false;
    let trimCtx = null;

    // Mana-curve block of the deck analysis. Depends on the on-screen selection (deckCurveView),
    // so filter changes repaint just this (refreshDeckCurve) instead of the whole analysis.
    let daCurveCtx = null; // { folderId, cards, stats, profile, identityTags } from the last analysis render
    function deckCurveBlockHtml(ctx) {
      if (!ctx) return "";
      const { folderId, cards, stats, profile, identityTags } = ctx;
      const scoped = Boolean(deckCurveView && deckCurveView.folderId === folderId && deckCurveView.filtered);
      const spellsTarget = 100 - Math.round((profile.landTarget[0] + profile.landTarget[1]) / 2);
      const target = curveTarget(scoped ? deckCurveView.targetCards : cards, cards, spellsTarget, typeTargetsFor(identityLensKeys(identityTags)));
      const curve = scoped ? computeDeckStats(deckCurveView.cards, folderId).curve : stats.curve;
      const mvOnly = scoped ? drawerMvSelection(savedDrawer) : null;
      return `<div class="da-h">Mana curve${scoped ? ` <span class="da2-approx">· current selection</span>` : ""}</div>${curveHtml(curve, target, mvOnly)}`;
    }
    function refreshDeckCurve() {
      const wrap = $("#da2-curve-wrap");
      if (!wrap || !daCurveCtx || daCurveCtx.folderId !== state.activeFolder) return false;
      wrap.innerHTML = deckCurveBlockHtml(daCurveCtx);
      return true;
    }

    // filtersOnly: only the view filters changed (text, type/color/MV chips) — the deck
    // itself didn't, so the analysis stays and only its mana curve is repainted.
    // ── Maybe list ──
    const MB_TYPES = [["Creature", "Creatures"], ["Planeswalker", "Planeswalkers"], ["Battle", "Battles"], ["Instant", "Instants"], ["Sorcery", "Sorceries"], ["Artifact", "Artifacts"], ["Enchantment", "Enchantments"], ["Land", "Lands"]];
    // var + hoisted helpers: renderSavedCards can run before this line during start-up.
    function isPhoneNow() { return window.matchMedia("(max-width: 760px)").matches; }
    // Which mode the deck page is in: the deck itself, its Candidates (the old Maybe list), or the one-card cutter.
    var deckSection = "deck";
    var mbDrag = null; // { id, from: "deck" | "maybe" } while a card is dragged
    function mbTypeOf(card) {
      const tl = (card.type_line || card.card_faces?.[0]?.type_line || "").split("//")[0];
      return (MB_TYPES.find(([t]) => tl.includes(t)) || ["Other", "Other"])[0];
    }
    function costPipsHtml(cost) {
      const syms = (cost || "").split("//")[0].match(/\{[^}]+\}/g) || [];
      return `<span class="mc">${syms.map((s) => { const v = s.slice(1, -1).toUpperCase(); const k = /^[WUBRG]$/.test(v) ? v : (/^\d+$|^X$/.test(v) ? "N" : "H"); return `<i class="mc-${k}">${esc(v.replace("/", ""))}</i>`; }).join("")}</span>`;
    }
    function maybeCards(deck) { return deck ? getFolderCards(deck.id).filter((c) => isMaybe(deck.id, c.id)) : []; }
    // ── Card details: a slide-over on desktop (a bottom sheet on phone) ──
    // Pinned, it sits beside the cards. var: start-up renders run before this line.
    var focusUi = { open: false, pinned: (() => { try { return localStorage.getItem("focus_pinned") === "1"; } catch { return false; } })(), tile: null, event: null };
    const focusWide = window.matchMedia("(min-width: 1100px)");
    function openFocus() {
      focusUi.open = true;
      updateFocusStack();
    }
    function closeFocus() {
      const panel = $("#detail-panel");
      const hadFocus = panel.contains(document.activeElement);
      focusUi.open = false;
      state.detailCard = null;
      panel.classList.add("empty");
      updateFocusStack();
      if (hadFocus) focusTile()?.querySelector(".detail-btn")?.focus({ preventScroll: true });
    }
    // Moving to another deck or tab closes an unpinned panel: its card belongs to the old view.
    function leaveFocus() { if (focusUi?.open && !(focusUi.pinned && focusWide.matches)) closeFocus(); }
    // The grid tile of the card on show (grids re-render, so fall back to its id).
    function focusTile() {
      const t = focusUi.tile;
      if (!t || t.el.isConnected) return t?.el || null;
      const el = [...(document.getElementById(t.grid)?.querySelectorAll(".card-item") || [])].find((x) => x.dataset.cardId === t.id);
      if (el) t.el = el;
      return el || null;
    }
    function focusNeighbour(dir) {
      let n = focusTile();
      do { n = dir > 0 ? n?.nextElementSibling : n?.previousElementSibling; } while (n && !n.matches(".card-item"));
      return n || null;
    }
    function stepFocus(dir) {
      const n = focusNeighbour(dir);
      if (!n) return;
      n.querySelector(".detail-btn")?.click();
      n.scrollIntoView({ block: "nearest" });
    }
    function updateFocusStack() {
      const panel = $("#detail-panel");
      if (!panel || !focusUi) return;
      const desktop = !isPhoneNow();
      const docked = desktop && focusUi.open && focusUi.pinned && focusWide.matches;
      panel.classList.toggle("open", focusUi.open);
      panel.inert = desktop && !focusUi.open;
      appShell.classList.toggle("focus-docked", docked);
      $("#focus-pin").setAttribute("aria-pressed", String(focusUi.pinned));
      const cardOn = Boolean(state.detailCard);
      $("#focus-prev").hidden = $("#focus-next").hidden = !cardOn;
      $("#focus-prev").disabled = !focusNeighbour(-1);
      $("#focus-next").disabled = !focusNeighbour(1);
      // A rule rather than a class, so the outline survives the grid re-rendering.
      $("#focus-mark").textContent = desktop && focusUi.open && cardOn ? `.card-item[data-card-id="${CSS.escape(state.detailCard.id)}"] { outline: 3px solid #1F6FEB; outline-offset: 2px; }` : "";
    }
    function maybeMove(card, toMaybe, { toast = true } = {}) {
      const deck = activeDeck();
      if (!deck) return;
      if (toMaybe && deck.commanderId === card.id) { showToast("The commander stays in the main deck."); return; }
      setMaybe(deck.id, card.id, toMaybe);
      renderSavedCards();
      if (toast) showToast(toMaybe ? `Moved ${card.name} to Candidates` : `${card.name} is back in the deck`, { actionLabel: "Undo", ms: 5000, onAction: () => maybeMove(card, !toMaybe, { toast: false }) });
    }

    function renderSavedCards({ filtersOnly = false } = {}) {
      renderFolderRail();
      const filter = savedFilter.value.toLowerCase();
      const cards = sortCardsByField(
        getFolderCards(state.activeFolder).filter((c) => !filter || c.name.toLowerCase().includes(filter) || (c.type_line || "").toLowerCase().includes(filter)),
        state.savedSortField,
        state.savedSortDir
      );
      ensureActiveDeck();
      const isRealDeck = state.folders.some((f) => f.id === state.activeFolder);

      // The drawer counts and prunes over the deck's cards (text filter applied);
      // then narrow to the selection. preMv: everything but the MV picks.
      const colorCards = cards.filter((c) => deckColorMatch(c, deckColorFilter));
      renderFilterUi({
        f: savedDrawer, cards: colorCards, pruneFrom: getFolderCards(state.activeFolder),
        btn: $("#saved-filters-btn"), count: $("#saved-filters-count"), drawer: $("#saved-drawer"), pills: $("#saved-pills"),
        colors: { set: deckColorFilter, picker: $("#deck-colors") }, onChange: () => renderSavedCards({ filtersOnly: true }),
      });
      const preMv = colorCards.filter((c) => drawerMatch(c, savedDrawer, "mv"));
      const visible = preMv.filter((c) => sectionPasses(savedDrawer.mv, mvKeys(c)));

      // Maybeboard cards stay in the deck but are excluded from the main section and
      // everything that measures the deck (analysis, size, export) — see below.
      const mainVisible = isRealDeck ? visible.filter((c) => !isMaybe(state.activeFolder, c.id)) : visible;
      const maybeVisible = isRealDeck ? visible.filter((c) => isMaybe(state.activeFolder, c.id)) : [];
      renderDeckTools(isRealDeck, mainVisible);

      if (!mainVisible.length && !maybeVisible.length) {
        savedEmpty.style.display = "block";
        const anySaved = state.savedCards.length > 0;
        savedEmpty.querySelector("p").textContent = anySaved ? "Nothing in this deck" : "No saved cards yet";
        savedEmpty.querySelector("small").textContent = anySaved ? "Bookmark cards into this deck to see them here" : "Search for cards and save them to build your list";
      } else {
        savedEmpty.style.display = "none";
      }
      // Empty deck (or no decks yet): one clear next step instead of an empty grid.
      const noDecks = !state.folders.length;
      const deckEmpty = isRealDeck && getFolderCards(state.activeFolder).length === 0;
      const showStart = noDecks || deckEmpty;
      $("#deck-start").hidden = !showStart;
      if (showStart) {
        savedEmpty.style.display = "none";
        $("#deck-start-title").textContent = noDecks ? "Create your first deck" : "Start with a commander";
        $("#deck-start-pick").textContent = noDecks ? "New deck" : "Choose a commander";
        $("#deck-start-import").hidden = noDecks;
      }
      $("#saved-sort-bar").style.display = showStart ? "none" : "";
      if (showStart) $("#saved-drawer").hidden = true;
      state.savedVisible = mainVisible; // exact on-screen main-deck set, used by the export button
      if (savedExportBtn) savedExportBtn.disabled = mainVisible.length === 0;
      const playmatBtn = $("#saved-playmat-btn");
      if (playmatBtn) {
        // the whole deck goes to Playmat, so it's offered whenever the deck has cards, whatever the filters show
        const deckHasCards = isRealDeck && getFolderCards(state.activeFolder).some((c) => !isMaybe(state.activeFolder, c.id));
        playmatBtn.hidden = true; // the deck header's Playtest button triggers it
        playmatBtn.disabled = !deckHasCards;
      }

      // A designated commander (only real decks have one) sorts to the front.
      const deck = state.folders.find((f) => f.id === state.activeFolder) || null;
      const commanderId = deck ? deck.commanderId || null : null;
      if (commanderId) {
        const ci = mainVisible.findIndex((c) => c.id === commanderId);
        if (ci > 0) mainVisible.unshift(mainVisible.splice(ci, 1)[0]);
      }

      // "All" and "Unsorted" are library buckets, not decks — analysis only for real decks.
      if (!isRealDeck) { dA.style.display = "none"; dA.innerHTML = ""; hideDeckProgress(); }
      else {
        const wholeDeck = getFolderCards(state.activeFolder).filter((c) => !isMaybe(state.activeFolder, c.id));
        // The mana curve follows the on-screen selection; everything else measures the whole deck.
        // targetCards: the same selection before the MV chips, so picking "MV 3" narrows the
        // bars without shrinking the target the dashed line is drawn from.
        const targetCards = isRealDeck ? preMv.filter((c) => !isMaybe(state.activeFolder, c.id)) : preMv;
        deckCurveView = { folderId: state.activeFolder, cards: mainVisible.slice(), targetCards, filtered: mainVisible.length !== wholeDeck.length };
        if (!(filtersOnly && refreshDeckCurve())) renderDeckAnalysis(deck, wholeDeck); // whole deck minus Maybeboard, not the filtered view
      }

      hideCardPreview();
      syncDeckViewSwitch();
      if (!isRealDeck) deckSection = "deck";
      // A mode switch alone doesn't rebuild the header, so keep its buttons in step here.
      document.querySelectorAll(".dh-modes [data-section]").forEach((b) => { const on = b.dataset.section === deckSection; b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1; });
      const cutting = isRealDeck && deckSection === "cut";
      $("#saved-sort-bar").hidden = cutting || showStart;
      if (cutting) { $("#saved-drawer").hidden = true; savedGrid.classList.remove("list-mode"); savedGrid.classList.add("cut-mode"); renderCutter(deck); return; }
      savedGrid.classList.remove("cut-mode");
      const showCand = deckSection === "cand";
      const sectionCards = showCand ? maybeVisible : mainVisible;
      const ctx = isRealDeck ? workbenchCtx(deck) : null;
      savedGrid.classList.toggle("list-mode", deckView === "list");
      if (showCand && !maybeVisible.length) {
        const any = isRealDeck && maybeCards(deck).length;
        savedGrid.innerHTML = `<div class="maybe-empty">${any ? "No candidates match these filters." : `No candidates yet. Cards you cut land here, and you can ${isPhoneNow() ? "swipe a card left" : "drag a card onto <b>Candidates</b>"} to set it aside. Candidates stay with the deck but outside the 100.`}</div>`;
        return;
      }
      if (deckView === "list") {
        renderDeckList(sectionCards, deck, commanderId, isRealDeck, ctx, showCand);
        return;
      }
      savedGrid.innerHTML = "";
      if (!ctx) { sectionCards.forEach((card) => renderCardTile(card, deck, commanderId, false)); scheduleTiltInit(savedGrid); return; }
      // Grid: a heading per category (with its meter), then that category's cards.
      categoryGroups(sectionCards, ctx).forEach(({ key, label, cards }) => {
        const head = document.createElement("div");
        head.className = "deck-cat-head";
        head.innerHTML = catHeadHtml(key, label, cards, ctx, showCand);
        savedGrid.appendChild(head);
        cards.forEach((card) => renderCardTile(card, deck, commanderId, showCand));
      });
      scheduleTiltInit(savedGrid);
    }

    // ── Deck list view (EDHREC-style) ─────────────────────────────────
    // Cards | List switch on the Decks toolbar. List groups the cards by type into flowing
    // columns; each row shows qty, name, mana cost and how many EDHREC decks for the
    // commander play the card. Hovering a row shows the card beside the cursor.
    // var + hoisted helpers: renderSavedCards can run before this line during start-up.
    var deckView = (() => { try { return localStorage.getItem("deck_view") === "list" ? "list" : "cards"; } catch { return "cards"; } })();
    var deckListCards = new Map(); // id → card for the rows on screen
    var deckListEdhrec = null; // name key → EDHREC entry for the rows on screen
    function syncDeckViewSwitch() {
      document.querySelectorAll("#saved-view-switch [data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === deckView)));
    }
    function deckEdhrecMap(deck, commander) {
      if (!deck || !commander) return null;
      const entry = ensureEdhrecLoaded(commander.name, deck.id); // repaints the list once it resolves
      if (entry.status !== "ready") return null;
      if (!entry.byName) entry.byName = new Map((entry.data.cards || []).map((c) => [edhrecNameKey(c.name), c]));
      return entry.byName;
    }
    function edhrecStats(card) {
      const e = deckListEdhrec?.get(edhrecNameKey(card.name));
      return e ? { inc: Math.round((e.inclusion || 0) * 100), syn: Math.round((e.synergy || 0) * 100) } : null;
    }
    const fmtSyn = (n) => (n >= 0 ? `+${n}%` : `${n}%`);

    function renderDeckList(list, deck, commanderId, isRealDeck, ctx, isCand) {
      const folderId = state.activeFolder;
      const commander = commanderId ? getFolderCards(folderId).find((c) => c.id === commanderId) : null;
      deckListEdhrec = deckEdhrecMap(deck, commander);
      deckListCards = new Map(list.map((c) => [c.id, c]));
      const qty = (c) => cardQty(folderId, c.id);
      const row = (c) => {
        const st = edhrecStats(c);
        const pinned = deck && isPinned(deck.id, c.id);
        const owned = ownedQty(collectionIndex, c) > 0;
        return `<div class="dl-row${isCand ? " cand" : ""}" tabindex="0" role="button" data-id="${c.id}" aria-label="${escAttr(c.name)}">
          <span class="dl-q">${qty(c)}</span>
          <span class="dl-n">${c.id === commanderId ? `<span class="dl-mark crown" aria-hidden="true">${ICON_CROWN}</span>` : ""}<span class="dl-name">${esc(c.name)}</span>${owned ? `<span class="dl-own" title="Owned"></span>` : ""}${pinned ? `<span class="dl-mark" title="Kept when cutting">${ICON_PIN}</span>` : ""}</span>
          ${costPipsHtml(c.mana_cost || c.card_faces?.[0]?.mana_cost)}
          ${isCand ? `<button type="button" class="swapin-btn" data-swapin="${c.id}">Swap in</button>` : `<span class="dl-pct${st && st.inc >= 50 ? " hi" : ""}"${st ? ` title="In ${st.inc}% of EDHREC decks for ${escAttr(commander.name)} · synergy ${fmtSyn(st.syn)}"` : ""}>${st ? `${st.inc}%` : ""}</span>`}
        </div>`;
      };
      const groups = ctx ? categoryGroups(list, ctx) : [{ key: "all", label: "Cards", cards: list }];
      savedGrid.innerHTML = `<div class="deck-list">${groups.map(({ key, label, cards }) =>
        `<section class="dl-group"><h3>${ctx ? catHeadHtml(key, label, cards, ctx, isCand) : esc(label)}</h3>${cards.map(row).join("")}</section>`).join("")}</div>`;
    }

    // ── Workbench: categories, meters, Swap in, and the one-card cutter ──
    // Each card is listed once, under its primary category: a role beats a type.
    const DECK_CATS = [["commander", "Commander"], ["ramp", "Ramp"], ["draw", "Card draw"], ["removal", "Removal"], ["wipes", "Board wipes"], ["interaction", "Interaction"], ["tutors", "Tutors"], ["protection", "Protection"], ["creature", "Creatures"], ["spells", "Other spells"], ["permanents", "Artifacts & enchantments"], ["planeswalker", "Planeswalkers"], ["lands", "Lands"]];
    const ROLE_PRIORITY = ["wipes", "removal", "interaction", "ramp", "draw", "tutors", "protection"];
    // Everything the categories, meters and cutter need for one deck (main deck only).
    function workbenchCtx(deck) {
      const folderId = deck.id;
      const cards = getFolderCards(folderId).filter((c) => !isMaybe(folderId, c.id));
      const commander = deck.commanderId ? cards.find((c) => c.id === deck.commanderId) || null : null;
      const tags = deckReviewCache[folderId]?.data?.identityTags;
      const identityTags = Array.isArray(tags) ? tags : [];
      const profile = effectiveDeckProfile(identityTags);
      const roleDetails = detectRoleDetails(cards, folderId, profilesFromCache(cards));
      const counts = countsFromRoleDetails(roleDetails);
      const roleOf = new Map();
      ROLE_PRIORITY.forEach((k) => (roleDetails[k]?.cards || []).forEach((x) => { if (!roleOf.has(x.name)) roleOf.set(x.name, k); }));
      const s = computeDeckStats(cards, folderId);
      return { deck, folderId, cards, commander, profile, roleDetails, counts, roleOf, s,
        typeTargets: typeTargetsFor(identityLensKeys(identityTags)), edhrecByName: deckEdhrecMap(deck, commander) };
    }
    function primaryCategory(card, ctx) {
      if (ctx.commander && card.id === ctx.commander.id) return "commander";
      if (isLandCard(card)) return "lands";
      const role = ctx.roleOf.get(card.name);
      if (role) return role;
      const t = cardTypes(card);
      if (t.has("creature")) return "creature";
      if (t.has("instant") || t.has("sorcery")) return "spells";
      if (t.has("planeswalker")) return "planeswalker";
      return "permanents";
    }
    function categoryGroups(list, ctx) {
      return DECK_CATS.map(([key, label]) => ({ key, label, cards: list.filter((c) => primaryCategory(c, ctx) === key) })).filter((g) => g.cards.length);
    }
    // n / target for a category. Roles count every card that fills the role (some are listed under another group).
    function catMeter(key, ctx) {
      const { s, profile, counts, typeTargets } = ctx;
      if (ROLE_KEYS.includes(key)) { const t = profile.roleTargets[key] || [0, null]; return { n: counts[key] || 0, lo: t[0], hi: t[1], role: true }; }
      if (key === "lands") return { n: s.lands, lo: profile.landTarget[0], hi: profile.landTarget[1] };
      if (key === "creature") return { n: s.typeCounts.creature || 0, lo: typeTargets.creature[0], hi: typeTargets.creature[1] };
      if (key === "spells") return { n: (s.typeCounts.instant || 0) + (s.typeCounts.sorcery || 0), lo: typeTargets.spells[0], hi: typeTargets.spells[1] };
      return null;
    }
    const catOver = (m) => (m && m.hi != null && m.n > m.hi ? m.n - m.hi : 0);
    const catTone = (m) => (!m ? "" : catOver(m) ? "over" : m.n < m.lo ? "under" : "ok");
    function meterHtml(key, ctx) {
      const m = catMeter(key, ctx);
      if (!m) return "";
      const range = m.hi == null ? `${m.lo}+` : m.lo === m.hi ? `${m.lo}` : `${m.lo}–${m.hi}`;
      const tip = m.role ? `Counts every card that fills this role, including ones listed under another category. Target ${range}.` : `Target ${range}.`;
      return `<span class="cat-meter ${catTone(m)}" title="${escAttr(tip)}">${m.n} / ${range}</span>`;
    }
    function catHeadHtml(key, label, cards, ctx, isCand) {
      const over = isCand ? 0 : catOver(catMeter(key, ctx));
      const n = cards.reduce((t, c) => t + cardQty(ctx.folderId, c.id), 0);
      return `<span class="cat-name">${esc(label)}</span>${isCand ? `<span class="cat-meter">${n}</span>` : meterHtml(key, ctx)}${over && key !== "commander" ? `<button type="button" class="cat-cut" data-cutcat="${key}">Cut ${over} ▸</button>` : ""}`;
    }
    // trimCandidates (07-analysis.js) ranks a category weakest-first; map our groups onto its keys.
    function trimKeyFor(key, card) {
      if (key === "permanents") return card && cardTypes(card).has("enchantment") && !cardTypes(card).has("artifact") ? "enchantment" : "artifact";
      return key;
    }
    function cutQueue(key, ctx) {
      if (key === "commander") return [];
      return trimCandidates(trimKeyFor(key), ctx).filter((x) => !isBasicLand(x.card) && !cutKept.has(x.card.id));
    }

    // Swap a candidate in for the weakest card of its category (or just add it while under 100).
    function swapIn(card) {
      const deck = activeDeck();
      if (!deck) return;
      const ctx = workbenchCtx(deck);
      const key = primaryCategory(card, ctx);
      const out = ctx.s.total >= 100 ? trimCandidates(trimKeyFor(key, card), ctx).find((x) => !isBasicLand(x.card))?.card : null;
      setMaybe(deck.id, card.id, false);
      if (out) setMaybe(deck.id, out.id, true);
      renderSavedCards();
      showToast(out ? `Swapped in ${card.name} for ${out.name}` : `Added ${card.name} to the deck`, { actionLabel: "Undo", ms: 6000, onAction: () => { setMaybe(deck.id, card.id, true); if (out) setMaybe(deck.id, out.id, false); renderSavedCards(); } });
    }
    savedGrid.addEventListener("click", (e) => {
      const sw = e.target.closest("[data-swapin]");
      if (sw) { e.stopPropagation(); const c = state.savedCards.find((x) => x.id === sw.dataset.swapin); if (c) swapIn(c); return; }
      const cc = e.target.closest("[data-cutcat]");
      if (cc) { e.stopPropagation(); cutCat = cc.dataset.cutcat; deckSection = "cut"; renderSavedCards({ filtersOnly: true }); window.scrollTo({ top: 0, behavior: "smooth" }); }
    }, true);

    // The cutter: one card at a time, weakest first, per category. Cut → Candidates; Keep → skip for this session.
    var cutCat = null;
    var cutKept = new Set();
    var cutLog = []; // { kind: "cut" | "keep", card, cat, folderId }
    var cutDeckId = null;
    const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    function renderCutter(deck) {
      // A new deck starts a fresh session (a category picked via "Cut N ▸" is kept; it's validated below).
      if (cutDeckId !== deck.id) { cutDeckId = deck.id; cutKept = new Set(); cutLog = []; }
      const ctx = workbenchCtx(deck);
      const cats = DECK_CATS.filter(([k]) => k !== "commander").map(([key, label]) => ({ key, label, m: catMeter(key, ctx), n: cutQueue(key, ctx).length })).filter((c) => c.n || catOver(c.m));
      cats.sort((a, b) => catOver(b.m) - catOver(a.m));
      if (!cutCat || !cats.some((c) => c.key === cutCat)) cutCat = cats[0]?.key || null;
      const queue = cutCat ? cutQueue(cutCat, ctx) : [];
      const cur = cats.find((c) => c.key === cutCat);
      const need = cur ? catOver(cur.m) : 0;
      const total = ctx.s.total;
      const reviewed = cutLog.filter((l) => l.cat === cutCat);
      const x = queue[0];
      let stage;
      if (!cutCat) stage = `<div class="cut-done"><b>Nothing to cut</b><span>Every card is either the commander, a basic land or one you chose to keep.</span></div>`;
      else if (reviewed.length && (total <= 100 && need === 0)) {
        stage = `<div class="cut-done"><b>${total === 100 ? "Exactly 100" : `${esc(cur.label)} is on target`}</b><span>${cutLog.filter((l) => l.kind === "cut").length} cut to Candidates this session. Try this version, then come back and tune again.</span><button type="button" class="dh-play" data-playtest>${icon("play", { filled: true })}Playtest this version</button></div>`;
      } else if (!x) {
        stage = `<div class="cut-done"><b>Nothing left to review in ${esc(cur.label)}</b><span>You kept every card here. Pick another category, or swap something in from Candidates.</span></div>`;
      } else {
        stage = `<div class="cut-stage">
          <div class="cut-title"><b>${esc(cur.label)}${cur.m ? ` · ${cur.m.n} / ${cur.m.hi == null ? `${cur.m.lo}+` : `${cur.m.lo}–${cur.m.hi}`}` : ""}${need ? `, cut ${need}` : ""}</b><span>Weakest first · ${queue.length} to review · deck ${total} / 100</span></div>
          <div class="cut-dots" aria-hidden="true">${reviewed.slice(-8).map((l) => `<i class="${l.kind}"></i>`).join("")}<i class="now"></i>${queue.slice(1, 8).map(() => "<i></i>").join("")}</div>
          <div class="cut-card" id="cut-card" data-id="${x.card.id}" role="img" aria-label="${escAttr(x.card.name)}"><img src="${largeImage(x.card)}" alt="" draggable="false"><span class="stamp cut">CUT</span><span class="stamp keep">KEEP</span></div>
          <div class="cut-name">${esc(x.card.name)}</div>
          <div class="cut-why">${x.why.split(" · ").map((w) => `<span class="${/^in [0-9]%|^in 1[0-4]%|not on EDHREC|-\d+% synergy|^MV [7-9]|^MV 1\d/.test(w) ? "bad" : ""}">${esc(w)}</span>`).join("")}</div>
          <div class="cut-btns">
            <button type="button" class="cut-btn cut" data-cutdo="cut" title="Cut to Candidates (←)" aria-label="Cut ${escAttr(x.card.name)} to Candidates">${icon("x")}</button>
            <button type="button" class="cut-btn undo" data-cutdo="undo" title="Undo (⌘Z)" aria-label="Undo" ${cutLog.length ? "" : "disabled"}>${icon("undo-2")}</button>
            <button type="button" class="cut-btn keep" data-cutdo="keep" title="Keep (→)" aria-label="Keep ${escAttr(x.card.name)}">${icon("check")}</button>
          </div>
          <div class="cut-keys"><kbd>←</kbd> cut · <kbd>→</kbd> keep · <kbd>⌘Z</kbd> undo · or swipe the card</div>
        </div>`;
      }
      const recent = cutLog.slice(-8).reverse();
      savedGrid.innerHTML = `<div class="cutter">
        <nav class="cut-cats" aria-label="Categories"><h4>Categories</h4>${cats.map((c) => `<button type="button" data-cutpick="${c.key}" aria-pressed="${c.key === cutCat}"><span>${esc(c.label)}</span>${meterHtml(c.key, ctx)}</button>`).join("")}</nav>
        ${stage}
        <aside class="cut-log"><h4>This session</h4>${recent.length ? recent.map((l) => `<div><span class="${l.kind}">${l.kind === "cut" ? "Cut" : "Kept"}</span><span>${esc(l.card.name)}</span></div>`).join("") : `<div>Cuts go to Candidates, so nothing is lost.</div>`}</aside>
      </div>`;
      savedGrid.querySelectorAll("[data-cutpick]").forEach((b) => b.addEventListener("click", () => { cutCat = b.dataset.cutpick; renderCutter(deck); }));
      savedGrid.querySelectorAll("[data-cutdo]").forEach((b) => b.addEventListener("click", () => (b.dataset.cutdo === "undo" ? cutUndo() : cutDecide(b.dataset.cutdo))));
      savedGrid.querySelector("[data-playtest]")?.addEventListener("click", () => $("#saved-playmat-btn").click());
      wireCutSwipe();
    }
    function cutDecide(kind) {
      const el = $("#cut-card");
      const deck = activeDeck();
      if (!el || !deck || el.dataset.busy) return;
      el.dataset.busy = "1";
      const card = state.savedCards.find((c) => c.id === el.dataset.id);
      el.style.transform = `translateX(${kind === "cut" ? -440 : 440}px) rotate(${kind === "cut" ? -16 : 16}deg)`;
      el.style.opacity = "0";
      setTimeout(() => {
        if (!card) return;
        cutLog.push({ kind, card, cat: cutCat, folderId: deck.id });
        if (kind === "cut") { setMaybe(deck.id, card.id, true); renderSavedCards(); }
        else { cutKept.add(card.id); renderCutter(deck); }
      }, reduceMotion() ? 0 : 180);
    }
    function cutUndo() {
      const l = cutLog.pop();
      const deck = activeDeck();
      if (!l || !deck) return;
      cutCat = l.cat;
      if (l.kind === "cut") { setMaybe(l.folderId, l.card.id, false); renderSavedCards(); }
      else { cutKept.delete(l.card.id); renderCutter(deck); }
      showToast(`Undid: ${l.card.name}`);
    }
    function wireCutSwipe() {
      const el = $("#cut-card");
      if (!el) return;
      let x0 = null, dx = 0;
      el.addEventListener("pointerdown", (e) => { x0 = e.clientX; dx = 0; el.setPointerCapture(e.pointerId); el.classList.add("dragging"); });
      el.addEventListener("pointermove", (e) => {
        if (x0 == null) return;
        dx = e.clientX - x0;
        el.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)`;
        el.querySelector(".stamp.cut").style.opacity = Math.max(0, -dx / 120);
        el.querySelector(".stamp.keep").style.opacity = Math.max(0, dx / 120);
      });
      const end = () => {
        if (x0 == null) return;
        x0 = null;
        el.classList.remove("dragging");
        if (dx < -110) cutDecide("cut");
        else if (dx > 110) cutDecide("keep");
        else { el.style.transform = ""; el.querySelectorAll(".stamp").forEach((s) => { s.style.opacity = 0; }); }
      };
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", end);
    }
    document.addEventListener("keydown", (e) => {
      if (state.activeTab !== "saved" || deckSection !== "cut" || !$("#cut-card")) return;
      if (e.target.closest?.("input, textarea, select") || document.querySelector(".modal-overlay.visible")) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); cutDecide("cut"); }
      else if (e.key === "ArrowRight") { e.preventDefault(); cutDecide("keep"); }
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); cutUndo(); }
    });

    // One floating preview, shared by every row. Desktop only (CSS hides it without hover).
    var cardPreviewEl = null;
    function cardPreview() {
      if (!cardPreviewEl) {
        cardPreviewEl = document.createElement("div");
        cardPreviewEl.className = "card-hover-preview";
        cardPreviewEl.hidden = true;
        cardPreviewEl.setAttribute("aria-hidden", "true");
        cardPreviewEl.innerHTML = `<img alt=""><div class="chp-cap"></div>`;
        document.body.appendChild(cardPreviewEl);
      }
      return cardPreviewEl;
    }
    function hideCardPreview() { if (cardPreviewEl) cardPreviewEl.hidden = true; }
    function showCardPreview(card, x, y) {
      const el = cardPreview();
      const img = el.querySelector("img");
      const src = getCardImage(card);
      if (img.getAttribute("src") !== src) img.src = src;
      const st = edhrecStats(card);
      const cap = el.querySelector(".chp-cap");
      cap.hidden = !st;
      if (st) cap.innerHTML = `${st.inc}% of decks <span>· ${fmtSyn(st.syn)} synergy</span>`;
      el.hidden = false;
      const w = el.offsetWidth || 240, h = el.offsetHeight || 360;
      const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
      let left = x + 20;
      if (left + w > vw - 8) left = x - w - 20;
      el.style.left = Math.max(8, left) + "px";
      el.style.top = Math.max(8, Math.min(y - h / 3, vh - h - 8)) + "px";
    }
    const rowCard = (e) => { const r = e.target.closest?.(".dl-row"); return r ? [r, deckListCards.get(r.dataset.id)] : [null, null]; };
    savedGrid.addEventListener("mousemove", (e) => { const [, card] = rowCard(e); if (card) showCardPreview(card, e.clientX, e.clientY); else hideCardPreview(); });
    savedGrid.addEventListener("mouseleave", hideCardPreview);
    savedGrid.addEventListener("focusin", (e) => { const [r, card] = rowCard(e); if (card && r.matches(":focus-visible")) { const b = r.getBoundingClientRect(); showCardPreview(card, b.right, b.top + 12); } });
    savedGrid.addEventListener("focusout", hideCardPreview);
    savedGrid.addEventListener("click", (e) => { const [, card] = rowCard(e); if (card) { hideCardPreview(); showDetail(card); } });
    savedGrid.addEventListener("keydown", (e) => { if (e.key !== "Enter" && e.key !== " ") return; const [, card] = rowCard(e); if (card) { e.preventDefault(); hideCardPreview(); showDetail(card); } });
    savedGrid.addEventListener("contextmenu", (e) => { const [, card] = rowCard(e); if (card) { e.preventDefault(); e.stopPropagation(); hideCardPreview(); openCardContextMenu(card, e.clientX, e.clientY); } });
    window.addEventListener("scroll", hideCardPreview, { passive: true });

    // Builds and appends one card tile to #saved-grid. Shared by the main-deck and
    // Maybeboard sections — `isMaybeCard` only changes styling and the badge.
    function renderCardTile(card, deck, commanderId, isMaybeCard) {
      const el = document.createElement("div");
      el.className = "card-item" + (isMaybeCard ? " maybe" : "");
      const imgUrl = getCardImage(card);
      const price = getPrice(card);
      const isCommander = card.id === commanderId;
      const crownBtn = (deck && isLegendaryCreature(card))
        ? `<button class="icon-btn crown-btn ${isCommander ? "is-commander" : ""}" data-id="${card.id}" title="${isCommander ? "Commander (click to unset)" : "Set as commander"}" aria-label="${isCommander ? "Unset commander" : "Set as commander"}">${ICON_CROWN}</button>`
        : "";
      // Basic lands in a real deck carry an editable per-deck count.
      const countBadge = (state.activeFolder !== "all" && isBasicLand(card))
        ? `<button class="count-badge" title="Click to edit quantity" aria-label="Edit quantity">×${cardQty(state.activeFolder, card.id)}</button>`
        : "";
      el.innerHTML = `
        <img src="${imgUrl}" alt="${esc(card.name)}" loading="lazy">
        ${aiMark(card)}
        ${countBadge}
        ${isCommander ? `<span class="commander-badge">${ICON_CROWN}Commander</span>` : ""}
        ${isMaybeCard ? `<button type="button" class="swapin-btn tile" data-swapin="${card.id}" title="Swap in for the weakest card of its category">Swap in</button>` : ""}
        ${deck && isPinned(deck.id, card.id) ? `<span class="pin-badge${countBadge ? " stacked" : ""}" title="Kept when cutting">${ICON_PIN}</span>` : ""}
        ${ownedQty(collectionIndex, card) > 0 ? `<span class="owned-chip${isCommander || isMaybeCard ? " stacked" : ""}">Owned</span>` : ""}
        <div class="card-info">
          <div class="card-text">
            <div class="card-name" title="${esc(card.name)}">${esc(card.name)}</div>
            <div class="card-price ${price ? "" : "no-price"}">${price || "No price"}</div>
          </div>
          <div class="card-tools">
            ${crownBtn}
            ${flipBtnHtml(card)}
            <button class="icon-btn saved save-btn" data-id="${card.id}" title="Saved" aria-label="Edit decks">${bookmarkIcon(true)}</button>
            <button class="icon-btn detail-btn" data-id="${card.id}" title="Details" aria-label="Details">${ICON_DOTS}</button>
          </div>
        </div>`;
      wireFlipBtn(el, card);
      el.querySelector(".crown-btn")?.addEventListener("click", (e) => { e.stopPropagation(); setDeckCommander(state.activeFolder, card.id); });
      el.querySelector(".count-badge")?.addEventListener("click", (e) => { e.stopPropagation(); startQtyEdit(e.currentTarget, card.id); });
      el.querySelector(".save-btn").addEventListener("click", (e) => { e.stopPropagation(); openSavePopover(card, e.currentTarget); });
      el.querySelector(".detail-btn").addEventListener("click", (e) => { e.stopPropagation(); showDetail(card); });
      el.addEventListener("click", (e) => { if (!e.target.closest("button, input, a, select")) showDetail(card); });
      el.addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); openCardContextMenu(card, e.clientX, e.clientY); });
      el.dataset.cardId = card.id;
      if (deck && !isPhoneNow()) {
        el.draggable = true;
        el.addEventListener("dragstart", (e) => { mbDrag = { id: card.id, from: isMaybeCard ? "maybe" : "deck" }; el.classList.add("dragging"); try { e.dataTransfer.setData("text/plain", card.name); e.dataTransfer.effectAllowed = "move"; } catch {} });
        el.addEventListener("dragend", () => { mbDrag = null; el.classList.remove("dragging"); document.querySelectorAll(".mb-drop").forEach((x) => x.classList.remove("mb-drop")); });
      }
      savedGrid.appendChild(el);
    }

    // Swap a basic land's count badge for an inline number field; commit on Enter/blur.
    function startQtyEdit(badge, cardId) {
      const folderId = state.activeFolder;
      const input = document.createElement("input");
      input.type = "number";
      input.min = "1";
      input.className = "count-edit";
      input.value = cardQty(folderId, cardId);
      badge.replaceWith(input);
      input.focus();
      input.select();
      let settled = false;
      const cancel = () => { if (!settled) { settled = true; renderSavedCards(); } };
      const commit = () => {
        if (settled) return;
        settled = true;
        setCardQty(folderId, cardId, input.value);
        renderFolderRail(); // deck size in the sidebar
        renderSavedCards(); // badge + deck analysis
      };
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); commit(); }
        else if (e.key === "Escape") { e.preventDefault(); cancel(); }
      });
      input.addEventListener("blur", commit);
    }

    // Debounced: rebuilding the grid on every keystroke is wasted work mid-word.
    let savedFilterTimer = null;
    savedFilter.addEventListener("input", () => {
      clearTimeout(savedFilterTimer);
      savedFilterTimer = setTimeout(() => renderSavedCards({ filtersOnly: true }), 160);
    });

