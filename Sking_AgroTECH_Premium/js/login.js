/**
 * SKING AGROTECH - Login, My Orders & Enhanced E-Commerce Profile Page (login.js)
 */
function initLoginPage(db) {
  const mobileInput = document.getElementById("loginMobile");
  const adminPassGroup = document.getElementById("adminPassGroup");
  const loginBtn = document.getElementById("loginSubmitBtn");
  const form = document.getElementById("loginForm");
  const dashboardBox = document.getElementById("customerDashboardBox");

  if (!form || !mobileInput) return;

  if (!mobileInput.dataset.digitsOnly) {
    mobileInput.dataset.digitsOnly = "1";
    mobileInput.addEventListener("input", () => {
      mobileInput.value = mobileInput.value.replace(/\D/g, "").slice(0, 10);
    });
  }

  const only10 = (v) => String(v ?? "").replace(/\D/g, "").slice(-10);
  const pickMobile = (obj) => {
    if (!obj || typeof obj !== "object") return "";
    return only10(
      obj.mobile ??
      obj.phone ??
      obj.customerMobile ??
      obj.customer_mobile ??
      obj.contact ??
      ""
    );
  };

  const adminMobile = only10(typeof CONFIG !== "undefined" ? CONFIG.ADMIN_MOBILE : "9890486189");
  const defaultAdminPass = (typeof CONFIG !== "undefined" && CONFIG.DEFAULT_ADMIN_PASS) ? CONFIG.DEFAULT_ADMIN_PASS : "admin123";
  const currency = (typeof CONFIG !== "undefined" && CONFIG.CURRENCY) ? CONFIG.CURRENCY : "₹";

  const getDB = () => {
    try {
      if (typeof API !== "undefined" && typeof API.getCachedData === "function") {
        const c = API.getCachedData();
        if (c && typeof c === "object") return c;
      }
    } catch (_) {}
    return db || {};
  };

  const setDB = (nextDB) => {
    try {
      if (typeof API !== "undefined" && typeof API.setCachedData === "function") {
        API.setCachedData(nextDB);
      }
    } catch (_) {}
  };

  const existingSession = JSON.parse(localStorage.getItem("sking_user_session") || "null");
  if (existingSession && existingSession.role === "customer" && existingSession.mobile) {
    showCustomerAccount(existingSession.mobile, getDB());
  }

  const refreshAllSheetDataForCustomer = async (mobile) => {
    if (typeof API === "undefined" || typeof API.request !== "function") return;
    const cleanMobile = only10(mobile);
    const applyAllData = (fresh) => {
      if (!fresh || typeof fresh !== "object") return;
      const current = getDB();
      const merged = {
        ...current,
        ...fresh,
        customers: Array.isArray(fresh.customers) ? fresh.customers : (current.customers || []),
        orders: Array.isArray(fresh.orders) ? fresh.orders : (current.orders || []),
        enquiries: Array.isArray(fresh.enquiries) ? fresh.enquiries : (current.enquiries || []),
        products: Array.isArray(fresh.products) ? fresh.products : (current.products || [])
      };
      setDB(merged);
      const sess = JSON.parse(localStorage.getItem("sking_user_session") || "null");
      if (sess && sess.role === "customer" && only10(sess.mobile) === cleanMobile) {
        showCustomerAccount(cleanMobile, merged);
      }
    };

    try {
      const r = API.request("getAllData", {}, applyAllData);
      if (r && typeof r.then === "function") {
        const awaited = await r;
        applyAllData(awaited);
      }
    } catch (_) {}
  };

  if (!window.__skingLoginDataListenerBound) {
    window.__skingLoginDataListenerBound = "1";
    window.addEventListener("skingDataReady", (ev) => {
      const sess = JSON.parse(localStorage.getItem("sking_user_session") || "null");
      if (sess && sess.role === "customer" && sess.mobile) {
        const nextData = (ev && ev.detail) ? ev.detail : getDB();
        showCustomerAccount(sess.mobile, nextData);
      }
    });
  }

  // Page load झाल्यावर customer session आधीच असेल तर ताजा sheet डेटा sync करा
  if (existingSession && existingSession.role === "customer" && existingSession.mobile) {
    refreshAllSheetDataForCustomer(existingSession.mobile);
  }

  const toggleAdminInput = () => {
    const val = only10(mobileInput.value);
    if (val && val === adminMobile) {
      if (adminPassGroup) {
        adminPassGroup.classList.remove("login-display-none");
        adminPassGroup.classList.add("login-display-block");
      }
      if (loginBtn) {
        loginBtn.textContent = "Admin Login →";
        loginBtn.className = "btn btn-accent btn-full";
      }
    } else {
      if (adminPassGroup) {
        adminPassGroup.classList.remove("login-display-block");
        adminPassGroup.classList.add("login-display-none");
      }
      if (loginBtn) {
        loginBtn.textContent = "Continue with Mobile Number";
        loginBtn.className = "btn btn-primary btn-full";
      }
    }
  };

  if (!mobileInput.dataset.loginBound) {
    mobileInput.dataset.loginBound = "1";
    mobileInput.addEventListener("input", toggleAdminInput);
    mobileInput.addEventListener("keyup", toggleAdminInput);
    mobileInput.addEventListener("change", toggleAdminInput);
  }
  toggleAdminInput();

  const submitLogin = async (e) => {
    if (e) e.preventDefault();
    const mobile = only10(mobileInput.value);
    const alertBox = document.getElementById("loginAlert");

    if (alertBox) {
      alertBox.className = "alert";
      alertBox.textContent = "";
    }

    if (!/^[6-9]\d{9}$/.test(mobile)) {
      if (alertBox) {
        alertBox.className = "alert alert-error";
        alertBox.textContent = "Enter a valid 10-digit mobile number.";
      }
      mobileInput.focus();
      return;
    }

    if (mobile === adminMobile) {
      const passEl = document.getElementById("adminPassword");
      if (adminPassGroup && adminPassGroup.classList.contains("login-display-none")) {
        adminPassGroup.classList.remove("login-display-none");
        adminPassGroup.classList.add("login-display-block");
        if (passEl) passEl.focus();
        return;
      }
      const pass = passEl ? String(passEl.value || "") : "";
      const savedPass = localStorage.getItem("sking_admin_pass") || defaultAdminPass;
      if (pass === savedPass) {
        localStorage.setItem("sking_user_session", JSON.stringify({ role: "admin", mobile }));
        window.location.href = "admin.html";
      } else {
        if (alertBox) {
          alertBox.className = "alert alert-error";
          alertBox.textContent = "Invalid Admin Password.";
        }
      }
      return;
    }

    localStorage.setItem("sking_user_session", JSON.stringify({ role: "customer", mobile }));
    if (typeof renderSharedLayout === "function") renderSharedLayout();
    showCustomerAccount(mobile, getDB());

    if (typeof API !== "undefined" && typeof API.request === "function") {
      const applyRemoteCustomer = (res) => {
        if (res && res.success && res.data) {
          const custObj = (res.data.profile && typeof res.data.profile === "object") ? res.data.profile : res.data;
          localStorage.setItem("sking_customer_profile", JSON.stringify(custObj));
          const latest = getDB();
          if (!Array.isArray(latest.customers)) latest.customers = [];
          const custMob = pickMobile(custObj) || mobile;
          const normalizedCust = { ...custObj, mobile: custMob };
          const idx = latest.customers.findIndex(c => pickMobile(c) === custMob);
          if (idx > -1) latest.customers[idx] = { ...latest.customers[idx], ...normalizedCust };
          else latest.customers.push(normalizedCust);

          if (Array.isArray(res.data.orders)) latest.orders = res.data.orders;
          if (Array.isArray(res.data.enquiries)) latest.enquiries = res.data.enquiries;

          setDB(latest);
          showCustomerAccount(mobile, latest);
        }
      };

      try {
        const r = API.request("loginCustomer", { mobile }, applyRemoteCustomer);
        if (r && typeof r.then === "function") {
          const awaited = await r;
          applyRemoteCustomer(awaited);
        }
      } catch (_) {}

      // Sheet वर आधीपासून असलेले orders / enquiries / customer profile पूर्णपणे load करण्यासाठी
      await refreshAllSheetDataForCustomer(mobile);
    }
  };

  if (!form.dataset.loginBound) {
    form.dataset.loginBound = "1";
    form.addEventListener("submit", submitLogin);
  }
  if (loginBtn && !loginBtn.dataset.loginBound) {
    loginBtn.dataset.loginBound = "1";
    loginBtn.addEventListener("click", (e) => {
      if (loginBtn.type !== "submit") submitLogin(e);
    });
  }

  function escapeAttr(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function getInitials(name, mobile) {
    const clean = String(name || "").trim();
    if (!clean) return String(mobile || "SK").slice(0, 2);
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function computeProfileCompletion(profile) {
    const checks = [
      Boolean(String(profile.name || "").trim()),
      Boolean(String(profile.city || "").trim()),
      /^\d{6}$/.test(String(profile.pincode || "").trim()),
      Boolean(String(profile.address || "").trim()),
      Boolean(String(profile.email || "").trim() || String(profile.company || "").trim())
    ];
    const done = checks.filter(Boolean).length;
    return Math.round((done / checks.length) * 100);
  }

  function renderOrderRows(rows) {
    const tbody = document.getElementById("accOrdersTableBody");
    if (!tbody) return;
    if (!rows.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="login-order-date">No matching orders found for this filter.</td>
        </tr>
      `;
      return;
    }
    tbody.innerHTML = rows.map(item => `
      <tr>
        <td class="login-order-id">${item.id}</td>
        <td class="login-order-date">${item.date}</td>
        <td class="login-order-product">${item.product}</td>
        <td>${item.quantity} ${item.unit}</td>
        <td class="login-order-total">${item.total > 0 ? currency + item.total.toLocaleString("en-IN") : "-"}</td>
        <td>
          <span class="status-pill ${item.isConfirmed ? "pill-confirmed" : "pill-new"}">${item.status}</span>
        </td>
      </tr>
    `).join("");
  }

  function showCustomerAccount(mobile, sourceDB) {
    const cleanMobile = only10(mobile);
    const activeDB = getDB() || sourceDB || {};
    const loginCard = document.getElementById("loginCardBox");
    if (loginCard) {
      loginCard.classList.remove("login-display-block");
      loginCard.classList.add("login-display-none");
    }
    if (!dashboardBox) return;

    dashboardBox.classList.remove("login-display-none");
    dashboardBox.classList.add("login-display-block");

    const sheetProfile = (activeDB.customers || []).find(c => pickMobile(c) === cleanMobile);
    const localProfile = JSON.parse(localStorage.getItem("sking_customer_profile") || "null");
    const validLocal = (localProfile && pickMobile(localProfile) === cleanMobile) ? localProfile : null;
    const lastOrderOrEnq = [...(activeDB.orders || []), ...(activeDB.enquiries || [])].find(
      item => pickMobile(item) === cleanMobile
    );

    const activeProfile = {
      mobile: cleanMobile,
      name: (sheetProfile && (sheetProfile.name || sheetProfile.customerName || sheetProfile.fullName)) ||
            (validLocal && (validLocal.name || validLocal.customerName || validLocal.fullName)) ||
            (lastOrderOrEnq ? (lastOrderOrEnq.customerName || lastOrderOrEnq.name || "") : ""),
      customerType: (sheetProfile && (sheetProfile.customerType || sheetProfile.customer_type || sheetProfile.type)) ||
                    (validLocal && (validLocal.customerType || validLocal.customer_type || validLocal.type)) ||
                    "Home / Individual",
      company: (sheetProfile && (sheetProfile.company || sheetProfile.companyName || sheetProfile.shopName)) ||
               (validLocal && (validLocal.company || validLocal.companyName || validLocal.shopName)) || "",
      email: (sheetProfile && sheetProfile.email) || (validLocal && validLocal.email) || "",
      city: (sheetProfile && sheetProfile.city) ||
            (validLocal && validLocal.city) ||
            (lastOrderOrEnq ? (lastOrderOrEnq.city || "") : ""),
      pincode: (sheetProfile && (sheetProfile.pincode || sheetProfile.pin)) ||
               (validLocal && (validLocal.pincode || validLocal.pin)) || "",
      address: (sheetProfile && (sheetProfile.address || sheetProfile.deliveryAddress)) ||
               (validLocal && (validLocal.address || validLocal.deliveryAddress)) ||
               (lastOrderOrEnq ? (lastOrderOrEnq.address || "") : ""),
      deliverySlot: (sheetProfile && (sheetProfile.deliverySlot || sheetProfile.delivery_slot)) ||
                    (validLocal && (validLocal.deliverySlot || validLocal.delivery_slot)) ||
                    "Morning Harvest (7 AM - 10 AM)"
    };
    localStorage.setItem("sking_customer_profile", JSON.stringify(activeProfile));

    const completionPct = computeProfileCompletion(activeProfile);
    const avatarText = getInitials(activeProfile.name, cleanMobile);

    const productPriceMap = {};
    (activeDB.products || []).forEach(p => {
      if (p && p.name) productPriceMap[p.name] = Number(p.price) || 0;
    });

    const confirmedOrders = (activeDB.orders || [])
      .filter(o => pickMobile(o) === cleanMobile)
      .map(o => {
        const prodName = o.product || o.productName || o.product_name || o.item || "-";
        const qty = Number(o.quantity ?? o.qty ?? 1) || 1;
        const unitPrice = Number(o.price ?? o.unitPrice ?? productPriceMap[prodName] ?? 0) || 0;
        const totalAmt = Number(o.total ?? o.amount ?? (qty * unitPrice)) || 0;
        return {
          id: o.id || o.orderId || o.order_id || "-",
          date: String(o.date || o.orderDate || o.createdAt || "").split("T")[0],
          product: prodName,
          quantity: qty,
          unit: o.unit || "Kg",
          total: totalAmt,
          status: o.status || "Confirmed",
          isConfirmed: true
        };
      });

    const pendingEnquiries = (activeDB.enquiries || [])
      .filter(e => pickMobile(e) === cleanMobile && String(e.status || "").toLowerCase() !== "confirmed")
      .map(e => {
        const prodName = e.product || e.productName || e.product_name || e.item || "-";
        const qty = Number(e.quantity ?? e.qty ?? 1) || 1;
        const estTotal = Number(e.total ?? e.amount ?? (qty * (productPriceMap[prodName] || 0))) || 0;
        return {
          id: e.id || e.enquiryId || e.enquiry_id || "-",
          date: String(e.date || e.enquiryDate || e.createdAt || "").split("T")[0],
          product: prodName,
          quantity: qty,
          unit: e.unit || "Kg",
          total: estTotal,
          status: (!e.status || String(e.status).toLowerCase() === "new") ? "Order Placed (Pending)" : e.status,
          isConfirmed: false
        };
      });

    const unifiedOrders = [...confirmedOrders, ...pendingEnquiries];
    const totalSpend = unifiedOrders.reduce((acc, row) => acc + (Number(row.total) || 0), 0);

    dashboardBox.innerHTML = `
      <div class="card login-account-card">
        <div class="login-account-header">
          <div>
            <h2 class="login-account-title">My Account</h2>
            <p class="login-account-subtitle">
              ${activeProfile.name ? `Welcome, <strong>${escapeAttr(activeProfile.name)}</strong> • ` : ""}Mobile: <strong>+91 ${cleanMobile}</strong>
            </p>
          </div>
          <div class="login-account-actions">
            <button type="button" id="tabMyOrdersBtn" class="btn btn-primary btn-sm">📦 My Orders (${unifiedOrders.length})</button>
            <button type="button" id="tabEditProfileBtn" class="btn btn-outline btn-sm">👤 My Profile</button>
            <button type="button" id="custLogoutBtn" class="btn btn-outline btn-sm login-logout-btn">Logout</button>
          </div>
        </div>

        <div class="acc-kpi-grid">
          <div class="acc-kpi-card">
            <span class="acc-kpi-num">${unifiedOrders.length}</span>
            <span class="acc-kpi-label">Total Orders &amp; Enquiries</span>
          </div>
          <div class="acc-kpi-card">
            <span class="acc-kpi-num">${confirmedOrders.length}</span>
            <span class="acc-kpi-label">Confirmed Orders</span>
          </div>
          <div class="acc-kpi-card">
            <span class="acc-kpi-num">${currency}${totalSpend.toLocaleString("en-IN")}</span>
            <span class="acc-kpi-label">Total Order Value</span>
          </div>
          <div class="acc-kpi-card">
            <span class="acc-kpi-num">${escapeAttr(activeProfile.city || "Not Set")}</span>
            <span class="acc-kpi-label">Delivery Location</span>
          </div>
        </div>

        <!-- MY ORDERS SECTION -->
        <div id="myOrdersSection" class="login-display-block">
          ${
            unifiedOrders.length === 0
              ? `
                <div class="login-empty-orders">
                  <div class="login-empty-icon">🍄</div>
                  <h3 class="login-empty-title">You haven't placed any orders yet</h3>
                  <p class="login-empty-desc">
                    Explore our farm-fresh white oyster mushrooms, solar-dried mushrooms, and organic grow bags to place your first order.
                  </p>
                  <a href="products.html" class="btn btn-primary">Browse Products →</a>
                </div>
              `
              : `
                <div class="acc-orders-toolbar">
                  <div class="acc-filter-group" role="group" aria-label="Order status filter">
                    <button type="button" class="acc-filter-btn is-active" data-filter="all">All (${unifiedOrders.length})</button>
                    <button type="button" class="acc-filter-btn" data-filter="confirmed">Confirmed (${confirmedOrders.length})</button>
                    <button type="button" class="acc-filter-btn" data-filter="pending">Pending (${pendingEnquiries.length})</button>
                  </div>
                  <input
                    type="search"
                    id="accOrderSearchInput"
                    class="form-control acc-order-search"
                    placeholder="Search Order ID or product..."
                  >
                </div>
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Order ID</th>
                        <th>Date</th>
                        <th>Product Name</th>
                        <th>Quantity</th>
                        <th>Est. / Total</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody id="accOrdersTableBody"></tbody>
                  </table>
                </div>
                <div class="login-order-more-wrap">
                  <span class="login-account-subtitle">Need bulk or recurring farm supply? Visit our wholesale desk.</span>
                  <a href="products.html" class="btn btn-outline btn-sm">+ Order More Products</a>
                </div>
              `
          }
        </div>

        <!-- ENHANCED E-COMMERCE PROFILE SECTION -->
        <div id="editProfileSection" class="login-display-none">
          <div class="prof-layout-grid">
            <!-- Left Identity & Completion Summary Card -->
            <aside class="prof-identity-card">
              <div class="prof-avatar-circle" id="profAvatarCircle">${avatarText}</div>
              <h3 class="prof-id-name" id="profCardName">${escapeAttr(activeProfile.name || "SKING Customer")}</h3>
              <div class="prof-id-mobile">+91 ${cleanMobile} (Verified ID)</div>
              <span class="prof-role-pill" id="profCardRole">${escapeAttr(activeProfile.customerType)}</span>

              <div class="prof-meter-box">
                <div class="prof-meter-top">
                  <span>Profile Completion</span>
                  <span id="profCompletionPct">${completionPct}%</span>
                </div>
                <div class="prof-meter-track">
                  <div class="prof-meter-fill" id="profCompletionFill" style="width: ${completionPct}%;"></div>
                </div>
                <p class="prof-meter-hint">
                  ${completionPct === 100
                    ? "Your delivery profile is 100% ready for fast farm dispatches."
                    : "Complete name, city, 6-digit pincode & full address for faster checkout."}
                </p>
              </div>

              <div class="prof-address-preview" id="profSavedAddressPreview">
                <strong>📍 Saved Delivery Address</strong>
                <span>
                  ${activeProfile.address
                    ? `${escapeAttr(activeProfile.address)}, ${escapeAttr(activeProfile.city)}${activeProfile.pincode ? ` - ${escapeAttr(activeProfile.pincode)}` : ""}`
                    : "No delivery address saved yet. Fill the address card on the right."}
                </span>
              </div>
            </aside>

            <!-- Right Multi-Card Profile Form -->
            <form id="customerProfileForm" class="prof-sections-stack">
              <div id="profileAlert" class="alert"></div>

              <!-- Card 1: Personal & Account Type -->
              <div class="prof-sub-card">
                <div class="prof-sub-header">
                  <h3>1. Personal &amp; Account Details</h3>
                  <span class="prof-req-tag">* Required Fields</span>
                </div>
                <div class="prof-field-grid">
                  <div>
                    <div class="prof-label-row">
                      <label for="profNameInput">Full Name <span class="prof-req-star">*</span></label>
                    </div>
                    <input
                      type="text"
                      id="profNameInput"
                      name="name"
                      value="${escapeAttr(activeProfile.name)}"
                      required
                      placeholder="Enter your full name"
                      class="form-control"
                    >
                  </div>

                  <div>
                    <div class="prof-label-row">
                      <label>Mobile Number (Login ID)</label>
                      <span class="prof-opt-badge">Locked</span>
                    </div>
                    <input
                      type="tel"
                      name="mobile"
                      value="${cleanMobile}"
                      readonly
                      class="form-control form-control-locked"
                    >
                  </div>

                  <div>
                    <div class="prof-label-row">
                      <label for="profCustomerType">Account Category <span class="prof-req-star">*</span></label>
                    </div>
                    <select id="profCustomerType" name="customerType" class="form-control">
                      <option value="Home / Individual" ${activeProfile.customerType === "Home / Individual" ? "selected" : ""}>Home / Individual</option>
                      <option value="Hotel / Restaurant / Caterer" ${activeProfile.customerType === "Hotel / Restaurant / Caterer" ? "selected" : ""}>Hotel / Restaurant / Caterer</option>
                      <option value="Retailer / Vegetable Shop" ${activeProfile.customerType === "Retailer / Vegetable Shop" ? "selected" : ""}>Retailer / Vegetable Shop</option>
                      <option value="Mushroom Grower / Farmer" ${activeProfile.customerType === "Mushroom Grower / Farmer" ? "selected" : ""}>Mushroom Grower / Farmer</option>
                    </select>
                  </div>

                  <div>
                    <div class="prof-label-row">
                      <label for="profCompanyInput">Company / Hotel / Shop Name</label>
                      <span class="prof-opt-badge">Optional</span>
                    </div>
                    <input
                      type="text"
                      id="profCompanyInput"
                      name="company"
                      value="${escapeAttr(activeProfile.company)}"
                      placeholder="e.g. Hotel Sai Palace / Fresh Mart"
                      class="form-control"
                    >
                  </div>

                  <div class="prof-field-full">
                    <div class="prof-label-row">
                      <label for="profEmailInput">Email Address</label>
                      <span class="prof-opt-badge">Optional</span>
                    </div>
                    <input
                      type="email"
                      id="profEmailInput"
                      name="email"
                      value="${escapeAttr(activeProfile.email)}"
                      placeholder="you@example.com (for order receipts & updates)"
                      class="form-control"
                    >
                  </div>
                </div>
              </div>

              <!-- Card 2: Delivery Address & Pincode -->
              <div class="prof-sub-card">
                <div class="prof-sub-header">
                  <h3>2. Default Delivery Address</h3>
                  <span class="prof-req-tag">Used for Dispatch</span>
                </div>
                <div class="prof-field-grid">
                  <div>
                    <div class="prof-label-row">
                      <label for="profCityInput">City / Village / Taluka <span class="prof-req-star">*</span></label>
                    </div>
                    <input
                      type="text"
                      id="profCityInput"
                      name="city"
                      value="${escapeAttr(activeProfile.city)}"
                      required
                      placeholder="e.g. Phondshiras, Malshiras, Natepute"
                      class="form-control"
                    >
                  </div>

                  <div>
                    <div class="prof-label-row">
                      <label for="profPincodeInput">6-Digit Pincode <span class="prof-req-star">*</span></label>
                    </div>
                    <input
                      type="text"
                      id="profPincodeInput"
                      name="pincode"
                      value="${escapeAttr(activeProfile.pincode)}"
                      maxlength="6"
                      inputmode="numeric"
                      pattern="[0-9]{6}"
                      required
                      placeholder="e.g. 413109"
                      class="form-control"
                    >
                    <span class="prof-field-hint">Helps us plan fresh morning farm delivery routes.</span>
                  </div>

                  <div class="prof-field-full">
                    <div class="prof-label-row">
                      <label for="profAddressInput">House / Shop No., Street &amp; Landmark <span class="prof-req-star">*</span></label>
                    </div>
                    <input
                      type="text"
                      id="profAddressInput"
                      name="address"
                      value="${escapeAttr(activeProfile.address)}"
                      required
                      placeholder="House/Shop No., Road Name, Near Landmark"
                      class="form-control"
                    >
                  </div>
                </div>
              </div>

              <!-- Card 3: Delivery Slot Preference -->
              <div class="prof-sub-card">
                <div class="prof-sub-header">
                  <h3>3. Preferred Harvest Delivery Slot</h3>
                  <span class="prof-opt-badge">Optional</span>
                </div>
                <div class="prof-field-grid">
                  <div class="prof-field-full">
                    <div class="prof-label-row">
                      <label for="profSlotSelect">Preferred Time Window</label>
                    </div>
                    <select id="profSlotSelect" name="deliverySlot" class="form-control">
                      <option value="Morning Harvest (7 AM - 10 AM)" ${activeProfile.deliverySlot === "Morning Harvest (7 AM - 10 AM)" ? "selected" : ""}>Morning Harvest (7 AM – 10 AM) — Best for Fresh Oyster</option>
                      <option value="Afternoon Dispatch (12 PM - 3 PM)" ${activeProfile.deliverySlot === "Afternoon Dispatch (12 PM - 3 PM)" ? "selected" : ""}>Afternoon Dispatch (12 PM – 3 PM)</option>
                      <option value="Evening Delivery (5 PM - 8 PM)" ${activeProfile.deliverySlot === "Evening Delivery (5 PM - 8 PM)" ? "selected" : ""}>Evening Delivery (5 PM – 8 PM)</option>
                    </select>
                  </div>
                </div>
              </div>

              <!-- Save Action Bar -->
              <div class="prof-actions-bar">
                <span class="login-account-subtitle">Your profile auto-fills future product &amp; bulk enquiries.</span>
                <div class="prof-btn-group">
                  <button type="reset" class="btn btn-outline btn-sm">Reset</button>
                  <button type="submit" id="saveProfileBtn" class="btn btn-primary">Save Profile Details</button>
                </div>
              </div>
            </form>
          </div>
        </div>
      </div>
    `;

    renderOrderRows(unifiedOrders);

    let activeFilter = "all";
    const searchEl = document.getElementById("accOrderSearchInput");
    const applyOrderFilters = () => {
      const q = searchEl ? String(searchEl.value || "").trim().toLowerCase() : "";
      const filtered = unifiedOrders.filter(item => {
        if (activeFilter === "confirmed" && !item.isConfirmed) return false;
        if (activeFilter === "pending" && item.isConfirmed) return false;
        if (!q) return true;
        return (
          String(item.id || "").toLowerCase().includes(q) ||
          String(item.product || "").toLowerCase().includes(q) ||
          String(item.status || "").toLowerCase().includes(q)
        );
      });
      renderOrderRows(filtered);
    };

    dashboardBox.querySelectorAll(".acc-filter-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        activeFilter = btn.dataset.filter || "all";
        dashboardBox.querySelectorAll(".acc-filter-btn").forEach(b => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        applyOrderFilters();
      });
    });

    if (searchEl) {
      searchEl.addEventListener("input", applyOrderFilters);
    }

    const ordersBtn = document.getElementById("tabMyOrdersBtn");
    const profileBtn = document.getElementById("tabEditProfileBtn");
    const ordersSec = document.getElementById("myOrdersSection");
    const profileSec = document.getElementById("editProfileSection");

    ordersBtn.addEventListener("click", () => {
      ordersSec.classList.remove("login-display-none");
      ordersSec.classList.add("login-display-block");
      profileSec.classList.remove("login-display-block");
      profileSec.classList.add("login-display-none");
      ordersBtn.className = "btn btn-primary btn-sm";
      profileBtn.className = "btn btn-outline btn-sm";
    });

    profileBtn.addEventListener("click", () => {
      ordersSec.classList.remove("login-display-block");
      ordersSec.classList.add("login-display-none");
      profileSec.classList.remove("login-display-none");
      profileSec.classList.add("login-display-block");
      profileBtn.className = "btn btn-primary btn-sm";
      ordersBtn.className = "btn btn-outline btn-sm";
    });

    const pinInput = document.getElementById("profPincodeInput");
    if (pinInput) {
      pinInput.addEventListener("input", () => {
        pinInput.value = pinInput.value.replace(/\D/g, "").slice(0, 6);
      });
    }

    const profileForm = document.getElementById("customerProfileForm");
    profileForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const saveBtn = document.getElementById("saveProfileBtn");
      const profileAlert = document.getElementById("profileAlert");
      const fd = new FormData(profileForm);

      const pincodeVal = String(fd.get("pincode") || "").trim();
      if (!/^\d{6}$/.test(pincodeVal)) {
        profileAlert.className = "alert alert-error";
        profileAlert.textContent = "Please enter a valid 6-digit Pincode.";
        if (pinInput) pinInput.focus();
        return;
      }

      const profilePayload = {
        mobile: cleanMobile,
        name: String(fd.get("name") || "").trim(),
        customerType: String(fd.get("customerType") || "Home / Individual").trim(),
        company: String(fd.get("company") || "").trim(),
        email: String(fd.get("email") || "").trim(),
        city: String(fd.get("city") || "").trim(),
        pincode: pincodeVal,
        address: String(fd.get("address") || "").trim(),
        deliverySlot: String(fd.get("deliverySlot") || "").trim()
      };

      saveBtn.disabled = true;
      saveBtn.textContent = "Saving Profile...";

      const saveRes = (typeof API !== "undefined" && typeof API.request === "function")
        ? await API.request("saveCustomerProfile", profilePayload)
        : { success: true };

      saveBtn.disabled = false;
      saveBtn.textContent = "Save Profile Details";

      if (saveRes && saveRes.success) {
        localStorage.setItem("sking_customer_profile", JSON.stringify(profilePayload));

        const nextPct = computeProfileCompletion(profilePayload);
        const avatarEl = document.getElementById("profAvatarCircle");
        const nameEl = document.getElementById("profCardName");
        const roleEl = document.getElementById("profCardRole");
        const pctEl = document.getElementById("profCompletionPct");
        const fillEl = document.getElementById("profCompletionFill");
        const addrPrev = document.getElementById("profSavedAddressPreview");

        if (avatarEl) avatarEl.textContent = getInitials(profilePayload.name, cleanMobile);
        if (nameEl) nameEl.textContent = profilePayload.name || "SKING Customer";
        if (roleEl) roleEl.textContent = profilePayload.customerType;
        if (pctEl) pctEl.textContent = `${nextPct}%`;
        if (fillEl) fillEl.style.width = `${nextPct}%`;
        if (addrPrev) {
          addrPrev.innerHTML = `
            <strong>📍 Saved Delivery Address</strong>
            <span>${escapeAttr(profilePayload.address)}, ${escapeAttr(profilePayload.city)} - ${escapeAttr(profilePayload.pincode)}</span>
          `;
        }

        profileAlert.className = "alert alert-success";
        profileAlert.textContent = "Profile updated & saved successfully!";
      } else {
        profileAlert.className = "alert alert-error";
        profileAlert.textContent = (saveRes && saveRes.message) || "Failed to save profile.";
      }
    });

    document.getElementById("custLogoutBtn").addEventListener("click", () => {
      localStorage.removeItem("sking_user_session");
      localStorage.removeItem("sking_customer_profile");
      window.location.reload();
    });
  }
}

(function () {
  document.addEventListener("DOMContentLoaded", () => {
    if (document.getElementById("loginForm")) {
      const db = (typeof API !== "undefined") ? (API.getCachedData() || API.getLocalDB()) : {};
      initLoginPage(db);
    }
  });
})();