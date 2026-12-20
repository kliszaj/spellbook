    // ── Command palette (Ctrl/⌘+K) ──
    (() => {
      const scrim = $("#cmdk"), input = $("#cmdk-input"), list = $("#cmdk-list");
      const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
      $("#cmdk-kbd").textContent = mac ? "⌘K" : "Ctrl K";
      let items = [], sel = 0, lastFocus = null;
      const go = (tab) => { setActiveTab(tab); window.scrollTo(0, 0); };
      function build(q) {
        const deck = activeDeck();
        const out = [];
        state.folders.filter((d) => d.id !== pendingDeckDelete?.id).forEach((d) => out.push({ sec: "Decks", label: d.name, hint: `${folderCount(d.id)} cards`, run: () => { state.activeFolder = d.id; state.addingClosed = false; go("saved"); renderSavedCards(); } }));
        const act = (label, run, hint = "") => out.push({ sec: "Actions", label, hint, run });
        act("Go to Search", () => go("search"));
        act("Go to Decks", () => go("saved"));
        act("Go to Collection", () => go("collection"));
        act("New deck", () => openNewDeck());
        if (deck) {
          const cmd = deck.commanderId ? state.savedCards.find((c) => c.id === deck.commanderId) : null;
          act(`Autofill ${deck.name}`, () => { go("saved"); openAutofill(deck, cmd); });
          act(`Goldfish ${deck.name}`, () => openGoldfish(deck));
          if (deckMainTotal(deck.id) >= ANALYSIS_MIN_CARDS) act(`AI review of ${deck.name}`, () => { go("saved"); deckSection = "deck"; renderSavedCards(); openDetails("ai"); $("#da-review-btn")?.click(); });
          act(`Export ${deck.name}`, () => { go("saved"); renderSavedCards(); setTimeout(() => savedExportBtn?.click(), 60); });
          const path = lastDeckPath && lastDeckPath.deckId === deck.id ? lastDeckPath : null;
          const st = path?.steps[path.current];
          if (st?.action && !st.done) act(`Next step: ${st.title}`, () => st.action.run(), st.action.label);
        }
        act("Settings", () => showSettings());
        const theme = document.documentElement.dataset.theme;
        act(theme === "dark" ? "Switch to light mode" : "Switch to dark mode", () => { const v = theme === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = v; lsSet("theme", v); const s = $("#theme-select"); if (s) s.value = v; });
        if (deck && q) getFolderCards(deck.id).forEach((c) => out.push({ sec: `In ${deck.name}`, label: c.name, hint: isMaybe(deck.id, c.id) ? "Maybe" : "", run: () => { go("saved"); showDetail(c); } }));
        const ql = q.toLowerCase();
        let hits = !ql ? out.filter((x) => x.sec !== `In ${deck?.name}`) : out.filter((x) => x.label.toLowerCase().includes(ql))
          .sort((a, b) => (b.label.toLowerCase().startsWith(ql) - a.label.toLowerCase().startsWith(ql)));
        hits = hits.slice(0, 40);
        if (q) hits.push({ sec: "Search", label: `Search cards for "${q}"`, hint: "↵", run: () => { go("search"); searchInput.value = q; doSearch(); } });
        return hits;
      }
      function render() {
        items = build(input.value.trim());
        sel = Math.max(0, Math.min(sel, items.length - 1));
        let sec = "", html = "";
        items.forEach((it, i) => {
          if (it.sec !== sec) { html += `<div class="cmdk-sec">${esc(it.sec)}</div>`; sec = it.sec; }
          html += `<button type="button" class="cmdk-item${i === sel ? " on" : ""}" role="option" aria-selected="${i === sel}" data-i="${i}"><span>${esc(it.label)}</span><small>${esc(it.hint || "")}</small></button>`;
        });
        list.innerHTML = html || `<div class="cmdk-empty">Nothing matches.</div>`;
        list.querySelector(".cmdk-item.on")?.scrollIntoView({ block: "nearest" });
      }
      function open() { lastFocus = document.activeElement; scrim.hidden = false; input.value = ""; sel = 0; render(); input.focus(); }
      function close() { scrim.hidden = true; lastFocus?.focus?.(); }
      function runSel() { const it = items[sel]; close(); it?.run(); }
      $("#cmdk-btn").addEventListener("click", open);
      scrim.addEventListener("click", (e) => { if (e.target === scrim) close(); });
      list.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) { sel = +b.dataset.i; runSel(); } });
      input.addEventListener("input", () => { sel = 0; render(); });
      input.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); sel = (sel + 1) % Math.max(1, items.length); render(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); sel = (sel - 1 + items.length) % Math.max(1, items.length); render(); }
        else if (e.key === "Enter") { e.preventDefault(); runSel(); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
      });
      document.addEventListener("keydown", (e) => {
        if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); scrim.hidden ? open() : close(); }
      });
    })();

    // ── Card-name suggestions under the search field (Scryfall autocomplete; plain names only) ──
    (() => {
      const box = $("#ac-list");
      let timer = null, ctrl = null, names = [], sel = -1;
      const bar = () => searchInput.closest(".search-bar");
      const hide = () => { box.hidden = true; sel = -1; names = []; };
      function place() {
        const r = bar().getBoundingClientRect();
        box.style.left = r.left + "px"; box.style.top = r.bottom + 6 + "px"; box.style.width = r.width + "px";
      }
      function render(q) {
        if (!names.length) return hide();
        const re = new RegExp("(" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "i");
        box.innerHTML = names.map((n, i) => `<button type="button" class="ac-item${i === sel ? " on" : ""}" role="option" data-i="${i}">${esc(n).replace(re, "<mark>$1</mark>")}</button>`).join("");
        place();
        box.hidden = false;
      }
      searchInput.addEventListener("input", () => {
        clearTimeout(timer);
        const q = searchInput.value.trim();
        if (q.length < 2 || !isBareNameQuery(q) || q.includes("\n")) return hide();
        timer = setTimeout(async () => {
          ctrl?.abort(); ctrl = new AbortController();
          try {
            const r = await fetch(`https://api.scryfall.com/cards/autocomplete?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
            const d = await r.json();
            if (searchInput.value.trim() !== q) return;
            names = (d.data || []).slice(0, 8); sel = -1; render(q);
          } catch { /* offline or superseded */ }
        }, 160);
      });
      // Capture phase: runs before the field's own Enter-to-search handler.
      searchInput.addEventListener("keydown", (e) => {
        if (box.hidden) return;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          sel = e.key === "ArrowDown" ? Math.min(names.length - 1, sel + 1) : Math.max(-1, sel - 1);
          render(searchInput.value.trim());
        } else if (e.key === "Enter" && !e.shiftKey) {
          if (sel >= 0) searchInput.value = names[sel];
          hide();
        } else if (e.key === "Escape") { e.preventDefault(); hide(); }
      }, true);
      box.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus in the field
      box.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (!b) return; searchInput.value = names[+b.dataset.i]; hide(); doSearch(); });
      searchInput.addEventListener("blur", () => setTimeout(hide, 120));
      window.addEventListener("resize", () => { if (!box.hidden) place(); });
      window.addEventListener("scroll", () => { if (!box.hidden) place(); }, { passive: true });
    })();

    // ── Appearance: device / light / dark ──
    (() => {
      const sel = $("#theme-select");
      if (!sel) return;
      let t = "light";
      try { t = localStorage.getItem("theme") || "light"; } catch {}
      sel.value = t;
      sel.addEventListener("change", () => {
        const v = sel.value;
        if (v === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = v;
        lsSet("theme", v);
      });
    })();

    // ── Deck · Candidates · Cut: click to switch; drop a dragged card on Deck or Candidates to move it ──
    (() => {
      const host = $("#deck-progress");
      const cardById = (id) => state.savedCards.find((c) => c.id === id);
      const accepts = (btn) => mbDrag && ((btn.dataset.section === "cand" && mbDrag.from === "deck") || (btn.dataset.section === "deck" && mbDrag.from === "maybe"));
      host.addEventListener("click", (e) => {
        const btn = e.target.closest(".dh-modes [data-section]");
        if (!btn) return;
        deckSection = btn.dataset.section;
        renderSavedCards({ filtersOnly: true });
      });
      host.addEventListener("keydown", (e) => {
        const btn = e.target.closest(".dh-modes [data-section]");
        if (!btn || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
        const all = [...host.querySelectorAll(".dh-modes [data-section]")];
        const next = all[(all.indexOf(btn) + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length];
        e.preventDefault(); deckSection = next.dataset.section; renderSavedCards({ filtersOnly: true });
        host.querySelector(`.dh-modes [data-section="${deckSection}"]`)?.focus();
      });
      host.addEventListener("dragover", (e) => { const btn = e.target.closest(".dh-modes [data-section]"); if (btn && accepts(btn)) { e.preventDefault(); btn.classList.add("drop-on"); } });
      host.addEventListener("dragleave", (e) => e.target.closest?.(".dh-modes [data-section]")?.classList.remove("drop-on"));
      host.addEventListener("drop", (e) => {
        const btn = e.target.closest(".dh-modes [data-section]");
        if (!btn || !accepts(btn)) return;
        e.preventDefault();
        const card = cardById(mbDrag.id);
        mbDrag = null;
        if (card) maybeMove(card, btn.dataset.section === "cand");
      });
      document.addEventListener("dragstart", () => { if (mbDrag) host.classList.add("dragging"); });
      document.addEventListener("dragend", () => host.classList.remove("dragging"));
      document.addEventListener("drop", () => host.classList.remove("dragging"));
      // Header: previous / next, pin, close.
      $("#focus-prev").addEventListener("click", () => stepFocus(-1));
      $("#focus-next").addEventListener("click", () => stepFocus(1));
      $("#focus-close").addEventListener("click", closeFocus);
      $("#focus-pin").addEventListener("click", () => {
        focusUi.pinned = !focusUi.pinned;
        lsSet("focus_pinned", focusUi.pinned ? "1" : "0");
        if (!focusUi.pinned && !state.detailCard) return closeFocus();
        updateFocusStack();
      });
      // Esc closes, ←/→ step through the cards. Capture phase, so a dialog or menu on top
      // still counts as open here and handles the key itself.
      document.addEventListener("keydown", (e) => {
        if (isPhoneNow() || !focusUi.open || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        if (!["Escape", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
        if (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
        if (document.querySelector(".af-scrim:not([hidden]), .modal-overlay.visible, .card-lightbox:not([hidden]), .gf:not([hidden]), .cmdk-scrim:not([hidden]), .context-menu.visible, .save-popover.visible, .ctx-pop:not([hidden])")) return;
        if (e.key === "Escape") closeFocus();
        else if (state.detailCard && !(state.activeTab === "saved" && deckSection === "cut") && !e.target.closest("[role='tablist'], .dh-modes")) { e.preventDefault(); stepFocus(e.key === "ArrowRight" ? 1 : -1); }
      }, true);
      focusWide.addEventListener?.("change", () => updateFocusStack());
      window.addEventListener("resize", () => updateFocusStack());
    })();

    // ═══ Phone layout (≤ 760px): bottom tabs, context switcher, sheets, long-press ═══
    // Sheets and gestures are gated on isPhone(); on desktop the pickers open as a popover.
    const phoneMq = window.matchMedia("(max-width: 760px)");
    const isPhone = () => phoneMq.matches;
    const mScrim = $("#m-scrim");
    const sidePanel = $("#m-sheet");
    // On phone the relevant side-panel section (decks / binders / recents) is moved into the
    // standalone sheet while it's open, then put back, so its listeners and renderers keep working.
    let borrowed = null;
    function borrowSection(into = sidePanel) {
      returnSection();
      const sel = state.activeTab === "saved" ? ".folders-section" : state.activeTab === "collection" ? ".binders-section" : ".history-section";
      const sec = $("#side-menu " + sel);
      if (!sec) return;
      borrowed = { sec, parent: sec.parentNode, next: sec.nextSibling };
      into.appendChild(sec);
    }
    function returnSection() {
      if (!borrowed) return;
      borrowed.parent.insertBefore(borrowed.sec, borrowed.next);
      borrowed = null;
    }
    const detailPanelEl = $("#detail-panel");
    function openSheet(el) {
      if (!isPhone() || !el) return;
      closeSheets(el);
      el.classList.add("m-open");
      el.scrollTop = 0;
      mScrim.classList.add("on");
    }
    function closeSheets(except = null) {
      [sidePanel, detailPanelEl].forEach((el) => { if (el !== except) el?.classList.remove("m-open"); });
      if (!except) { mScrim.classList.remove("on"); if (borrowed) setTimeout(() => { if (!sidePanel.classList.contains("m-open")) returnSection(); }, 300); }
    }
    mScrim.addEventListener("click", () => closeSheets());
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && isPhone()) closeSheets(); });
    // Swipe a sheet down (from its top) to close it.
    [sidePanel, detailPanelEl].forEach((el) => {
      let startY = null, dy = 0;
      el.addEventListener("touchstart", (e) => { if (!el.classList.contains("m-open") || el.scrollTop > 0) return; startY = e.touches[0].clientY; dy = 0; }, { passive: true });
      el.addEventListener("touchmove", (e) => {
        if (startY == null) return;
        dy = e.touches[0].clientY - startY;
        if (dy > 0) { el.classList.add("m-dragging"); el.style.transform = `translateY(${dy}px)`; }
      }, { passive: true });
      el.addEventListener("touchend", () => {
        if (startY == null) return;
        el.classList.remove("m-dragging");
        el.style.transform = "";
        if (dy > 90) closeSheets();
        startY = null;
      });
    });

    // Where the switcher sits: the top of the page, except on Collection, where it goes under the
    // filter field: at the start of the sort row on desktop, on its own line above it on phone.
    function placeCtxRow() {
      const row = $(".m-ctx-row"), bar = $("#collection-section .sort-bar"), panel = $(".content-panel");
      const [parent, before] = state.activeTab !== "collection" ? [panel, panel.firstElementChild]
        : isPhone() ? [bar.parentElement, bar] : [bar, bar.firstElementChild];
      if (before !== row && !(row.parentElement === parent && row.nextElementSibling === before)) parent.insertBefore(row, before);
    }
    // Context switcher: the deck (Decks), the binder (Collection) or recent searches (Search).
    function updateMobileCtx() {
      placeCtxRow();
      const label = $("#m-ctx-label"), count = $("#m-ctx-count"), add = $("#m-ctx-add");
      if (!label) return;
      if (state.activeTab === "saved") {
        const deck = state.folders.find((f) => f.id === state.activeFolder);
        label.textContent = deck ? deck.name : "Choose a deck";
        count.textContent = state.folders.length > 1 ? `${state.folders.length} decks` : (deck ? `${folderCount(deck.id)} cards` : "");
        add.hidden = false;
      } else if (state.activeTab === "collection") {
        label.textContent = collectionUi.binder || "All cards";
        const n = collectionUi.binder ? (binderCounts().find(([b]) => b === collectionUi.binder)?.[1] || 0) : (collectionIndex?.list.length || 0);
        count.textContent = collectionIndex?.list.length ? n.toLocaleString() : "";
        add.hidden = true;
      } else {
        label.textContent = "Recent searches";
        count.textContent = "";
        add.hidden = true;
      }
      $("#m-ctx-icon").innerHTML = state.activeTab === "search" ? ICON_RECENTS : ICON_FOLDER;
    }
    // Open this tab's list (decks, binders or recent searches) from `anchor`.
    const ctxPop = $("#ctx-pop");
    let popAnchor = null;
    function openPicker(anchor, { focus = true } = {}) {
      updateMobileCtx();
      if (isPhone()) { borrowSection(); openSheet(sidePanel); return; }
      if (popAnchor === anchor) { if (focus) closePicker(); return; }
      closePicker();
      borrowSection(ctxPop);
      popAnchor = anchor;
      anchor.setAttribute("aria-expanded", "true");
      ctxPop.hidden = false;
      const r = anchor.getBoundingClientRect(), fromRail = Boolean(anchor.closest("#deck-rail"));
      const w = anchor.matches(".search-bar") ? r.width : 320;
      ctxPop.style.width = w + "px";
      ctxPop.style.maxHeight = Math.max(200, innerHeight - (fromRail ? 88 : r.bottom + 18)) + "px";
      ctxPop.style.left = Math.max(8, Math.min(fromRail ? r.right + 12 : r.left, document.documentElement.clientWidth - w - 8)) + "px";
      ctxPop.style.top = (fromRail ? Math.max(76, Math.min(r.top, innerHeight - ctxPop.offsetHeight - 12)) : r.bottom + 6) + "px";
      if (focus) (ctxPop.querySelector(".folder-btn.active") || ctxPop.querySelector("button"))?.focus({ preventScroll: true });
    }
    function closePicker({ refocus = false } = {}) {
      if (ctxPop.hidden) return;
      const anchor = popAnchor;
      ctxPop.hidden = true;
      popAnchor = null;
      returnSection();
      anchor?.setAttribute("aria-expanded", "false");
      if (refocus) (state.activeTab === "search" ? searchInput : anchor)?.focus();
    }
    $("#m-ctx").addEventListener("click", (e) => openPicker(e.currentTarget));
    document.addEventListener("pointerdown", (e) => { if (!ctxPop.hidden && !ctxPop.contains(e.target) && !popAnchor?.contains(e.target)) closePicker(); });
    ctxPop.addEventListener("click", (e) => {
      if (e.target.closest(".folder-edit, .renaming, .history-remove, #binder-new-btn")) return; // these act inside the list
      if (e.target.closest(".folder-btn, .history-btn, .folder-add")) { closePicker(); updateMobileCtx(); }
    });
    ctxPop.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.stopPropagation(); closePicker({ refocus: true }); return; }
      if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || e.target.matches("input")) return;
      e.preventDefault();
      const l = [...ctxPop.querySelectorAll("button.folder-btn, .history-btn, .folder-add")], i = l.indexOf(e.target);
      l[(i + (e.key === "ArrowDown" ? 1 : -1) + l.length) % l.length]?.focus();
    });
    window.addEventListener("resize", () => closePicker());
    // Recent searches drop from the search field: click it, or press ↓ while it's empty.
    const searchBarEl = searchInput.closest(".search-bar");
    const openRecents = () => {
      if (isPhone() || document.querySelector(".ac-list:not([hidden])") || !historyList.querySelector(".history-btn")) return;
      openPicker(searchBarEl, { focus: false });
    };
    searchInput.addEventListener("click", openRecents);
    searchInput.addEventListener("input", () => closePicker());
    searchInput.addEventListener("keydown", (e) => {
      if (isPhone()) return;
      if (e.key === "ArrowDown" && (!ctxPop.hidden || !searchInput.value)) {
        openRecents();
        if (!ctxPop.hidden) { e.preventDefault(); ctxPop.querySelector(".history-btn")?.focus(); }
      } else if (["Escape", "Enter", "Tab"].includes(e.key)) closePicker();
    });
    $("#m-ctx-add").addEventListener("click", () => openNewDeck());
    // Picking a deck / binder / recent search (or an action) closes the sheet.
    sidePanel.addEventListener("click", (e) => {
      if (!isPhone()) return;
      if (e.target.closest(".folder-edit, .renaming")) return; // rename/delete stay in the sheet
      if (e.target.closest(".folder-btn, [data-binder], .history-btn, .folder-add")) setTimeout(() => { closeSheets(); updateMobileCtx(); }, 0);
    });
    // Keep the label current as tabs, decks and binders change.
    const _setActiveTab = setActiveTab;
    setActiveTab = function (tab) { closeSheets(); closePicker(); if (tab !== state.activeTab) leaveFocus(); _setActiveTab(tab); updateMobileCtx(); updateFocusStack(); if (tab === "search") renderBuildTarget(); if (isPhone()) window.scrollTo(0, 0); };
    const _renderFolderRail = renderFolderRail;
    renderFolderRail = function () { _renderFolderRail(); updateMobileCtx(); };
    // The card panel's previous / next follow whatever the deck view now shows.
    const _renderSavedCards = renderSavedCards;
    renderSavedCards = function (opts) { _renderSavedCards(opts); updateFocusStack(); };
    const _renderBinderRail = renderBinderRail;
    renderBinderRail = function () { _renderBinderRail(); updateMobileCtx(); };

    // Tapping a card opens its details as a sheet (only for real taps, not background
    // refreshes that re-render the panel).
    const _showDetail = showDetail;
    showDetail = function (card) {
      _showDetail(card);
      const ev = window.event;
      if (!isPhone()) {
        const byUser = Boolean(ev) && /^(click|keydown)$/.test(ev.type);
        if (byUser) {
          const tile = ev.target?.closest?.(".card-item");
          focusUi.event = ev;
          if (tile?.dataset.cardId === card.id) focusUi.tile = { el: tile, id: card.id, grid: tile.parentElement.id };
          else if (focusUi.tile?.id !== card.id) focusUi.tile = null;
        }
        if (byUser || !focusUi.open) openFocus(); else updateFocusStack();
        if (byUser) $("#focus-card-pane").scrollTop = detailPanelEl.scrollTop = 0;
      }
      if (isPhone() && ev && (ev.type === "click" || ev.type === "keydown" || ev.type === "touchend")) openSheet(detailPanelEl);
    };

    // Long-press a card (≈450ms) = right-click: opens the same action menu.
    let lp = null, lpFired = false;
    document.addEventListener("touchstart", (e) => {
      if (!isPhone() || e.touches.length !== 1) return;
      const el = e.target.closest(".card-item, .gc-pick");
      if (!el) return;
      const t = e.touches[0];
      clearTimeout(lp?.timer);
      lp = { el, x: t.clientX, y: t.clientY, timer: setTimeout(() => {
        lpFired = true;
        navigator.vibrate?.(10);
        el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: t.clientX, clientY: t.clientY }));
      }, 450) };
    }, { passive: true });
    document.addEventListener("touchmove", (e) => {
      if (!lp) return;
      const t = e.touches[0];
      if (Math.hypot(t.clientX - lp.x, t.clientY - lp.y) > 10) { clearTimeout(lp.timer); lp = null; }
    }, { passive: true });
    document.addEventListener("touchend", () => { if (lp) { clearTimeout(lp.timer); lp = null; } });
    // The tap that ends a long-press must not also open the card.
    document.addEventListener("click", (e) => {
      if (!lpFired) return;
      lpFired = false;
      if (!e.target.closest(".context-menu")) { e.preventDefault(); e.stopPropagation(); }
    }, true);

    // Swipe a deck card: left = maybeboard (or back to the deck), right = pin / unpin.
    let sw = null, swipeFired = false;
    savedGrid.addEventListener("pointerdown", (e) => {
      if (!isPhone() || e.pointerType === "mouse") return;
      const el = e.target.closest(".card-item[data-card-id]");
      if (!el || !activeDeck()) return;
      sw = { el, id: el.dataset.cardId, x: e.clientX, y: e.clientY, dx: 0, pid: e.pointerId, locked: false };
    });
    window.addEventListener("pointermove", (e) => {
      if (!sw || e.pointerId !== sw.pid) return;
      const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
      if (!sw.locked) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; }
        if (Math.abs(dx) < 10) return;
        sw.locked = true;
        if (lp) { clearTimeout(lp.timer); lp = null; } // a swipe is not a long-press
        sw.el.classList.add("swiping");
      }
      sw.dx = Math.max(-140, Math.min(140, dx));
      sw.el.style.transform = `translateX(${sw.dx}px) rotate(${sw.dx / 40}deg)`;
      const deck = activeDeck();
      const far = Math.abs(sw.dx) > 70;
      if (!far) delete sw.el.dataset.swipe;
      else if (sw.dx < 0) sw.el.dataset.swipe = isMaybe(deck.id, sw.id) ? "back" : "maybe";
      else sw.el.dataset.swipe = isPinned(deck.id, sw.id) ? "unpin" : "pin";
    }, { passive: true });
    const endSwipe = () => {
      if (!sw) return;
      const { el, id, dx, locked } = sw;
      sw = null;
      if (!locked) return;
      swipeFired = true;
      setTimeout(() => { swipeFired = false; }, 350);
      el.classList.remove("swiping");
      el.classList.add("swipe-back");
      el.style.transform = "";
      delete el.dataset.swipe;
      setTimeout(() => el.classList.remove("swipe-back"), 240);
      if (Math.abs(dx) <= 70) return;
      const deck = activeDeck();
      const card = state.savedCards.find((c) => c.id === id);
      if (!deck || !card) return;
      navigator.vibrate?.(10);
      if (dx < 0) setTimeout(() => maybeMove(card, !isMaybe(deck.id, id)), 160);
      else {
        const on = !isPinned(deck.id, id);
        setPinned(deck.id, id, on);
        setTimeout(() => { renderSavedCards(); showToast(on ? `Pinned ${card.name}: kept when trimming` : `Unpinned ${card.name}`, { actionLabel: "Undo", ms: 4000, onAction: () => { setPinned(deck.id, id, !on); renderSavedCards(); } }); }, 160);
      }
    };
    window.addEventListener("pointerup", endSwipe);
    window.addEventListener("pointercancel", () => { if (sw && !sw.locked) sw = null; else endSwipe(); });
    // The tap that ends a swipe must not also open the card.
    document.addEventListener("click", (e) => { if (swipeFired && e.target.closest("#saved-grid")) { e.preventDefault(); e.stopPropagation(); } }, true);

    // Phone: a shorter search placeholder; restore on desktop.
    const desktopPlaceholder = searchInput.getAttribute("placeholder");
    function applyPhoneMode() {
      if (isPhone()) {
        closePicker();
        searchInput.setAttribute("placeholder", "Search spells…");
        updateMobileCtx();
      } else {
        closeSheets();
        searchInput.setAttribute("placeholder", desktopPlaceholder);
        updateMobileCtx();
      }
    }
    phoneMq.addEventListener?.("change", applyPhoneMode);
    applyPhoneMode();

    // ── Dialogs (Settings, Import, Upload collection, Game plan) ──
    // They open by adding .visible to a .modal-overlay. This gives all four what a dialog needs, without
    // touching how each opens: focus moves in (unless the opener already focused a field), Tab stays inside,
    // Escape presses the dialog's Cancel ([data-modal-close]), and focus goes back to where it was on close.
    (() => {
      const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
      const openModal = () => [...document.querySelectorAll(".modal-overlay.visible")].pop() || null;
      const focusables = (modal) => [...modal.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      const returnTo = new WeakMap();
      document.querySelectorAll(".modal-overlay").forEach((modal) => {
        let wasOpen = modal.classList.contains("visible");
        new MutationObserver(() => {
          const open = modal.classList.contains("visible");
          if (open === wasOpen) return;
          wasOpen = open;
          if (open) {
            returnTo.set(modal, document.activeElement);
            requestAnimationFrame(() => {
              if (!modal.contains(document.activeElement)) (focusables(modal)[0] || modal).focus?.();
            });
          } else {
            const back = returnTo.get(modal);
            if (back && document.contains(back) && !openModal()) back.focus?.();
          }
        }).observe(modal, { attributes: true, attributeFilter: ["class"] });
      });
      document.addEventListener("keydown", (e) => {
        const modal = openModal();
        if (!modal) return;
        if (e.key === "Escape") {
          const close = modal.querySelector("[data-modal-close]");
          if (close) { e.preventDefault(); close.click(); }
          return;
        }
        if (e.key !== "Tab") return;
        const items = focusables(modal);
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (!modal.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
        else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      });
    })();

    // ── Sideways-scrolling toolbars on phones: mark which edges have more buttons past them (styles.css fades them) ──
    (() => {
      const mark = (bar) => {
        const max = bar.scrollWidth - bar.clientWidth;
        bar.classList.toggle("more-left", max > 2 && bar.scrollLeft > 2);
        bar.classList.toggle("more-right", max > 2 && bar.scrollLeft < max - 2);
      };
      document.querySelectorAll(".sort-bar").forEach((bar) => {
        bar.addEventListener("scroll", () => mark(bar), { passive: true });
        new ResizeObserver(() => mark(bar)).observe(bar);
        new MutationObserver(() => mark(bar)).observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "style"] });
        mark(bar);
      });
    })();
