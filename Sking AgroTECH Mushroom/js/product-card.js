/**
 * SKING AGROTECH - Centralized Boutique Product Card Component (js/product-card.js)
 */
(function () {
  const FALLBACK_IMG = "./images/fresh-oyster.jpg";
  const DETAIL_PAGE = "product-details.html";
  const cardDataMap = new Map();

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function parsePrice(val) {
    const num = Number(String(val ?? "").replace(/[^0-9.]/g, ""));
    return Number.isFinite(num) ? num : 0;
  }

  function resolveOriginalPrice(product) {
    if (!product || typeof product !== "object") return 0;
    const raw = product.mrp ?? product.originalPrice ?? product.original_price ?? product.compareAtPrice ?? 0;
    return parsePrice(raw);
  }

  function getChannels() {
    const cfg = window.SKING_CONFIG || window.CONFIG || {};
    const db = (typeof API !== "undefined" && typeof API.getCachedData === "function")
      ? (API.getCachedData() || {})
      : {};
    const settings = db.settings || db.contact || {};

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

    return { waDigits, telHref };
  }

  function resolveImage(product) {
    const raw = String(product.image || product.imageUrl || "").trim();
    if (!raw || raw.toLowerCase() === "images.jpg") return FALLBACK_IMG;
    return raw;
  }

  function resolveStock(product) {
    const stockQty = Number(product.stock ?? 1);
    const rawStatus = String(product.availability || product.stockStatus || "").trim();
    if (rawStatus) return rawStatus;
    return stockQty > 0 ? "In Stock" : "Out of Stock";
  }

  function storeClickedProduct(product) {
    if (!product) return;
    try {
      const serialized = JSON.stringify(product);
      sessionStorage.setItem("sking_clicked_product", serialized);
      localStorage.setItem("sking_clicked_product", serialized);
    } catch (_) {}
  }

  function renderSingleCard(product) {
    if (!product) return "";
    const { waDigits, telHref } = getChannels();
    const id = String(product.id || "").trim();
    const name = String(product.name || product.title || "SKING Harvest").trim();
    const category = String(product.category || "Farm Harvest").trim();
    const desc = String(
      product.description ||
      "Hygienically cultivated on our farm with natural care and reliable dispatch."
    ).trim();
    const unit = String(product.unit || "Kg").trim();
    const stock = resolveStock(product);
    const imgUrl = resolveImage(product);
    const priceNum = parsePrice(product.price);
    const originalPriceNum = resolveOriginalPrice(product);
    const hasDiscount = originalPriceNum > priceNum && priceNum > 0;
    const discountPct = hasDiscount
      ? Math.round(((originalPriceNum - priceNum) / originalPriceNum) * 100)
      : 0;

    const cardKey = `${id}__${name}__${priceNum}`;
    cardDataMap.set(cardKey, {
      ...product,
      id: id || name,
      name,
      category,
      description: desc,
      unit,
      price: priceNum,
      mrp: originalPriceNum,
      image: imgUrl,
      availability: stock
    });

    const detailUrl = `${DETAIL_PAGE}?id=${encodeURIComponent(id || name)}&name=${encodeURIComponent(name)}`;

    const waText = hasDiscount
      ? `Hello SKING AGROTECH! I would like to order *${name}* at offer price *₹${priceNum.toLocaleString("en-IN")}/${unit}* (MRP ₹${originalPriceNum.toLocaleString("en-IN")}).`
      : `Hello SKING AGROTECH! I would like to order *${name}* (₹${priceNum.toLocaleString("en-IN")}/${unit}).`;
    const waHref = `https://wa.me/${waDigits}?text=${encodeURIComponent(waText)}`;

    return `
      <article
        class="sk-pcard is-clickable"
        data-product-id="${escapeHtml(id)}"
        data-card-key="${escapeHtml(cardKey)}"
        data-detail-url="${escapeHtml(detailUrl)}"
        tabindex="0"
        role="link"
        aria-label="${escapeHtml(name)} — View Details"
      >
        <div class="sk-pcard-media">
          <img
            src="${escapeHtml(imgUrl)}"
            alt="${escapeHtml(name)}"
            loading="lazy"
            decoding="async"
            onerror="this.onerror=null; this.src='${FALLBACK_IMG}';"
          >
          ${hasDiscount && discountPct > 0
            ? `<span class="sk-pcard-offer-tag">${discountPct}% OFF</span>`
            : ""}
          <span class="sk-pcard-badge">${escapeHtml(stock)}</span>
        </div>

        <div class="sk-pcard-body">
          <div class="sk-pcard-eyebrow">${escapeHtml(category)}</div>
          <h3 class="sk-pcard-title">${escapeHtml(name)}</h3>
          <p class="sk-pcard-desc">${escapeHtml(desc)}</p>

          <div class="sk-pcard-price-wrap">
            <span class="sk-pcard-price">₹${priceNum.toLocaleString("en-IN")}</span>
            <span class="sk-pcard-unit">/ ${escapeHtml(unit)}</span>
            ${hasDiscount ? `
              <del class="sk-pcard-mrp">₹${originalPriceNum.toLocaleString("en-IN")}</del>
              ${discountPct > 0 ? `<span class="sk-discount-pill">${discountPct}% OFF</span>` : ""}
            ` : ""}
          </div>

          <div class="sk-pcard-cta-stack">
            <div class="sk-pcard-top-row">
              <button
                type="button"
                class="sk-pcard-btn-enquire js-sk-pcard-enquire js-sk-pcard-stop"
                data-pid="${escapeHtml(id)}"
                data-pname="${escapeHtml(name)}"
                data-punit="${escapeHtml(unit)}"
              >
                Enquire Now
              </button>
              <a
                href="${telHref}"
                class="sk-pcard-btn-call js-sk-pcard-stop"
              >
                📞 Call
              </a>
            </div>

            <a
              href="${waHref}"
              target="_blank"
              rel="noopener noreferrer"
              class="sk-pcard-btn-wa-hero js-sk-pcard-stop"
            >
              <span>💬 Order on WhatsApp</span>
            </a>
          </div>
        </div>
      </article>
    `;
  }

  function navigateToCard(card) {
    if (!card) return;
    const key = card.dataset.cardKey || "";
    if (key && cardDataMap.has(key)) {
      storeClickedProduct(cardDataMap.get(key));
    }
    if (card.dataset.detailUrl) {
      window.location.href = card.dataset.detailUrl;
    }
  }

  function bindEnquireTriggers(container) {
    if (!container || container.dataset.skPcardBound) return;
    container.dataset.skPcardBound = "1";

    container.addEventListener("click", (e) => {
      const stopTarget = e.target.closest(".js-sk-pcard-stop");
      if (stopTarget) {
        e.stopPropagation();
        const enqBtn = stopTarget.closest(".js-sk-pcard-enquire");
        if (enqBtn) {
          const ctx = {
            productId: enqBtn.dataset.pid || "",
            productName: enqBtn.dataset.pname || "",
            unit: enqBtn.dataset.punit || "Kg"
          };
          if (typeof window.openEnquiryModal === "function") {
            window.openEnquiryModal(ctx);
          } else {
            window.location.href = "contact.html";
          }
        }
        return;
      }

      const card = e.target.closest(".sk-pcard[data-detail-url]");
      if (card) {
        navigateToCard(card);
      }
    });

    container.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const card = e.target.closest(".sk-pcard[data-detail-url]");
        if (card && !e.target.closest("a, button")) {
          e.preventDefault();
          navigateToCard(card);
        }
      }
    });
  }

  function renderList(products, containerOrId, options = {}) {
    const container = typeof containerOrId === "string"
      ? document.getElementById(containerOrId)
      : containerOrId;
    if (!container) return;

    if (options.gridClass) {
      container.classList.add(options.gridClass);
    }

    const list = Array.isArray(products) ? products : [];
    container.innerHTML = list.map(renderSingleCard).join("");
    bindEnquireTriggers(container);
  }

  window.SkingProductCard = {
    renderCard: renderSingleCard,
    renderList: renderList,
    bindEnquireTriggers: bindEnquireTriggers
  };
})();