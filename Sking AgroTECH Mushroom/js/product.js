/**
 * SKING AGROTECH - Editorial & Interactive Products Page Logic (product.js)
 * Preserves existing API / cached data, filters, chips & openEnquiryModal hooks.
 * Renders 01 • Daily Picks & 02 • Growers & Kitchens strictly from Admin-assigned products.
 * Renders Default Offer / Special Offers strictly from actual DB/offer data (no dummy items).
 */
(function () {
  const FALLBACK_IMG = "./images/fresh-oyster.jpg";
  let allAvailableProducts = [];
  let selectedPillCategory = "";

  function normalizePrice(val) {
    const num = Number(String(val ?? "").replace(/[^0-9.]/g, ""));
    return Number.isFinite(num) ? num : 0;
  }

  function getContactChannels() {
    const cfg = window.SKING_CONFIG || window.CONFIG || {};
    const db = (typeof API !== "undefined" && typeof API.getCachedData === "function")
      ? (API.getCachedData() || {})
      : {};
    const settings = db.settings || db.contact || {};

    const rawPhone = String(
      cfg.PHONE || cfg.CONTACT_PHONE || settings.phone || settings.mobile || "919876543210"
    ).replace(/[^0-9+]/g, "");

    const rawWa = String(
      cfg.WHATSAPP || cfg.WHATSAPP_NUMBER || settings.whatsapp || rawPhone || "919876543210"
    ).replace(/[^0-9]/g, "");

    const waDigits = rawWa.length === 10 ? `91${rawWa}` : rawWa;
    const telHref = rawPhone.startsWith("+")
      ? `tel:${rawPhone}`
      : (rawPhone.length === 10 ? `tel:+91${rawPhone}` : `tel:+${rawPhone}`);

    return { waDigits, telHref };
  }

  function buildWhatsAppUrl(product, priceNum) {
    const { waDigits } = getContactChannels();
    const pName = product.name || "Oyster Mushroom";
    const pUnit = product.unit || "kg";
    const msg = `Hello SKING AGROTECH! I am interested in *${pName}* (₹${priceNum.toLocaleString("en-IN")} / ${pUnit}). Please share availability and order details.`;
    return `https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}`;
  }

  function buildProductDetailsUrl(product) {
    const pid = encodeURIComponent(String(product.id || product.productId || product.sku || "").trim());
    const pname = encodeURIComponent(String(product.name || "").trim());
    const params = [];
    if (pid) params.push(`id=${pid}`);
    if (pname) params.push(`name=${pname}`);
    return `product-details.html${params.length ? `?${params.join("&")}` : ""}`;
  }

  function storeSelectedProduct(product) {
    try {
      const payload = JSON.stringify(product || {});
      localStorage.setItem("sking_selected_product", payload);
      sessionStorage.setItem("sking_selected_product", payload);
    } catch (_) {}
  }

  function getActiveOfferProducts(dbOverride) {
    const db = dbOverride || ((typeof API !== "undefined" && typeof API.getCachedData === "function")
      ? API.getCachedData()
      : null);

    let rawOffers = [];
    if (db && Array.isArray(db.defaultOffers) && db.defaultOffers.length) {
      rawOffers = db.defaultOffers;
    } else if (typeof window.getDefaultOffersList === "function") {
      rawOffers = window.getDefaultOffersList();
    } else if (Array.isArray(window.SKING_DEFAULT_PRODUCTS)) {
      rawOffers = window.SKING_DEFAULT_PRODUCTS;
    }

    return (Array.isArray(rawOffers) ? rawOffers : []).filter(
      o => o && String(o.status || "Active").trim().toLowerCase() !== "inactive"
    );
  }

  function getMergedProducts(products) {
    return (Array.isArray(products) ? products : []).filter(
      p => p && String(p.status || "Active").trim().toLowerCase() === "active"
    );
  }

  function getUniqueCategories(items) {
    return Array.from(
      new Set(
        (Array.isArray(items) ? items : [])
          .map(p => String(p.category || "").trim())
          .filter(Boolean)
      )
    );
  }

  function populateCategoryPills(items) {
    const pillsWrap = document.getElementById("productCategoryPills");
    if (!pillsWrap) return;

    const categories = getUniqueCategories(items);

    if (
      selectedPillCategory &&
      selectedPillCategory !== "ALL" &&
      !categories.some(c => c.toLowerCase() === selectedPillCategory.toLowerCase())
    ) {
      selectedPillCategory = "";
    }

    const allPillHtml = `<button type="button" class="products-cat-pill${selectedPillCategory === "ALL" ? " active" : ""}" data-category="ALL">All Products</button>`;
    const categoryPillsHtml = categories.map(cat => {
      const isActive = selectedPillCategory && selectedPillCategory !== "ALL" && selectedPillCategory.toLowerCase() === cat.toLowerCase();
      return `<button type="button" class="products-cat-pill${isActive ? " active" : ""}" data-category="${cat.replace(/"/g, "&quot;")}">${cat.replace(/</g, "&lt;")}</button>`;
    }).join("");

    pillsWrap.innerHTML = allPillHtml + categoryPillsHtml;

    pillsWrap.querySelectorAll(".products-cat-pill").forEach(pill => {
      pill.addEventListener("click", () => {
        const clicked = pill.dataset.category || "";
        if (selectedPillCategory === clicked) {
          selectedPillCategory = "";
          pill.classList.remove("active");
        } else {
          pillsWrap.querySelectorAll(".products-cat-pill").forEach(p => p.classList.remove("active"));
          pill.classList.add("active");
          selectedPillCategory = clicked;
        }
        applyFiltersAndRender();
      });
    });
  }

  function resetAllFilters() {
    const searchInput = document.getElementById("productSearchInput");
    const sortSelect = document.getElementById("productSortSelect");

    if (searchInput) searchInput.value = "";
    if (sortSelect) sortSelect.value = "featured";
    selectedPillCategory = "";

    document.querySelectorAll(".products-cat-pill").forEach(pill => {
      pill.classList.remove("active");
    });

    applyFiltersAndRender();
  }

  function renderActiveFilterChips(rawSearch, sortBy) {
    const bar = document.getElementById("activeFiltersBar");
    const chipsWrap = document.getElementById("activeFilterChips");
    if (!bar || !chipsWrap) return;

    const chips = [];
    if (rawSearch) {
      chips.push({ key: "search", label: `Search: "${rawSearch}"` });
    }
    if (selectedPillCategory) {
      const catLabel = selectedPillCategory === "ALL" ? "All Products" : selectedPillCategory;
      chips.push({ key: "pill", label: `Category: ${catLabel}` });
    }
    if (sortBy !== "featured") {
      const sortLabels = {
        "price-asc": "Price: Low to High",
        "price-desc": "Price: High to Low",
        "name-asc": "Name: A to Z"
      };
      chips.push({ key: "sort", label: `Sort: ${sortLabels[sortBy] || sortBy}` });
    }

    if (!chips.length) {
      bar.hidden = true;
      chipsWrap.innerHTML = "";
      return;
    }

    bar.hidden = false;
    chipsWrap.innerHTML = chips.map(c => `
      <span class="products-filter-chip">
        <span>${c.label.replace(/</g, "&lt;")}</span>
        <button type="button" data-remove-key="${c.key}" aria-label="Remove ${c.label.replace(/"/g, "&quot;")}" title="Remove filter">✕</button>
      </span>
    `).join("");

    chipsWrap.querySelectorAll("button[data-remove-key]").forEach(btn => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.removeKey;
        if (key === "search") {
          const inp = document.getElementById("productSearchInput");
          if (inp) inp.value = "";
        } else if (key === "pill") {
          selectedPillCategory = "";
          document.querySelectorAll(".products-cat-pill").forEach(pill => {
            pill.classList.remove("active");
          });
        } else if (key === "sort") {
          const ss = document.getElementById("productSortSelect");
          if (ss) ss.value = "featured";
        }
        applyFiltersAndRender();
      });
    });
  }

  function applyFiltersAndRender() {
    const grid = document.getElementById("allProductsGrid");
    if (!grid) return;

    const searchInput = document.getElementById("productSearchInput");
    const sortSelect = document.getElementById("productSortSelect");
    const countBadge = document.getElementById("productCountBadge");

    const rawSearch = String(searchInput ? searchInput.value : "").trim();
    const q = rawSearch.toLowerCase();
    const sortBy = String(sortSelect ? sortSelect.value : "featured");

    const hasSearchOrFilter = Boolean(rawSearch || selectedPillCategory || sortBy !== "featured");

    renderActiveFilterChips(rawSearch, sortBy);

    if (countBadge) {
      countBadge.textContent = `${allAvailableProducts.length} ${allAvailableProducts.length === 1 ? "Product" : "Products"} Available`;
    }

    if (!hasSearchOrFilter) {
      grid.hidden = true;
      grid.classList.remove("is-active-result-box");
      grid.innerHTML = "";
      return;
    }

    grid.hidden = false;
    grid.classList.add("is-active-result-box");

    let filtered = allAvailableProducts.filter(p => {
      const name = String(p.name || "").toLowerCase();
      const cat = String(p.category || "").trim().toLowerCase();
      const desc = String(p.description || "").toLowerCase();

      const matchesSearch = !q || name.includes(q) || cat.includes(q) || desc.includes(q);
      const matchesCategory =
        !selectedPillCategory ||
        selectedPillCategory === "ALL" ||
        cat === selectedPillCategory.toLowerCase();

      return matchesSearch && matchesCategory;
    });

    if (sortBy === "price-asc") {
      filtered = [...filtered].sort((a, b) => normalizePrice(a.price) - normalizePrice(b.price));
    } else if (sortBy === "price-desc") {
      filtered = [...filtered].sort((a, b) => normalizePrice(b.price) - normalizePrice(a.price));
    } else if (sortBy === "name-asc") {
      filtered = [...filtered].sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    }

    if (countBadge) {
      countBadge.textContent = `${filtered.length} ${filtered.length === 1 ? "Product" : "Products"} Found`;
    }

    if (!filtered.length) {
      grid.innerHTML = `
        <div class="search-empty-state" style="grid-column: 1 / -1;">
          <div class="search-empty-icon">🍄</div>
          <h3 class="search-empty-title">No matching products found</h3>
          <p class="search-empty-desc">Try clearing your search or switching category filters.</p>
          <button type="button" class="btn btn-outline" id="resetProductsFilterBtn">Remove All Filters</button>
        </div>
      `;
      const resetBtn = document.getElementById("resetProductsFilterBtn");
      if (resetBtn) resetBtn.addEventListener("click", resetAllFilters);
      return;
    }

    if (window.SkingProductCard && typeof window.SkingProductCard.renderList === "function") {
      window.SkingProductCard.renderList(filtered, grid, {
        gridClass: "sk-pcard-grid"
      });
    }
  }

  function renderCategoryGrid(gridId, items, emptyMessage) {
    const grid = document.getElementById(gridId);
    if (!grid) return;

    if (!Array.isArray(items) || !items.length) {
      grid.innerHTML = `<p class="card-muted-copy" style="grid-column: 1 / -1;">${emptyMessage}</p>`;
      return;
    }

    if (window.SkingProductCard && typeof window.SkingProductCard.renderList === "function") {
      window.SkingProductCard.renderList(items, grid, {
        gridClass: "sk-pcard-grid"
      });
    }
  }

  function renderFourCategorySections(items) {
    const list = Array.isArray(items) ? items : [];

    const freshItems = list.filter(p => {
      const cat = String(p.category || "").toLowerCase();
      const name = String(p.name || "").toLowerCase();
      return cat.includes("fresh") || name.includes("fresh");
    });

    const dryItems = list.filter(p => {
      const cat = String(p.category || "").toLowerCase();
      const name = String(p.name || "").toLowerCase();
      return cat.includes("dry") || cat.includes("dried") || name.includes("dry") || name.includes("dried");
    });

    const powderItems = list.filter(p => {
      const cat = String(p.category || "").toLowerCase();
      const name = String(p.name || "").toLowerCase();
      return cat.includes("powder") || name.includes("powder");
    });

    renderCategoryGrid("freshMushroomGrid", freshItems, "No fresh mushroom products available yet.");
    renderCategoryGrid("dryMushroomGrid", dryItems, "No dry mushroom products available yet.");
    renderCategoryGrid("mushroomPowderGrid", powderItems, "No mushroom powder products available yet.");
  }

  function renderSpecialOffersSection(dbOverride) {
    const offers = getActiveOfferProducts(dbOverride);
    if (typeof window.renderSpecialOffers === "function") {
      window.renderSpecialOffers(offers, dbOverride || null);
      return;
    }

    if (typeof window.renderOfferCards === "function") {
      const db = dbOverride || ((typeof API !== "undefined" && typeof API.getCachedData === "function")
        ? API.getCachedData()
        : null);
      const settings = db && db.settings ? db.settings : null;
      window.renderOfferCards(offers, "defaultProductsGrid", settings);
      return;
    }

    renderCategoryGrid("defaultProductsGrid", offers, "No default offers available yet.");
  }

  function renderProductsPage(products, dbOverride) {
    allAvailableProducts = getMergedProducts(products);
    populateCategoryPills(allAvailableProducts);
    applyFiltersAndRender();
    renderSpecialOffersSection(dbOverride);
    renderFourCategorySections(allAvailableProducts);
    renderProductCollectionsAndVideos(allAvailableProducts);
  }

  function enableDragScroll(track) {
    if (!track || track.dataset.dragBound) return;
    track.dataset.dragBound = "1";
    let isDown = false;
    let startX = 0;
    let scrollLeft = 0;
    let moved = false;

    track.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || e.target.closest("a, button, video")) return;
      isDown = true;
      moved = false;
      track.classList.add("is-dragging");
      startX = e.pageX - track.offsetLeft;
      scrollLeft = track.scrollLeft;
    });

    window.addEventListener("mouseup", () => {
      if (!isDown) return;
      isDown = false;
      track.classList.remove("is-dragging");
      if (moved) {
        track.dataset.justDragged = "1";
        setTimeout(() => { track.dataset.justDragged = ""; }, 60);
      }
    });

    track.addEventListener("mousemove", (e) => {
      if (!isDown) return;
      e.preventDefault();
      const x = e.pageX - track.offsetLeft;
      const walk = (x - startX) * 1.3;
      if (Math.abs(walk) > 5) moved = true;
      track.scrollLeft = scrollLeft - walk;
    });
  }

  function matchesShowcaseSection(product, targetSection) {
    const sec = String(product.showcaseSection || product.section || "").trim().toLowerCase();
    if (!sec || sec === "catalog") return false;
    if (sec === "both" || sec === "all") return true;
    return sec === targetSection;
  }

  function renderSwipeCards(trackId, items, emptyMessage) {
    const track = document.getElementById(trackId);
    if (!track) return;
    enableDragScroll(track);

    if (!Array.isArray(items) || !items.length) {
      track.innerHTML = `
        <div class="products-video-empty">
          ${emptyMessage}
        </div>
      `;
      return;
    }

    const { telHref } = getContactChannels();

    track.innerHTML = items.map((p, idx) => {
      const priceNum = normalizePrice(p.price);
      const safeName = String(p.name || "SKING Product").replace(/"/g, "&quot;");
      const waHref = buildWhatsAppUrl(p, priceNum);
      const detailsHref = buildProductDetailsUrl(p);
      return `
        <div class="products-swipe-card" data-prod-index="${idx}" style="cursor: pointer;">
          <img
            src="${p.image || p.imageUrl || FALLBACK_IMG}"
            alt="${safeName}"
            loading="lazy"
            onerror="this.onerror=null; this.src='${FALLBACK_IMG}';"
          >
          <div class="products-swipe-body">
            <h4 class="products-swipe-title">${p.name || "SKING Product"}</h4>
            <div class="products-swipe-meta">₹${priceNum.toLocaleString("en-IN")} / ${p.unit || "kg"}</div>
            <a href="${detailsHref}" class="products-swipe-link js-explore-product-link" data-prod-index="${idx}">
              Explore Product →
            </a>
            <div class="pdp-quick-lead-row">
              <a href="${waHref}" target="_blank" rel="noopener noreferrer" class="pdp-btn-whatsapp">
                <span>💬</span><span>WhatsApp</span>
              </a>
              <a href="${telHref}" class="pdp-btn-call">
                <span>📞</span><span>Call</span>
              </a>
            </div>
          </div>
        </div>
      `;
    }).join("");

    track.querySelectorAll(".js-explore-product-link").forEach(link => {
      link.addEventListener("click", (e) => {
        const idx = Number(link.dataset.prodIndex);
        const prod = items[idx];
        if (prod) storeSelectedProduct(prod);
        const href = link.getAttribute("href");
        if (href) {
          e.preventDefault();
          window.location.href = href;
        }
      });
    });

    track.querySelectorAll(".products-swipe-card").forEach(card => {
      card.addEventListener("click", (e) => {
        if (track.dataset.justDragged === "1") return;
        if (e.target.closest("a, button, video, input, select, textarea")) return;
        const idx = Number(card.dataset.prodIndex);
        const prod = items[idx];
        if (!prod) return;
        storeSelectedProduct(prod);
        window.location.href = buildProductDetailsUrl(prod);
      });
    });
  }

  function renderProductCollectionsAndVideos(items) {
    const list = Array.isArray(items) ? items : [];
    const dailyPicksItems = list.filter(p => matchesShowcaseSection(p, "daily_picks"));
    const growersKitchensItems = list.filter(p => matchesShowcaseSection(p, "growers_kitchens"));

    renderSwipeCards(
      "productsFeaturedTrack",
      dailyPicksItems,
      "🍄 No products assigned to Daily Picks yet. Add or assign products from Admin Panel → Products Catalog."
    );
    renderSwipeCards(
      "productsFarmInputsTrack",
      growersKitchensItems,
      "🌱 No products assigned to Growers & Kitchens yet. Add or assign products from Admin Panel → Products Catalog."
    );

    const videoTrack = document.getElementById("productsVideoTrack");
    if (videoTrack) {
      enableDragScroll(videoTrack);
      const db = (typeof API !== "undefined") ? (API.getCachedData() || API.getLocalDB()) : null;
      const mediaVideos = db && db.galleryMedia && Array.isArray(db.galleryMedia.videos)
        ? db.galleryMedia.videos.filter(v => v && v.src)
        : [];

      if (!mediaVideos.length) {
        videoTrack.innerHTML = `
          <div class="products-video-empty">
            🎥 Harvest &amp; product videos added via Admin Panel will appear here automatically.
          </div>
        `;
      } else {
        videoTrack.innerHTML = mediaVideos.map(v => `
          <div class="products-video-card">
            <video src="${v.src}" ${v.poster ? `poster="${v.poster}"` : ""} controls playsinline preload="metadata"></video>
            <div class="products-video-meta">
              <h4>${v.title || "SKING AGROTECH Harvest Clip"}</h4>
              <p>${v.caption || "Fresh Oyster Mushroom Quality & Care"}</p>
            </div>
          </div>
        `).join("");
      }
    }
  }

  function bindToolbarEvents() {
    const searchInput = document.getElementById("productSearchInput");
    const clearBtn = document.getElementById("clearSearchBtn");
    const removeAllBtn = document.getElementById("removeAllFiltersBtn");
    const sortSelect = document.getElementById("productSortSelect");

    if (searchInput && !searchInput.dataset.bound) {
      searchInput.dataset.bound = "1";
      searchInput.addEventListener("input", applyFiltersAndRender);
    }

    if (clearBtn && !clearBtn.dataset.bound) {
      clearBtn.dataset.bound = "1";
      clearBtn.addEventListener("click", () => {
        if (searchInput) searchInput.value = "";
        applyFiltersAndRender();
        if (searchInput) searchInput.focus();
      });
    }

    if (removeAllBtn && !removeAllBtn.dataset.bound) {
      removeAllBtn.dataset.bound = "1";
      removeAllBtn.addEventListener("click", resetAllFilters);
    }

    if (sortSelect && !sortSelect.dataset.bound) {
      sortSelect.dataset.bound = "1";
      sortSelect.addEventListener("change", applyFiltersAndRender);
    }

    document.querySelectorAll(".products-arrow-btn[data-track]").forEach(btn => {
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

  window.renderProductsPage = renderProductsPage;

  window.addEventListener("skingDataReady", (e) => {
    const db = e.detail;
    if (db && document.getElementById("allProductsGrid")) {
      renderProductsPage(db.products || [], db);
    }
  });

  document.addEventListener("DOMContentLoaded", () => {
    bindToolbarEvents();
    const db = (typeof API !== "undefined") ? (API.getCachedData() || API.getLocalDB()) : null;
    if (db && document.getElementById("allProductsGrid")) {
      renderProductsPage(db.products || [], db);
    } else if (document.getElementById("allProductsGrid")) {
      renderProductsPage([], null);
    }
  });
})();

/**
 * SKING AGROTECH - Safe Header Search Sync & Result Scroll (js/search-sync.js)
 */
(function () {
  function getQuery() {
    const p = new URLSearchParams(window.location.search);
    return String(p.get("search") || p.get("q") || "").trim();
  }

  function findPageSearchInput() {
    const inputs = Array.from(document.querySelectorAll("input[type='search'], input[type='text']"));
    return inputs.find(el => !el.closest(".navbar") && !el.classList.contains("header-search-input")) || null;
  }

  function findResultsTarget(localInput) {
    const directGrid = document.querySelector(
      "#searchResultsGrid, #searchResultsSection, #productsGrid, #allProductsGrid, #sheetProductsGrid, .products-grid, .sk-pcard-grid"
    );
    if (directGrid && directGrid.offsetHeight > 0) {
      return directGrid;
    }

    const firstCard = document.querySelector(".sk-pcard, .product-card, .home-prod-card, .card");
    if (firstCard && !firstCard.closest(".navbar")) {
      return firstCard;
    }

    return localInput;
  }

  function scrollToResults(localInput) {
    const target = findResultsTarget(localInput);
    if (!target) return;

    const navbar = document.querySelector(".navbar");
    const navHeight = navbar ? navbar.offsetHeight : 76;

    const rectTop = target.getBoundingClientRect().top + window.scrollY;
    const scrollTarget = (target === localInput)
      ? rectTop - navHeight + 55
      : rectTop - navHeight - 24;

    window.scrollTo({
      top: Math.max(0, scrollTarget),
      behavior: "smooth"
    });
  }

  function syncSearchToOldPage(query, shouldScroll = true) {
    const q = String(query || "").trim();
    document.querySelectorAll(".header-search-input").forEach(el => {
      if (el.value !== q) el.value = q;
    });

    const localInput = findPageSearchInput();
    if (localInput) {
      localInput.value = q;
      localInput.dispatchEvent(new Event("input", { bubbles: true }));
      localInput.dispatchEvent(new Event("keyup", { bubbles: true }));
      localInput.dispatchEvent(new Event("change", { bubbles: true }));

      if (q && shouldScroll) {
        setTimeout(() => scrollToResults(localInput), 140);
      }
    }
  }

  function redirectOrFilter(rawQuery) {
    const q = String(rawQuery || "").trim();
    const isProductsPage = /products\.html/i.test(window.location.pathname) || Boolean(findPageSearchInput());

    if (isProductsPage) {
      try {
        const u = new URL(window.location.href);
        if (q) u.searchParams.set("search", q);
        else u.searchParams.delete("search");
        window.history.replaceState({}, "", u.toString());
      } catch (_) {}
      syncSearchToOldPage(q, true);
    } else {
      window.location.href = q ? `products.html?search=${encodeURIComponent(q)}` : "products.html";
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const initialQ = getQuery();
    if (initialQ) {
      setTimeout(() => syncSearchToOldPage(initialQ, true), 150);
      setTimeout(() => syncSearchToOldPage(initialQ, true), 520);
    }
  });

  window.addEventListener("skingDataReady", () => {
    const q = getQuery();
    if (q) setTimeout(() => syncSearchToOldPage(q, true), 120);
  });

  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".header-search-submit-btn");
    if (!btn) return;
    const box = btn.closest(".header-search-box");
    const inp = box ? box.querySelector(".header-search-input") : null;
    if (inp) {
      e.preventDefault();
      e.stopImmediatePropagation();
      redirectOrFilter(inp.value);
    }
  }, true);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.classList && e.target.classList.contains("header-search-input")) {
      e.preventDefault();
      e.stopImmediatePropagation();
      redirectOrFilter(e.target.value);
    }
  }, true);
})();