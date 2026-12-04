/**
 * SKING AGROTECH - Centralized Shared Frontend Logic (Zero Inline CSS)
 */
const SKING_BASE_CATEGORIES = [
  "Fresh Mushroom",
  "Dry Mushroom",
  "Mushroom Powder"
];

function getProductCategoriesList(products = [], settings = {}) {
  const cachedDB = (typeof API !== "undefined" && typeof API.getCachedData === "function")
    ? (API.getCachedData() || {})
    : {};
  const activeSettings = settings || cachedDB.settings || {};

  let adminCats = null;
  if (Array.isArray(activeSettings.productCategories)) {
    adminCats = activeSettings.productCategories;
  } else if (typeof activeSettings.productCategories === "string" && activeSettings.productCategories.trim()) {
    try {
      const parsed = JSON.parse(activeSettings.productCategories);
      if (Array.isArray(parsed)) adminCats = parsed;
    } catch (_) {
      adminCats = activeSettings.productCategories.split(",").map(s => s.trim()).filter(Boolean);
    }
  }

  const baseList = Array.isArray(adminCats) && adminCats.length > 0
    ? adminCats
    : [...SKING_BASE_CATEGORIES];

  const cleanSet = new Set();
  baseList.forEach(cat => {
    const c = String(cat || "").trim();
    if (c) cleanSet.add(c);
  });

  (Array.isArray(products) ? products : []).forEach(p => {
    const pCat = String((p && p.category) || "").trim();
    if (SKING_BASE_CATEGORIES.includes(pCat) || cleanSet.has(pCat)) {
      cleanSet.add(pCat);
    }
  });

  return Array.from(cleanSet);
}

document.addEventListener("DOMContentLoaded", async () => {
  renderSharedLayout();

  const currentPage = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
  const isAdminPage = currentPage === "admin.html";
  const publicAction = isAdminPage ? "getAllData" : "getPublicData";

  let currentDB = API.getCachedData() || API.getLocalDB();

  const handleSharedRender = (db) => {
    if (!db) return;
    currentDB = db;
    applyBusinessSettings(db.settings);

    if (window.mergeDefaultOffersWithSheet) {
      window.mergeDefaultOffersWithSheet(db.defaultOffers || []);
    }

    if (window.setEnquiryModalContext) {
      const defaults = Array.isArray(window.SKING_DEFAULT_PRODUCTS) ? window.SKING_DEFAULT_PRODUCTS : [];
      const mergedForModal = [...defaults];
      (db.products || []).forEach(p => {
        if (!mergedForModal.some(d => String(d.name).toLowerCase() === String(p.name).toLowerCase())) {
          mergedForModal.push(p);
        }
      });
      window.setEnquiryModalContext(mergedForModal, db.settings || {});
    }

    window.dispatchEvent(new CustomEvent("skingDataReady", { detail: db }));
  };

  handleSharedRender(currentDB);

  API.request(publicAction, {}, (freshDB) => {
    handleSharedRender(freshDB);
  });
});

function getCustomerDeliveryLocation() {
  const savedProfile = JSON.parse(localStorage.getItem("sking_customer_profile") || "null");
  if (savedProfile) {
    const parts = [
      String(savedProfile.address || "").trim(),
      String(savedProfile.city || "").trim()
    ].filter(Boolean);
    if (parts.length) return parts.join(", ");
  }

  const session = JSON.parse(localStorage.getItem("sking_user_session") || "null");
  const cachedDB = API.getCachedData() || {};
  if (session && session.mobile) {
    const mobileStr = String(session.mobile).trim();
    const cust = (cachedDB.customers || []).find(c => String(c.mobile).trim() === mobileStr);
    if (cust) {
      const custParts = [String(cust.address || "").trim(), String(cust.city || "").trim()].filter(Boolean);
      if (custParts.length) return custParts.join(", ");
    }
    const lastEntry = [...(cachedDB.orders || []), ...(cachedDB.enquiries || [])].find(
      item => String(item.mobile).trim() === mobileStr
    );
    if (lastEntry) {
      const entryParts = [String(lastEntry.address || "").trim(), String(lastEntry.city || "").trim()].filter(Boolean);
      if (entryParts.length) return entryParts.join(", ");
    }
  }

  return "";
}

