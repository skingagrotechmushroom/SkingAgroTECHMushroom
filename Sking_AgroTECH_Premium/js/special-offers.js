/**
 * SKING AGROTECH - Centralized Special Offers Engine & Admin Manager (js/special-offers.js)
 * Uses ONLY real offers from backend/storage (no dummy fallback offers).
 * Requires: css/special-offers.css
 */
(function () {
  const STORAGE_KEY = "sking_special_offers_v1";
  const FALLBACK_IMG = "./images/fresh-oyster.jpg";
  const DETAIL_PAGE = "product-details.html";

  const offerCardStore = new Map();
  const mountedBoxes = new Map();
  const seenViewTargets = new Set();

  let currentOffers = [];
  let currentSettings = {};
  let apiQueue = Promise.resolve();

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/'/g, "&#39;");
  }

  function toNumber(val, fallback = 0) {
    const cleaned = String(val ?? "").replace(/[^0-9.-]/g, "");
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : fallback;
  }

  function getCurrency() {
    return (typeof CONFIG !== "undefined" && CONFIG && CONFIG.CURRENCY) ? CONFIG.CURRENCY : "₹";
  }

  function getChannels() {
    const cfg = window.SKING_CONFIG || window.CONFIG || {};
    const db = (typeof API !== "undefined" && typeof API.getCachedData === "function")
      ? (API.getCachedData() || {})
      : {};
    const settings = { ...currentSettings, ...(db.settings || {}), ...(db.contact || {}) };

    const rawPhone = String(
      cfg.PHONE || cfg.CONTACT_PHONE || settings.phone || settings.mobile || "9890486189"
    ).replace(/[^0-9+]/g, "");

    const rawWa = String(
      cfg.WHATSAPP || cfg.WHATSAPP_NUMBER || settings.whatsapp || rawPhone || "9890486189"
    ).replace(/[^0-9]/g, "");

    const waDigits = rawWa.length === 10 ? `91${rawWa}` : rawWa;
    const telHref = rawPhone.startsWith("+")
      ? `tel:${rawPhone}`
      : (rawPhone.length === 10 ? `tel:+91${rawPhone}` : `tel:+${rawPhone}`);
    const bizName = String(settings.businessName || cfg.DEFAULT_SETTINGS?.businessName || "SKING AGROTECH").trim();

    return { waDigits, telHref, bizName };
  }

  function resolveImage(item) {
    const raw = String((item && (item.image || item.imageUrl || item.url)) || "").trim();
    if (!raw || raw.toLowerCase() === "images.jpg") return FALLBACK_IMG;
    return raw;
  }

  function normalizeOffer(raw, idx = 0) {
    if (!raw || typeof raw !== "object") return null;
    const id = String(raw.id || raw.offerId || raw.productId || `OFFER_${Date.now()}_${idx}`).trim();
    const name = String(raw.name || raw.title || raw.productName || "").trim();
    if (!name) return null;

    const sellingPrice = Math.max(0, toNumber(raw.price ?? raw.sellingPrice ?? raw.offerPrice, 0));
    const rawMrp = toNumber(raw.mrp ?? raw.originalPrice ?? raw.original_price ?? raw.compareAtPrice, 0);
    const mrp = rawMrp > sellingPrice ? rawMrp : (rawMrp > 0 ? rawMrp : 0);

    let discountPct = 0;
    if (mrp > sellingPrice && sellingPrice > 0) {
      discountPct = Math.round(((mrp - sellingPrice) / mrp) * 100);
    } else if (raw.discountPercent) {
      discountPct = Math.max(0, Math.min(99, Math.round(toNumber(raw.discountPercent, 0))));
    }

    const savingsAmount = mrp > sellingPrice ? Math.round(mrp - sellingPrice) : 0;
    const offerName = String(
      raw.offerText ||
      raw.offerTitle ||
      raw.offer ||
      raw.offerBadge ||
      raw.badge ||
      "Special Offer"
    ).trim();

    const discountLabel = String(
      raw.discountLabel ||
      (discountPct > 0 ? `${discountPct}% OFF` : (savingsAmount > 0 ? `SAVE ${getCurrency()}${savingsAmount.toLocaleString("en-IN")}` : ""))
    ).trim();

    const stockQty = toNumber(raw.stock ?? 1, 1);
    const availability = String(raw.availability || raw.stockStatus || (stockQty > 0 ? "In Stock" : "Out of Stock")).trim();
    const status = String(raw.status || "Active").trim();
    const description = String(raw.description ?? "").trim();

    return {
      ...raw,
      id,
      productId: String(raw.productId || id).trim(),
      name,
      category: String(raw.category || "Special Offer").trim(),
      description,
      unit: String(raw.unit || "Kg").trim(),
      price: sellingPrice,
      mrp,
      discountPct,
      savingsAmount,
      discountLabel,
      offerBadge: offerName,
      offerText: offerName,
      stock: stockQty,
      availability,
      status,
      image: resolveImage(raw)
    };
  }

  function loadLocalOffers() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map(normalizeOffer).filter(Boolean) : [];
    } catch (_) {
      return [];
    }
  }

  function saveLocalOffers(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (_) {}
    syncOffersIntoCache(list);
  }

  function syncOffersIntoCache(list) {
    try {
      if (typeof API !== "undefined" && typeof API.getCachedData === "function" && typeof API.setCachedData === "function") {
        const cached = API.getCachedData();
        if (cached && typeof cached === "object") {
          cached.specialOffers = list;
          cached.offers = list;
          API.setCachedData(cached);
        }
      }
    } catch (_) {}
  }

  function extractOffersFromDB(db) {
    if (!db || typeof db !== "object") return null;
    const rawArr =
      Array.isArray(db.specialOffers) ? db.specialOffers :
      Array.isArray(db.offers) ? db.offers :
      Array.isArray(db.defaultOffers) ? db.defaultOffers :
      null;

    if (!rawArr) return null;
    return rawArr.map(normalizeOffer).filter(Boolean);
  }

  function normalizeOfferSectionChrome(container) {
    if (!container) return;

    const section = container.closest("section") || container.parentElement?.parentElement || container.parentElement;
    if (!section) return;

    section.querySelectorAll("a, button").forEach((el) => {
      if (el.closest(".sk-offer-card")) return;
      const txt = (el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
      if (txt === "all offers" || txt === "all offers →" || txt.startsWith("all offers")) {
        el.remove();
      }
    });

    section.querySelectorAll("hr").forEach((hr) => hr.remove());

    const boxEl = container.parentElement;
    if (!boxEl || boxEl === section || boxEl === document.body) return;

    boxEl.classList.add("sk-offer-box-shell");
    boxEl.style.marginLeft = "auto";
    boxEl.style.marginRight = "auto";

    let headerEl = section.querySelector(".sk-offer-external-header");
    if (!headerEl) {
      headerEl = Array.from(boxEl.children).find((child) => {
        if (child === container) return false;
        const t = (child.textContent || "").toLowerCase();
        return (
          t.includes("farm special offers") ||
          t.includes("combo deals") ||
          t.includes("special offers")
        );
      });
    }

    if (headerEl) {
      headerEl.querySelectorAll("a, button").forEach((btn) => {
        const t = (btn.textContent || "").toLowerCase();
        if (t.includes("all offers")) btn.remove();
      });

      const arrowButtons = Array.from(headerEl.querySelectorAll("button, a")).filter((btn) => {
        const txt = (btn.textContent || "").trim();
        const aria = (btn.getAttribute("aria-label") || "").toLowerCase();
        return txt === "←" || txt === "→" || txt === "<" || txt === ">" || aria.includes("prev") || aria.includes("next");
      });

      if (arrowButtons.length > 0) {
        let arrowWrap = boxEl.querySelector(".sk-offer-nav-arrows");
        if (!arrowWrap) {
          arrowWrap = document.createElement("div");
          arrowWrap.className = "sk-offer-nav-arrows";
          boxEl.insertBefore(arrowWrap, container);
        }
        arrowButtons.forEach((b) => arrowWrap.appendChild(b));
      }

      headerEl.querySelectorAll("hr, [class*='divider'], [class*='separator']").forEach((el) => el.remove());
      headerEl.querySelectorAll("div").forEach((div) => {
        if (!div.textContent.trim() && div.children.length === 0) {
          div.remove();
        }
      });

      headerEl.classList.add("sk-offer-external-header");
      if (headerEl.parentElement === boxEl && boxEl.parentElement) {
        boxEl.parentElement.insertBefore(headerEl, boxEl);
      }
    }
  }

  function storeClickedOfferForPDP(offer) {
    if (!offer) return;
    const payload = {
      ...offer,
      id: offer.productId || offer.id,
      offerId: offer.id,
      isSpecialOffer: true
    };
    try {
      const serialized = JSON.stringify(payload);
      sessionStorage.setItem("sking_clicked_product", serialized);
      localStorage.setItem("sking_clicked_product", serialized);
      sessionStorage.setItem("sking_selected_product", serialized);
      localStorage.setItem("sking_selected_product", serialized);
    } catch (_) {}
  }

  function emitTracking(eventName, meta = {}) {
    try {
      if (window.SkingTracker && typeof window.SkingTracker.track === "function") {
        window.SkingTracker.track(eventName, meta);
      } else if (typeof window.trackUserEvent === "function") {
        window.trackUserEvent(eventName, meta);
      }
    } catch (_) {}
  }

  function renderOfferCard(offer) {
    const norm = normalizeOffer(offer);
    if (!norm) return "";

    const currency = getCurrency();
    const { waDigits, telHref, bizName } = getChannels();
    const cardKey = `${norm.id}__${norm.name}`;
    offerCardStore.set(cardKey, norm);

    const detailTargetId = norm.productId || norm.id;
    const detailUrl = `${DETAIL_PAGE}?id=${encodeURIComponent(detailTargetId)}&name=${encodeURIComponent(norm.name)}&offer=${encodeURIComponent(norm.id)}`;

    const waMsg = [
      `Hello ${bizName}, I want to order Special Offer: *${norm.name}* (${norm.offerText}).`,
      norm.mrp > norm.price
        ? `Offer Price: ${currency}${norm.price.toLocaleString("en-IN")}/${norm.unit} (MRP ${currency}${norm.mrp.toLocaleString("en-IN")}${norm.discountPct > 0 ? `, ${norm.discountPct}% OFF` : ""}).`
        : `Price: ${currency}${norm.price.toLocaleString("en-IN")}/${norm.unit}.`
    ].join("\n");
    const waHref = `https://wa.me/${waDigits}?text=${encodeURIComponent(waMsg)}`;

    return `
      <article
        class="sk-offer-card ${norm.status.toLowerCase() === "inactive" ? "is-inactive" : ""}"
        data-product-id="${escapeAttr(detailTargetId)}"
        data-offer-id="${escapeAttr(norm.id)}"
        data-card-key="${escapeAttr(cardKey)}"
        data-detail-url="${escapeAttr(detailUrl)}"
        style="cursor: pointer;"
        tabindex="0"
        role="link"
        aria-label="${escapeAttr(norm.name)} — ${escapeAttr(norm.offerText)}"
      >
        <div class="sk-offer-media">
          <img
            src="${escapeAttr(norm.image)}"
            alt="${escapeAttr(norm.name)}"
            loading="lazy"
            decoding="async"
            onerror="this.onerror=null;this.src='./images/fresh-oyster.jpg';"
          >
          <span class="sk-offer-img-name">${escapeHtml(norm.offerText)}</span>
        </div>

        <div class="sk-offer-body">
          <div class="sk-offer-cat">${escapeHtml(norm.category)}</div>
          <h3 class="sk-offer-title">${escapeHtml(norm.name)}</h3>
          ${norm.description ? `<p class="sk-offer-desc">${escapeHtml(norm.description)}</p>` : ""}

          <div class="sk-offer-price-wrap">
            <span class="sk-offer-selling">${currency}${norm.price.toLocaleString("en-IN")}</span>
            <span class="sk-offer-unit">/ ${escapeHtml(norm.unit)}</span>
            ${norm.mrp > norm.price ? `<span class="sk-offer-mrp">${currency}${norm.mrp.toLocaleString("en-IN")}</span>` : ""}
            ${norm.discountLabel ? `<span class="sk-offer-disc-pill">${escapeHtml(norm.discountLabel)}</span>` : ""}
          </div>

          <div class="sk-offer-cta-stack">
            <div class="sk-offer-top-row">
              <button
                type="button"
                class="sk-offer-btn-enquire js-offer-enquire js-offer-stop"
                data-offer-id="${escapeAttr(norm.id)}"
                data-pname="${escapeAttr(norm.name)}"
                data-punit="${escapeAttr(norm.unit)}"
                data-pprice="${escapeAttr(String(norm.price))}"
              >
                Enquire Now
              </button>
              <a
                href="${escapeAttr(telHref)}"
                class="sk-offer-btn-call js-offer-stop"
                data-offer-id="${escapeAttr(norm.id)}"
                data-pname="${escapeAttr(norm.name)}"
              >
                📞 Call
              </a>
            </div>

            <a
              href="${escapeAttr(waHref)}"
              target="_blank"
              rel="noopener noreferrer"
              class="sk-offer-btn-wa-hero js-offer-stop"
              data-offer-id="${escapeAttr(norm.id)}"
              data-pname="${escapeAttr(norm.name)}"
            >
              <span>💬 Order on WhatsApp</span>
            </a>
          </div>
        </div>
      </article>
    `;
  }

  function resolveOfferFromCard(card) {
    if (!card) return null;
    const key = card.dataset.cardKey || "";
    if (key && offerCardStore.has(key)) return offerCardStore.get(key);

    const titleText = card.querySelector(".sk-offer-title")?.textContent?.trim() || "";
    if (!titleText) return null;
    const catText = card.querySelector(".sk-offer-cat")?.textContent?.trim() || "Special Offer";
    const pillText = card.querySelector(".sk-offer-img-name")?.textContent?.trim() || "Special Offer";
    const imgSrc = card.querySelector("img")?.getAttribute("src") || FALLBACK_IMG;
    const priceVal = toNumber(card.querySelector(".sk-offer-selling")?.textContent, 0);
    const mrpVal = toNumber(card.querySelector(".sk-offer-mrp")?.textContent, 0);
    const unitVal = (card.querySelector(".sk-offer-unit")?.textContent || "/ Kg").replace(/^\/\s*/, "").trim() || "Kg";
    return normalizeOffer({
      id: card.dataset.offerId || card.dataset.productId || "",
      productId: card.dataset.productId || card.dataset.offerId || "",
      name: titleText,
      category: catText,
      offerText: pillText,
      price: priceVal,
      mrp: mrpVal,
      unit: unitVal,
      image: imgSrc
    });
  }

  function navigateToOfferPDP(card) {
    if (!card) return;
    const offerObj = resolveOfferFromCard(card);
    if (offerObj) {
      storeClickedOfferForPDP(offerObj);
      emitTracking("offer_click", {
        productId: offerObj.productId || offerObj.id,
        productName: offerObj.name,
        category: offerObj.category || "Special Offer",
        target: card.dataset.detailUrl || DETAIL_PAGE,
        details: { offerId: offerObj.id, offerText: offerObj.offerText, discountPct: offerObj.discountPct }
      });
    }

    const targetUrl = card.dataset.detailUrl || DETAIL_PAGE;
    try {
      window.location.assign(targetUrl);
    } catch (_) {
      window.location.href = targetUrl;
    }
  }

  function openEnquiryForButton(enqBtn) {
    if (!enqBtn) return;
    const card = enqBtn.closest(".sk-offer-card");
    const cardOffer = resolveOfferFromCard(card);
    const matchedOffer = currentOffers.find(o => o.id === enqBtn.dataset.offerId) || cardOffer || {};

    const ctx = {
      productId: matchedOffer.productId || matchedOffer.id || enqBtn.dataset.offerId || "",
      productName: matchedOffer.name || enqBtn.dataset.pname || "",
      price: matchedOffer.price || toNumber(enqBtn.dataset.pprice, 0),
      mrp: matchedOffer.mrp || 0,
      unit: matchedOffer.unit || enqBtn.dataset.punit || "Kg",
      offerId: matchedOffer.id || enqBtn.dataset.offerId || "",
      offerText: matchedOffer.offerText || "",
      isSpecialOffer: true
    };

    try {
      sessionStorage.setItem("sking_clicked_product", JSON.stringify(ctx));
      localStorage.setItem("sking_clicked_product", JSON.stringify(ctx));
      localStorage.setItem("sking_pending_offer_enquiry", JSON.stringify(ctx));
    } catch (_) {}

    emitTracking("enquiry_click", {
      productId: ctx.productId,
      productName: ctx.productName,
      category: "Special Offer",
      target: "Offer Enquire Now",
      details: { offerId: ctx.offerId, offerText: ctx.offerText }
    });

    const fallbackUrl = `contact.html?product=${encodeURIComponent(ctx.productName || "")}&offer=${encodeURIComponent(ctx.offerId || "")}`;

    if (typeof window.openEnquiryModal === "function") {
      try {
        window.openEnquiryModal(ctx);
        setTimeout(() => {
          const modal = document.getElementById("skingQuickEnquiryModal");
          const inlineMount = document.getElementById("bulkEnquiryMount") || document.getElementById("contactEnquiryMount");
          const isModalVisible = modal && !modal.classList.contains("form-group-hidden") && !modal.classList.contains("is-hidden");
          if (!isModalVisible && !inlineMount) {
            window.location.href = fallbackUrl;
          }
        }, 180);
        return;
      } catch (_) {}
    }

    window.location.href = fallbackUrl;
  }

  function bindCardEvents(container) {
    if (!container || container.dataset.skOfferBound) return;
    container.dataset.skOfferBound = "1";

    container.addEventListener("click", (e) => {
      const enqBtn = e.target.closest(".js-offer-enquire");
      if (enqBtn) {
        e.preventDefault();
        e.stopPropagation();
        openEnquiryForButton(enqBtn);
        return;
      }

      const stopEl = e.target.closest(".js-offer-stop, a, button");
      if (stopEl && !stopEl.classList.contains("sk-offer-card")) {
        e.stopPropagation();
        return;
      }

      const card = e.target.closest(".sk-offer-card");
      if (card) {
        e.preventDefault();
        e.stopPropagation();
        navigateToOfferPDP(card);
      }
    });

    container.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const card = e.target.closest(".sk-offer-card");
        if (card && !e.target.closest("a, button")) {
          e.preventDefault();
          navigateToOfferPDP(card);
        }
      }
    });
  }

  if (!window.__skingOfferGlobalClickBound) {
    window.__skingOfferGlobalClickBound = true;
    document.addEventListener("click", (e) => {
      const enqBtn = e.target && e.target.closest ? e.target.closest(".js-offer-enquire") : null;
      if (enqBtn) {
        e.preventDefault();
        e.stopPropagation();
        openEnquiryForButton(enqBtn);
        return;
      }

      const card = e.target && e.target.closest ? e.target.closest(".sk-offer-card") : null;
      if (!card) return;
      if (e.target.closest(".js-offer-stop, a, button")) return;
      e.preventDefault();
      e.stopPropagation();
      navigateToOfferPDP(card);
    });
  }

  function renderOffers(containerIdOrEl, offersList = null, options = {}) {
    const container = typeof containerIdOrEl === "string"
      ? document.getElementById(containerIdOrEl)
      : containerIdOrEl;
    if (!container) return;

    normalizeOfferSectionChrome(container);

    const source = Array.isArray(offersList) ? offersList : currentOffers;
    const activeOffers = source.filter(o => o && String(o.status || "Active").trim().toLowerCase() !== "inactive");

    const layout = options.layout || (container.classList.contains("home-scroll-shelf") ? "shelf" : "grid");
    if (layout === "shelf") {
      container.classList.add("home-scroll-shelf");
    } else {
      container.classList.add("sk-offer-grid");
    }

    if (!activeOffers.length) {
      container.innerHTML = options.emptyHtml || `<p class="card-muted-copy sk-offer-empty-msg">Special farm offers will appear here as soon as they are published.</p>`;
      return;
    }

    container.innerHTML = activeOffers.map(renderOfferCard).join("");
    bindCardEvents(container);

    const viewKey = `${container.id || "offers"}:${activeOffers.map(o => o.id).join(",")}`;
    if (!seenViewTargets.has(viewKey)) {
      seenViewTargets.add(viewKey);
      emitTracking("offer_view", {
        category: "Special Offer",
        target: container.id || "special_offers_grid",
        details: { count: activeOffers.length }
      });
    }
  }

  function getFreshOffers() {
    return currentOffers.filter(o => {
      if (!o || String(o.status || "Active").trim().toLowerCase() === "inactive") return false;
      const hay = `${o.category || ""} ${o.name || ""} ${o.offerText || ""}`.toLowerCase();
      return hay.includes("fresh") || hay.includes("oyster");
    });
  }

  function renderFreshOffers(containerIdOrEl, options = {}) {
    const freshList = getFreshOffers();
    renderOffers(containerIdOrEl, freshList.length ? freshList : currentOffers, options);
  }

  function mountBox(targetIdOrEl, options = {}) {
    const target = typeof targetIdOrEl === "string"
      ? document.getElementById(targetIdOrEl)
      : targetIdOrEl;
    if (!target) return;

    target.classList.add("sk-offer-box-wrap");
    normalizeOfferSectionChrome(target);
    const key = target.id || target;
    mountedBoxes.set(key, { target, options });
    renderOffers(target, currentOffers, options);
  }

  function enqueueApiRequest(action, payload) {
    apiQueue = apiQueue
      .catch(() => null)
      .then(() => API.request(action, payload));
    return apiQueue;
  }

  async function pushOfferAction(action, payload) {
    saveLocalOffers(currentOffers);
    window.dispatchEvent(new CustomEvent("skingSpecialOffersUpdated", { detail: { offers: [...currentOffers], action, payload } }));

    if (typeof API !== "undefined" && typeof API.request === "function") {
      try {
        const res = await enqueueApiRequest(action, payload);
        if (res && res.success && res.data) {
          const updatedFromServer = extractOffersFromDB(res.data);
          if (updatedFromServer) {
            currentOffers = updatedFromServer;
            saveLocalOffers(currentOffers);
          }
        }
        return res;
      } catch (err) {
        return { success: false, message: err.message, offlineSaved: true };
      }
    }
    return { success: true, localOnly: true };
  }

  async function addOffer(offerData) {
    const newOffer = normalizeOffer({
      ...offerData,
      id: offerData.id || `SO_${Date.now()}`,
      status: offerData.status || "Active"
    });
    if (!newOffer) return { success: false, message: "Offer / Product name is required." };

    currentOffers = [newOffer, ...currentOffers.filter(o => o.id !== newOffer.id)];
    const res = await pushOfferAction("saveSpecialOffer", newOffer);
    refreshBoundViews();
    return { ...res, offer: newOffer };
  }

  async function updateOffer(offerId, updates) {
    const targetId = String(offerId || "").trim();
    if (!targetId) return { success: false, message: "Offer ID is required." };

    let updatedItem = null;
    currentOffers = currentOffers.map((item, idx) => {
      if (item.id !== targetId) return item;
      updatedItem = normalizeOffer({ ...item, ...updates, id: item.id }, idx);
      return updatedItem;
    });

    if (!updatedItem) return { success: false, message: "Offer not found." };
    const res = await pushOfferAction("updateSpecialOffer", updatedItem);
    refreshBoundViews();
    return { ...res, offer: updatedItem };
  }

  async function deleteOffer(offerId) {
    const targetId = String(offerId || "").trim();
    if (!targetId) return { success: false, message: "Offer ID is required." };

    currentOffers = currentOffers.filter(item => item.id !== targetId);
    const res = await pushOfferAction("deleteSpecialOffer", { id: targetId });
    refreshBoundViews();
    return res;
  }

  async function toggleOfferStatus(offerId) {
    const item = currentOffers.find(o => o.id === String(offerId || "").trim());
    if (!item) return { success: false, message: "Offer not found." };
    const nextStatus = String(item.status || "Active").toLowerCase() === "active" ? "Inactive" : "Active";
    return updateOffer(item.id, { status: nextStatus });
  }

  function getOffers() {
    return [...currentOffers];
  }

  function setOffersFromDB(db) {
    const payload = (db && db.db && typeof db.db === "object") ? db.db : db;
    if (!payload) return;
    if (payload.settings && typeof payload.settings === "object") {
      currentSettings = { ...currentSettings, ...payload.settings };
    }
    const sheetOffers = extractOffersFromDB(payload);
    if (Array.isArray(sheetOffers)) {
      currentOffers = sheetOffers;
      saveLocalOffers(currentOffers);
    } else if (!currentOffers.length) {
      currentOffers = loadLocalOffers();
    }
    refreshBoundViews();
  }

  function renderAdminManager(containerIdOrEl) {
    const host = typeof containerIdOrEl === "string"
      ? document.getElementById(containerIdOrEl)
      : containerIdOrEl;
    if (!host) return;

    const currency = getCurrency();

    host.innerHTML = `
      <div class="sk-offer-admin-panel">
        <h3 style="margin:0 0 12px;color:#143627;">Manage Special Offers</h3>
        <form id="skOfferAdminForm">
          <input type="hidden" name="id" value="">
          <div class="sk-offer-admin-grid">
            <div class="sk-offer-admin-field">
              <label>Product / Offer Title *</label>
              <input type="text" name="name" required placeholder="e.g. Fresh Oyster Combo">
            </div>
            <div class="sk-offer-admin-field">
              <label>Offer Name *</label>
              <input type="text" name="offerText" required placeholder="e.g. Weekend Offer">
            </div>
            <div class="sk-offer-admin-field">
              <label>MRP (${currency}) *</label>
              <input type="number" name="mrp" min="0" step="1" required placeholder="e.g. 200">
            </div>
            <div class="sk-offer-admin-field">
              <label>Selling Price (${currency}) *</label>
              <input type="number" name="price" min="0" step="1" required placeholder="e.g. 150">
            </div>
            <div class="sk-offer-admin-field">
              <label>Unit</label>
              <input type="text" name="unit" value="Kg" placeholder="Kg / Pack / Bag">
            </div>
            <div class="sk-offer-admin-field">
              <label>Category</label>
              <input type="text" name="category" value="Special Offer" placeholder="Fresh Mushroom / Combo">
            </div>
            <div class="sk-offer-admin-field">
              <label>Image URL</label>
              <input type="text" name="image" placeholder="./images/fresh-oyster.jpg">
            </div>
            <div class="sk-offer-admin-field">
              <label>Status</label>
              <select name="status">
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div class="sk-offer-admin-field" style="margin-bottom:12px;">
            <label>Description</label>
            <input type="text" name="description" placeholder="Optional description from admin">
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="submit" id="skOfferSubmitBtn" class="sk-offer-btn-enquire" style="padding:0 16px;">Save Special Offer</button>
            <button type="button" id="skOfferResetBtn" class="sk-offer-mini-btn">Clear / Cancel Edit</button>
          </div>
          <div id="skOfferAdminMsg" style="margin-top:8px;font-size:0.84rem;font-weight:700;"></div>
        </form>

        <div class="sk-offer-admin-list" id="skOfferAdminRows"></div>
      </div>
    `;

    const form = host.querySelector("#skOfferAdminForm");
    const msgEl = host.querySelector("#skOfferAdminMsg");
    const rowsEl = host.querySelector("#skOfferAdminRows");
    const resetBtn = host.querySelector("#skOfferResetBtn");
    const submitBtn = host.querySelector("#skOfferSubmitBtn");

    const paintRows = () => {
      if (!rowsEl) return;
      if (!currentOffers.length) {
        rowsEl.innerHTML = `<div style="color:#64748b;font-size:0.88rem;">No special offers added yet.</div>`;
        return;
      }

      rowsEl.innerHTML = currentOffers.map(item => `
        <div class="sk-offer-admin-row">
          <div>
            <strong>${escapeHtml(item.name)}</strong>
            <span style="margin-left:8px;font-size:0.8rem;color:#9a5b13;font-weight:700;">[${escapeHtml(item.offerText)}]</span>
            <div style="font-size:0.82rem;color:#475569;margin-top:2px;">
              Selling: <strong>${currency}${item.price}</strong> / ${escapeHtml(item.unit)}
              ${item.mrp > item.price ? ` • MRP: <del>${currency}${item.mrp}</del>` : ""}
              ${item.discountPct > 0 ? ` • <strong>${item.discountPct}% OFF</strong>` : ""}
              • Status: <strong>${escapeHtml(item.status)}</strong>
            </div>
          </div>
          <div class="sk-offer-admin-btns">
            <button type="button" class="sk-offer-mini-btn js-edit-offer" data-id="${escapeAttr(item.id)}">Edit</button>
            <button type="button" class="sk-offer-mini-btn js-toggle-offer" data-id="${escapeAttr(item.id)}">
              ${item.status.toLowerCase() === "active" ? "Disable" : "Enable"}
            </button>
            <button type="button" class="sk-offer-mini-btn danger js-del-offer" data-id="${escapeAttr(item.id)}">Delete</button>
          </div>
        </div>
      `).join("");
    };

    const resetForm = () => {
      form.reset();
      form.querySelector("input[name='id']").value = "";
      form.querySelector("input[name='unit']").value = "Kg";
      form.querySelector("input[name='category']").value = "Special Offer";
      form.querySelector("select[name='status']").value = "Active";
      if (submitBtn) submitBtn.textContent = "Save Special Offer";
    };

    resetBtn.addEventListener("click", resetForm);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const data = Object.fromEntries(fd.entries());
      const idVal = String(data.id || "").trim();

      if (msgEl) msgEl.textContent = "Saving...";
      const res = idVal ? await updateOffer(idVal, data) : await addOffer(data);
      if (msgEl) {
        msgEl.style.color = res && res.success ? "#15803d" : "#b45309";
        msgEl.textContent = res && res.success
          ? (idVal ? "Special offer updated!" : "Special offer added!")
          : (res && res.message) || "Saved locally.";
      }
      resetForm();
      paintRows();
    });

    rowsEl.addEventListener("click", async (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      const id = btn.dataset.id;
      if (!id) return;

      if (btn.classList.contains("js-edit-offer")) {
        const target = currentOffers.find(o => o.id === id);
        if (!target) return;
        form.querySelector("input[name='id']").value = target.id;
        form.querySelector("input[name='name']").value = target.name;
        form.querySelector("input[name='offerText']").value = target.offerText;
        form.querySelector("input[name='mrp']").value = target.mrp || "";
        form.querySelector("input[name='price']").value = target.price || "";
        form.querySelector("input[name='unit']").value = target.unit || "Kg";
        form.querySelector("input[name='category']").value = target.category || "Special Offer";
        form.querySelector("input[name='image']").value = target.image || "";
        form.querySelector("input[name='description']").value = target.description || "";
        form.querySelector("select[name='status']").value = target.status || "Active";
        if (submitBtn) submitBtn.textContent = "Update Special Offer";
        form.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } else if (btn.classList.contains("js-toggle-offer")) {
        await toggleOfferStatus(id);
        paintRows();
      } else if (btn.classList.contains("js-del-offer")) {
        await deleteOffer(id);
        paintRows();
      }
    });

    paintRows();
  }

  function refreshBoundViews() {
    const knownIds = [
      "specialOffersGrid",
      "defaultProductsGrid",
      "productsSpecialOffersTrack",
      "homeSpecialOffersGrid",
      "specialMushroomGrid"
    ];
    const dynamicEls = Array.from(document.querySelectorAll("[id*='specialOffer' i], [data-special-offers]"));
    const targets = new Set();

    knownIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) targets.add(el);
    });
    dynamicEls.forEach((el) => {
      if (el && !el.closest(".sk-offer-admin-panel")) targets.add(el);
    });

    targets.forEach((el) => renderOffers(el, currentOffers));

    mountedBoxes.forEach(({ target, options }) => {
      if (target && target.isConnected) {
        renderOffers(target, currentOffers, options);
      }
    });

    const adminHost = document.getElementById("specialOffersAdminManager");
    if (adminHost) renderAdminManager(adminHost);
  }

  window.SkingSpecialOffers = {
    render: renderOffers,
    renderFresh: renderFreshOffers,
    getFresh: getFreshOffers,
    mountBox,
    renderCard: renderOfferCard,
    renderAdminManager,
    add: addOffer,
    update: updateOffer,
    delete: deleteOffer,
    toggleStatus: toggleOfferStatus,
    getAll: getOffers,
    syncFromDB: setOffersFromDB
  };

  window.addEventListener("skingDataReady", (e) => {
    setOffersFromDB(e.detail);
  });

  currentOffers = loadLocalOffers();

  document.addEventListener("DOMContentLoaded", () => {
    currentOffers = loadLocalOffers();
    const cached = (typeof API !== "undefined" && typeof API.getCachedData === "function")
      ? API.getCachedData()
      : null;
    if (cached) {
      setOffersFromDB(cached);
    } else {
      refreshBoundViews();
    }
  });
})();