    // ── Export visible saved cards as a Cardmarket import list ──
    // Cardmarket matches double-faced/split cards by their front-face name, so we
    // take the part before " // ". Non-basics are singletons; basics use their count.
    function cardmarketLine(card, qty) {
      const name = String(card.name || "").split(" // ")[0].trim();
      return `${Math.max(1, qty || 1)} ${name}`;
    }
    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        let ok = false;
        try { ok = document.execCommand("copy"); } catch { ok = false; }
        document.body.removeChild(ta);
        return ok;
      }
    }
    let exportFlashTimer = null;
    // "missing": only what you'd have to buy — the deck's count minus the copies you own,
    // skipping basic lands (nobody orders those). Needs an uploaded collection.
    // "deck": the whole main deck whatever the filters show, copied with its commanders under their own heading.
    function exportLines(mode) {
      const cards = mode === "deck" ? getFolderCards(state.activeFolder).filter((c) => !isMaybe(state.activeFolder, c.id)) : state.savedVisible || [];
      return cards.flatMap((c) => {
        const want = cardQty(state.activeFolder, c.id);
        if (mode !== "missing") return [{ c, qty: want }];
        if (isBasicLand(c)) return [];
        const need = want - ownedQty(collectionIndex, c);
        return need > 0 ? [{ c, qty: need }] : [];
      });
    }
    async function exportSavedList(mode = "all") {
      const lines = exportLines(mode);
      const label = savedExportBtn.querySelector(".export-label");
      if (!lines.length) {
        clearTimeout(exportFlashTimer);
        label.textContent = mode === "missing" ? "You own them all" : "Nothing to copy";
        exportFlashTimer = setTimeout(() => { label.textContent = "Export"; }, 1600);
        return;
      }
      const deck = mode === "deck" ? activeDeck() : null;
      const text = deck ? playmatDeckList(playmatDeckFor(deck)) : lines.map(({ c, qty }) => cardmarketLine(c, qty)).join("\n");
      // Quantity-weighted so the flash matches what actually pastes (basics carry ×N).
      const totalCards = lines.reduce((n, l) => n + l.qty, 0);
      const ok = await copyText(text);
      clearTimeout(exportFlashTimer);
      if (ok) {
        savedExportBtn.classList.add("copied");
        label.textContent = `Copied ${totalCards}`;
      } else {
        label.textContent = "Copy failed";
      }
      exportFlashTimer = setTimeout(() => {
        savedExportBtn.classList.remove("copied");
        label.textContent = "Export";
      }, 1600);
    }
    const exportMenu = $("#saved-export-menu");
    function closeExportMenu() { exportMenu.hidden = true; savedExportBtn.setAttribute("aria-expanded", "false"); }
    savedExportBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!exportMenu.hidden) { closeExportMenu(); return; }
      const count = (mode) => exportLines(mode).reduce((n, l) => n + l.qty, 0);
      $("#export-all-sub").textContent = `${count("all")} cards · Cardmarket list`;
      exportMenu.querySelector('[data-export="deck"]').hidden = !activeDeck();
      $("#export-deck-sub").textContent = `${count("deck")} cards · commander marked`;
      const missingBtn = exportMenu.querySelector('[data-export="missing"]');
      if (hasCollection()) {
        const n = count("missing");
        const eur = exportLines("missing").reduce((s, l) => s + (priceNum(l.c) || 0) * l.qty, 0);
        $("#export-missing-sub").textContent = n ? `${n} cards · ≈ €${eur.toFixed(2)}` : "You own every card shown";
        missingBtn.disabled = n === 0;
      } else {
        $("#export-missing-sub").textContent = "Upload your collection first";
        missingBtn.disabled = true;
      }
      exportMenu.hidden = false;
      savedExportBtn.setAttribute("aria-expanded", "true");
      exportMenu.querySelector("button:not(:disabled)")?.focus();
    });
    exportMenu.addEventListener("click", (e) => {
      const item = e.target.closest("[data-export]");
      if (!item || item.disabled) return;
      closeExportMenu();
      exportSavedList(item.dataset.export);
    });
    document.addEventListener("click", (e) => { if (!exportMenu.hidden && !e.target.closest(".export-wrap")) closeExportMenu(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !exportMenu.hidden) { closeExportMenu(); savedExportBtn.focus(); } });

    // ── Play in Playmat ──
    // Playmat (a web client for XMage) opens /import#deck=<payload> with the deck in its import sheet; the
    // player confirms there. The payload is base64url JSON {site, url, text, name}, the shape Playmat's own
    // "Send to Playmat" bookmarklet uses (Mage.Web.Client/src/core/deckImport/payload.ts). It rides in the
    // URL fragment, which the browser never sends to any server.
    // @testable playmat-helpers begin
    const PLAYMAT_MAX_PAYLOAD_BYTES = 200 * 1024; // Playmat refuses larger payloads
    function playmatDeckList(deck) {
      const line = (c) => `${Math.max(1, Math.floor(c.qty) || 1)} ${String(c.name || "").trim()}`;
      const commanders = (deck.commanders || []).filter((c) => c && c.name);
      const main = (deck.main || []).filter((c) => c && c.name);
      const parts = [];
      if (commanders.length) parts.push("Commander", ...commanders.map(line), "");
      parts.push("Deck", ...main.map(line));
      return parts.join("\n");
    }
    function encodePlaymatPayload(payload) {
      const bytes = new TextEncoder().encode(JSON.stringify(payload));
      let binary = "";
      for (const b of bytes) binary += String.fromCharCode(b);
      return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }
    function playmatImportUrl(base, payload) {
      const encoded = encodePlaymatPayload(payload);
      if (encoded.length > Math.ceil((PLAYMAT_MAX_PAYLOAD_BYTES * 4) / 3)) return null;
      return `${String(base).replace(/\/+$/, "")}/import#deck=${encoded}`;
    }
    // @testable playmat-helpers end

    function playmatDeckFor(deck) {
      const cards = getFolderCards(deck.id).filter((c) => !isMaybe(deck.id, c.id));
      const entry = (c) => ({ name: c.name, qty: cardQty(deck.id, c.id) });
      const commander = deckCommander(deck, cards);
      return {
        commanders: commanderParts(commander).map(entry),
        main: cards.filter((c) => !isCommanderIn(commander, c)).map(entry),
      };
    }
    $("#saved-playmat-btn").addEventListener("click", () => {
      const deck = state.folders.find((f) => f.id === state.activeFolder && f.id !== DEFAULT_FOLDER);
      if (!deck) return;
      const base = state.aiSettings?.playmatUrl || "";
      if (!base) {
        showSettings();
        const input = $("#playmat-url-input");
        input.focus();
        showStatus("Add your Playmat address in Settings first", true);
        return;
      }
      const url = playmatImportUrl(base, {
        site: "spellbook",
        url: location.origin + "/",
        text: playmatDeckList(playmatDeckFor(deck)),
        name: deck.name,
      });
      if (!url) { showStatus("This deck is too big to send to Playmat", true); return; }
      window.open(url, "_blank", "noopener");
    });

    // ── Import a pasted card list into the current deck ──
    const importModal = $("#import-modal");
    const importInput = $("#import-input");
    const importStatus = $("#import-status");
    const importRunBtn = $("#import-run");
    function showImport() { importInput.value = ""; importStatus.textContent = ""; importModal.classList.add("visible"); setTimeout(() => importInput.focus(), 0); }
    function hideImport() { importModal.classList.remove("visible"); }
    $("#saved-import-btn").addEventListener("click", showImport);
    $("#deck-start-import").addEventListener("click", showImport);
    $("#deck-start-pick").addEventListener("click", () => {
      const deck = state.folders.find((f) => f.id === state.activeFolder) || null;
      openNewDeck({ deck });
    });
    $("#import-cancel").addEventListener("click", hideImport);
    importModal.addEventListener("click", (e) => { if (e.target === importModal) hideImport(); });

    // @testable import-helpers begin
    // Accepts "1 Sol Ring", "1x Sol Ring", "Sol Ring (CMR) 314", bare names, etc.
    // Returns [{ name, qty, commander? }] deduped by name (leading counts summed). `commander` marks cards under a
    // "Commander" heading (up to a blank line or the next heading) or tagged *CMDR*, [Commander] or "# !Commander".
    function parseImportList(text) {
      const byName = new Map();
      let inCommanders = false, any = false;
      (text || "").split(/\r?\n/).forEach((raw) => {
        let line = raw.trim();
        if (!line) { if (any) inCommanders = false; return; }
        const heading = /^(?:\/\/|#)?\s*(commanders?|deck|main ?(?:deck|board)?|sideboard|maybeboard|companion)\s*(?:\(\d+\))?:?$/i.exec(line);
        if (heading) { inCommanders = /^commander/i.test(heading[1]); any = false; return; }
        if (line.startsWith("//") || line.startsWith("#")) return;
        const tag = /\s*(?:\*CMDR\*|\[commander\b[^\]]*\]|#\s*!commander\b)/i;
        const commander = inCommanders || tag.test(line);
        line = line.replace(tag, "").trim();
        any = true;
        const m = line.match(/^(\d+)\s*[xX]?\s+/);
        const qty = m ? Math.max(1, parseInt(m[1], 10) || 1) : 1;
        line = line.replace(/^\d+\s*[xX]?\s+/, "");          // leading quantity
        line = line.replace(/\s*\([^)]*\)\s*\d*\s*$/, "");    // trailing "(SET) 123"
        line = line.replace(/\s+\d+\s*$/, "");                // trailing collector number
        line = line.split("//")[0].trim();                    // front face of a DFC
        if (!line) return;
        const key = line.toLowerCase();
        const prev = byName.get(key);
        if (prev) { prev.qty += qty; if (commander) prev.commander = true; }
        else byName.set(key, { name: line, qty, ...(commander ? { commander: true } : {}) });
      });
      return [...byName.values()];
    }
    // @testable import-helpers end

    importRunBtn.addEventListener("click", runImport);
    async function runImport() {
      const parsed = parseImportList(importInput.value);
      if (!parsed.length) { importStatus.textContent = "No card names found."; return; }
      const names = parsed.map((p) => p.name);
      const qtyByName = new Map(parsed.map((p) => [p.name.toLowerCase(), p.qty]));
      const target = ensureActiveDeck();
      if (!target) { importStatus.textContent = "Create a deck first (+ New deck in the deck list)."; return; }
      importRunBtn.disabled = true; importRunBtn.textContent = "Importing…";
      importStatus.textContent = `Looking up ${names.length} cards…`;
      try {
        const found = [];
        const notFound = [];
        const unreached = []; // names in a batch Scryfall couldn't answer (rate limit, outage), even after retries
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        for (let i = 0; i < names.length; i += 75) {
          const batch = names.slice(i, i + 75);
          if (i) await wait(100); // Scryfall asks for ~10 requests a second at most
          let data = null;
          for (let attempt = 0; attempt < 3 && !data; attempt++) {
            if (attempt) await wait(1000 * attempt);
            const res = await fetch("https://api.scryfall.com/cards/collection", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ identifiers: batch.map((n) => ({ name: n })) }),
            }).catch(() => null);
            if (res?.ok) data = await res.json();
            else if (res && res.status < 500 && res.status !== 429) break; // a real refusal: retrying won't help
          }
          if (!data) { unreached.push(...batch); continue; }
          found.push(...(data.data || []));
          notFound.push(...(data.not_found || []).map((id) => id.name).filter(Boolean));
        }
        let added = 0;
        found.forEach((card) => {
          if (!isCardSaved(card.id) || !cardFolders(card.id).includes(target)) { setCardFolder(card, target, true); added++; }
          // Only basic lands carry a stacked count; everything else stays a singleton.
          if (isBasicLand(card)) {
            const q = qtyByName.get(String(card.name).toLowerCase());
            if (q && q > 1) setCardQty(target, card.id, q);
          }
        });
        // Cards the list marks as commanders lead the deck, unless it already has another one.
        const marked = parsed.filter((p) => p.commander).map((p) => found.find((c) => commanderKey(c.name) === commanderKey(p.name))).filter(Boolean);
        const lead = importedCommanders(marked, deckCommanderOf(state.folders.find((f) => f.id === target)));
        if (lead.cards) setDeckCommanders(target, lead.cards);
        renderFolderRail();
        renderSavedCards();
        const list = (arr) => arr.slice(0, 5).join(", ") + (arr.length > 5 ? ` and ${arr.length - 5} more` : "");
        const parts = [`Added ${added} card${added === 1 ? "" : "s"}.`];
        if (lead.cards) parts.push(`${lead.cards.length > 1 ? "Commanders" : "Commander"}: ${lead.cards.map(commanderFront).join(" and ")}.`);
        if (lead.note) parts.push(lead.note);
        if (notFound.length) parts.push(`Not found: ${list(notFound)}.`);
        if (unreached.length) parts.push(`Scryfall didn't answer for ${unreached.length} card${unreached.length === 1 ? "" : "s"}; import again to add them.`);
        importStatus.textContent = parts.join(" ");
        // stay open when something needs the player's attention
        if (added && !notFound.length && !unreached.length && !lead.note) setTimeout(hideImport, 1400);
      } catch (err) {
        importStatus.textContent = "Import failed — please try again.";
      } finally {
        importRunBtn.disabled = false; importRunBtn.textContent = "Import";
      }
    }

    // One page at a time: a double click would otherwise fetch and add the same page twice.
    loadMoreBtn.addEventListener("click", async () => {
      if (!state.nextPage || loadMoreBtn.disabled) return;
      loadMoreBtn.disabled = true;
      try { await searchScryfall(null, state.nextPage); } finally { loadMoreBtn.disabled = false; }
    });

    (() => {
      const btn = $("#query-more-btn"), menu = $("#query-menu");
      const close = () => { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); };
      btn.addEventListener("click", (e) => { e.stopPropagation(); const open = menu.hidden; menu.hidden = !open; btn.setAttribute("aria-expanded", String(open)); if (open) menu.querySelector("button")?.focus(); });
      menu.addEventListener("keydown", (e) => {
        const items = [...menu.querySelectorAll("button")];
        const i = items.indexOf(document.activeElement);
        if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus(); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); btn.focus(); }
      });
      // Copy keeps the menu open long enough to show "Copied"; the others close it.
      menu.addEventListener("click", (e) => { if (!e.target.closest("#copy-query-btn")) setTimeout(close, 0); });
      document.addEventListener("click", (e) => { if (!menu.hidden && !e.target.closest(".query-more")) close(); });
    })();
    $("#copy-query-btn").addEventListener("click", async () => {
      const btn = $("#copy-query-btn");
      const ok = await copyText(state.currentQuery);
      btn.classList.toggle("copied", ok);
      btn.title = ok ? "Copied" : "Copy failed";
      setTimeout(() => { btn.classList.remove("copied"); btn.title = "Copy the full query"; }, 1500);
    });

    $("#open-scryfall-btn").addEventListener("click", () => {
      window.open(`https://scryfall.com/search?q=${encodeURIComponent(state.currentQuery)}`, "_blank");
    });

    // Inline icons for the card hover overlay
    const ICON_DOTS = icon("ellipsis");
    const ICON_PIN = icon("pin");
    const ICON_CROWN = icon("crown");
    function bookmarkIcon(filled) {
      return icon("bookmark", { filled });
    }
    // Sparkles icon (Lucide, ISC-licensed) — marks anything the AI produced
    const ICON_SPARKLE = icon("sparkles");
    // Corner badge shown on cards the AI recommended (those carrying a reason)
    function aiMark(card) {
      return card._reason ? `<span class="ai-mark" title="AI recommendation">${ICON_SPARKLE}</span>` : "";
    }