function buildWhatsAppOrderUrl(waNumber, bizName, productLine) {
  const locationText = getCustomerDeliveryLocation();
  const messageLines = [
    `Hello ${bizName}, I want to order ${productLine}.`,
    locationText ? `Delivery Location: ${locationText}` : `Delivery Location: `
  ];
  return `https://wa.me/${waNumber}?text=${encodeURIComponent(messageLines.join("\n"))}`;
}

function renderPageBanner(currentPage = "") {
  const bannerSlot = document.getElementById("pageBannerSlot");
  if (!bannerSlot) return;

  const pageKey = String(currentPage || window.location.pathname.split("/").pop() || "index.html").toLowerCase();

  const BANNER_CONFIG = {
    "about.html": {
      pill: "🌿 SKING AGROTECH • SUSTAINABLE CULTIVATION",
      titleBefore: "About ",
      highlight: "SKING AGROTECH",
      titleAfter: "",
      subtitle: "Where Nature Meets Healthy Living • Fresh & Nutritious Oyster Mushrooms"
    },
    "bulk-order.html": {
      pill: "🌿 SKING AGROTECH • WHOLESALE & BULK SUPPLY",
      titleBefore: "Bulk & ",
      highlight: "Wholesale Mushroom",
      titleAfter: " Supply",
      subtitle: "Dedicated Daily & Weekly Supply for Hotels, Restaurants, Retailers & Distributors"
    },
    "products.html": {
      pill: "🌿 SKING AGROTECH • FARM CATALOG",
      titleBefore: "Our ",
      highlight: "Mushroom Products",
      titleAfter: "",
      subtitle: "Fresh Oyster Mushrooms, Solar-Dried Harvests & Cultivation Essentials"
    },
    "gallery.html": {
      pill: "🌿 SKING AGROTECH • FARM SHOWCASE",
      titleBefore: "Farm & Harvest ",
      highlight: "Gallery",
      titleAfter: "",
      subtitle: "Inside Our Clean Cultivation Rooms, Harvesting & Natural Drying Process"
    },
    "farming-guide.html": {
      pill: "🌿 SKING AGROTECH • SCIENTIFIC CULTIVATION",
      titleBefore: "Oyster Mushroom ",
      highlight: "Farming Guide",
      titleAfter: "",
      subtitle: "How We Cultivate Clean, High-Yield Oyster Mushrooms"
    },
    "contact.html": {
      pill: "🌿 SKING AGROTECH • DIRECT SUPPORT",
      titleBefore: "Get in ",
      highlight: "Touch",
      titleAfter: "",
      subtitle: "Connect With Us for Orders, Farm Visits, Pricing & Business Enquiries"
    },
    "login.html": {
      pill: "🌿 SKING AGROTECH • MEMBER PORTAL",
      titleBefore: "Account & ",
      highlight: "Order Access",
      titleAfter: "",
      subtitle: "Track Your Orders, Manage Delivery Details & Access Farm Services"
    }
  };

  const cfg = BANNER_CONFIG[pageKey];
  if (!cfg) {
    bannerSlot.innerHTML = "";
    return;
  }

  bannerSlot.innerHTML = `
    <div class="page-banner about-sunrise-banner">
      <div class="container about-banner-inner">
        <span class="about-banner-pill">${cfg.pill}</span>
        <h1>${cfg.titleBefore}<span class="about-banner-highlight">${cfg.highlight}</span>${cfg.titleAfter}</h1>
        <p>${cfg.subtitle}</p>
      </div>
    </div>
  `;
}

