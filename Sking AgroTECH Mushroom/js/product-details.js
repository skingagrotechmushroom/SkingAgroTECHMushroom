/**
 * SKING AGROTECH - Product Details Page Logic (js/product-details.js)
 * Displays active products from db.products as well as Special/Default Offers accurately.
 */
(function () {
  const FALLBACK_IMG = "./images/fresh-oyster.jpg";
  let currentProduct = null;
  let allProducts = [];
  let selectedQty = 1;

  function normalizePrice(val) {
    const num = Number(String(val ?? "").replace(/[^0-9.]/g, ""));
    return Number.isFinite(num) ? num : 0;
  }

  function formatDisplayUnit(rawUnit) {
    const clean = String(rawUnit || "kg").trim();
    if (!clean) return "kg";
    if (/^1\s*kg$/i.test(clean) || /^kg$/i.test(clean)) return "kg";
    return clean;
  }

  function resolveImage(product) {
    if (!product || typeof product !== "object") return FALLBACK_IMG;
    const raw = String(product.image || product.imageUrl || "").trim();
    if (!raw || raw.toLowerCase() === "images.jpg") return FALLBACK_IMG;
    return raw;
  }

  function resolveStock(product) {
    if (!product || typeof product !== "object") return "Fresh Harvest";
    const rawStatus = String(product.availability || product.stockStatus || "").trim();
    if (rawStatus) return rawStatus;
    if (product.stock !== undefined && product.stock !== "") {
      return Number(product.stock) > 0 ? "In Stock" : "Out of Stock";
    }
    return "Fresh Harvest";
  }

  function getContactChannels() {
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

  function getUrlQuery() {
    const params = new URLSearchParams(window.location.search);
    return {
      id: String(params.get("id") || params.get("pid") || "").trim(),
      name: String(params.get("name") || "").trim()
    };
  }

  function getOriginalProducts(db) {
    const list = (db && Array.isArray(db.products)) ? db.products : [];
    return list.filter(
      p => p && String(p.status || "Active").trim().toLowerCase() === "active"
    );
  }

  function getOfferProducts(db) {
    let rawOffers = [];
    if (db && Array.isArray(db.defaultOffers) && db.defaultOffers.length) {
      rawOffers = db.defaultOffers;
    } else if (typeof window.getDefaultOffersList === "function") {
      rawOffers = window.getDefaultOffersList();
    } else if (Array.isArray(window.SKING_DEFAULT_PRODUCTS)) {
      rawOffers = window.SKING_DEFAULT_PRODUCTS;
    }

    return (Array.isArray(rawOffers) ? rawOffers : [])
      .filter(o => o && String(o.status || "Active").trim().toLowerCase() !== "inactive")
      .map((o, idx) => ({
        ...o,
        id: String(o.id || `DEF-${String(idx + 1).padStart(2, "0")}`).trim(),
        category: o.offerTag || o.badge || o.category || "Special Offer"
      }));
  }

  function getClickedProductFromStorage() {
    try {
      const raw = sessionStorage.getItem("sking_clicked_product") || localStorage.getItem("sking_clicked_product");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === "object") ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function findMatchingItem(list, reqId, reqName) {
    if (!Array.isArray(list) || !list.length) return null;
    const idNeedle = String(reqId || "").trim().toLowerCase();
    const nameNeedle = String(reqName || "").trim().toLowerCase();

    if (idNeedle) {
      const byExactId = list.find(p => String(p.id || "").trim().toLowerCase() === idNeedle);
      if (byExactId) return byExactId;
    }

    if (nameNeedle) {
      const byExactName = list.find(p => String(p.name || "").trim().toLowerCase() === nameNeedle);
      if (byExactName) return byExactName;
    }

    if (idNeedle) {
      const byNameOrSlug = list.find(p => {
        const pname = String(p.name || "").trim().toLowerCase();
        const slug = pname.replace(/\s+/g, "-");
        return pname === idNeedle || slug === idNeedle;
      });
      if (byNameOrSlug) return byNameOrSlug;
    }

    return null;
  }

  function buildOrderWhatsAppLink(product, qty) {
    const { waDigits } = getContactChannels();
    const unitPrice = normalizePrice(product.price);
    const total = unitPrice * qty;
    const pName = product.name || "Oyster Mushroom";
    const pUnit = formatDisplayUnit(product.unit);
    const msg = `Hello SKING AGROTECH! I would like to order *${pName}* — Qty: *${qty} ${pUnit}* (Est. ₹${total.toLocaleString("en-IN")}). Please share availability & delivery details.`;
    return `https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}`;
  }

  function setSelectedQty(nextQty) {
    if (!currentProduct) return;
    selectedQty = Math.max(1, Number(nextQty) || 1);

    const qtyEl = document.getElementById("pdpQtyValue");
    const subEl = document.getElementById("pdpSubtotalNote");
    const waBtn = document.getElementById("pdpWaOrderBtn");
    const unitPrice = normalizePrice(currentProduct.price);
    const pUnit = formatDisplayUnit(currentProduct.unit);

    if (qtyEl) qtyEl.textContent = String(selectedQty);
    if (subEl) {
      subEl.textContent = `Est. Total: ₹${(unitPrice * selectedQty).toLocaleString("en-IN")} (${selectedQty} ${pUnit})`;
    }
    if (waBtn) {
      waBtn.href = buildOrderWhatsAppLink(currentProduct, selectedQty);
    }

    document.querySelectorAll(".pdp-preset-btn").forEach(btn => {
      const presetVal = Number(btn.dataset.qty || 0);
      btn.classList.toggle("is-active", presetVal === selectedQty);
    });
  }

  function renderTabContent(tabKey, product) {
    const panel = document.getElementById("pdpTabPanel");
    if (!panel || !product) return;

    const pName = product.name || "Oyster Mushroom";
    const pUnit = formatDisplayUnit(product.unit);

    if (tabKey === "nutrition") {
      panel.innerHTML = `
        <p><strong>${pName}</strong> is cultivated naturally to preserve essential nutrients and clean culinary texture.</p>
        <ul>
          <li><strong>Plant Protein &amp; Fiber:</strong> Supports muscle maintenance and healthy digestion.</li>
          <li><strong>Micronutrients:</strong> Naturally provides B-vitamins, potassium, zinc, and antioxidants.</li>
          <li><strong>Clean Diet Profile:</strong> Low calorie, zero cholesterol, and free from synthetic chemicals.</li>
        </ul>
      `;
    } else if (tabKey === "storage") {
      panel.innerHTML = `
        <p>Proper handling keeps <strong>${pName}</strong> fresh and aromatic from farm dispatch to your kitchen:</p>
        <ul>
          <li><strong>Fresh Harvest (${pUnit}):</strong> Store refrigerated in a breathable paper or perforated food-grade pack.</li>
          <li><strong>Dried / Powder:</strong> Keep in a cool, dry, airtight container away from direct sunlight.</li>
          <li><strong>Prep Tip:</strong> Gently wipe or rinse right before cooking for best texture.</li>
        </ul>
      `;
    } else {
      panel.innerHTML = `
        <p>${product.description || `Freshly cultivated ${pName} from SKING AGROTECH.`}</p>
        <ul>
          <li><strong>Cultivation:</strong> Hygienic farm cultivation with quality care.</li>
          <li><strong>Supply Modes:</strong> Available for individual packs as well as regular &amp; bulk orders.</li>
        </ul>
      `;
    }
  }

  function renderProductDetail(product) {
    const container = document.getElementById("productDetailContainer");
    if (!container) return;

    if (!product) {
      container.innerHTML = `
        <div class="search-empty-state">
          <div class="search-empty-icon">🍄</div>
          <h2 class="search-empty-title">Product not found</h2>
          <p class="search-empty-desc">This product may have been updated or removed.</p>
          <a href="products.html" class="btn btn-primary">Browse All Products →</a>
        </div>
      `;
      return;
    }

    currentProduct = product;
    selectedQty = 1;
    document.title = `${product.name || "Product Details"} | SKING AGROTECH`;

    const { telHref } = getContactChannels();
    const unitPrice = normalizePrice(product.price);
    const mrpPrice = normalizePrice(product.mrp ?? product.originalPrice ?? 0);
    const hasMrp = mrpPrice > unitPrice && unitPrice > 0;
    const pUnit = formatDisplayUnit(product.unit);
    const safeName = String(product.name || "SKING Product").replace(/"/g, "&quot;");
    const safeId = String(product.id || "").replace(/"/g, "&quot;");
    const safeUnit = String(pUnit).replace(/"/g, "&quot;");
    const stockText = resolveStock(product);
    const isOut = stockText.toLowerCase().includes("out");
    const primaryImg = resolveImage(product);

    container.innerHTML = `
      <nav class="pdp-breadcrumb" aria-label="Breadcrumb">
        <a href="index.html">Home</a>
        <span>/</span>
        <a href="products.html">Products</a>
        <span>/</span>
        <span>${product.category || "Harvest"}</span>
        <span>/</span>
        <strong>${product.name || "Product"}</strong>
      </nav>

      <div class="pdp-main-grid">
        <div class="pdp-gallery-panel">
          <div class="pdp-stage-wrap">
            <img
              id="pdpMainImage"
              src="${primaryImg}"
              alt="${safeName}"
              class="pdp-stage-img"
              onerror="this.onerror=null; this.src='${FALLBACK_IMG}';"
            >
            <span class="pdp-stock-pill ${isOut ? "is-out" : ""}">
              ${stockText}
            </span>
          </div>
        </div>

        <div class="pdp-info-panel">
          <div class="pdp-eyebrow">${product.category || "Harvest"}</div>
          <h1 class="pdp-info-title">${product.name || "SKING Product"}</h1>

          <div class="pdp-price-box">
            <div class="pdp-price-inline">
              <span class="pdp-price-val">₹${unitPrice.toLocaleString("en-IN")}</span>
              <span class="pdp-price-unit">/ ${pUnit}</span>
              ${hasMrp ? `<del class="sk-pcard-mrp" style="margin-left:8px;">₹${mrpPrice.toLocaleString("en-IN")}</del>` : ""}
            </div>
            <span class="pdp-price-tag">${hasMrp ? "Special Offer Price" : "Direct Farm Price"}</span>
          </div>

          <p class="pdp-short-desc">${product.description || ""}</p>

          <div class="pdp-qty-block">
            <div class="pdp-qty-top">
              <span class="pdp-qty-label">Select Quantity (${pUnit})</span>
              <div class="pdp-preset-group" aria-label="Quick quantity presets">
                <button type="button" class="pdp-preset-btn" data-qty="2">2kg</button>
                <button type="button" class="pdp-preset-btn" data-qty="5">5kg</button>
                <button type="button" class="pdp-preset-btn" data-qty="10">10kg</button>
              </div>
            </div>

            <div class="pdp-qty-row">
              <div class="pdp-qty-control">
                <button type="button" class="pdp-qty-btn" id="pdpQtyDec" aria-label="Decrease quantity">−</button>
                <span class="pdp-qty-val" id="pdpQtyValue">1</span>
                <button type="button" class="pdp-qty-btn" id="pdpQtyInc" aria-label="Increase quantity">+</button>
              </div>
              <span class="pdp-subtotal-note" id="pdpSubtotalNote">
                Est. Total: ₹${unitPrice.toLocaleString("en-IN")} (1 ${pUnit})
              </span>
            </div>
          </div>

          <div class="pdp-cta-stack">
            <div class="pdp-action-grid">
              <button
                type="button"
                class="pdp-btn-primary"
                id="pdpEnquireBtn"
                data-pid="${safeId}"
                data-pname="${safeName}"
                data-punit="${safeUnit}"
              >
                Enquire Now
              </button>
              <a href="${telHref}" class="pdp-btn-call">
                <span>📞 Call Farm</span>
              </a>
            </div>

            <a
              href="${buildOrderWhatsAppLink(product, 1)}"
              target="_blank"
              rel="noopener noreferrer"
              class="pdp-btn-wa-hero"
              id="pdpWaOrderBtn"
            >
              <span>💬 Order on WhatsApp</span>
            </a>
          </div>
        </div>
      </div>

      <div class="pdp-tabs-card">
        <div class="pdp-tab-bar" role="tablist">
          <button type="button" class="pdp-tab-btn is-active" data-tab="overview">Product Overview</button>
          <button type="button" class="pdp-tab-btn" data-tab="nutrition">Nutrition &amp; Wellness</button>
          <button type="button" class="pdp-tab-btn" data-tab="storage">Storage &amp; Cooking Care</button>
        </div>
        <div class="pdp-tab-panel" id="pdpTabPanel"></div>
      </div>
    `;

    renderTabContent("overview", product);

    container.querySelectorAll(".pdp-preset-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        setSelectedQty(Number(btn.dataset.qty || 1));
      });
    });

    const decBtn = document.getElementById("pdpQtyDec");
    const incBtn = document.getElementById("pdpQtyInc");
    if (decBtn) decBtn.addEventListener("click", () => setSelectedQty(selectedQty - 1));
    if (incBtn) incBtn.addEventListener("click", () => setSelectedQty(selectedQty + 1));

    const enqBtn = document.getElementById("pdpEnquireBtn");
    if (enqBtn) {
      enqBtn.addEventListener("click", () => {
        const ctx = {
          productId: enqBtn.dataset.pid || "",
          productName: enqBtn.dataset.pname || "",
          unit: enqBtn.dataset.punit || "kg",
          quantity: selectedQty
        };
        if (typeof window.openEnquiryModal === "function") {
          window.openEnquiryModal(ctx);
        } else {
          window.location.href = "contact.html";
        }
      });
    }

    container.querySelectorAll(".pdp-tab-btn").forEach(tabBtn => {
      tabBtn.addEventListener("click", () => {
        container.querySelectorAll(".pdp-tab-btn").forEach(t => t.classList.remove("is-active"));
        tabBtn.classList.add("is-active");
        renderTabContent(tabBtn.dataset.tab || "overview", product);
      });
    });
  }

  function enableDragScroll(track) {
    if (!track || track.dataset.dragBound) return;
    track.dataset.dragBound = "1";
    let isDown = false;
    let startX = 0;
    let scrollLeft = 0;

    track.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || e.target.closest("video, a, button")) return;
      isDown = true;
      track.classList.add("is-dragging");
      startX = e.pageX - track.offsetLeft;
      scrollLeft = track.scrollLeft;
    });

    window.addEventListener("mouseup", () => {
      isDown = false;
      track.classList.remove("is-dragging");
    });

    track.addEventListener("mousemove", (e) => {
      if (!isDown) return;
      e.preventDefault();
      const x = e.pageX - track.offsetLeft;
      const walk = (x - startX) * 1.3;
      track.scrollLeft = scrollLeft - walk;
    });
  }

  function bindArrows() {
    document.querySelectorAll(".pdp-arrow-btn[data-track]").forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => {
        const track = document.getElementById(btn.dataset.track);
        if (!track) return;
        const dir = Number(btn.dataset.dir) || 1;
        track.scrollBy({ left: dir * 320, behavior: "smooth" });
      });
    });
  }

  function renderSimilarAndCategorySections(db, activeProduct) {
    const offerProducts = getOfferProducts(db || {});
    const activeId = activeProduct ? String(activeProduct.id || "").trim() : "";
    const activeName = activeProduct ? String(activeProduct.name || "").trim().toLowerCase() : "";
    const activeCat = activeProduct ? String(activeProduct.category || "").trim().toLowerCase() : "";

    const isCurrentOffer = Boolean(
      activeProduct && (
        /^(def-|offer-)/i.test(activeId) ||
        offerProducts.some(o =>
          (activeId && String(o.id || "").trim().toLowerCase() === activeId.toLowerCase()) ||
          (activeName && String(o.name || "").trim().toLowerCase() === activeName)
        )
      )
    );

    const otherProducts = allProducts.filter(p => {
      const pid = String(p.id || "").trim();
      const pname = String(p.name || "").trim().toLowerCase();
      return (activeId ? pid !== activeId : true) && (activeName ? pname !== activeName : true);
    });

    const categoryLabel = (activeProduct && activeProduct.category) ? String(activeProduct.category).trim() : "Harvest";

    // 1. Similar Products (Offer असेल तर इतर Special Offers दाखवा; नाहीतर त्याच category मधले products दाखवा)
    const similarTrack = document.getElementById("similarProductsTrack");
    const similarTag = document.getElementById("similarCategoryTag");
    const similarTitle = document.getElementById("similarCategoryTitle");
    const similarSub = document.getElementById("similarCategorySubtitle");

    if (isCurrentOffer) {
      if (similarTag) similarTag.textContent = "Special Offers";
      if (similarTitle) similarTitle.textContent = "More Farm Offers";
      if (similarSub) similarSub.textContent = "Explore other active seasonal & combo offers from SKING AGROTECH.";

      if (similarTrack) {
        enableDragScroll(similarTrack);
        const otherOffers = offerProducts.filter(o => {
          const oid = String(o.id || "").trim();
          const oname = String(o.name || "").trim().toLowerCase();
          return (activeId ? oid !== activeId : true) && (activeName ? oname !== activeName : true);
        });

        if (!otherOffers.length) {
          similarTrack.innerHTML = `<div class="pdp-empty-note" style="width: 100%;">No other active offers right now.</div>`;
        } else if (window.SkingProductCard && typeof window.SkingProductCard.renderList === "function") {
          window.SkingProductCard.renderList(otherOffers, similarTrack);
        }
      }
    } else {
      if (similarTag) similarTag.textContent = `Similar in ${categoryLabel}`;
      if (similarTitle) similarTitle.textContent = "Similar Products";
      if (similarSub) similarSub.textContent = `Other products in ${categoryLabel}.`;

      if (similarTrack) {
        enableDragScroll(similarTrack);
        const sameCatItems = otherProducts.filter(
          p => activeCat && String(p.category || "").trim().toLowerCase() === activeCat
        );

        if (!sameCatItems.length) {
          similarTrack.innerHTML = `<div class="pdp-empty-note" style="width: 100%;">No other products in ${categoryLabel}.</div>`;
        } else if (window.SkingProductCard && typeof window.SkingProductCard.renderList === "function") {
          window.SkingProductCard.renderList(sameCatItems, similarTrack);
        }
      }
    }

    // 2. Related Products (Dynamic Category-wise Sub-sections for other remaining categories)
    const relatedContainer = document.getElementById("relatedCategoryGrid");
    const catTag = document.getElementById("relatedCategoryTag");
    const catTitle = document.getElementById("relatedCategoryTitle");
    const catSub = document.getElementById("relatedCategorySubtitle");

    if (catTag) catTag.textContent = isCurrentOffer ? "Farm Catalog" : "Other Categories";
    if (catTitle) catTitle.textContent = "Related Products";
    if (catSub) {
      catSub.textContent = isCurrentOffer
        ? "Browse our regular Fresh, Dry & Mushroom Powder collections category-wise."
        : `Category-wise products from other categories besides ${categoryLabel}.`;
    }

    if (relatedContainer) {
      const otherCatItems = isCurrentOffer
        ? otherProducts
        : otherProducts.filter(
            p => !(activeCat && String(p.category || "").trim().toLowerCase() === activeCat)
          );

      if (!otherCatItems.length) {
        relatedContainer.innerHTML = `<div class="pdp-empty-note">No products in other categories.</div>`;
      } else {
        const groupedMap = new Map();
        otherCatItems.forEach(item => {
          const rawCat = String(item.category || "").trim() || "Other Harvest";
          const key = rawCat.toLowerCase();
          if (!groupedMap.has(key)) {
            groupedMap.set(key, { categoryName: rawCat, items: [] });
          }
          groupedMap.get(key).items.push(item);
        });

        const groups = Array.from(groupedMap.values());
        relatedContainer.innerHTML = groups.map((grp, idx) => {
          const trackId = `relatedSubTrack_${idx}`;
          const safeCatName = grp.categoryName.replace(/</g, "&lt;").replace(/>/g, "&gt;");
          return `
            <div class="pdp-subcat-box">
              <div class="pdp-swipe-header pdp-subcat-head">
                <div>
                  <span class="section-tag">Category</span>
                  <h3 class="pdp-subcat-title">${safeCatName}</h3>
                </div>
                <div class="pdp-swipe-arrows">
                  <button type="button" class="pdp-arrow-btn" data-track="${trackId}" data-dir="-1" aria-label="Scroll left">←</button>
                  <button type="button" class="pdp-arrow-btn" data-track="${trackId}" data-dir="1" aria-label="Scroll right">→</button>
                </div>
              </div>
              <div class="pdp-swipe-track" id="${trackId}"></div>
            </div>
          `;
        }).join("");

        groups.forEach((grp, idx) => {
          const subTrack = document.getElementById(`relatedSubTrack_${idx}`);
          if (!subTrack) return;
          enableDragScroll(subTrack);
          if (window.SkingProductCard && typeof window.SkingProductCard.renderList === "function") {
            window.SkingProductCard.renderList(grp.items, subTrack);
          }
        });

        bindArrows();
      }
    }

    // Videos
    const vidTrack = document.getElementById("detailVideoTrack");
    if (vidTrack) {
      enableDragScroll(vidTrack);
      const vids = (db && db.galleryMedia && Array.isArray(db.galleryMedia.videos))
        ? db.galleryMedia.videos.filter(v => v && v.src)
        : [];

      if (!vids.length) {
        vidTrack.innerHTML = `<div class="pdp-video-empty">No videos added.</div>`;
      } else {
        vidTrack.innerHTML = vids.map(v => `
          <div class="pdp-video-card">
            <video src="${v.src}" ${v.poster ? `poster="${v.poster}"` : ""} controls playsinline preload="metadata"></video>
          </div>
        `).join("");
      }
    }
  }

  function initProductDetails(db) {
    allProducts = getOriginalProducts(db || {});
    const offerProducts = getOfferProducts(db || {});
    const { id: reqId, name: reqName } = getUrlQuery();
    const clickedSnapshot = getClickedProductFromStorage();

    let found = null;

    if (/^(def-|offer-)/i.test(reqId)) {
      found = findMatchingItem(offerProducts, reqId, reqName);
    }

    if (!found && (reqId || reqName)) {
      found = findMatchingItem(allProducts, reqId, reqName) || findMatchingItem(offerProducts, reqId, reqName);
    }

    if (!found && clickedSnapshot) {
      const snapId = String(clickedSnapshot.id || "").trim().toLowerCase();
      const snapName = String(clickedSnapshot.name || "").trim().toLowerCase();
      if (
        (!reqId && !reqName) ||
        (reqId && snapId === reqId.toLowerCase()) ||
        (reqName && snapName === reqName.toLowerCase())
      ) {
        found = clickedSnapshot;
      }
    }

    if (!found && allProducts.length && !reqId && !reqName) {
      found = allProducts[0];
    }

    renderProductDetail(found);
    renderSimilarAndCategorySections(db || {}, found);
  }

  window.renderProductDetailPage = initProductDetails;

  window.addEventListener("skingDataReady", (e) => {
    const db = (e.detail && e.detail.db) ? e.detail.db : e.detail;
    initProductDetails(db || {});
  });

  document.addEventListener("DOMContentLoaded", async () => {
    bindArrows();
    const container = document.getElementById("productDetailContainer");
    let db = (typeof API !== "undefined")
      ? ((typeof API.getCachedData === "function" && API.getCachedData()) ||
         (typeof API.getLocalDB === "function" && API.getLocalDB()))
      : null;

    if (db && (Array.isArray(db.products) || Array.isArray(db.defaultOffers))) {
      initProductDetails(db);
      return;
    }

    if (container) {
      container.innerHTML = `<p class="card-muted-copy" style="text-align:center; padding: 32px 0;">Loading product details...</p>`;
    }

    if (typeof API !== "undefined") {
      try {
        if (typeof API.fetchAllData === "function") {
          const freshDb = await API.fetchAllData();
          if (freshDb) {
            initProductDetails(freshDb);
            return;
          }
        } else if (typeof API.init === "function") {
          const initDb = await API.init();
          if (initDb) {
            initProductDetails(initDb);
            return;
          }
        }
      } catch (_) {}
    }

    initProductDetails(db || {});
  });
})();