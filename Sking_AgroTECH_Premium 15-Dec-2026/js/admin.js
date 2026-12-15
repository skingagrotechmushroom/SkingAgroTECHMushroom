/**
 * SKING AGROTECH - Full Admin CRUD & Google Sheet Sync Controller (js/admin.js)
 * Preserves existing admin login session check & API.request integration.
 * Includes unique ID collision guards, duplicate order prevention,
 * Gross Revenue breakdown (Fresh, Dry, Powder, Offer + Overall Sales).
 */
document.addEventListener("DOMContentLoaded", () => {
  // 1. Existing Admin Session Guard (Unchanged)
  const session = JSON.parse(localStorage.getItem("sking_user_session") || "null");
  if (!session || session.role !== "admin") {
    window.location.href = "login.html";
    return;
  }

  const FALLBACK_IMG = "./images/fresh-oyster.jpg";
  const SPECIAL_OFFERS_STORAGE_KEY = "sking_special_offers_v1";
  const ALLOWED_PRODUCT_CATEGORIES = [
    "Fresh Mushroom",
    "Dry Mushroom",
    "Mushroom Powder"
  ];
  const SALES_BREAKDOWN_CATEGORIES = [
    "Fresh Mushroom",
    "Dry Mushroom",
    "Mushroom Powder",
    "Offer"
  ];
  const ENQUIRY_STATUS_LIST = [
    "New",
    "Contacted",
    "Confirmed",
    "Done",
    "Cancelled"
  ];
  const ORDER_STATUS_LIST = [
    "Confirmed",
    "Dispatched",
    "Delivered",
    "Cancelled"
  ];

  const TAB_TITLES = {
    tabDashboard: "Dashboard Overview",
    tabUserActivity: "User Activity & Analytics",
    tabProducts: "Products Catalog Manager",
    tabSpecialOffers: "Special Offers Manager",
    tabGallery: "Gallery Photos & Videos Manager",
    tabEnquiries: "Customer & Bulk Enquiries",
    tabOrders: "Confirmed Orders Ledger",
    tabCustomers: "Customers Directory",
    tabBatches: "Cultivation Batches",
    tabExpenses: "Farm Expenses Ledger",
    tabSettings: "Business & Website Settings"
  };

  function generateUniqueRecordId(prefix, list) {
    const cleanPrefix = String(prefix || "REC").toUpperCase();
    const arr = Array.isArray(list) ? list : [];
    let maxNum = 0;
    const existingIds = new Set();

    arr.forEach(item => {
      if (!item || typeof item !== "object") return;
      const rawId = String(item.id || item.enquiryId || item.orderId || "").trim();
      if (rawId) existingIds.add(rawId.toUpperCase());
      const m = rawId.match(/(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!Number.isNaN(n) && n > maxNum) maxNum = n;
      }
    });

    let candidateNum = Math.max(maxNum + 1, arr.length + 1);
    let candidate = `${cleanPrefix}${String(candidateNum).padStart(3, "0")}`;
    while (existingIds.has(candidate.toUpperCase())) {
      candidateNum += 1;
      candidate = `${cleanPrefix}${String(candidateNum).padStart(3, "0")}`;
    }
    return candidate;
  }

  function normalizeCategoryList(rawList) {
    const srcArr = Array.isArray(rawList) ? rawList : [];
    const seen = new Set();
    const out = [];
    srcArr.forEach(item => {
      const clean = String(item || "").trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    });
    return out;
  }

  function getActiveCategories(db) {
    const settings = (db && db.settings) || {};
    let parsed = null;

    if (Array.isArray(settings.productCategories)) {
      parsed = settings.productCategories;
    } else if (typeof settings.productCategories === "string" && settings.productCategories.trim()) {
      try {
        const j = JSON.parse(settings.productCategories);
        if (Array.isArray(j)) parsed = j;
      } catch (_) {
        parsed = settings.productCategories.split(",").map(s => s.trim()).filter(Boolean);
      }
    }

    if (Array.isArray(parsed)) {
      return normalizeCategoryList(parsed);
    }
    return [...ALLOWED_PRODUCT_CATEGORIES];
  }

  function normalizeEnquiryStatus(rawStatus) {
    const clean = String(rawStatus || "New").trim();
    if (clean.toLowerCase() === "completed") return "Done";
    const match = ENQUIRY_STATUS_LIST.find(st => st.toLowerCase() === clean.toLowerCase());
    return match || "New";
  }

  function normalizeOrderStatus(rawStatus) {
    const clean = String(rawStatus || "Confirmed").trim();
    const match = ORDER_STATUS_LIST.find(st => st.toLowerCase() === clean.toLowerCase());
    return match || "Confirmed";
  }

  function getLinkedEnquiryId(ord) {
    if (!ord || typeof ord !== "object") return "";
    const raw =
      ord.sourceEnquiryId ||
      ord.source_enquiry_id ||
      ord.enquiryId ||
      ord.enquiry_id ||
      "";
    const clean = String(raw).trim();
    if (!clean || clean === "-" || clean.toLowerCase() === "manual") return "";
    return clean;
  }

  function dedupeEnquiriesById(rawList) {
    const list = Array.isArray(rawList) ? rawList : [];
    const map = new Map();
    const order = [];

    list.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
      const rawId = String(item.id || item.enquiryId || `ENQ_${idx}`).trim();
      const fingerprint = `${rawId}|${String(item.mobile || "").trim()}|${String(item.product || "").trim()}|${String(item.date || "").slice(0, 10)}`;
      const mapKey = map.has(rawId) && (
        String(map.get(rawId).mobile || "").trim() !== String(item.mobile || "").trim() ||
        String(map.get(rawId).name || "").trim() !== String(item.name || "").trim()
      ) ? fingerprint : rawId;

      const normalized = {
        ...item,
        id: rawId,
        status: normalizeEnquiryStatus(item.status)
      };

      if (!map.has(mapKey)) {
        map.set(mapKey, normalized);
        order.push(mapKey);
      } else {
        const prev = map.get(mapKey);
        map.set(mapKey, {
          ...prev,
          ...normalized,
          status: normalized.status || prev.status
        });
      }
    });

    return order.map(k => map.get(k));
  }

  function dedupeOrdersById(rawList) {
    const list = Array.isArray(rawList) ? rawList : [];
    const map = new Map();
    const order = [];

    list.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
      const cleanId = String(item.id || item.orderId || `ORD_${idx}`).trim();
      const linkedEnqId = getLinkedEnquiryId(item);
      const normalized = {
        ...item,
        id: cleanId,
        sourceEnquiryId: linkedEnqId,
        quantity: Number(item.quantity) > 0 ? Number(item.quantity) : 1,
        unit: String(item.unit || "Kg").trim(),
        total: Math.max(0, Number(item.total) || 0),
        status: normalizeOrderStatus(item.status)
      };

      if (!map.has(cleanId)) {
        map.set(cleanId, normalized);
        order.push(cleanId);
      } else {
        const prev = map.get(cleanId);
        const mergedEnqId = linkedEnqId || getLinkedEnquiryId(prev);
        map.set(cleanId, {
          ...prev,
          ...normalized,
          sourceEnquiryId: mergedEnqId,
          status: normalized.status || prev.status
        });
      }
    });

    return order.map(id => map.get(id));
  }

  function normalizeWhatsAppDigits(rawMobile) {
    const digits = String(rawMobile || "").replace(/\D/g, "");
    if (!digits) return "";
    if (digits.length === 10) return `91${digits}`;
    if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
    if (digits.length >= 12 && digits.startsWith("91")) return digits.slice(0, 12);
    return `91${digits.slice(-10)}`;
  }

  function buildEnquiryWhatsAppUrl(enq) {
    const waNumber = normalizeWhatsAppDigits(enq.mobile || enq.phone);
    if (!waNumber) return "";

    const customerName = String(enq.name || "Customer").trim();
    const product = String(enq.product || "Oyster Mushroom").trim();
    const qty = `${enq.quantity || 1} ${String(enq.unit || "Kg").trim()}`;
    const status = normalizeEnquiryStatus(enq.status);

    let statusLine = "* Your enquiry has been received. We will assist you shortly.";
    if (status === "Contacted") {
      statusLine = "* Your enquiry has been marked as CONTACTED. Thank you for connecting with SKING AGROTECH.";
    } else if (status === "Confirmed") {
      statusLine = "* Your enquiry has been marked as CONFIRMED. We are preparing your fresh harvest.";
    } else if (status === "Done") {
      statusLine = "* Your enquiry has been marked as DONE. Thank you for choosing SKING AGROTECH!";
    } else if (status === "Cancelled") {
      statusLine = "* Your enquiry has been marked as CANCELLED. Reply anytime if you would like to reorder.";
    } else if (status === "New") {
      statusLine = "* Your enquiry has been marked as NEW. Our team will reach out to you soon.";
    }

    const message = [
      `Hello ${customerName},`,
      `Greetings from *SKING AGROTECH*! 🍄`,
      ``,
      `*Product:* ${product} (${qty})`,
      statusLine
    ].join("\n");

    return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
  }

  function buildOrderWhatsAppUrl(ord) {
    const waNumber = normalizeWhatsAppDigits(ord.mobile || ord.phone);
    if (!waNumber) return "";

    const customerName = String(ord.customerName || ord.name || "Customer").trim();
    const product = String(ord.product || "Oyster Mushroom").trim();
    const qty = `${ord.quantity || 1} ${String(ord.unit || "Kg").trim()}`;
    const status = normalizeOrderStatus(ord.status);

    let statusLine = "* Your order has been marked as CONFIRMED. We are preparing your harvest.";
    if (status === "Dispatched") {
      statusLine = "* Your order has been marked as DISPATCHED. It is on the way to you.";
    } else if (status === "Delivered") {
      statusLine = "* Your order has been marked as DELIVERED. Thank you for choosing SKING AGROTECH!";
    } else if (status === "Cancelled") {
      statusLine = "* Your order has been marked as CANCELLED. Reply anytime if you would like to reorder.";
    }

    const message = [
      `Hello ${customerName},`,
      `Greetings from *SKING AGROTECH*! 🍄`,
      ``,
      `*Product:* ${product} (${qty})`,
      statusLine
    ].join("\n");

    return `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
  }

  function getIdentifiedEventsOnly(rawList) {
    const list = Array.isArray(rawList) ? rawList : [];
    return list.filter(ev => {
      if (!ev || typeof ev !== "object") return false;
      const digits = String(ev.mobile || ev.phone || ev.customerMobile || ev.customer_mobile || "").replace(/\D/g, "");
      return digits.length >= 10;
    });
  }

  function readLocalOffers() {
    try {
      const raw = localStorage.getItem(SPECIAL_OFFERS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function writeLocalOffers(list) {
    try {
      localStorage.setItem(SPECIAL_OFFERS_STORAGE_KEY, JSON.stringify(list));
    } catch (_) {}
  }

  function normalizeOfferRecord(raw, idx = 0) {
    if (!raw || typeof raw !== "object") return null;
    const id = String(raw.id || raw.offerId || raw.productId || `OFF${Date.now()}_${idx}`).trim();
    const name = String(raw.name || raw.title || raw.productName || "").trim();
    if (!name) return null;

    const price = Math.max(0, Number(String(raw.price ?? raw.sellingPrice ?? raw.offerPrice ?? 0).replace(/[^0-9.]/g, "")) || 0);
    const rawMrp = Number(String(raw.mrp ?? raw.originalPrice ?? raw.original_price ?? 0).replace(/[^0-9.]/g, "")) || 0;
    const mrp = rawMrp > 0 ? rawMrp : 0;
    const discountPct = mrp > price && price > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0;

    return {
      ...raw,
      id,
      name,
      offerText: String(raw.offerText || raw.offerTitle || raw.offer || (discountPct > 0 ? `Save ${discountPct}%` : "Special Offer")).trim(),
      category: String(raw.category || "Offer").trim(),
      price,
      mrp,
      discountPct,
      unit: String(raw.unit || "Kg").trim(),
      status: String(raw.status || "Active").trim(),
      image: String(raw.image || raw.imageUrl || raw.url || FALLBACK_IMG).trim() || FALLBACK_IMG,
      description: String(raw.description || "").trim()
    };
  }

  function getDB() {
    const cached = (typeof API !== "undefined" && typeof API.getCachedData === "function")
      ? API.getCachedData()
      : null;
    const base = cached || ((typeof API !== "undefined" && typeof API.getLocalDB === "function") ? API.getLocalDB() : {});
    if (!Array.isArray(base.products)) base.products = [];
    base.enquiries = dedupeEnquiriesById(base.enquiries);
    base.orders = dedupeOrdersById(base.orders);
    if (!Array.isArray(base.customers)) base.customers = [];
    if (!Array.isArray(base.batches)) base.batches = [];
    if (!Array.isArray(base.expenses)) base.expenses = [];
    if (!Array.isArray(base.gallery)) base.gallery = [];

    const rawOffers =
      Array.isArray(base.specialOffers) ? base.specialOffers :
      Array.isArray(base.offers) ? base.offers :
      readLocalOffers();
    base.specialOffers = rawOffers.map(normalizeOfferRecord).filter(Boolean);

    const rawIdentified = Array.isArray(base.identifiedUserEvents)
      ? base.identifiedUserEvents
      : (Array.isArray(base.identified_user_events)
        ? base.identified_user_events
        : (Array.isArray(base.userEvents)
          ? base.userEvents
          : (Array.isArray(base.user_events) ? base.user_events : [])));

    const identifiedOnly = getIdentifiedEventsOnly(rawIdentified);
    base.identifiedUserEvents = identifiedOnly;
    base.userEvents = identifiedOnly;

    if (!base.galleryMedia || typeof base.galleryMedia !== "object") {
      base.galleryMedia = { videos: [] };
    }
    if (!Array.isArray(base.galleryMedia.videos)) base.galleryMedia.videos = [];
    if (!base.settings) base.settings = { ...(typeof CONFIG !== "undefined" ? CONFIG.DEFAULT_SETTINGS : {}) };

    const activeCats = getActiveCategories(base);
    base.settings.productCategories = activeCats;

    const allowedSet = new Set(activeCats.map(c => c.toLowerCase()));
    base.products = base.products.filter(p => allowedSet.has(String((p && p.category) || "").trim().toLowerCase()));

    return base;
  }

  function saveDB(nextDB) {
    if (!nextDB || typeof nextDB !== "object") return;
    nextDB.enquiries = dedupeEnquiriesById(nextDB.enquiries);
    nextDB.orders = dedupeOrdersById(nextDB.orders);

    if (nextDB.settings && Array.isArray(nextDB.settings.productCategories)) {
      const allowedSet = new Set(nextDB.settings.productCategories.map(c => String(c).trim().toLowerCase()));
      nextDB.products = (nextDB.products || []).filter(p => allowedSet.has(String((p && p.category) || "").trim().toLowerCase()));
    }
    if (Array.isArray(nextDB.specialOffers)) {
      nextDB.offers = nextDB.specialOffers;
      writeLocalOffers(nextDB.specialOffers);
      if (window.SkingSpecialOffers && typeof window.SkingSpecialOffers.syncFromDB === "function") {
        window.SkingSpecialOffers.syncFromDB(nextDB);
      }
    }
    if (typeof API !== "undefined" && typeof API.setCachedData === "function") {
      API.setCachedData(nextDB);
    }
    window.dispatchEvent(new CustomEvent("skingCategoriesUpdated", {
      detail: { categories: getActiveCategories(nextDB), db: nextDB }
    }));
    renderAllAdminModules(nextDB);
  }

  function showAdminAlert(msg, isError = false) {
    const box = document.getElementById("adminGlobalAlert");
    if (!box) return;
    box.className = isError ? "alert alert-error" : "alert alert-success";
    box.textContent = msg;
    clearTimeout(box._timer);
    box._timer = setTimeout(() => {
      box.className = "alert";
      box.textContent = "";
    }, 4000);
  }

  function setSyncLabel(text) {
    const el = document.getElementById("adminSyncStatus");
    if (el) el.textContent = text;
  }

  async function pushToSheet(action, payload, successMessage) {
    setSyncLabel("Syncing with Google Sheet...");
    if (typeof API !== "undefined" && typeof API.request === "function") {
      const res = await API.request(action, payload);
      if (res && res.success) {
        setSyncLabel("Synced with Google Sheet");
        if (successMessage) showAdminAlert(successMessage, false);
        return res;
      } else {
        setSyncLabel("Saved locally (Check Sheet script)");
        if (successMessage) showAdminAlert(`${successMessage} (Saved locally)`, false);
        return res;
      }
    }
    setSyncLabel("Saved locally");
    if (successMessage) showAdminAlert(successMessage, false);
    return { success: true };
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Sidebar Navigation, KPI Jumps, Smooth Scroll & Mobile Drawer
  const sidebar = document.getElementById("adminSidebar");
  const navBtns = document.querySelectorAll(".admin-nav-btn[data-tab]");
  const panels = document.querySelectorAll(".admin-tab-panel");

  function switchTab(targetId) {
    if (!targetId) return;
    navBtns.forEach(b => b.classList.toggle("active", b.dataset.tab === targetId));
    panels.forEach(p => {
      if (p.id === targetId) p.classList.remove("admin-panel-hidden");
      else p.classList.add("admin-panel-hidden");
    });
    const heading = document.getElementById("adminTopTitle");
    if (heading && TAB_TITLES[targetId]) heading.textContent = TAB_TITLES[targetId];
    if (sidebar) sidebar.classList.remove("is-open");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function scrollToSection(sectionId) {
    switchTab("tabDashboard");
    const target = document.getElementById(sectionId);
    if (!target) return;
    setTimeout(() => {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      target.classList.add("is-highlighted");
      clearTimeout(target._hlTimer);
      target._hlTimer = setTimeout(() => target.classList.remove("is-highlighted"), 1600);
    }, 80);
  }

  navBtns.forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll("[data-jump-tab]").forEach(el => {
    el.addEventListener("click", () => switchTab(el.dataset.jumpTab));
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        switchTab(el.dataset.jumpTab);
      }
    });
  });

  document.querySelectorAll("[data-scroll-target]").forEach(el => {
    el.addEventListener("click", () => scrollToSection(el.dataset.scrollTarget));
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        scrollToSection(el.dataset.scrollTarget);
      }
    });
  });

  const openMenuBtn = document.getElementById("openAdminSidebarBtn");
  const closeMenuBtn = document.getElementById("closeAdminSidebarBtn");
  if (openMenuBtn && sidebar) openMenuBtn.addEventListener("click", () => sidebar.classList.add("is-open"));
  if (closeMenuBtn && sidebar) closeMenuBtn.addEventListener("click", () => sidebar.classList.remove("is-open"));

  // Logout
  const logoutBtn = document.getElementById("adminLogoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      localStorage.removeItem("sking_user_session");
      window.location.href = "login.html";
    });
  }

  // Manual Sheet Sync & JSON Backup
  const refreshBtn = document.getElementById("adminRefreshSheetBtn");
  if (refreshBtn) {
    refreshBtn.addEventListener("click", async () => {
      setSyncLabel("Fetching latest sheet data...");
      const res = await API.request("getAllData", {}, (fresh) => {
        saveDB(fresh);
      });
      if (res && res.success) {
        setSyncLabel("Synced with Google Sheet");
        showAdminAlert("Latest data fetched from Google Sheet!");
      }
    });
  }

  const backupBtn = document.getElementById("adminExportJsonBtn");
  if (backupBtn) {
    backupBtn.addEventListener("click", () => {
      const dataStr = JSON.stringify(getDB(), null, 2);
      const blob = new Blob([dataStr], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `SKING_AGROTECH_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  // =========================================================================
  // 1B. IDENTIFIED USER ACTIVITY & ANALYTICS VIEWER
  // =========================================================================
  document.getElementById("adminActivityEventFilter")?.addEventListener("change", () => renderUserActivity(getDB()));
  document.getElementById("adminActivitySearch")?.addEventListener("input", () => renderUserActivity(getDB()));
  document.getElementById("adminRefreshActivityBtn")?.addEventListener("click", async () => {
    setSyncLabel("Fetching identified user activity...");
    const res = await API.request("getAllData", {}, (fresh) => saveDB(fresh));
    if (res && res.success) {
      setSyncLabel("Synced with Google Sheet");
      showAdminAlert("Identified user activity refreshed!");
    }
  });

  function renderUserActivity(db) {
    const rawEvents = Array.isArray(db.identifiedUserEvents)
      ? db.identifiedUserEvents
      : (Array.isArray(db.identified_user_events)
        ? db.identified_user_events
        : (Array.isArray(db.userEvents) ? db.userEvents : []));

    const events = getIdentifiedEventsOnly(rawEvents);

    const visitors = new Set();
    const sessions = new Set();
    let detailsViews = 0;
    let offerChecks = 0;
    let enquiryClicks = 0;
    let enquirySubmits = 0;

    events.forEach(ev => {
      const type = String(ev.event_type || ev.eventType || "").trim();
      const mobileKey = String(ev.mobile || ev.phone || ev.customerMobile || ev.customer_mobile || "").replace(/\D/g, "").slice(-10);
      const vid = mobileKey || String(ev.visitor_id || ev.visitorId || "").trim();
      const sid = String(ev.session_id || ev.sessionId || "").trim();
      if (vid) visitors.add(vid);
      if (sid) sessions.add(sid);
      if (type === "product_details_view") detailsViews += 1;
      if (type === "offer_view" || type === "offer_click") offerChecks += 1;
      if (type === "enquiry_click") enquiryClicks += 1;
      if (type === "enquiry_submit") enquirySubmits += 1;
    });

    const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setEl("uaTotalUsers", visitors.size);
    setEl("uaTotalSessions", sessions.size);
    setEl("uaDetailsViews", detailsViews);
    setEl("uaOfferChecks", offerChecks);
    setEl("uaEnquiryClicks", enquiryClicks);
    setEl("uaEnquirySubmits", enquirySubmits);

    const tbody = document.getElementById("adminUserActivityTableBody");
    if (!tbody) return;

    const filterType = document.getElementById("adminActivityEventFilter")?.value || "ALL";
    const q = String(document.getElementById("adminActivitySearch")?.value || "").trim().toLowerCase();

    const filtered = events.filter(ev => {
      const type = String(ev.event_type || ev.eventType || "").trim();
      if (filterType !== "ALL" && type !== filterType) return false;
      if (!q) return true;
      const detailsText = typeof ev.details === "object" && ev.details !== null
        ? JSON.stringify(ev.details)
        : String(ev.details || "");
      const hay = [
        type,
        ev.name || ev.customerName || ev.customer_name,
        ev.mobile || ev.phone,
        ev.address || ev.city,
        ev.page,
        ev.product_name || ev.productName,
        ev.category,
        ev.target,
        detailsText,
        ev.device
      ].join(" ").toLowerCase();
      return hay.includes(q);
    });

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="7">No identified user activity logs found.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.slice(0, 200).map(ev => {
      const type = String(ev.event_type || ev.eventType || "-");
      const timeLabel = ev.timestamp ? new Date(ev.timestamp).toLocaleString("en-IN") : "-";
      const userName = String(ev.name || ev.customerName || ev.customer_name || "Identified User").trim();
      const userMobile = String(ev.mobile || ev.phone || ev.customerMobile || ev.customer_mobile || "").trim();
      const userAddress = String(ev.address || ev.city || "").trim();
      const pageLabel = String(ev.page || "-");
      const prodLabel = String(ev.product_name || ev.productName || ev.category || "-");
      const rawDet = ev.details || ev.target || "-";
      const detLabel = typeof rawDet === "object" ? JSON.stringify(rawDet) : String(rawDet);
      const devLabel = String(ev.device || "-");

      return `
        <tr>
          <td><small>${escapeHtml(timeLabel)}</small></td>
          <td>
            <strong>${escapeHtml(userName)}</strong><br>
            <small>📞 ${escapeHtml(userMobile)}</small>
            ${userAddress ? `<br><small>📍 ${escapeHtml(userAddress)}</small>` : ""}
          </td>
          <td><span class="status-pill pill-active">${escapeHtml(type)}</span></td>
          <td>${escapeHtml(pageLabel)}</td>
          <td><strong>${escapeHtml(prodLabel)}</strong></td>
          <td><small>${escapeHtml(detLabel.slice(0, 120))}</small></td>
          <td>${escapeHtml(devLabel)}</td>
        </tr>
      `;
    }).join("");
  }

  // =========================================================================
  // 2. PRODUCT CATEGORIES MANAGER (ADD / REMOVE) & PRODUCTS CRUD
  // =========================================================================
  const productForm = document.getElementById("adminProductForm");
  const categorySelectEl = productForm ? productForm.elements.category : null;

  function populateSelectWithCategories(selectEl, db, preferredValue = "") {
    if (!selectEl) return;
    const cats = getActiveCategories(db);
    const targetVal = preferredValue || selectEl.value;
    if (!cats.length) {
      selectEl.innerHTML = `<option value="">No categories — add one above</option>`;
      return;
    }
    selectEl.innerHTML = cats
      .map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)
      .join("");
    if (cats.some(c => c.toLowerCase() === String(targetVal).toLowerCase())) {
      const match = cats.find(c => c.toLowerCase() === String(targetVal).toLowerCase());
      selectEl.value = match;
    } else {
      selectEl.value = cats[0];
    }
  }

  function syncProductCategorySelect(db, preferredValue = "") {
    populateSelectWithCategories(categorySelectEl, db, preferredValue);
  }

  function renderCategoryChips(db) {
    const wrap = document.getElementById("adminCategoryChipsList");
    const cats = getActiveCategories(db);
    syncProductCategorySelect(db);

    if (!wrap) return;
    if (!cats.length) {
      wrap.innerHTML = `<small>No categories active. Add a category below.</small>`;
      return;
    }

    wrap.innerHTML = cats.map(cat => `
      <span class="sking-cat-chip">
        <span>${escapeHtml(cat)}</span>
        <button
          type="button"
          class="sking-cat-chip-del js-remove-category"
          data-category="${escapeHtml(cat)}"
          title="Remove category"
        >✕</button>
      </span>
    `).join("");

    wrap.querySelectorAll(".js-remove-category").forEach(btn => {
      btn.addEventListener("click", async () => {
        const catToRemove = btn.dataset.category || "";
        if (!confirm(`Remove category "${catToRemove}"?`)) return;
        const nextDB = getDB();
        const updatedCats = getActiveCategories(nextDB).filter(c => c !== catToRemove);
        nextDB.settings = {
          ...(nextDB.settings || {}),
          productCategories: updatedCats
        };
        saveDB(nextDB);
        await pushToSheet("saveSettings", {
          ...nextDB.settings,
          productCategories: JSON.stringify(updatedCats)
        }, `Category "${catToRemove}" removed.`);
      });
    });
  }

  const addCategoryBtn = document.getElementById("adminAddCategoryBtn");
  const newCategoryInput = document.getElementById("adminNewCategoryInput");
  const resetDefaultCatsBtn = document.getElementById("adminResetDefaultCategoriesBtn");

  if (addCategoryBtn && newCategoryInput) {
    const handleAddCategory = async () => {
      const val = String(newCategoryInput.value || "").trim();
      if (!val) {
        showAdminAlert("Please enter a category name.", true);
        newCategoryInput.focus();
        return;
      }
      const nextDB = getDB();
      const current = getActiveCategories(nextDB);
      if (current.some(c => c.toLowerCase() === val.toLowerCase())) {
        showAdminAlert("This category already exists.", true);
        return;
      }
      const updated = [...current, val];
      nextDB.settings = {
        ...(nextDB.settings || {}),
        productCategories: updated
      };
      newCategoryInput.value = "";
      saveDB(nextDB);
      syncProductCategorySelect(nextDB, val);
      await pushToSheet("saveSettings", {
        ...nextDB.settings,
        productCategories: JSON.stringify(updated)
      }, `Category "${val}" added!`);
    };

    addCategoryBtn.addEventListener("click", handleAddCategory);
    newCategoryInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleAddCategory();
      }
    });
  }

  if (resetDefaultCatsBtn) {
    resetDefaultCatsBtn.addEventListener("click", async () => {
      const nextDB = getDB();
      const defaults = [...ALLOWED_PRODUCT_CATEGORIES];
      nextDB.settings = {
        ...(nextDB.settings || {}),
        productCategories: defaults
      };
      saveDB(nextDB);
      await pushToSheet("saveSettings", {
        ...nextDB.settings,
        productCategories: JSON.stringify(defaults)
      }, "Reset to Fresh Mushroom, Dry Mushroom & Mushroom Powder.");
    });
  }

  if (productForm) {
    productForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(productForm);
      const db = getDB();
      const activeCats = getActiveCategories(db);
      const chosenCat = String(fd.get("category") || "").trim();

      if (!activeCats.some(c => c.toLowerCase() === chosenCat.toLowerCase())) {
        showAdminAlert("Please select a valid category from the list.", true);
        return;
      }

      const canonicalCat = activeCats.find(c => c.toLowerCase() === chosenCat.toLowerCase()) || activeCats[0];
      const existingId = String(fd.get("id") || "").trim();
      const id = existingId || generateUniqueRecordId("PROD", db.products);
      const imgVal = String(fd.get("image") || FALLBACK_IMG).trim() || FALLBACK_IMG;
      const showcaseSection = String(fd.get("showcaseSection") || "catalog").trim() || "catalog";

      const item = {
        id,
        name: String(fd.get("name") || "").trim(),
        category: canonicalCat,
        showcaseSection,
        price: Number(fd.get("price")) || 0,
        unit: String(fd.get("unit") || "Kg").trim(),
        stock: Number(fd.get("stock")) || 0,
        availability: String(fd.get("availability") || "In Stock").trim(),
        stockStatus: String(fd.get("availability") || "In Stock").trim(),
        status: String(fd.get("status") || "Active").trim(),
        image: imgVal,
        imageUrl: imgVal,
        description: String(fd.get("description") || "").trim()
      };

      const idx = db.products.findIndex(p => String(p.id).trim() === id);
      if (idx > -1) db.products[idx] = item;
      else db.products.unshift(item);

      saveDB(db);
      productForm.reset();
      document.getElementById("prodIdInput").value = "";
      if (productForm.elements.showcaseSection) {
        productForm.elements.showcaseSection.value = "catalog";
      }
      document.getElementById("productFormHeading").textContent = "➕ Add New Product";
      syncProductCategorySelect(db);

      await pushToSheet(idx > -1 ? "updateProduct" : "addProduct", item, `Product "${item.name}" saved!`);
    });

    document.getElementById("resetProductFormBtn")?.addEventListener("click", () => {
      productForm.reset();
      document.getElementById("prodIdInput").value = "";
      if (productForm.elements.showcaseSection) {
        productForm.elements.showcaseSection.value = "catalog";
      }
      document.getElementById("productFormHeading").textContent = "➕ Add New Product";
      syncProductCategorySelect(getDB());
    });
  }

  document.getElementById("adminProductSearch")?.addEventListener("input", () => renderProductsTable(getDB()));

  function formatSectionBadge(sectionVal) {
    const sec = String(sectionVal || "catalog").trim().toLowerCase();
    if (sec === "daily_picks") return "01 • Daily Picks";
    if (sec === "growers_kitchens") return "02 • Growers & Kitchens";
    if (sec === "both" || sec === "all") return "Daily Picks + Growers";
    return "Catalog Grid";
  }

  function renderProductsTable(db) {
    const tbody = document.getElementById("adminProductsTableBody");
    if (!tbody) return;
    const activeCats = getActiveCategories(db);
    const allowedSet = new Set(activeCats.map(c => c.toLowerCase()));
    const q = String(document.getElementById("adminProductSearch")?.value || "").trim().toLowerCase();

    const list = db.products.filter(p => {
      const catOk = allowedSet.has(String((p && p.category) || "").trim().toLowerCase());
      if (!catOk) return false;
      if (!q) return true;
      return String(p.name || "").toLowerCase().includes(q) || String(p.category || "").toLowerCase().includes(q);
    });

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6">No products found.</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map(p => {
      const img = p.image || p.imageUrl || FALLBACK_IMG;
      return `
        <tr>
          <td><img src="${escapeHtml(img)}" alt="" class="admin-offer-preview-thumb" onerror="this.src='${FALLBACK_IMG}'"></td>
          <td><strong>${escapeHtml(p.name)}</strong><br><small>${escapeHtml(p.category)} • ${escapeHtml(formatSectionBadge(p.showcaseSection))}</small></td>
          <td><strong>₹${Number(p.price || 0).toLocaleString("en-IN")}</strong> / ${escapeHtml(p.unit)}</td>
          <td>${Number(p.stock || 0)} (${escapeHtml(p.availability || p.stockStatus || "In Stock")})</td>
          <td><span class="status-pill ${String(p.status).toLowerCase() === "active" ? "pill-active" : "pill-inactive"}">${escapeHtml(p.status || "Active")}</span></td>
          <td>
            <div class="admin-row-actions">
              <button type="button" class="admin-mini-btn is-gold js-edit-prod" data-id="${escapeHtml(p.id)}">Edit</button>
              <button type="button" class="admin-mini-btn is-danger js-del-prod" data-id="${escapeHtml(p.id)}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll(".js-edit-prod").forEach(btn => {
      btn.addEventListener("click", () => {
        const dbNow = getDB();
        const prod = dbNow.products.find(x => String(x.id) === btn.dataset.id);
        if (!prod || !productForm) return;
        document.getElementById("prodIdInput").value = prod.id;
        productForm.elements.name.value = prod.name || "";
        syncProductCategorySelect(dbNow, prod.category || "");
        if (productForm.elements.showcaseSection) {
          productForm.elements.showcaseSection.value = prod.showcaseSection || "catalog";
        }
        productForm.elements.price.value = prod.price || 0;
        productForm.elements.unit.value = prod.unit || "Kg";
        productForm.elements.stock.value = prod.stock ?? 0;
        productForm.elements.availability.value = prod.availability || prod.stockStatus || "In Stock";
        productForm.elements.status.value = prod.status || "Active";
        productForm.elements.image.value = prod.image || prod.imageUrl || FALLBACK_IMG;
        productForm.elements.description.value = prod.description || "";
        document.getElementById("productFormHeading").textContent = `✏️ Editing: ${prod.name}`;
        productForm.scrollIntoView({ behavior: "smooth" });
      });
    });

    tbody.querySelectorAll(".js-del-prod").forEach(btn => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this product from website & Google Sheet?")) return;
        const dbNow = getDB();
        dbNow.products = dbNow.products.filter(x => String(x.id) !== btn.dataset.id);
        saveDB(dbNow);
        await pushToSheet("deleteProduct", { id: btn.dataset.id }, "Product deleted.");
      });
    });
  }

  // =========================================================================
  // 3. SPECIAL OFFERS MANAGER (ADD / EDIT / TOGGLE / DELETE + SHEET SYNC)
  // =========================================================================
  const offerForm = document.getElementById("adminSpecialOfferForm");

  function resetOfferForm() {
    if (!offerForm) return;
    offerForm.reset();
    const idEl = document.getElementById("offerIdInput");
    if (idEl) idEl.value = "";
    if (offerForm.elements.unit) offerForm.elements.unit.value = "Kg";
    if (offerForm.elements.category) offerForm.elements.category.value = "Offer";
    if (offerForm.elements.status) offerForm.elements.status.value = "Active";
    if (offerForm.elements.image) offerForm.elements.image.value = FALLBACK_IMG;
    const heading = document.getElementById("offerFormHeading");
    if (heading) heading.textContent = "🔥 Add Special Offer";
  }

  if (offerForm) {
    offerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(offerForm);
      const db = getDB();
      const existingId = String(fd.get("id") || "").trim();
      const id = existingId || generateUniqueRecordId("OFF", db.specialOffers);
      const isEdit = Boolean(existingId);

      const offerItem = normalizeOfferRecord({
        id,
        name: String(fd.get("name") || "").trim(),
        offerText: String(fd.get("offerText") || "").trim() || "Special Farm Offer",
        mrp: Number(fd.get("mrp")) || 0,
        price: Number(fd.get("price")) || 0,
        unit: String(fd.get("unit") || "Kg").trim(),
        category: String(fd.get("category") || "Offer").trim(),
        status: String(fd.get("status") || "Active").trim(),
        image: String(fd.get("image") || FALLBACK_IMG).trim() || FALLBACK_IMG,
        description: String(fd.get("description") || "").trim()
      });

      if (!offerItem) {
        showAdminAlert("Please enter a valid offer / product title.", true);
        return;
      }

      const idx = db.specialOffers.findIndex(o => String(o.id) === id);
      if (idx > -1) db.specialOffers[idx] = offerItem;
      else db.specialOffers.unshift(offerItem);

      saveDB(db);
      resetOfferForm();
      await pushToSheet(
        isEdit ? "updateSpecialOffer" : "saveSpecialOffer",
        offerItem,
        `Special offer "${offerItem.name}" ${isEdit ? "updated" : "added"}!`
      );
    });

    document.getElementById("resetOfferFormBtn")?.addEventListener("click", resetOfferForm);
  }

  document.getElementById("adminOfferSearch")?.addEventListener("input", () => renderSpecialOffersTable(getDB()));

  function renderSpecialOffersTable(db) {
    const tbody = document.getElementById("adminSpecialOffersTableBody");
    if (!tbody) return;
    const q = String(document.getElementById("adminOfferSearch")?.value || "").trim().toLowerCase();

    const list = (db.specialOffers || []).filter(o => {
      if (!q) return true;
      return (
        String(o.name || "").toLowerCase().includes(q) ||
        String(o.offerText || "").toLowerCase().includes(q) ||
        String(o.category || "").toLowerCase().includes(q)
      );
    });

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="6">No special offers added yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map(o => {
      const img = o.image || FALLBACK_IMG;
      const hasMrp = Number(o.mrp || 0) > Number(o.price || 0);
      const disc = hasMrp && Number(o.price) > 0
        ? Math.round(((Number(o.mrp) - Number(o.price)) / Number(o.mrp)) * 100)
        : (Number(o.discountPct) || 0);
      const isActive = String(o.status || "Active").toLowerCase() === "active";

      return `
        <tr>
          <td><img src="${escapeHtml(img)}" alt="" class="admin-offer-preview-thumb" onerror="this.src='${FALLBACK_IMG}'"></td>
          <td>
            <strong>${escapeHtml(o.name)}</strong><br>
            <small>${escapeHtml(o.category || "Offer")}</small>
          </td>
          <td>
            <span class="status-pill pill-active">${escapeHtml(o.offerText || "Special Offer")}</span>
            ${disc > 0 ? `<br><small><strong>${disc}% OFF</strong></small>` : ""}
          </td>
          <td>
            <strong>₹${Number(o.price || 0).toLocaleString("en-IN")}</strong> / ${escapeHtml(o.unit || "Kg")}
            ${hasMrp ? `<br><small><del>MRP ₹${Number(o.mrp).toLocaleString("en-IN")}</del></small>` : ""}
          </td>
          <td>
            <span class="status-pill ${isActive ? "pill-active" : "pill-inactive"}">${escapeHtml(o.status || "Active")}</span>
          </td>
          <td>
            <div class="admin-row-actions">
              <button type="button" class="admin-mini-btn is-gold js-edit-offer" data-id="${escapeHtml(o.id)}">Edit</button>
              <button type="button" class="admin-mini-btn js-toggle-offer" data-id="${escapeHtml(o.id)}">${isActive ? "Disable" : "Enable"}</button>
              <button type="button" class="admin-mini-btn is-danger js-del-offer" data-id="${escapeHtml(o.id)}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll(".js-edit-offer").forEach(btn => {
      btn.addEventListener("click", () => {
        const offer = getDB().specialOffers.find(x => String(x.id) === btn.dataset.id);
        if (!offer || !offerForm) return;
        document.getElementById("offerIdInput").value = offer.id;
        offerForm.elements.name.value = offer.name || "";
        offerForm.elements.offerText.value = offer.offerText || "";
        offerForm.elements.mrp.value = offer.mrp || "";
        offerForm.elements.price.value = offer.price || 0;
        offerForm.elements.unit.value = offer.unit || "Kg";
        offerForm.elements.category.value = offer.category || "Offer";
        offerForm.elements.status.value = offer.status || "Active";
        offerForm.elements.image.value = offer.image || FALLBACK_IMG;
        offerForm.elements.description.value = offer.description || "";
        const heading = document.getElementById("offerFormHeading");
        if (heading) heading.textContent = `✏️ Editing Offer: ${offer.name}`;
        offerForm.scrollIntoView({ behavior: "smooth" });
      });
    });

    tbody.querySelectorAll(".js-toggle-offer").forEach(btn => {
      btn.addEventListener("click", async () => {
        const dbNow = getDB();
        const offer = dbNow.specialOffers.find(x => String(x.id) === btn.dataset.id);
        if (!offer) return;
        const nextStatus = String(offer.status || "Active").toLowerCase() === "active" ? "Inactive" : "Active";
        offer.status = nextStatus;
        saveDB(dbNow);
        await pushToSheet("updateSpecialOffer", offer, `Offer "${offer.name}" marked ${nextStatus}.`);
      });
    });

    tbody.querySelectorAll(".js-del-offer").forEach(btn => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this special offer?")) return;
        const dbNow = getDB();
        dbNow.specialOffers = dbNow.specialOffers.filter(x => String(x.id) !== btn.dataset.id);
        saveDB(dbNow);
        await pushToSheet("deleteSpecialOffer", { id: btn.dataset.id }, "Special offer deleted.");
      });
    });
  }

  // =========================================================================
  // 4. GALLERY PHOTOS & VIDEOS CRUD (OPTIONAL FIELDS SUPPORTED)
  // =========================================================================
  const galleryForm = document.getElementById("adminGalleryForm");
  if (galleryForm) {
    galleryForm.querySelectorAll("input, select, textarea").forEach((el) => {
      el.removeAttribute("required");
    });

    galleryForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(galleryForm);
      const db = getDB();
      const existingId = String(fd.get("id") || "").trim();
      const id = existingId || generateUniqueRecordId("GAL", db.gallery);

      const rawName = String(fd.get("title") || fd.get("name") || "").trim();
      const rawUrl = String(fd.get("url") || fd.get("image") || fd.get("src") || "").trim();
      const rawCat = String(fd.get("category") || "").trim();
      const rawStatus = String(fd.get("status") || "").trim();

      const photo = {
        id,
        title: rawName || "Gallery Photo",
        name: rawName || "Gallery Photo",
        category: rawCat || "Farm",
        url: rawUrl || FALLBACK_IMG,
        status: rawStatus || "Active"
      };

      const idx = db.gallery.findIndex(g => String(g.id) === id);
      if (idx > -1) db.gallery[idx] = photo;
      else db.gallery.unshift(photo);

      saveDB(db);
      galleryForm.reset();
      const galIdEl = document.getElementById("galIdInput");
      if (galIdEl) galIdEl.value = "";
      await pushToSheet("saveGallery", photo, "Gallery photo saved!");
    });

    document.getElementById("resetGalleryFormBtn")?.addEventListener("click", () => {
      galleryForm.reset();
      const galIdEl = document.getElementById("galIdInput");
      if (galIdEl) galIdEl.value = "";
    });
  }

  const videoForm = document.getElementById("adminVideoForm");
  if (videoForm) {
    videoForm.querySelectorAll("input, select, textarea").forEach((el) => {
      el.removeAttribute("required");
    });

    videoForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(videoForm);
      const db = getDB();
      const rawSrc = String(fd.get("src") || fd.get("url") || "").trim();
      if (!rawSrc) {
        showAdminAlert("Please enter a video URL or link.", true);
        return;
      }

      const rawCat = String(fd.get("category") || "Farming").trim().toLowerCase();
      let canonicalCat = "Farming";
      if (rawCat.includes("harv")) canonicalCat = "Harvesting";
      else if (rawCat.includes("pack")) canonicalCat = "Packaging";

      const vid = {
        id: generateUniqueRecordId("VID", db.galleryMedia.videos),
        title: String(fd.get("title") || "").trim() || `${canonicalCat} Video`,
        category: canonicalCat,
        src: rawSrc,
        poster: String(fd.get("poster") || "").trim(),
        caption: String(fd.get("caption") || "").trim()
      };

      if (!db.galleryMedia || typeof db.galleryMedia !== "object") {
        db.galleryMedia = { videos: [] };
      }
      if (!Array.isArray(db.galleryMedia.videos)) db.galleryMedia.videos = [];
      db.galleryMedia.videos.unshift(vid);

      saveDB(db);
      window.dispatchEvent(new CustomEvent("skingGalleryMediaUpdated", { detail: db.galleryMedia }));
      videoForm.reset();
      await pushToSheet("saveGalleryVideo", vid, `${canonicalCat} video reel added to website!`);
    });
  }

  function renderGalleryTable(db) {
    const tbody = document.getElementById("adminGalleryTableBody");
    if (!tbody) return;
    const rows = [
      ...db.gallery.map(g => ({
        ...g,
        title: g.title || g.name || "Gallery Photo",
        category: g.category || "Farm",
        status: g.status || "Active",
        mediaType: "Photo"
      })),
      ...db.galleryMedia.videos.map(v => ({
        id: v.id,
        title: v.title || "Farm Video",
        category: v.category ? `${v.category} Video` : "Video Reel",
        url: v.poster || FALLBACK_IMG,
        status: "Active",
        mediaType: "Video"
      }))
    ];

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="5">No gallery items found.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map(item => `
      <tr>
        <td><img src="${escapeHtml(item.url || FALLBACK_IMG)}" alt="" class="admin-offer-preview-thumb" onerror="this.src='${FALLBACK_IMG}'"></td>
        <td><strong>${escapeHtml(item.title)}</strong> <small>(${item.mediaType})</small></td>
        <td>${escapeHtml(item.category)}</td>
        <td><span class="status-pill ${String(item.status).toLowerCase() === "active" ? "pill-active" : "pill-inactive"}">${escapeHtml(item.status)}</span></td>
        <td>
          <div class="admin-row-actions">
            ${item.mediaType === "Photo" ? `<button type="button" class="admin-mini-btn is-gold js-edit-gal" data-id="${escapeHtml(item.id)}">Edit</button>` : ""}
            <button type="button" class="admin-mini-btn is-danger js-del-gal" data-type="${item.mediaType}" data-id="${escapeHtml(item.id)}">Delete</button>
          </div>
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll(".js-edit-gal").forEach(btn => {
      btn.addEventListener("click", () => {
        const g = getDB().gallery.find(x => String(x.id) === btn.dataset.id);
        if (!g || !galleryForm) return;
        const galIdEl = document.getElementById("galIdInput");
        if (galIdEl) galIdEl.value = g.id;
        if (galleryForm.elements.title) galleryForm.elements.title.value = g.title || g.name || "";
        if (galleryForm.elements.category) galleryForm.elements.category.value = g.category || "Farm";
        if (galleryForm.elements.url) galleryForm.elements.url.value = g.url || "";
        if (galleryForm.elements.status) galleryForm.elements.status.value = g.status || "Active";
        galleryForm.scrollIntoView({ behavior: "smooth" });
      });
    });

    tbody.querySelectorAll(".js-del-gal").forEach(btn => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this media item?")) return;
        const db = getDB();
        if (btn.dataset.type === "Video") {
          db.galleryMedia.videos = db.galleryMedia.videos.filter(v => String(v.id) !== btn.dataset.id);
        } else {
          db.gallery = db.gallery.filter(g => String(g.id) !== btn.dataset.id);
        }
        saveDB(db);
        window.dispatchEvent(new CustomEvent("skingGalleryMediaUpdated", { detail: db.galleryMedia }));
        await pushToSheet("deleteGallery", { id: btn.dataset.id, type: btn.dataset.type }, "Media deleted.");
      });
    });
  }

  // =========================================================================
  // 5. ENQUIRIES DESK (IN-PLACE DB STATUS UPDATE, WHATSAPP CTA, CONVERT, DELETE)
  // =========================================================================
  document.getElementById("adminEnqStatusFilter")?.addEventListener("change", () => renderEnquiriesTable(getDB()));
  document.getElementById("adminEnqSearch")?.addEventListener("input", () => renderEnquiriesTable(getDB()));

  async function persistEnquiryUpdateInDB(enquiryId, patchObj, successMsg) {
    const cleanId = String(enquiryId || "").trim();
    if (!cleanId) return null;

    const db = getDB();
    const idx = db.enquiries.findIndex(x => String(x.id).trim() === cleanId);
    if (idx === -1) return null;

    const updatedEnquiry = {
      ...db.enquiries[idx],
      ...patchObj,
      id: cleanId,
      status: normalizeEnquiryStatus(patchObj.status ?? db.enquiries[idx].status),
      updatedAt: new Date().toISOString()
    };

    db.enquiries[idx] = updatedEnquiry;
    saveDB(db);

    await pushToSheet(
      "updateEnquiryStatus",
      {
        ...updatedEnquiry,
        enquiryId: cleanId,
        isUpdate: true,
        upsert: true
      },
      successMsg
    );

    return updatedEnquiry;
  }

  function renderEnquiriesTable(db) {
    const tbody = document.getElementById("adminEnquiriesTableBody");
    if (!tbody) return;
    const statusF = document.getElementById("adminEnqStatusFilter")?.value || "ALL";
    const q = String(document.getElementById("adminEnqSearch")?.value || "").trim().toLowerCase();

    const filtered = (db.enquiries || []).filter(e => {
      const currentStatus = normalizeEnquiryStatus(e.status);
      if (statusF !== "ALL" && currentStatus !== statusF) return false;
      if (!q) return true;
      return [e.id, e.name, e.mobile, e.city, e.product, e.type, e.notes, currentStatus]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="7">No customer enquiries match this filter.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map((e, idx) => {
      const cleanId = String(e.id || "").trim();
      const currentStatus = normalizeEnquiryStatus(e.status);
      const waHref = buildEnquiryWhatsAppUrl({ ...e, status: currentStatus });

      return `
        <tr>
          <td><strong>${escapeHtml(cleanId)}</strong><br><small>${escapeHtml(String(e.date || "").slice(0, 10))}</small></td>
          <td><strong>${escapeHtml(e.name)}</strong><br><a href="tel:+91${escapeHtml(e.mobile)}">+91 ${escapeHtml(e.mobile)}</a></td>
          <td>${escapeHtml(e.city || "-")}<br><small>${escapeHtml(e.address || "")}</small></td>
          <td><strong>${escapeHtml(e.product)}</strong><br>${e.quantity} ${escapeHtml(e.unit || "Kg")}</td>
          <td>
            <span class="admin-enq-type-badge">${escapeHtml(e.type || "Regular")}</span>
            <small class="admin-enq-notes">${escapeHtml(e.notes || "-")}</small>
          </td>
          <td>
            <select class="form-control admin-compact-select js-enq-status" data-id="${escapeHtml(cleanId)}" data-idx="${idx}" data-status="${escapeHtml(currentStatus)}">
              ${ENQUIRY_STATUS_LIST.map(st => `<option value="${st}" ${currentStatus === st ? "selected" : ""}>${st}</option>`).join("")}
            </select>
          </td>
          <td>
            <div class="admin-row-actions">
              ${waHref ? `<a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="admin-mini-btn is-wa js-wa-enq" data-id="${escapeHtml(cleanId)}" title="Send WhatsApp with current status">💬 WhatsApp</a>` : ""}
              <button type="button" class="admin-mini-btn is-gold js-convert-enq" data-id="${escapeHtml(cleanId)}" data-mobile="${escapeHtml(e.mobile || "")}">✓ Convert Order</button>
              <button type="button" class="admin-mini-btn is-danger js-del-enq" data-id="${escapeHtml(cleanId)}" data-mobile="${escapeHtml(e.mobile || "")}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll(".js-enq-status").forEach(sel => {
      sel.addEventListener("change", async () => {
        const nextStatus = normalizeEnquiryStatus(sel.value);
        sel.dataset.status = nextStatus;
        await persistEnquiryUpdateInDB(
          sel.dataset.id,
          { status: nextStatus },
          `Enquiry ${sel.dataset.id} updated to "${nextStatus}" in DB!`
        );
      });
    });

    tbody.querySelectorAll(".js-convert-enq").forEach(btn => {
      btn.addEventListener("click", async () => {
        const dbNow = getDB();
        const cleanId = String(btn.dataset.id || "").trim();
        const btnMobile = String(btn.dataset.mobile || "").trim();
        const enq = dbNow.enquiries.find(x =>
          String(x.id).trim() === cleanId && (!btnMobile || String(x.mobile || "").trim() === btnMobile)
        ) || dbNow.enquiries.find(x => String(x.id).trim() === cleanId);
        if (!enq) return;

        const matchedOffer = (dbNow.specialOffers || []).find(
          o => String(o.name).trim().toLowerCase() === String(enq.product).trim().toLowerCase()
        );
        const matchedProd = dbNow.products.find(
          p => String(p.name).trim().toLowerCase() === String(enq.product).trim().toLowerCase()
        );
        const unitPrice = matchedOffer
          ? (Number(matchedOffer.price) || 0)
          : (matchedProd ? (Number(matchedProd.price) || 0) : 160);

        const existingLinkedOrder = dbNow.orders.find(
          o => getLinkedEnquiryId(o).toUpperCase() === cleanId.toUpperCase() &&
               String(o.mobile || "").trim() === String(enq.mobile || "").trim()
        );

        const orderId = existingLinkedOrder
          ? String(existingLinkedOrder.id).trim()
          : (enq.convertedOrderId || generateUniqueRecordId("ORD", dbNow.orders));

        const isExistingOrder = Boolean(existingLinkedOrder);

        const newOrder = {
          ...(existingLinkedOrder || {}),
          id: orderId,
          sourceEnquiryId: cleanId,
          date: (existingLinkedOrder && existingLinkedOrder.date) || new Date().toISOString().slice(0, 10),
          customerName: enq.name,
          mobile: enq.mobile,
          city: enq.city || "",
          product: enq.product,
          quantity: Number(enq.quantity) || 1,
          unit: enq.unit || "Kg",
          total: Math.round((Number(enq.quantity) || 1) * unitPrice),
          status: (existingLinkedOrder && existingLinkedOrder.status) || "Confirmed"
        };

        const ordIdx = dbNow.orders.findIndex(o => String(o.id).trim() === orderId);
        if (ordIdx > -1) dbNow.orders[ordIdx] = newOrder;
        else dbNow.orders.unshift(newOrder);

        saveDB(dbNow);
        await persistEnquiryUpdateInDB(
          cleanId,
          { status: "Confirmed", convertedOrderId: orderId },
          null
        );
        await pushToSheet(
          isExistingOrder ? "updateOrder" : "addOrder",
          { ...newOrder, orderId, isUpdate: isExistingOrder, upsert: true },
          isExistingOrder
            ? `Updated existing Order ${orderId} from Enquiry ${cleanId}!`
            : `Converted Enquiry ${cleanId} to Confirmed Order ${orderId}!`
        );
      });
    });

    tbody.querySelectorAll(".js-del-enq").forEach(btn => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this enquiry?")) return;
        const dbNow = getDB();
        const cleanId = String(btn.dataset.id || "").trim();
        const btnMobile = String(btn.dataset.mobile || "").trim();
        dbNow.enquiries = dbNow.enquiries.filter(x => !(
          String(x.id).trim() === cleanId && (!btnMobile || String(x.mobile || "").trim() === btnMobile)
        ));
        saveDB(dbNow);
        await pushToSheet("deleteEnquiry", { id: cleanId, mobile: btnMobile }, "Enquiry deleted.");
      });
    });
  }

  // =========================================================================
  // 6. ORDERS LEDGER CRUD (IN-PLACE DB UPDATE, AUTO-TOTAL, WHATSAPP & FILTER)
  // =========================================================================
  const orderForm = document.getElementById("adminOrderForm");
  const orderProductInput = document.getElementById("orderProductInput");
  const orderQtyInput = document.getElementById("orderQtyInput");
  const orderUnitInput = document.getElementById("orderUnitInput");
  const orderTotalInput = document.getElementById("orderTotalInput");
  const orderSourceEnquiryIdInput = document.getElementById("orderSourceEnquiryIdInput");
  let isOrderTotalManual = false;

  function syncOrderSuggestions(db) {
    const dl = document.getElementById("adminOrderProductSuggestions");
    if (!dl) return;
    const prodNames = (db.products || []).map(p => String(p.name || "").trim());
    const offerNames = (db.specialOffers || []).map(o => String(o.name || "").trim());
    const names = [...new Set([...prodNames, ...offerNames].filter(Boolean))];
    dl.innerHTML = names.map(n => `<option value="${escapeHtml(n)}"></option>`).join("");
  }

  function autoCalculateOrderTotal() {
    if (!orderProductInput || !orderQtyInput || !orderTotalInput || isOrderTotalManual) return;
    const prodName = String(orderProductInput.value || "").trim().toLowerCase();
    const qty = Math.max(0, Number(orderQtyInput.value) || 0);
    const dbNow = getDB();
    const matchedOffer = (dbNow.specialOffers || []).find(o => String(o.name || "").trim().toLowerCase() === prodName);
    const matchedProd = (dbNow.products || []).find(p => String(p.name || "").trim().toLowerCase() === prodName);
    const matched = matchedOffer || matchedProd;
    if (matched) {
      const unitPrice = Number(matched.price) || 0;
      if (orderUnitInput && matched.unit && !orderUnitInput.value.trim()) {
        orderUnitInput.value = matched.unit;
      }
      orderTotalInput.value = String(Math.round(qty * unitPrice));
    }
  }

  function resetOrderForm() {
    if (!orderForm) return;
    orderForm.reset();
    isOrderTotalManual = false;
    const idEl = document.getElementById("orderIdInput");
    if (idEl) idEl.value = "";
    if (orderSourceEnquiryIdInput) orderSourceEnquiryIdInput.value = "";
    if (orderQtyInput) orderQtyInput.value = "1";
    if (orderUnitInput) orderUnitInput.value = "Kg";
    if (orderForm.elements.status) orderForm.elements.status.value = "Confirmed";
    const heading = document.getElementById("orderFormHeading");
    if (heading) heading.textContent = "📦 Create / Edit Order";
  }

  if (orderProductInput) {
    orderProductInput.addEventListener("input", () => {
      isOrderTotalManual = false;
      autoCalculateOrderTotal();
    });
    orderProductInput.addEventListener("change", () => {
      const prodName = String(orderProductInput.value || "").trim().toLowerCase();
      const dbNow = getDB();
      const matched =
        (dbNow.specialOffers || []).find(o => String(o.name || "").trim().toLowerCase() === prodName) ||
        (dbNow.products || []).find(p => String(p.name || "").trim().toLowerCase() === prodName);
      if (matched && orderUnitInput && matched.unit) {
        orderUnitInput.value = matched.unit;
      }
      autoCalculateOrderTotal();
    });
  }

  if (orderQtyInput) {
    orderQtyInput.addEventListener("input", () => {
      autoCalculateOrderTotal();
    });
  }

  if (orderTotalInput) {
    orderTotalInput.addEventListener("input", () => {
      isOrderTotalManual = true;
    });
  }

  if (orderForm) {
    orderForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(orderForm);
      const db = getDB();
      const existingId = String(fd.get("id") || "").trim();
      const id = existingId || generateUniqueRecordId("ORD", db.orders);
      const isEdit = Boolean(existingId);
      const prevOrder = isEdit ? db.orders.find(o => String(o.id).trim() === id) : null;
      const linkedEnqId = String(fd.get("sourceEnquiryId") || (prevOrder ? getLinkedEnquiryId(prevOrder) : "") || "").trim();

      const orderObj = {
        ...(prevOrder || {}),
        id,
        sourceEnquiryId: linkedEnqId,
        date: (prevOrder && prevOrder.date) || new Date().toISOString().slice(0, 10),
        customerName: String(fd.get("customerName") || "").trim(),
        mobile: String(fd.get("mobile") || "").replace(/\D/g, "").slice(0, 10),
        product: String(fd.get("product") || "").trim(),
        quantity: Number(fd.get("quantity")) > 0 ? Number(fd.get("quantity")) : 1,
        unit: String(fd.get("unit") || "Kg").trim(),
        total: Math.max(0, Number(fd.get("total")) || 0),
        city: String(fd.get("city") || "").trim(),
        status: normalizeOrderStatus(fd.get("status")),
        updatedAt: new Date().toISOString()
      };

      const idx = db.orders.findIndex(o => String(o.id).trim() === id);
      if (idx > -1) db.orders[idx] = orderObj;
      else db.orders.unshift(orderObj);

      saveDB(db);
      resetOrderForm();
      await pushToSheet(
        isEdit ? "updateOrder" : "addOrder",
        { ...orderObj, orderId: id, isUpdate: isEdit, upsert: true },
        `Order ${id} ${isEdit ? "updated" : "saved"}!`
      );
    });

    document.getElementById("resetOrderFormBtn")?.addEventListener("click", resetOrderForm);
  }

  document.getElementById("adminOrderStatusFilter")?.addEventListener("change", () => renderOrdersTable(getDB()));
  document.getElementById("adminOrderSearch")?.addEventListener("input", () => renderOrdersTable(getDB()));

  function renderOrdersTable(db) {
    const tbody = document.getElementById("adminOrdersTableBody");
    if (!tbody) return;
    const statusF = document.getElementById("adminOrderStatusFilter")?.value || "ALL";
    const q = String(document.getElementById("adminOrderSearch")?.value || "").trim().toLowerCase();

    const filtered = (db.orders || []).filter(o => {
      const currentStatus = normalizeOrderStatus(o.status);
      if (statusF !== "ALL" && currentStatus !== statusF) return false;
      if (!q) return true;
      const linkedEnqId = getLinkedEnquiryId(o);
      return [o.id, linkedEnqId, o.customerName, o.mobile, o.city, o.product, currentStatus]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="6">No confirmed orders match this filter.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(o => {
      const cleanId = String(o.id || "").trim();
      const linkedEnqId = getLinkedEnquiryId(o);
      const currentStatus = normalizeOrderStatus(o.status);
      const waHref = buildOrderWhatsAppUrl({ ...o, status: currentStatus });
      const cleanCity = String(o.city || "").trim();
      const mobileDigits = String(o.mobile || "").replace(/\D/g, "");
      const hasValidCity = cleanCity && !/^-+$/.test(cleanCity);
      const customerSubline = [
        mobileDigits ? `+91 ${mobileDigits}` : "",
        hasValidCity ? cleanCity : ""
      ].filter(Boolean).join(" • ");

      return `
        <tr>
          <td>
            <strong>${escapeHtml(cleanId)}</strong><br>
            <small>${escapeHtml(String(o.date || "").slice(0, 10))}</small>
            ${linkedEnqId ? `<br><span class="admin-order-enq-ref">Enquiry: ${escapeHtml(linkedEnqId)}</span>` : ""}
          </td>
          <td>
            <strong>${escapeHtml(o.customerName || "Customer")}</strong>
            ${customerSubline ? `<br><small>${escapeHtml(customerSubline)}</small>` : ""}
          </td>
          <td>${escapeHtml(o.product)} (${o.quantity} ${escapeHtml(o.unit || "Kg")})</td>
          <td><strong>₹${Number(o.total || 0).toLocaleString("en-IN")}</strong></td>
          <td>
            <select class="form-control admin-compact-select js-ord-status" data-id="${escapeHtml(cleanId)}" data-status="${escapeHtml(currentStatus)}">
              ${ORDER_STATUS_LIST.map(st => `<option value="${st}" ${currentStatus === st ? "selected" : ""}>${st}</option>`).join("")}
            </select>
          </td>
          <td>
            <div class="admin-row-actions">
              ${waHref ? `<a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer" class="admin-mini-btn is-wa js-wa-ord" data-id="${escapeHtml(cleanId)}" title="Send WhatsApp with current order status">💬 WhatsApp</a>` : ""}
              <button type="button" class="admin-mini-btn is-gold js-edit-ord" data-id="${escapeHtml(cleanId)}">Edit</button>
              <button type="button" class="admin-mini-btn is-danger js-del-ord" data-id="${escapeHtml(cleanId)}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll(".js-ord-status").forEach(sel => {
      sel.addEventListener("change", async () => {
        const dbNow = getDB();
        const cleanId = String(sel.dataset.id || "").trim();
        const idx = dbNow.orders.findIndex(x => String(x.id).trim() === cleanId);
        if (idx === -1) return;

        const nextStatus = normalizeOrderStatus(sel.value);
        sel.dataset.status = nextStatus;

        const updatedOrder = {
          ...dbNow.orders[idx],
          id: cleanId,
          status: nextStatus,
          updatedAt: new Date().toISOString()
        };
        dbNow.orders[idx] = updatedOrder;
        saveDB(dbNow);

        await pushToSheet(
          "updateOrderStatus",
          { ...updatedOrder, orderId: cleanId, isUpdate: true, upsert: true },
          `Order ${cleanId} updated to "${nextStatus}".`
        );
      });
    });

    tbody.querySelectorAll(".js-edit-ord").forEach(btn => {
      btn.addEventListener("click", () => {
        const cleanId = String(btn.dataset.id || "").trim();
        const ord = getDB().orders.find(x => String(x.id).trim() === cleanId);
        if (!ord || !orderForm) return;

        isOrderTotalManual = true;
        document.getElementById("orderIdInput").value = ord.id;
        if (orderSourceEnquiryIdInput) {
          orderSourceEnquiryIdInput.value = getLinkedEnquiryId(ord);
        }
        orderForm.elements.customerName.value = ord.customerName || "";
        orderForm.elements.mobile.value = ord.mobile || "";
        orderForm.elements.product.value = ord.product || "";
        orderForm.elements.quantity.value = ord.quantity || 1;
        orderForm.elements.unit.value = ord.unit || "Kg";
        orderForm.elements.total.value = ord.total ?? 0;
        orderForm.elements.city.value = ord.city || "";
        orderForm.elements.status.value = normalizeOrderStatus(ord.status);

        const heading = document.getElementById("orderFormHeading");
        if (heading) heading.textContent = `✏️ Editing Order: ${ord.id}`;
        orderForm.scrollIntoView({ behavior: "smooth" });
      });
    });

    tbody.querySelectorAll(".js-del-ord").forEach(btn => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this order record?")) return;
        const dbNow = getDB();
        const cleanId = String(btn.dataset.id || "").trim();
        dbNow.orders = dbNow.orders.filter(x => String(x.id).trim() !== cleanId);
        saveDB(dbNow);
        await pushToSheet("deleteOrder", { id: cleanId }, "Order deleted.");
      });
    });
  }

  // =========================================================================
  // 7. CUSTOMERS DIRECTORY
  // =========================================================================
  document.getElementById("adminCustomerSearch")?.addEventListener("input", () => renderCustomersTable(getDB()));

  function renderCustomersTable(db) {
    const tbody = document.getElementById("adminCustomersTableBody");
    if (!tbody) return;
    const q = String(document.getElementById("adminCustomerSearch")?.value || "").trim().toLowerCase();
    const list = db.customers.filter(c =>
      !q || String(c.name || "").toLowerCase().includes(q) || String(c.mobile || "").includes(q)
    );

    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="5">No customer profiles saved yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map(c => `
      <tr>
        <td><strong>${escapeHtml(c.name || "Customer")}</strong><br><small>${escapeHtml(c.customerType || "Individual")}</small></td>
        <td>+91 ${escapeHtml(c.mobile)}</td>
        <td>${escapeHtml(c.city || "-")} ${c.pincode ? `- ${escapeHtml(c.pincode)}` : ""}</td>
        <td>${escapeHtml(c.address || "-")}</td>
        <td>
          <button type="button" class="admin-mini-btn is-danger js-del-cust" data-mobile="${escapeHtml(c.mobile)}">Remove</button>
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll(".js-del-cust").forEach(btn => {
      btn.addEventListener("click", async () => {
        if (!confirm("Remove this customer record?")) return;
        const db = getDB();
        db.customers = db.customers.filter(x => String(x.mobile) !== btn.dataset.mobile);
        saveDB(db);
        await pushToSheet("deleteCustomer", { mobile: btn.dataset.mobile }, "Customer removed.");
      });
    });
  }

  // =========================================================================
  // 8. CULTIVATION BATCHES & EXPENSES
  // =========================================================================
  const batchForm = document.getElementById("adminBatchForm");
  if (batchForm) {
    batchForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(batchForm);
      const db = getDB();
      const id = String(fd.get("id") || "").trim() || generateUniqueRecordId("BAT", db.batches);
      const batch = {
        id,
        batchCode: String(fd.get("batchCode") || "").trim(),
        spawnDate: String(fd.get("spawnDate") || "").trim(),
        bags: Number(fd.get("bags")) || 0,
        yieldKg: Number(fd.get("yieldKg")) || 0,
        status: String(fd.get("status") || "Incubation").trim(),
        notes: String(fd.get("notes") || "").trim()
      };
      const idx = db.batches.findIndex(b => String(b.id) === id);
      if (idx > -1) db.batches[idx] = batch;
      else db.batches.unshift(batch);
      saveDB(db);
      batchForm.reset();
      document.getElementById("batchIdInput").value = "";
      await pushToSheet("saveBatch", batch, `Batch ${batch.batchCode} saved!`);
    });

    document.getElementById("resetBatchFormBtn")?.addEventListener("click", () => {
      batchForm.reset();
      document.getElementById("batchIdInput").value = "";
    });
  }

  function renderBatchesTable(db) {
    const tbody = document.getElementById("adminBatchesTableBody");
    if (!tbody) return;
    if (!db.batches.length) {
      tbody.innerHTML = `<tr><td colspan="6">No cultivation batches logged yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = db.batches.map(b => `
      <tr>
        <td><strong>${escapeHtml(b.batchCode)}</strong><br><small>${escapeHtml(b.notes || "")}</small></td>
        <td>${escapeHtml(b.spawnDate)}</td>
        <td>${b.bags}</td>
        <td><strong>${b.yieldKg} Kg</strong></td>
        <td><span class="status-pill pill-incubation">${escapeHtml(b.status)}</span></td>
        <td>
          <div class="admin-row-actions">
            <button type="button" class="admin-mini-btn is-gold js-edit-bat" data-id="${escapeHtml(b.id)}">Edit</button>
            <button type="button" class="admin-mini-btn is-danger js-del-bat" data-id="${escapeHtml(b.id)}">Delete</button>
          </div>
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll(".js-edit-bat").forEach(btn => {
      btn.addEventListener("click", () => {
        const b = getDB().batches.find(x => String(x.id) === btn.dataset.id);
        if (!b || !batchForm) return;
        document.getElementById("batchIdInput").value = b.id;
        batchForm.elements.batchCode.value = b.batchCode || "";
        batchForm.elements.spawnDate.value = b.spawnDate || "";
        batchForm.elements.bags.value = b.bags || 0;
        batchForm.elements.yieldKg.value = b.yieldKg || 0;
        batchForm.elements.status.value = b.status || "Incubation";
        batchForm.elements.notes.value = b.notes || "";
      });
    });

    tbody.querySelectorAll(".js-del-bat").forEach(btn => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this batch?")) return;
        const db = getDB();
        db.batches = db.batches.filter(x => String(x.id) !== btn.dataset.id);
        saveDB(db);
        await pushToSheet("deleteBatch", { id: btn.dataset.id }, "Batch deleted.");
      });
    });
  }

  const expenseForm = document.getElementById("adminExpenseForm");
  if (expenseForm) {
    expenseForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(expenseForm);
      const db = getDB();
      const exp = {
        id: generateUniqueRecordId("EXP", db.expenses),
        title: String(fd.get("title") || "").trim(),
        category: String(fd.get("category") || "").trim(),
        amount: Number(fd.get("amount")) || 0,
        date: String(fd.get("date") || new Date().toISOString().slice(0, 10)).trim()
      };
      db.expenses.unshift(exp);
      saveDB(db);
      expenseForm.reset();
      await pushToSheet("addExpense", exp, "Expense added!");
    });
  }

  function renderExpensesTable(db) {
    const tbody = document.getElementById("adminExpensesTableBody");
    if (!tbody) return;
    if (!db.expenses.length) {
      tbody.innerHTML = `<tr><td colspan="5">No expenses recorded yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = db.expenses.map(ex => `
      <tr>
        <td>${escapeHtml(ex.date)}</td>
        <td><strong>${escapeHtml(ex.title)}</strong></td>
        <td>${escapeHtml(ex.category)}</td>
        <td><strong>₹${Number(ex.amount || 0).toLocaleString("en-IN")}</strong></td>
        <td><button type="button" class="admin-mini-btn is-danger js-del-exp" data-id="${escapeHtml(ex.id)}">Delete</button></td>
      </tr>
    `).join("");

    tbody.querySelectorAll(".js-del-exp").forEach(btn => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this expense?")) return;
        const db = getDB();
        db.expenses = db.expenses.filter(x => String(x.id) !== btn.dataset.id);
        saveDB(db);
        await pushToSheet("deleteExpense", { id: btn.dataset.id }, "Expense deleted.");
      });
    });
  }

  // =========================================================================
  // 9. SETTINGS & ADMIN PASSWORD
  // =========================================================================
  const settingsForm = document.getElementById("adminSettingsForm");
  function populateSettingsForm(db) {
    if (!settingsForm || !db.settings) return;
    const s = db.settings;
    settingsForm.elements.businessName.value = s.businessName || "";
    settingsForm.elements.phone.value = s.phone || "";
    settingsForm.elements.whatsapp.value = s.whatsapp || "";
    settingsForm.elements.email.value = s.email || "";
    settingsForm.elements.address.value = s.address || "";
    settingsForm.elements.hours.value = s.hours || "";
    settingsForm.elements.mapsUrl.value = s.mapsUrl || "";
  }

  if (settingsForm) {
    settingsForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(settingsForm);
      const db = getDB();
      db.settings = {
        ...db.settings,
        businessName: String(fd.get("businessName") || "").trim(),
        phone: String(fd.get("phone") || "").trim(),
        whatsapp: String(fd.get("whatsapp") || "").replace(/\D/g, ""),
        email: String(fd.get("email") || "").trim(),
        address: String(fd.get("address") || "").trim(),
        hours: String(fd.get("hours") || "").trim(),
        mapsUrl: String(fd.get("mapsUrl") || "").trim()
      };
      saveDB(db);
      await pushToSheet("saveSettings", db.settings, "Website contact & business settings saved!");
    });
  }

  const passForm = document.getElementById("adminPasswordForm");
  if (passForm) {
    passForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(passForm);
      const p1 = String(fd.get("newPass") || "");
      const p2 = String(fd.get("confirmPass") || "");
      if (p1 !== p2) {
        showAdminAlert("Passwords do not match!", true);
        return;
      }
      localStorage.setItem("sking_admin_pass", p1);
      passForm.reset();
      showAdminAlert("Admin login password updated successfully!");
    });
  }

  // =========================================================================
  // 10. MASTER DASHBOARD & GROSS REVENUE BREAKDOWN RENDERER
  // =========================================================================
  function resolveSalesCategoryBucket(orderItem, db) {
    const prodName = String((orderItem && orderItem.product) || "").trim();
    const prodLower = prodName.toLowerCase();

    const matchedOffer = (db.specialOffers || []).find(o => {
      const oName = String((o && o.name) || "").trim().toLowerCase();
      return oName && (prodLower === oName || prodLower.includes(oName));
    });
    if (matchedOffer || /\boffer\b|\bcombo\b|\bdeal\b/i.test(prodName)) {
      return "Offer";
    }

    const matchedProd = (db.products || []).find(p => {
      const pName = String((p && p.name) || "").trim().toLowerCase();
      return pName && (prodLower === pName || prodLower.includes(pName));
    });

    const rawCat = String((matchedProd && matchedProd.category) || "").trim();
    const rawLower = rawCat.toLowerCase();

    if (rawLower.includes("fresh") || prodLower.includes("fresh")) {
      return "Fresh Mushroom";
    }
    if (rawLower.includes("dry") || prodLower.includes("dry")) {
      return "Dry Mushroom";
    }
    if (rawLower.includes("powder") || prodLower.includes("powder")) {
      return "Mushroom Powder";
    }
    if (rawCat) {
      return rawCat;
    }
    return "Fresh Mushroom";
  }

  function renderRevenueBreakdown(db, revenue, totalExp) {
    const netProfit = revenue - totalExp;
    const marginPct = revenue > 0 ? Math.round((netProfit / revenue) * 100) : 0;

    const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setEl("revGrossSales", `₹${revenue.toLocaleString("en-IN")}`);
    setEl("revTotalExpense", `₹${totalExp.toLocaleString("en-IN")}`);
    setEl("revNetProfit", `₹${netProfit.toLocaleString("en-IN")}`);
    setEl("revProfitMargin", `${marginPct}%`);

    const netProfitEl = document.getElementById("revNetProfit");
    if (netProfitEl) {
      netProfitEl.classList.remove("is-green", "is-red");
      netProfitEl.classList.add(netProfit >= 0 ? "is-green" : "is-red");
    }

    const catStats = new Map();
    const ensureCat = (catName, unit = "Kg") => {
      const clean = String(catName || "").trim();
      if (!clean) return null;
      if (!catStats.has(clean)) {
        catStats.set(clean, { category: clean, amount: 0, orders: 0, qty: 0, unit });
      }
      return catStats.get(clean);
    };

    SALES_BREAKDOWN_CATEGORIES.forEach(c => ensureCat(c, "Kg"));
    getActiveCategories(db).forEach(c => ensureCat(c, "Kg"));

    const prodStats = new Map();
    const statusStats = new Map();
    ORDER_STATUS_LIST.forEach(st => statusStats.set(st, { count: 0, amount: 0 }));

    let overallActiveOrders = 0;
    let overallSoldUnits = 0;

    (db.orders || []).forEach(o => {
      const st = normalizeOrderStatus(o.status);
      const amt = Math.max(0, Number(o.total) || 0);
      const qty = Math.max(0, Number(o.quantity) || 0);
      const unit = String(o.unit || "Kg").trim();
      const prodName = String(o.product || "Item").trim() || "Item";

      const stEntry = statusStats.get(st) || { count: 0, amount: 0 };
      stEntry.count += 1;
      stEntry.amount += amt;
      statusStats.set(st, stEntry);

      if (st === "Cancelled") return;

      overallActiveOrders += 1;
      overallSoldUnits += qty;

      const catName = resolveSalesCategoryBucket(o, db);
      const cEntry = ensureCat(catName, unit);
      if (cEntry) {
        cEntry.amount += amt;
        cEntry.orders += 1;
        cEntry.qty += qty;
        if (unit) cEntry.unit = unit;
      }

      const pEntry = prodStats.get(prodName) || { name: prodName, amount: 0, orders: 0, qty: 0, unit };
      pEntry.amount += amt;
      pEntry.orders += 1;
      pEntry.qty += qty;
      prodStats.set(prodName, pEntry);
    });

    const catListEl = document.getElementById("dashCategorySalesList");
    if (catListEl) {
      const sortedCats = [...catStats.values()].sort((a, b) => {
        if (b.amount !== a.amount) return b.amount - a.amount;
        const idxA = SALES_BREAKDOWN_CATEGORIES.indexOf(a.category);
        const idxB = SALES_BREAKDOWN_CATEGORIES.indexOf(b.category);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return a.category.localeCompare(b.category);
      });

      const categoryRowsHtml = sortedCats.map(c => {
        const sharePct = revenue > 0 ? Math.min(100, Math.round((c.amount / revenue) * 100)) : 0;
        const badgeLabel = c.category === "Offer" ? "🏷️ Offer (Special Offers)" : `🍄 ${c.category}`;
        return `
          <div class="admin-cat-sale-item">
            <div class="admin-cat-sale-top">
              <strong>${escapeHtml(badgeLabel)}</strong>
              <strong>₹${c.amount.toLocaleString("en-IN")} <span class="admin-cat-sale-meta">(${sharePct}%)</span></strong>
            </div>
            <div class="admin-progress-track">
              <div class="admin-progress-fill" style="width:${sharePct}%"></div>
            </div>
            <div class="admin-cat-sale-meta">${c.orders} orders • ${c.qty} ${escapeHtml(c.unit)} sold</div>
          </div>
        `;
      }).join("");

      const overallRowHtml = `
        <div class="admin-cat-overall-row">
          <div>
            <strong>💰 Overall Sales (All Categories)</strong>
            <small>${overallActiveOrders} active orders • ${overallSoldUnits} total units sold • 100%</small>
          </div>
          <strong class="admin-cat-overall-amt">₹${revenue.toLocaleString("en-IN")}</strong>
        </div>
      `;

      catListEl.innerHTML = `${categoryRowsHtml}${overallRowHtml}`;
    }

    const statusBody = document.getElementById("dashOrderStatusBreakdownBody");
    if (statusBody) {
      statusBody.innerHTML = ORDER_STATUS_LIST.map(st => {
        const entry = statusStats.get(st) || { count: 0, amount: 0 };
        return `
          <tr>
            <td><strong>${escapeHtml(st)}</strong></td>
            <td>${entry.count}</td>
            <td><strong>₹${entry.amount.toLocaleString("en-IN")}</strong></td>
          </tr>
        `;
      }).join("");
    }

    const topProdEl = document.getElementById("dashTopProductsList");
    if (topProdEl) {
      const sortedProds = [...prodStats.values()].sort((a, b) => b.amount - a.amount).slice(0, 4);
      if (!sortedProds.length) {
        topProdEl.innerHTML = `<small class="admin-head-hint">No product sales data yet.</small>`;
      } else {
        topProdEl.innerHTML = sortedProds.map(p => `
          <div class="admin-top-prod-row">
            <span><strong>${escapeHtml(p.name)}</strong> <small>(${p.qty} ${escapeHtml(p.unit)})</small></span>
            <strong>₹${p.amount.toLocaleString("en-IN")}</strong>
          </div>
        `).join("");
      }
    }
  }

  function renderAllAdminModules(db) {
    if (!db) return;
    const activeCats = getActiveCategories(db);
    const allowedSet = new Set(activeCats.map(c => c.toLowerCase()));
    const validProds = db.products.filter(p => allowedSet.has(String((p && p.category) || "").trim().toLowerCase()));
    const activeProds = validProds.filter(p => String(p.status || "Active").toLowerCase() === "active");
    const totalStock = activeProds.reduce((s, p) => s + (Number(p.stock) || 0), 0);
    const pendingEnq = db.enquiries.filter(e => normalizeEnquiryStatus(e.status) === "New").length;
    const activeOrders = db.orders.filter(o => normalizeOrderStatus(o.status) !== "Cancelled");
    const revenue = activeOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const totalExp = db.expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);

    const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setEl("kpiProducts", activeProds.length);
    setEl("kpiStock", totalStock);
    setEl("kpiPendingEnq", pendingEnq);
    setEl("kpiOrders", db.orders.length);
    setEl("kpiSales", `₹${revenue.toLocaleString("en-IN")}`);
    setEl("kpiExpense", `₹${totalExp.toLocaleString("en-IN")}`);

    const recEnqBody = document.getElementById("dashRecentEnquiriesBody");
    if (recEnqBody) {
      const topEnq = db.enquiries.slice(0, 5);
      recEnqBody.innerHTML = topEnq.length
        ? topEnq.map(e => {
            const st = normalizeEnquiryStatus(e.status);
            const pillClass = st === "Done" || st === "Confirmed" ? "pill-active" : (st === "Cancelled" ? "pill-inactive" : "pill-new");
            return `<tr><td><strong>${escapeHtml(e.name)}</strong><br><small>${escapeHtml(e.mobile)}</small></td><td>${escapeHtml(e.product)} (${e.quantity})</td><td><span class="status-pill ${pillClass}">${escapeHtml(st)}</span></td></tr>`;
          }).join("")
        : `<tr><td colspan="3">No enquiries yet.</td></tr>`;
    }

    const stockWatchBody = document.getElementById("dashStockWatchBody");
    if (stockWatchBody) {
      stockWatchBody.innerHTML = validProds.slice(0, 6).map(p => `<tr><td>${escapeHtml(p.name)}</td><td>₹${p.price}/${escapeHtml(p.unit)}</td><td><strong>${p.stock}</strong></td></tr>`).join("");
    }

    renderRevenueBreakdown(db, revenue, totalExp);
    syncOrderSuggestions(db);
    renderUserActivity(db);
    renderCategoryChips(db);
    renderProductsTable(db);
    renderSpecialOffersTable(db);
    renderGalleryTable(db);
    renderEnquiriesTable(db);
    renderOrdersTable(db);
    renderCustomersTable(db);
    renderBatchesTable(db);
    renderExpensesTable(db);
    populateSettingsForm(db);
  }

  window.addEventListener("skingDataReady", (e) => renderAllAdminModules(e.detail));
  renderAllAdminModules(getDB());

  if (typeof API !== "undefined" && typeof API.request === "function") {
    API.request("getAllData", {}, (freshDB) => saveDB(freshDB));
  }
});