function renderSharedLayout() {
  const currentPage = window.location.pathname.split("/").pop() || "index.html";
  renderPageBanner(currentPage);

  const sessionUser = JSON.parse(localStorage.getItem("sking_user_session") || "null");
  const FARM_SOCIAL_LINKS = {
    instagram: "https://instagram.com/skingagrotech",
    facebook: "https://facebook.com/skingagrotech",
    youtube: "https://youtube.com/@skingagrotech"
  };

  const accountBtnLabel = sessionUser
    ? (sessionUser.role === "admin" ? "Admin Panel" : "My Account")
    : "Login";
  const accountBtnHref = sessionUser && sessionUser.role === "admin" ? "admin.html" : "login.html";

  const urlQuery = new URLSearchParams(window.location.search).get("q") || "";

  const navHTML = `
    <nav class="navbar">
      <div class="container nav-container">
        <a href="index.html" class="brand">
          <img
            src="./images/logo.jpg"
            alt="SKING AGROTECH"
            class="brand-logo-img"
            id="brandLogoImg"
          >
          <div class="brand-badge" id="brandFallbackBadge">SA</div>
          <span class="dyn-biz-name">SKING AGROTECH</span>
        </a>

        <div class="product-search-box header-search-box" role="search">
          <input
            type="text"
            id="homeSearchInput"
            class="product-search-input header-search-input"
            placeholder="Search mushrooms, powder, bags..."
            aria-label="Search products in header"
            value="${String(urlQuery).replace(/"/g, "&quot;")}"
          >
          <button
            type="button"
            id="homeClearSearchBtn"
            class="product-search-clear header-search-clear ${urlQuery ? "is-visible" : ""}"
            title="Clear search"
          >✕</button>
          <button
            type="button"
            id="homeSearchSubmitBtn"
            class="header-search-submit-btn"
            title="Search products"
            aria-label="Search"
          >🔍</button>
        </div>

        <button class="mobile-menu-btn" id="mobileMenuBtn">☰</button>
        <ul class="nav-links" id="navLinks">
          <li><a href="index.html" class="${currentPage === 'index.html' ? 'active' : ''}">Home</a></li>
          <li><a href="about.html" class="${currentPage === 'about.html' ? 'active' : ''}">About Us</a></li>
          <li><a href="products.html" class="${currentPage === 'products.html' ? 'active' : ''}">Products</a></li>
          <li><a href="gallery.html" class="${currentPage === 'gallery.html' ? 'active' : ''}">Gallery</a></li>
          <li><a href="bulk-order.html" class="${currentPage === 'bulk-order.html' ? 'active' : ''}">Bulk Orders</a></li>
          <li><a href="contact.html" class="${currentPage === 'contact.html' ? 'active' : ''}">Contact</a></li>
          <li>
            <a href="${accountBtnHref}" id="navAccountBtn" class="btn btn-primary btn-sm nav-account-cta">
              ${accountBtnLabel}
            </a>
          </li>
        </ul>
      </div>
    </nav>
  `;

  const footerHTML = `
    <footer class="footer sking-sunrise-footer">
      <div class="container">
        <div class="footer-grid">
          <div class="footer-brand-col">
            <h4 class="dyn-biz-name">SKING AGROTECH</h4>
            <p class="footer-about-copy">
              Premium farm-fresh Oyster Mushrooms, solar-dried mushrooms, and organic cultivation inputs grown with strict hygiene standards.
            </p>
            <span class="footer-sunrise-pill">🌿 SKING AGROTECH • NATURAL FARMING</span>
          </div>

          <div class="footer-col">
            <h4>Quick Links</h4>
            <ul class="footer-nav-list">
              <li><a href="index.html">Home</a></li>
              <li><a href="about.html">About Our Farm</a></li>
              <li><a href="products.html">Our Products</a></li>
              <li><a href="farming-guide.html">Farming Guide</a></li>
            </ul>
          </div>

          <div class="footer-col">
            <h4>Orders &amp; Support</h4>
            <ul class="footer-nav-list">
              <li><a href="bulk-order.html">Wholesale / Bulk Orders</a></li>
              <li><a href="gallery.html">Farm Gallery</a></li>
              <li><a href="contact.html">Customer Enquiry</a></li>
              <li><a href="login.html">${sessionUser ? "My Account" : "Customer / Admin Login"}</a></li>
            </ul>
          </div>

          <div class="footer-col">
            <h4>Contact Farm</h4>
            <ul class="footer-contact-list">
              <li>📞 <span class="dyn-phone">+91 98904 86189</span></li>
              <li>✉️ <span class="dyn-email">contact@skingagrotech.in</span></li>
              <li>📍 <span class="dyn-address">Phondshiras, Maharashtra</span></li>
              <li>🕒 <span class="dyn-hours">Mon - Sun: 7 AM - 8 PM</span></li>
            </ul>

            <div class="footer-social-row">
              <a href="${FARM_SOCIAL_LINKS.instagram}" target="_blank" rel="noopener noreferrer" aria-label="Instagram" title="Instagram" class="footer-social-btn footer-social-ig">
                <svg width="16" height="17" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect>
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path>
                  <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line>
                </svg>
              </a>
              <a href="${FARM_SOCIAL_LINKS.facebook}" target="_blank" rel="noopener noreferrer" aria-label="Facebook" title="Facebook" class="footer-social-btn footer-social-fb">
                <svg width="16" height="17" viewBox="0 0 24 24" fill="#ffffff">
                  <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path>
                </svg>
              </a>
              <a href="${FARM_SOCIAL_LINKS.youtube}" target="_blank" rel="noopener noreferrer" aria-label="YouTube" title="YouTube" class="footer-social-btn footer-social-yt">
                <svg width="16" height="15" viewBox="0 0 24 24" fill="#ffffff">
                  <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
                </svg>
              </a>
            </div>
          </div>
        </div>

        <div class="footer-bottom">
          <span>© 2026 <strong class="dyn-biz-name">SKING AGROTECH</strong>. All Rights Reserved.</span>
          <a href="about.html" class="footer-bottom-tag">Pure Harvest • Maharashtra</a>
        </div>
      </div>
    </footer>
  `;

  const headerSlot = document.getElementById("headerSlot");
  const footerSlot = document.getElementById("footerSlot");
  if (headerSlot) headerSlot.innerHTML = navHTML;
  if (footerSlot) footerSlot.innerHTML = footerHTML;

  const brandLogoImg = document.getElementById("brandLogoImg");
  const brandBadge = document.getElementById("brandFallbackBadge");
  if (brandLogoImg && brandBadge) {
    brandLogoImg.addEventListener("error", () => {
      brandLogoImg.classList.add("is-hidden");
      brandBadge.classList.add("is-visible");
    });
  }

  const menuBtn = document.getElementById("mobileMenuBtn");
  const navLinks = document.getElementById("navLinks");
  if (menuBtn && navLinks && !menuBtn.dataset.bound) {
    menuBtn.dataset.bound = "1";
    menuBtn.addEventListener("click", () => navLinks.classList.toggle("open"));
  }

  const headerSearchInput = document.getElementById("homeSearchInput");
  const headerClearBtn = document.getElementById("homeClearSearchBtn");
  const headerSearchSubmitBtn = document.getElementById("homeSearchSubmitBtn");
  const isProductsPage = Boolean(document.getElementById("allProductsGrid"));

  const triggerHeaderSearch = () => {
    if (!headerSearchInput) return;
    const rawVal = headerSearchInput.value.trim();
    if (isProductsPage && typeof renderTopSearchResultsFold === "function") {
      const cached = (typeof API !== "undefined" && API.getCachedData()) || (typeof API !== "undefined" && API.getLocalDB()) || {};
      const activeProds = (cached.products || []).filter(p => String(p.status || "Active").trim().toLowerCase() !== "inactive");
      renderTopSearchResultsFold(activeProds, cached.settings || (typeof CONFIG !== "undefined" ? CONFIG.DEFAULT_SETTINGS : {}), rawVal);
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, "", rawVal ? `products.html?q=${encodeURIComponent(rawVal)}` : "products.html");
      }
    } else {
      const q = encodeURIComponent(rawVal);
      window.location.href = q ? `products.html?q=${q}` : "products.html";
    }
  };

  if (headerSearchInput && !headerSearchInput.dataset.headerSearchBound) {
    headerSearchInput.dataset.headerSearchBound = "1";

    headerSearchInput.addEventListener("input", () => {
      if (headerClearBtn) {
        headerClearBtn.classList.toggle("is-visible", Boolean(headerSearchInput.value.trim()));
      }
    });

    headerSearchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        triggerHeaderSearch();
      }
    });
  }

  if (headerSearchSubmitBtn && !headerSearchSubmitBtn.dataset.bound) {
    headerSearchSubmitBtn.dataset.bound = "1";
    headerSearchSubmitBtn.addEventListener("click", (e) => {
      e.preventDefault();
      triggerHeaderSearch();
    });
  }

  if (headerClearBtn && !headerClearBtn.dataset.headerClearBound) {
    headerClearBtn.dataset.headerClearBound = "1";
    headerClearBtn.addEventListener("click", () => {
      if (headerSearchInput) {
        headerSearchInput.value = "";
        headerSearchInput.focus();
      }
      headerClearBtn.classList.remove("is-visible");
      if (isProductsPage) {
        const fold = document.getElementById("topSearchResultsFold");
        if (fold) fold.remove();
        if (window.history && window.history.replaceState) {
          window.history.replaceState({}, "", "products.html");
        }
      }
    });
  }
}

