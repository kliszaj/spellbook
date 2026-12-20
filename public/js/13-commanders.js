    // ── Commanders: one, or a legal pair ──────────────────────────────
    // A deck's commander is deck.commanderId; deck.partnerId is set only when it has two. Everything that asks
    // "what is this deck's commander?" goes through deckCommander(), which returns the card itself for one
    // commander and one combined object for a pair (see pairCommanders), or null.
    // This file holds functions only: code in earlier files calls them while the script is still starting up.
    // @testable commanders begin
    // The pairings in the Comprehensive Rules, 702.124 (November 6, 2026): Partner; Partner with [name];
    // Partner—[text], where both need the same text (Friends forever, Character select, Father & son, Survivors, and
    // any added later); Choose a Background with a legendary Background; Doctor's companion with a Time Lord Doctor
    // that has no other creature types. Different abilities can't be combined, and two is always the most.
    function commanderFace(card) { return card?.card_faces?.[0] ? { ...card, ...card.card_faces[0] } : card || {}; }
    function commanderKey(name) {
      return String(name || "").split(" // ")[0].normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/’/g, "'").trim().toLowerCase();
    }
    function commanderFront(card) { return String(card?.name || "").split(" // ")[0].trim(); }
    // [{ kind: "partner" | "with" | "text" | "background" | "companion", text? }], one per partner ability.
    function partnerAbilities(card) {
      return String(commanderFace(card).oracle_text || "").replace(/’/g, "'").split("\n").flatMap((raw) => {
        const line = raw.replace(/\([^)]*\)/g, "").trim();
        let m = /^partner with (.+)$/i.exec(line);
        if (m) return [{ kind: "with", text: m[1].trim() }];
        m = /^partner\s*[—–-]+\s*(.+)$/i.exec(line);
        if (m) return [{ kind: "text", text: m[1].trim().toLowerCase() }];
        if (/^friends forever$/i.test(line)) return [{ kind: "text", text: "friends forever" }]; // its wording before 2025
        if (/^partner$/i.test(line)) return [{ kind: "partner" }];
        if (/^choose a background$/i.test(line)) return [{ kind: "background" }];
        if (/^doctor's companion$/i.test(line)) return [{ kind: "companion" }];
        return [];
      });
    }
    function isLegendaryCard(card) { return /\bLegendary\b/.test(commanderFace(card).type_line || ""); }
    function isBackgroundCard(card) { const t = commanderFace(card).type_line || ""; return isLegendaryCard(card) && /\bEnchantment\b/.test(t) && /\bBackground\b/.test(t); }
    function isDoctorCard(card) { return /^Legendary (\w+ )*Creature\s*[—–-]+\s*Time Lord Doctor$/.test((commanderFace(card).type_line || "").trim()); }
    // Can it lead a deck on its own? A Background can't: it needs a commander that chooses one.
    function canBeCommander(card) {
      const f = commanderFace(card), t = f.type_line || "";
      return (isLegendaryCard(card) && (/\b(Creature|Vehicle)\b/.test(t) || (/\bSpacecraft\b/.test(t) && f.power != null)))
        || /can be your commander|isn't on the battlefield, it's a [^.]*creature/i.test(f.oracle_text || ""); // the second: Grist
    }
    // How two cards may lead a deck together, such as "Partner with", or null when they may not.
    function commanderPairing(a, b) {
      if (!a || !b || commanderKey(a.name) === commanderKey(b.name)) return null;
      if (![a, b].every((c) => isLegendaryCard(c) && (c.legalities?.commander ?? "legal") === "legal")) return null;
      const A = partnerAbilities(a), B = partnerAbilities(b), has = (list, kind) => list.some((x) => x.kind === kind);
      const names = (list, card) => list.some((x) => x.kind === "with" && commanderKey(x.text) === commanderKey(card.name));
      if (has(A, "partner") && has(B, "partner")) return "Partner";
      if (names(A, b) && names(B, a)) return "Partner with";
      const shared = A.find((x) => x.kind === "text" && B.some((y) => y.kind === "text" && y.text === x.text));
      if (shared) return shared.text.charAt(0).toUpperCase() + shared.text.slice(1);
      if ((has(A, "background") && isBackgroundCard(b)) || (has(B, "background") && isBackgroundCard(a))) return "Choose a Background";
      const creature = (c) => /\bCreature\b/.test(commanderFace(c).type_line || "");
      if ((has(A, "companion") && creature(a) && isDoctorCard(b)) || (has(B, "companion") && creature(b) && isDoctorCard(a))) return "Doctor's companion";
      return null;
    }
    function canHaveSecondCommander(card) { return Boolean(card) && canBeCommander(card) && (partnerAbilities(card).length > 0 || isDoctorCard(card)); }
    // Scryfall query for the cards that may join this one. commanderPairing has the last word on each result.
    function secondCommanderQuery(card) {
      const q = partnerAbilities(card).map((x) => ({
        partner: `(keyword:partner -keyword:"partner with" -o:"partner—")`, with: `!"${String(x.text || "").replace(/"/g, "")}"`,
        text: `o:"partner—${x.text}"`, background: "(t:background t:legendary t:enchantment)", companion: `t:"time lord doctor"`,
      })[x.kind]);
      if (isDoctorCard(card)) q.push(`o:"doctor's companion"`);
      if (isBackgroundCard(card)) q.push(`o:"choose a background"`); // Faceless One is both
      return q.length ? `(${[...new Set(q)].join(" or ")})` : "";
    }
    function secondCommanderLabel(card) {
      const list = partnerAbilities(card), one = list.length === 1 ? list[0] : null;
      if (one?.kind === "with") return `Add ${one.text}`;
      if (one?.kind === "partner") return "Add a partner";
      if (one?.kind === "background") return "Add a Background";
      if (one?.kind === "companion") return "Add a Doctor";
      return !list.length && isDoctorCard(card) ? "Add a companion" : "Add a second commander";
    }
    // Two commanders as one card-like object: names joined by " + ", colour identities and rules text combined.
    // `parts` holds the cards. It has no mana value or picture, since the two are cast and shown separately.
    function pairCommanders(a, b) {
      return {
        id: `${a.id}+${b.id}`, name: `${commanderFront(a)} + ${commanderFront(b)}`, parts: [a, b],
        color_identity: ["W", "U", "B", "R", "G"].filter((c) => [a, b].some((x) => (x.color_identity || []).includes(c))),
        type_line: `${a.type_line || ""} // ${b.type_line || ""}`,
        oracle_text: [a, b].map((c) => c.oracle_text || (c.card_faces || []).map((f) => f.oracle_text || "").join("\n")).join("\n"),
        legalities: { commander: "legal" },
      };
    }
    // The real cards behind what deckCommander returns: [], [card] or [card, card].
    function commanderParts(commander) { return commander ? commander.parts || [commander] : []; }
    function isCommanderIn(commander, card) { return Boolean(card) && commanderParts(commander).some((c) => c.id === card.id); }
    // `cards`: the deck's main cards. A second commander that isn't a legal pair with the first (a device on an older
    // version changed only the first one) is an ordinary card of the deck; one left alone leads if it can.
    function deckCommander(deck, cards) {
      const find = (id) => (id && cards.find((c) => c.id === id)) || null;
      const a = find(deck?.commanderId), b = find(deck?.partnerId);
      if (a && b && commanderPairing(a, b)) return pairCommanders(a, b);
      return a || (b && canBeCommander(b) ? b : null);
    }
    // Two cards in the order they're saved: the one that can lead alone comes first. null when it isn't a legal pair.
    function orderedPair(a, b) { return !commanderPairing(a, b) ? null : !canBeCommander(a) && canBeCommander(b) ? [b, a] : [a, b]; }
    // What pressing a card's crown does: { action, cards } with the commanders afterwards. "pair" adds a second,
    // "swap" replaces the one of two that doesn't fit, "set" replaces all. null: the card can't be a commander here.
    function crownResult(commander, card) {
      const now = commanderParts(commander);
      if (now.some((c) => c.id === card.id)) return { action: "unset", cards: now.filter((c) => c.id !== card.id && canBeCommander(c)) };
      const pair = now.map((c) => orderedPair(c, card)).find(Boolean);
      if (pair) return { action: now.length > 1 ? "swap" : "pair", cards: pair };
      return canBeCommander(card) ? { action: "set", cards: [card] } : null;
    }
    function crownLabel(commander, card) {
      const r = crownResult(commander, card);
      if (r?.action === "swap") return `Replace ${commanderFront(commanderParts(commander).find((c) => !r.cards.includes(c)))} as commander`;
      return r ? { unset: "Unset commander", pair: "Add as second commander", set: "Set as commander" }[r.action] : "";
    }
    // The commanders an imported list marks, given the deck's current one. `note` says what couldn't be followed.
    function importedCommanders(marked, commander) {
      const now = commanderParts(commander), able = marked.filter(canBeCommander);
      const pair = marked.length === 2 ? orderedPair(marked[0], marked[1]) : null;
      const same = (a, b) => commanderKey(a.name) === commanderKey(b.name); // any printing
      const wanted = (pair || able.slice(0, 1)).map((w) => now.find((c) => same(c, w)) || w);
      if (!wanted.length) return { cards: null, note: "" };
      if (now.length && !now.every((c) => wanted.includes(c))) return { cards: null, note: `Kept ${commander.name} as the commander.` };
      const note = marked.length > 1 && !pair ? `${marked.map(commanderFront).join(" and ")} can't be commanders together, so only ${commanderFront(wanted[0])} is one.` : "";
      return { cards: now.length === wanted.length ? null : wanted, note };
    }
    // @testable commanders end

    // The active commander(s) of a saved deck, from its main cards.
    function deckCommanderOf(deck) {
      return deck ? deckCommander(deck, getFolderCards(deck.id).filter((c) => !isMaybe(deck.id, c.id))) : null;
    }
    function saveDeckCommanders(deckId, ids) {
      const deck = state.folders.find((f) => f.id === deckId);
      if (!deck) return;
      deck.commanderId = ids[0] || null;
      // Sent as null, not left out: the server keeps what an op doesn't mention. Decks that never had two stay as they are.
      if (ids[1] || "partnerId" in deck) deck.partnerId = ids[1] || null;
      ids.forEach((id) => { if (id) setMaybe(deckId, id, false); }); // a commander can never be a Candidate
      saveFolders();
      queueOp({ type: "upsertFolder", folder: deck });
      renderSavedCards();
    }
    // `cards`: the deck's commanders from now on, none, one or a legal pair, already in the deck.
    function setDeckCommanders(deckId, cards, message = "") {
      const deck = state.folders.find((f) => f.id === deckId);
      if (!deck) return;
      const before = [deck.commanderId || null, deck.partnerId || null];
      saveDeckCommanders(deckId, cards.map((c) => c.id));
      if (message) showToast(message, { actionLabel: "Undo", onAction: () => saveDeckCommanders(deckId, before) });
    }
    // The crown on a card, and the same item in its menu.
    function toggleDeckCommander(deckId, card) {
      const now = deckCommanderOf(state.folders.find((f) => f.id === deckId)), r = crownResult(now, card);
      if (!r) return;
      const parts = commanderParts(now), dropped = parts.filter((c) => c.id !== card.id && !r.cards.includes(c));
      const names = (list) => list.map(commanderFront).join(" and ");
      let message = "";
      if (r.action === "pair") message = `${names(r.cards)} are both commanders now.`;
      else if (r.action === "unset" && parts.length > 1) message = dropped.length ? `${names(dropped)} can't be a commander alone, so the deck has none now.` : `${names(r.cards)} is the only commander now.`;
      else if (parts.length > 1) message = `${names(r.cards)} ${r.cards.length > 1 ? "are the commanders" : "is the only commander"} now. ${names(dropped)} ${dropped.length > 1 ? "stay" : "stays"} in the deck.`;
      setDeckCommanders(deckId, r.cards, message);
    }
    // Under the deck's name: both commanders, or an invitation when the one it has may take a second.
    function commanderLineHtml(commander) {
      const parts = commanderParts(commander);
      if (parts.length < 2 && !canHaveSecondCommander(parts[0])) return "";
      return `<div class="dh-cmds">${icon("crown")}${parts.map((c) => `<button type="button" class="dh-cmd" data-cmd-show="${escAttr(c.id)}" title="Show ${escAttr(c.name)}">${esc(commanderFront(c))}</button>`).join(`<span aria-hidden="true">+</span>`)}
        <button type="button" class="dh-cmd-edit" data-cmd-edit>${parts.length > 1 ? "Change" : esc(secondCommanderLabel(parts[0]))}</button></div>`;
    }
    document.addEventListener("click", (e) => {
      const show = e.target.closest("[data-cmd-show]");
      if (show) { const c = state.savedCards.find((x) => x.id === show.dataset.cmdShow); if (c) showDetail(c); }
      else if (e.target.closest("[data-cmd-edit]")) { const deck = activeDeck(); if (deck) openNewDeck({ deck }); }
    });
