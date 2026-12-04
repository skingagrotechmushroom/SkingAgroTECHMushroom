/**
 * SKING AGROTECH - Full Admin CRUD & Google Sheet Sync Controller (js/admin.js)
 * Preserves existing admin login session check & API.request integration.
 * Restricts product categories to: Fresh Mushroom, Dry Mushroom, Mushroom Powder
 * with Admin Add / Remove category management across Products & Offers.
 */
document.addEventListener("DOMContentLoaded", () => {
  // 1. Existing Admin Session Guard (Unchanged)
  const session = JSON.parse(localStorage.getItem("sking_user_session") || "null");
  if (!session || session.role !== "admin") {
    window.location.href = "login.html";
    return;
  }

  const FALLBACK_IMG = "./images/fresh-oyster.jpg";
  const ALLOWED_PRODUCT_CATEGORIES = [
    "Fresh Mushroom",
    "Dry Mushroom",
    "Mushroom Powder"
  ];

  const TAB_TITLES = {
    tabDashboard: "Dashboard Overview",
    tabUserActivity: "User Activity & Analytics",
    tabProducts: "Products Catalog Manager",
    tabOffers: "Default & Special Offers Manager",
    tabGallery: "Gallery Photos & Videos Manager",
    tabEnquiries: "Customer & Bulk Enquiries",
    tabOrders: "Confirmed Orders Ledger",
    tabCustomers: "Customers Directory",
    tabBatches: "Cultivation Batches",
    tabExpenses: "Farm Expenses Ledger",
    tabSettings: "Business & Website Settings"
  };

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

  function getIdentifiedEventsOnly(rawList) {
    const list = Array.isArray(rawList) ? rawList : [];
    return list.filter(ev => {
      if (!ev || typeof ev !== "object") return false;
      const digits = String(ev.mobile || ev.phone || ev.customerMobile || ev.customer_mobile || "").replace(/\D/g, "");
      return digits.length >= 10;
    });
  }

  function getDB() {
    const cached = (typeof API !== "undefined" && typeof API.getCachedData === "function")
      ? API.getCachedData()
      : null;
    const base = cached || ((typeof API !== "undefined" && typeof API.getLocalDB === "function") ? API.getLocalDB() : {});
    if (!Array.isArray(base.products)) base.products = [];
    if (!Array.isArray(base.defaultOffers)) {
      base.defaultOffers = typeof window.getDefaultOffersList === "function" ? window.getDefaultOffersList() : [];
    }
    if (!Array.isArray(base.enquiries)) base.enquiries = [];
    if (!Array.isArray(base.orders)) base.orders = [];
    if (!Array.isArray(base.customers)) base.customers = [];
    if (!Array.isArray(base.batches)) base.batches = [];
    if (!Array.isArray(base.expenses)) base.expenses = [];
    if (!Array.isArray(base.gallery)) base.gallery = [];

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

    // Keep only products belonging to the configured/allowed categories
    const allowedSet = new Set(activeCats.map(c => c.toLowerCase()));
    base.products = base.products.filter(p => allowedSet.has(String((p && p.category) || "").trim().toLowerCase()));

    return base;
  }

  function saveDB(nextDB) {
    if (nextDB && nextDB.settings && Array.isArray(nextDB.settings.productCategories)) {
      const allowedSet = new Set(nextDB.settings.productCategories.map(c => String(c).trim().toLowerCase()));
      nextDB.products = (nextDB.products || []).filter(p => allowedSet.has(String((p && p.category) || "").trim().toLowerCase()));
    }
    if (typeof API !== "undefined" && typeof API.setCachedData === "function") {
      API.setCachedData(nextDB);
    }
    if (typeof window.saveDefaultOffersList === "function" && Array.isArray(nextDB.defaultOffers)) {
      window.saveDefaultOffersList(nextDB.defaultOffers);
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

  // Sidebar Navigation & Mobile Drawer
  const sidebar = document.getElementById("adminSidebar");
  const navBtns = document.querySelectorAll(".admin-nav-btn[data-tab]");
  const panels = document.querySelectorAll(".admin-tab-panel");

  function switchTab(targetId) {
    navBtns.forEach(b => b.classList.toggle("active", b.dataset.tab === targetId));
    panels.forEach(p => {
      if (p.id === targetId) p.classList.remove("admin-panel-hidden");
      else p.classList.add("admin-panel-hidden");
    });
    const heading = document.getElementById("adminTopTitle");
    if (heading && TAB_TITLES[targetId]) heading.textContent = TAB_TITLES[targetId];
    if (sidebar) sidebar.classList.remove("is-open");
  }

  navBtns.forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll("[data-jump-tab]").forEach(btn => {
    btn.addEventListener("click", () => switchTab(btn.dataset.jumpTab));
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
  const offerForm = document.getElementById("adminOfferForm");
  const offerCategorySelectEl = offerForm ? offerForm.elements.category : null;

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

  function syncOfferCategorySelect(db, preferredValue = "") {
    populateSelectWithCategories(offerCategorySelectEl, db, preferredValue);
  }

  function renderCategoryChips(db) {
    const wrap = document.getElementById("adminCategoryChipsList");
    const cats = getActiveCategories(db);
    syncProductCategorySelect(db);
    syncOfferCategorySelect(db);

    if (!wrap) return;
    if (!cats.length) {
      wrap.innerHTML = `<small>No categories active. Add a category below.</small>`;
      return;
    }

    wrap.innerHTML = cats.map(cat => `
      <span class="sking-cat-chip" style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:#eef7ee;color:#143627;border:1px solid #c5dfc7;font-size:13px;font-weight:600;">
        <span>${escapeHtml(cat)}</span>
        <button
          type="button"
          class="js-remove-category"
          data-category="${escapeHtml(cat)}"
          title="Remove category"
          style="border:none;background:transparent;color:#b91c1c;font-weight:700;cursor:pointer;padding:0 2px;font-size:14px;line-height:1;"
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
      syncOfferCategorySelect(nextDB, val);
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
      const id = existingId || `PROD${Date.now().toString().slice(-4)}`;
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
  // 3. DEFAULT & SPECIAL OFFERS CRUD
  // =========================================================================
  if (offerForm) {
    offerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(offerForm);
      const db = getDB();
      const activeCats = getActiveCategories(db);
      const chosenCat = String(fd.get("category") || "").trim();
      const canonicalCat = activeCats.find(c => c.toLowerCase() === chosenCat.toLowerCase()) || activeCats[0] || "";
      const existingId = String(fd.get("id") || "").trim();
      const id = existingId || `DEF-${Date.now().toString().slice(-3)}`;
      const imgVal = String(fd.get("image") || FALLBACK_IMG).trim() || FALLBACK_IMG;

      const item = {
        id,
        name: String(fd.get("name") || "").trim(),
        offerTag: String(fd.get("offerTag") || "Special Offer").trim(),
        badge: String(fd.get("offerTag") || "Special Offer").trim(),
        category: canonicalCat,
        price: Number(fd.get("price")) || 0,
        mrp: Number(fd.get("mrp")) || 0,
        unit: String(fd.get("unit") || "Kg").trim(),
        stock: Number(fd.get("stock")) || 0,
        availability: Number(fd.get("stock")) > 0 ? "In Stock" : "Out of Stock",
        status: String(fd.get("status") || "Active").trim(),
        image: imgVal,
        imageUrl: imgVal,
        description: String(fd.get("description") || "").trim()
      };

      const idx = db.defaultOffers.findIndex(o => String(o.id) === id);
      if (idx > -1) db.defaultOffers[idx] = item;
      else db.defaultOffers.unshift(item);

      saveDB(db);
      offerForm.reset();
      document.getElementById("offerIdInput").value = "";
      document.getElementById("offerFormHeading").textContent = "🏷️ Add / Edit Home & Special Offer";
      syncOfferCategorySelect(db);
      await pushToSheet("saveDefaultOffer", item, `Offer "${item.name}" updated!`);
    });

    document.getElementById("resetOfferFormBtn")?.addEventListener("click", () => {
      offerForm.reset();
      document.getElementById("offerIdInput").value = "";
      document.getElementById("offerFormHeading").textContent = "🏷️ Add / Edit Home & Special Offer";
      syncOfferCategorySelect(getDB());
    });
  }

  function renderOffersTable(db) {
    const tbody = document.getElementById("adminOffersTableBody");
    if (!tbody) return;
    if (!db.defaultOffers.length) {
      tbody.innerHTML = `<tr><td colspan="6">No offers configured yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = db.defaultOffers.map(o => `
      <tr>
        <td><img src="${escapeHtml(o.image || FALLBACK_IMG)}" alt="" class="admin-offer-preview-thumb" onerror="this.src='${FALLBACK_IMG}'"></td>
        <td><strong>${escapeHtml(o.name)}</strong><br><small>🏷️ ${escapeHtml(o.offerTag || o.badge || "Offer")}</small></td>
        <td><strong>₹${o.price}</strong> / ${escapeHtml(o.unit)} ${o.mrp > o.price ? `<del>₹${o.mrp}</del>` : ""}</td>
        <td>${o.stock}</td>
        <td><span class="status-pill ${String(o.status).toLowerCase() === "active" ? "pill-active" : "pill-inactive"}">${escapeHtml(o.status || "Active")}</span></td>
        <td>
          <div class="admin-row-actions">
            <button type="button" class="admin-mini-btn is-gold js-edit-offer" data-id="${escapeHtml(o.id)}">Edit</button>
            <button type="button" class="admin-mini-btn is-danger js-del-offer" data-id="${escapeHtml(o.id)}">Delete</button>
          </div>
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll(".js-edit-offer").forEach(btn => {
      btn.addEventListener("click", () => {
        const dbNow = getDB();
        const off = dbNow.defaultOffers.find(x => String(x.id) === btn.dataset.id);
        if (!off || !offerForm) return;
        document.getElementById("offerIdInput").value = off.id;
        offerForm.elements.name.value = off.name || "";
        offerForm.elements.offerTag.value = off.offerTag || off.badge || "";
        syncOfferCategorySelect(dbNow, off.category || "");
        offerForm.elements.price.value = off.price || 0;
        offerForm.elements.mrp.value = off.mrp || "";
        offerForm.elements.unit.value = off.unit || "Kg";
        offerForm.elements.stock.value = off.stock ?? 0;
        offerForm.elements.status.value = off.status || "Active";
        offerForm.elements.image.value = off.image || FALLBACK_IMG;
        offerForm.elements.description.value = off.description || "";
        document.getElementById("offerFormHeading").textContent = `✏️ Editing Offer: ${off.name}`;
        offerForm.scrollIntoView({ behavior: "smooth" });
      });
    });

    tbody.querySelectorAll(".js-del-offer").forEach(btn => {
      btn.addEventListener("click", async () => {
        if (!confirm("Remove this offer?")) return;
        const db = getDB();
        db.defaultOffers = db.defaultOffers.filter(x => String(x.id) !== btn.dataset.id);
        saveDB(db);
        await pushToSheet("deleteDefaultOffer", { id: btn.dataset.id }, "Offer removed.");
      });
    });
  }

  // =========================================================================
  // 4. GALLERY PHOTOS & VIDEOS CRUD
  // =========================================================================
  const galleryForm = document.getElementById("adminGalleryForm");
  if (galleryForm) {
    galleryForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(galleryForm);
      const db = getDB();
      const existingId = String(fd.get("id") || "").trim();
      const id = existingId || `GAL${Date.now().toString().slice(-4)}`;

      const photo = {
        id,
        title: String(fd.get("title") || "").trim(),
        category: String(fd.get("category") || "Farm").trim(),
        url: String(fd.get("url") || "").trim(),
        status: String(fd.get("status") || "Active").trim()
      };

      const idx = db.gallery.findIndex(g => String(g.id) === id);
      if (idx > -1) db.gallery[idx] = photo;
      else db.gallery.unshift(photo);

      saveDB(db);
      galleryForm.reset();
      document.getElementById("galIdInput").value = "";
      await pushToSheet("saveGallery", photo, "Gallery photo saved!");
    });
  }

  const videoForm = document.getElementById("adminVideoForm");
  if (videoForm) {
    videoForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(videoForm);
      const db = getDB();
      const vid = {
        id: `VID${Date.now().toString().slice(-4)}`,
        title: String(fd.get("title") || "").trim(),
        src: String(fd.get("src") || "").trim(),
        poster: String(fd.get("poster") || "").trim(),
        caption: String(fd.get("caption") || "").trim()
      };
      db.galleryMedia.videos.unshift(vid);
      saveDB(db);
      videoForm.reset();
      await pushToSheet("saveGalleryVideo", vid, "Video reel added to website!");
    });
  }

  function renderGalleryTable(db) {
    const tbody = document.getElementById("adminGalleryTableBody");
    if (!tbody) return;
    const rows = [
      ...db.gallery.map(g => ({ ...g, mediaType: "Photo" })),
      ...db.galleryMedia.videos.map(v => ({ id: v.id, title: v.title, category: "Video Reel", url: v.poster || FALLBACK_IMG, status: "Active", mediaType: "Video" }))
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
        document.getElementById("galIdInput").value = g.id;
        galleryForm.elements.title.value = g.title || "";
        galleryForm.elements.category.value = g.category || "Farm";
        galleryForm.elements.url.value = g.url || "";
        galleryForm.elements.status.value = g.status || "Active";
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
        await pushToSheet("deleteGallery", { id: btn.dataset.id, type: btn.dataset.type }, "Media deleted.");
      });
    });
  }

  // =========================================================================
  // 5. ENQUIRIES DESK (UPDATE STATUS, CONVERT TO ORDER, DELETE)
  // =========================================================================
  document.getElementById("adminEnqStatusFilter")?.addEventListener("change", () => renderEnquiriesTable(getDB()));
  document.getElementById("adminEnqSearch")?.addEventListener("input", () => renderEnquiriesTable(getDB()));

  function renderEnquiriesTable(db) {
    const tbody = document.getElementById("adminEnquiriesTableBody");
    if (!tbody) return;
    const statusF = document.getElementById("adminEnqStatusFilter")?.value || "ALL";
    const q = String(document.getElementById("adminEnqSearch")?.value || "").trim().toLowerCase();

    const filtered = db.enquiries.filter(e => {
      if (statusF !== "ALL" && String(e.status || "New") !== statusF) return false;
      if (!q) return true;
      return [e.id, e.name, e.mobile, e.city, e.product].join(" ").toLowerCase().includes(q);
    });

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="7">No customer enquiries match this filter.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(e => `
      <tr>
        <td><strong>${escapeHtml(e.id)}</strong><br><small>${escapeHtml(String(e.date || "").slice(0, 10))}</small></td>
        <td><strong>${escapeHtml(e.name)}</strong><br><a href="tel:+91${escapeHtml(e.mobile)}">+91 ${escapeHtml(e.mobile)}</a></td>
        <td>${escapeHtml(e.city || "-")}<br><small>${escapeHtml(e.address || "")}</small></td>
        <td><strong>${escapeHtml(e.product)}</strong><br>${e.quantity} ${escapeHtml(e.unit || "Kg")}</td>
        <td>${escapeHtml(e.type || "Regular")}<br><small>${escapeHtml(e.notes || "-")}</small></td>
        <td>
          <select class="form-control admin-compact-select js-enq-status" data-id="${escapeHtml(e.id)}">
            ${["New", "Contacted", "Confirmed", "Cancelled"].map(st => `<option value="${st}" ${(e.status || "New") === st ? "selected" : ""}>${st}</option>`).join("")}
          </select>
        </td>
        <td>
          <div class="admin-row-actions">
            <button type="button" class="admin-mini-btn is-gold js-convert-enq" data-id="${escapeHtml(e.id)}">✓ Convert Order</button>
            <button type="button" class="admin-mini-btn is-danger js-del-enq" data-id="${escapeHtml(e.id)}">Delete</button>
          </div>
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll(".js-enq-status").forEach(sel => {
      sel.addEventListener("change", async () => {
        const db = getDB();
        const enq = db.enquiries.find(x => String(x.id) === sel.dataset.id);
        if (!enq) return;
        enq.status = sel.value;
        saveDB(db);
        await pushToSheet("updateEnquiryStatus", { id: enq.id, status: sel.value }, `Enquiry ${enq.id} marked ${sel.value}.`);
      });
    });

    tbody.querySelectorAll(".js-convert-enq").forEach(btn => {
      btn.addEventListener("click", async () => {
        const db = getDB();
        const enq = db.enquiries.find(x => String(x.id) === btn.dataset.id);
        if (!enq) return;
        const matchedProd = db.products.find(p => String(p.name).toLowerCase() === String(enq.product).toLowerCase());
        const unitPrice = matchedProd ? Number(matchedProd.price) || 0 : 160;
        const newOrder = {
          id: `ORD${Date.now().toString().slice(-4)}`,
          date: new Date().toISOString().slice(0, 10),
          customerName: enq.name,
          mobile: enq.mobile,
          city: enq.city || "",
          product: enq.product,
          quantity: Number(enq.quantity) || 1,
          unit: enq.unit || "Kg",
          total: (Number(enq.quantity) || 1) * unitPrice,
          status: "Confirmed"
        };
        enq.status = "Confirmed";
        db.orders.unshift(newOrder);
        saveDB(db);
        await pushToSheet("addOrder", newOrder, `Converted to Confirmed Order ${newOrder.id}!`);
      });
    });

    tbody.querySelectorAll(".js-del-enq").forEach(btn => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this enquiry?")) return;
        const db = getDB();
        db.enquiries = db.enquiries.filter(x => String(x.id) !== btn.dataset.id);
        saveDB(db);
        await pushToSheet("deleteEnquiry", { id: btn.dataset.id }, "Enquiry deleted.");
      });
    });
  }

  // =========================================================================
  // 6. ORDERS LEDGER CRUD
  // =========================================================================
  const orderForm = document.getElementById("adminOrderForm");
  if (orderForm) {
    orderForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(orderForm);
      const db = getDB();
      const existingId = String(fd.get("id") || "").trim();
      const id = existingId || `ORD${Date.now().toString().slice(-4)}`;

      const orderObj = {
        id,
        date: new Date().toISOString().slice(0, 10),
        customerName: String(fd.get("customerName") || "").trim(),
        mobile: String(fd.get("mobile") || "").replace(/\D/g, "").slice(0, 10),
        product: String(fd.get("product") || "").trim(),
        quantity: Number(fd.get("quantity")) || 1,
        unit: String(fd.get("unit") || "Kg").trim(),
        total: Number(fd.get("total")) || 0,
        city: String(fd.get("city") || "").trim(),
        status: String(fd.get("status") || "Confirmed").trim()
      };

      const idx = db.orders.findIndex(o => String(o.id) === id);
      if (idx > -1) db.orders[idx] = { ...db.orders[idx], ...orderObj };
      else db.orders.unshift(orderObj);

      saveDB(db);
      orderForm.reset();
      document.getElementById("orderIdInput").value = "";
      await pushToSheet(idx > -1 ? "updateOrder" : "addOrder", orderObj, `Order ${id} saved!`);
    });
  }

  function renderOrdersTable(db) {
    const tbody = document.getElementById("adminOrdersTableBody");
    if (!tbody) return;
    if (!db.orders.length) {
      tbody.innerHTML = `<tr><td colspan="6">No confirmed orders yet.</td></tr>`;
      return;
    }

    tbody.innerHTML = db.orders.map(o => `
      <tr>
        <td><strong>${escapeHtml(o.id)}</strong><br><small>${escapeHtml(String(o.date || "").slice(0, 10))}</small></td>
        <td><strong>${escapeHtml(o.customerName)}</strong><br><small>+91 ${escapeHtml(o.mobile)} • ${escapeHtml(o.city || "")}</small></td>
        <td>${escapeHtml(o.product)} (${o.quantity} ${escapeHtml(o.unit || "Kg")})</td>
        <td><strong>₹${Number(o.total || 0).toLocaleString("en-IN")}</strong></td>
        <td>
          <select class="form-control admin-compact-select js-ord-status" data-id="${escapeHtml(o.id)}">
            ${["Confirmed", "Dispatched", "Delivered", "Cancelled"].map(st => `<option value="${st}" ${(o.status || "Confirmed") === st ? "selected" : ""}>${st}</option>`).join("")}
          </select>
        </td>
        <td>
          <div class="admin-row-actions">
            <button type="button" class="admin-mini-btn is-gold js-edit-ord" data-id="${escapeHtml(o.id)}">Edit</button>
            <button type="button" class="admin-mini-btn is-danger js-del-ord" data-id="${escapeHtml(o.id)}">Delete</button>
          </div>
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll(".js-ord-status").forEach(sel => {
      sel.addEventListener("change", async () => {
        const db = getDB();
        const ord = db.orders.find(x => String(x.id) === sel.dataset.id);
        if (!ord) return;
        ord.status = sel.value;
        saveDB(db);
        await pushToSheet("updateOrderStatus", { id: ord.id, status: sel.value }, `Order ${ord.id} updated to ${sel.value}.`);
      });
    });

    tbody.querySelectorAll(".js-edit-ord").forEach(btn => {
      btn.addEventListener("click", () => {
        const ord = getDB().orders.find(x => String(x.id) === btn.dataset.id);
        if (!ord || !orderForm) return;
        document.getElementById("orderIdInput").value = ord.id;
        orderForm.elements.customerName.value = ord.customerName || "";
        orderForm.elements.mobile.value = ord.mobile || "";
        orderForm.elements.product.value = ord.product || "";
        orderForm.elements.quantity.value = ord.quantity || 1;
        orderForm.elements.unit.value = ord.unit || "Kg";
        orderForm.elements.total.value = ord.total || 0;
        orderForm.elements.city.value = ord.city || "";
        orderForm.elements.status.value = ord.status || "Confirmed";
        orderForm.scrollIntoView({ behavior: "smooth" });
      });
    });

    tbody.querySelectorAll(".js-del-ord").forEach(btn => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this order record?")) return;
        const db = getDB();
        db.orders = db.orders.filter(x => String(x.id) !== btn.dataset.id);
        saveDB(db);
        await pushToSheet("deleteOrder", { id: btn.dataset.id }, "Order deleted.");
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
      const id = String(fd.get("id") || "").trim() || `BAT${Date.now().toString().slice(-4)}`;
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
        id: `EXP${Date.now().toString().slice(-4)}`,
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
  // 10. MASTER DASHBOARD RENDERER
  // =========================================================================
  function renderAllAdminModules(db) {
    if (!db) return;
    const activeCats = getActiveCategories(db);
    const allowedSet = new Set(activeCats.map(c => c.toLowerCase()));
    const validProds = db.products.filter(p => allowedSet.has(String((p && p.category) || "").trim().toLowerCase()));
    const activeProds = validProds.filter(p => String(p.status || "Active").toLowerCase() === "active");
    const totalStock = activeProds.reduce((s, p) => s + (Number(p.stock) || 0), 0);
    const pendingEnq = db.enquiries.filter(e => String(e.status || "New") === "New").length;
    const revenue = db.orders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const totalExp = db.expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);

    const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setEl("kpiProducts", activeProds.length);
    setEl("kpiStock", totalStock);
    setEl("kpiPendingEnq", pendingEnq);
    setEl("kpiOrders", db.orders.length);
    setEl("kpiSales", `₹${revenue.toLocaleString("en-IN")}`);
    setEl("kpiProfit", `₹${(revenue - totalExp).toLocaleString("en-IN")}`);

    const recEnqBody = document.getElementById("dashRecentEnquiriesBody");
    if (recEnqBody) {
      const topEnq = db.enquiries.slice(0, 5);
      recEnqBody.innerHTML = topEnq.length
        ? topEnq.map(e => `<tr><td><strong>${escapeHtml(e.name)}</strong><br><small>${escapeHtml(e.mobile)}</small></td><td>${escapeHtml(e.product)} (${e.quantity})</td><td><span class="status-pill pill-new">${escapeHtml(e.status || "New")}</span></td></tr>`).join("")
        : `<tr><td colspan="3">No enquiries yet.</td></tr>`;
    }

    const stockWatchBody = document.getElementById("dashStockWatchBody");
    if (stockWatchBody) {
      stockWatchBody.innerHTML = validProds.slice(0, 6).map(p => `<tr><td>${escapeHtml(p.name)}</td><td>₹${p.price}/${escapeHtml(p.unit)}</td><td><strong>${p.stock}</strong></td></tr>`).join("");
    }

    renderUserActivity(db);
    renderCategoryChips(db);
    renderProductsTable(db);
    renderOffersTable(db);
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
            