function applyBusinessSettings(settings) {
  if (!settings) return;
  document.querySelectorAll(".dyn-biz-name").forEach(el => { if (settings.businessName) el.textContent = settings.businessName; });
  document.querySelectorAll(".dyn-phone").forEach(el => { if (settings.phone) el.textContent = settings.phone; });
  document.querySelectorAll(".dyn-email").forEach(el => { if (settings.email) el.textContent = settings.email; });
  document.querySelectorAll(".dyn-address").forEach(el => { if (settings.address) el.textContent = settings.address; });
  document.querySelectorAll(".dyn-hours").forEach(el => { if (settings.hours) el.textContent = settings.hours; });

  const phoneLink = document.getElementById("contactPhoneLink");
  if (phoneLink && settings.phone) {
    phoneLink.href = `tel:${String(settings.phone).replace(/[^+\d]/g, "")}`;
  }

  const emailLink = document.getElementById("contactEmailLink");
  if (emailLink && settings.email) {
    emailLink.href = `mailto:${String(settings.email).trim()}`;
  }

  const mapLink = document.getElementById("contactMapLink");
  if (mapLink && settings.mapsUrl) {
    mapLink.href = settings.mapsUrl;
  }

  const waLink = document.getElementById("contactWaLink");
  if (waLink && settings.whatsapp) {
    waLink.href = `https://wa.me/${String(settings.whatsapp).replace(/\D/g, "")}`;
  }
}

function renderProductCards(products, containerId, settings) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (window.setEnquiryModalContext) {
    window.setEnquiryModalContext(products, settings);
  }

  const list = Array.isArray(products) ? products : [];
  const snapshot = JSON.stringify(list.map(p => ({
    id: p.id,
    name: p.name,
    price: p.price,
    unit: p.unit,
    stock: p.stock,
    availability: p.availability,
    image: p.image
  })));

  if (container.dataset.lastCardsSnapshot === snapshot && container.children.length > 0) {
    return;
  }
  container.dataset.lastCardsSnapshot = snapshot;

  const fallbackSettings = (typeof CONFIG !== "undefined" && CONFIG.DEFAULT_SETTINGS) ? CONFIG.DEFAULT_SETTINGS : {};
  const activeSettings = settings || fallbackSettings;
  const currency = (typeof CONFIG !== "undefined" && CONFIG.CURRENCY) ? CONFIG.CURRENCY : "₹";
  const rawPhone = activeSettings.phone || fallbackSettings.phone || "";
  const telHref = `tel:${String(rawPhone).replace(/[^+\d]/g, "")}`;
  const waNumber = activeSettings.whatsapp || fallbackSettings.whatsapp || "";
  const bizName = activeSettings.businessName || "SKING AGROTECH";
  const fallbackImg = "./images/fresh-oyster.jpg";

  container.innerHTML = list.map(p => {
    const inStock = Number(p.stock) > 0;
    const stockStatusText = p.availability || (inStock ? "In Stock" : "Out of Stock");
    const detailUrl = `product-details.html?id=${encodeURIComponent(p.id)}`;
    const safeNameAttr = String(p.name || "").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    const imgSrc = String(p.image || p.imageUrl || "").trim() || fallbackImg;
    const waHref = buildWhatsAppOrderUrl(waNumber, bizName, `${p.name} (${currency}${p.price}/${p.unit})`);

    return `
      <div class="card">
        <div class="product-img-wrap">
          <a href="${detailUrl}" class="product-card-img-link">
            <img
              src="${imgSrc}"
              alt="${safeNameAttr}"
              loading="eager"
              fetchpriority="high"
              decoding="async"
              onerror="this.onerror=null; this.src='${fallbackImg}';"
            >
          </a>
          <span class="stock-badge ${inStock ? 'badge-in' : 'badge-out'}">
            ${stockStatusText}
          </span>
        </div>
        <div class="card-body">
          <small class="product-card-category">${p.category || ""}</small>
          <h3 class="product-card-title">
            <a href="${detailUrl}" class="product-card-title-link">${p.name || ""}</a>
          </h3>
          <p class="product-card-desc">${String(p.description || "").substring(0, 90)}${String(p.description || "").length > 90 ? "..." : ""}</p>
          <div class="product-price">${currency}${p.price} <span>/ ${p.unit}</span></div>
          <div class="product-actions">
            <a href="${telHref}" class="btn btn-outline btn-sm">📞 Call</a>
            <button type="button" class="btn btn-primary btn-sm" onclick="openEnquiryModal('${safeNameAttr}')">Enquire Now</button>
            <a href="${waHref}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm product-card-wa-btn">
              WhatsApp Order
            </a>
          </div>
        </div>
      </div>
    `;
  }).join("");
}

function setupProductSearchAndFilter(cfg) {
  const grid = document.getElementById(cfg.gridId);
  if (!grid) return;

  const searchInput = cfg.searchInputId ? document.getElementById(cfg.searchInputId) : null;
  const clearBtn = cfg.clearBtnId ? document.getElementById(cfg.clearBtnId) : null;
  const catSelect = cfg.categorySelectId ? document.getElementById(cfg.categorySelectId) : null;
  const countBadge = cfg.countBadgeId ? document.getElementById(cfg.countBadgeId) : null;

  const populateCategories = () => {
    if (!catSelect) return;
    const prevCat = catSelect.value || "ALL";
    const latestDB = (typeof API !== "undefined" && typeof API.getCachedData === "function")
      ? (API.getCachedData() || {})
      : {};
    const categories = getProductCategoriesList(
      cfg.products || latestDB.products || [],
      cfg.settings || latestDB.settings || {}
    );
    catSelect.innerHTML = `<option value="ALL">All Categories</option>` +
      categories.map(cat => `<option value="${cat.replace(/"/g, "&quot;")}">${cat}</option>`).join("");
    if ([...catSelect.options].some(opt => opt.value === prevCat)) {
      catSelect.value = prevCat;
    } else {
      catSelect.value = "ALL";
    }
  };

  populateCategories();

  const runFilter = () => {
    const query = searchInput ? searchInput.value.trim().toLowerCase() : "";
    const selectedCat = catSelect ? catSelect.value : "ALL";
    const isSearchingOrFiltering = Boolean(query) || selectedCat !== "ALL";

    if (clearBtn) {
      clearBtn.classList.toggle("is-visible", Boolean(query));
    }

    if (!isSearchingOrFiltering) {
      if (countBadge) countBadge.textContent = "";
      const list = cfg.defaultLimit ? (cfg.products || []).slice(0, cfg.defaultLimit) : (cfg.products || []);
      renderProductCards(list, cfg.gridId, cfg.settings);
      return;
    }

    const matches = (cfg.products || []).filter(p => {
      const catOk = selectedCat === "ALL" || String(p.category || "").trim() === selectedCat;
      if (!catOk) return false;
      if (!query) return true;
      const text = [p.name, p.category, p.description, p.unit].join(" ").toLowerCase();
      return text.includes(query);
    });

    if (countBadge) {
      countBadge.textContent = `Showing ${matches.length} ${matches.length === 1 ? "result" : "results"}`;
    }

    if (matches.length === 0) {
      grid.innerHTML = `
        <div class="search-empty-state">
          <div class="search-empty-icon">🔍</div>
          <h3 class="search-empty-title">No products found</h3>
          <p class="search-empty-desc">Try another keyword or reset category.</p>
        </div>
      `;
      return;
    }

    renderProductCards(matches, cfg.gridId, cfg.settings);
  };

  if (searchInput && !searchInput.dataset.bound) {
    searchInput.dataset.bound = "1";
    searchInput.addEventListener("input", runFilter);
  }

  if (clearBtn && !clearBtn.dataset.bound) {
    clearBtn.dataset.bound = "1";
    clearBtn.addEventListener("click", () => {
      if (searchInput) {
        searchInput.value = "";
        searchInput.focus();
      }
      runFilter();
    });
  }

  if (catSelect && !catSelect.dataset.bound) {
    catSelect.dataset.bound = "1";
    catSelect.addEventListener("change", runFilter);
  }

  if (!grid.dataset.catSyncBound) {
    grid.dataset.catSyncBound = "1";
    window.addEventListener("skingCategoriesUpdated", () => {
      populateCategories();
      runFilter();
    });
  }

  runFilter();
}

window.showOrderSuccessPopup = function (customerName, orderId) {
  const existingModal = document.getElementById("skingOrderSuccessModal");
  if (existingModal) existingModal.remove();

  const safeName = String(customerName || "Customer").trim();

  const overlay = document.createElement("div");
  overlay.id = "skingOrderSuccessModal";
  overlay.className = "sking-modal-overlay";

  overlay.innerHTML = `
    <div class="sking-success-card" role="dialog" aria-modal="true">
      <div class="sking-success-icon">✓</div>
      <h3 class="sking-success-title">Thank you ${safeName}!</h3>
      <p class="sking-success-msg">Your order has been received successfully.</p>
      <a href="login.html?tab=orders#orders" class="sking-view-order-btn">View Order →</a>
      <button type="button" class="sking-close-btn" id="skingCloseOrderPopup">Close</button>
    </div>
  `;

  document.body.appendChild(overlay);
  overlay.addEventListener("click", (ev) => {
    if (ev.target === overlay || ev.target.id === "skingCloseOrderPopup") overlay.remove();
  });
};

function applyFormProfileLocks(form) {
  if (!form) return;
  const savedProfile = JSON.parse(localStorage.getItem("sking_customer_profile") || "null");
  const session = JSON.parse(localStorage.getItem("sking_user_session") || "null");

  const nameInput = form.querySelector("input[name='name']");
  const mobileField = form.querySelector("input[name='mobile']");
  const addressInput = form.querySelector("input[name='address']");
  const cityInput = form.querySelector("input[name='city']");

  if (addressInput) {
    addressInput.removeAttribute("required");
    const addrWrap = addressInput.closest(".form-group") || addressInput.parentElement;
    if (addrWrap) addrWrap.classList.add("form-group-hidden");
  }

  const lockedName = savedProfile && savedProfile.name ? String(savedProfile.name).trim() : "";
  const lockedMobile = savedProfile && savedProfile.mobile
    ? String(savedProfile.mobile).replace(/\D/g, "").slice(0, 10)
    : (session && session.mobile ? String(session.mobile).replace(/\D/g, "").slice(0, 10) : "");

  if (nameInput) {
    if (lockedName) {
      nameInput.value = lockedName;
      nameInput.readOnly = true;
      nameInput.classList.remove("form-control-unlocked");
      nameInput.classList.add("form-control-locked");
      nameInput.title = "Change name from My Account → Edit Profile";
    } else {
      nameInput.readOnly = false;
      nameInput.classList.remove("form-control-locked");
      nameInput.classList.add("form-control-unlocked");
    }
  }

  if (mobileField) {
    if (lockedMobile) {
      mobileField.value = lockedMobile;
      mobileField.readOnly = true;
      mobileField.classList.remove("form-control-unlocked");
      mobileField.classList.add("form-control-locked");
      mobileField.title = "Change mobile number from My Account → Edit Profile";
    } else {
      mobileField.readOnly = false;
      mobileField.classList.remove("form-control-locked");
      mobileField.classList.add("form-control-unlocked");
    }
  }

  if (cityInput && savedProfile && savedProfile.city && !cityInput.value) {
    cityInput.value = savedProfile.city;
  }
}

function initEnquiryForm(products, formId, isBulk = false) {
  const form = document.getElementById(formId);
  if (!form) return;

  const currency = (typeof CONFIG !== "undefined" && CONFIG.CURRENCY) ? CONFIG.CURRENCY : "₹";
  const select = form.querySelector("select[name='product']");
  if (select) {
    const currentVal = select.value;
    select.innerHTML = products.filter(p => p.status === "Active")
      .map(p => `<option value="${p.name}">${p.name} (${currency}${p.price}/${p.unit})</option>`).join("");
    const urlProd = new URLSearchParams(window.location.search).get("product");
    if (urlProd) select.value = urlProd;
    else if (currentVal) select.value = currentVal;
  }

  const mobileField = form.querySelector("input[name='mobile']");
  enforceIndianMobileInput(mobileField);
  applyFormProfileLocks(form);

  if (form.dataset.bound) return;
  form.dataset.bound = "1";

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button[type='submit']");
    const alertBox = form.querySelector(".form-alert");
    const fd = new FormData(form);
    const data = Object.fromEntries(fd.entries());
    const cleanMobile = String(data.mobile || "").replace(/\D/g, "").slice(0, 10);

    if (alertBox) {
      alertBox.className = "form-alert alert";
      alertBox.textContent = "";
    }

    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      if (alertBox) {
        alertBox.className = "alert alert-error";
        alertBox.textContent = "Please enter a valid 10-digit mobile number starting with 6-9.";
      }
      if (mobileField && !mobileField.readOnly) mobileField.focus();
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.dataset.origText = btn.textContent;
      btn.textContent = "Submitting...";
    }

    const existingProfile = JSON.parse(localStorage.getItem("sking_customer_profile") || "null");
    const savedAddress = (existingProfile && existingProfile.mobile === cleanMobile ? existingProfile.address : "") || "";

    const payload = {
      name: String(data.name || "").trim(),
      mobile: cleanMobile,
      address: savedAddress,
      city: String(data.city || "").trim(),
      product: data.product,
      quantity: Number(data.quantity) || 1,
      unit: data.unit || "Kg",
      type: isBulk ? "Bulk" : (data.type || "Regular"),
      notes: String(data.notes || "").trim()
    };

    const res = await API.request("submitEnquiry", payload);

    if (btn) {
      btn.disabled = false;
      btn.textContent = btn.dataset.origText || "Submit Enquiry";
    }

    if (res && res.success) {
      const profileData = {
        mobile: cleanMobile,
        name: payload.name,
        company: (existingProfile && existingProfile.mobile === cleanMobile ? existingProfile.company : "") || "",
        email: (existingProfile && existingProfile.mobile === cleanMobile ? existingProfile.email : "") || "",
        city: payload.city,
        address: savedAddress
      };

      localStorage.setItem("sking_user_session", JSON.stringify({ role: "customer", mobile: cleanMobile }));
      localStorage.setItem("sking_customer_profile", JSON.stringify(profileData));
      renderSharedLayout();

      const orderCode = String((res.data && res.data.id) || ("ENQ" + Date.now().toString().slice(-4))).trim();
      const todayStr = (res.data && res.data.date) || new Date().toISOString().split("T")[0];
      const cachedDB = API.getCachedData() || {};
      if (!Array.isArray(cachedDB.enquiries)) cachedDB.enquiries = [];

      const newEntry = {
        id: orderCode,
        date: todayStr,
        name: payload.name,
        mobile: cleanMobile,
        address: savedAddress,
        city: payload.city,
        product: payload.product,
        quantity: payload.quantity,
        unit: payload.unit,
        type: payload.type,
        notes: payload.notes,
        status: "New"
      };
      const dupIdx = cachedDB.enquiries.findIndex(item => String(item.id).trim() === orderCode);
      if (dupIdx > -1) cachedDB.enquiries[dupIdx] = newEntry;
      else cachedDB.enquiries.unshift(newEntry);
      API.setCachedData(cachedDB);

      form.reset();
      applyFormProfileLocks(form);
      window.showOrderSuccessPopup(payload.name, orderCode);
    } else if (alertBox) {
      alertBox.className = "alert alert-error";
      alertBox.textContent = (res && res.message) || "Error submitting enquiry.";
    }
  });
}

function enforceIndianMobileInput(inputEl) {
  if (!inputEl) return;
  inputEl.setAttribute("type", "tel");
  inputEl.setAttribute("inputmode", "numeric");
  inputEl.setAttribute("maxlength", "10");
  inputEl.setAttribute("pattern", "[6-9][0-9]{9}");

  if (inputEl.dataset.mobileEnforced) return;
  inputEl.dataset.mobileEnforced = "1";

  const sanitize = () => {
    const cleaned = String(inputEl.value || "").replace(/\D/g, "").slice(0, 10);
    if (inputEl.value !== cleaned) {
      inputEl.value = cleaned;
    }
  };

  inputEl.addEventListener("input", sanitize);
  inputEl.addEventListener("paste", () => setTimeout(sanitize, 0));
}