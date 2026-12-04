/**
 * SKING AGROTECH - Centralized Quick Order / Enquiry Module
 * Works as Popup Modal (all pages) & Sticky Inline Form (bulk-order.html, contact.html)
 * - Opened with a selected product (from Product Card): displays ONLY that selected product.
 * - Opened from "Request Bulk Quote" or without a product: displays the 3 Category dropdown.
 */
(function () {
  const ALLOWED_CATEGORIES = [
    "Fresh Mushroom",
    "Dry Mushroom",
    "Mushroom Powder"
  ];
  const ALLOWED_CATEGORY_KEYS = new Set(ALLOWED_CATEGORIES.map(c => c.toLowerCase()));

  let modalProducts = [];
  let modalSettings = {};

  function getAllowedCategories(products, settings) {
    const activeSettings = settings || modalSettings || {};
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

    const sourceCats = (Array.isArray(adminCats) && adminCats.length) ? adminCats : ALLOWED_CATEGORIES;
    const strictlyFiltered = sourceCats
      .map(c => String(c || "").trim())
      .filter(c => ALLOWED_CATEGORY_KEYS.has(c.toLowerCase()));

    return strictlyFiltered.length ? strictlyFiltered : ALLOWED_CATEGORIES;
  }

  function filterProductsToAllowedCategories(list, settings) {
    const allowedKeys = getAllowedCategories(list, settings).map(c => c.toLowerCase());
    return (Array.isArray(list) ? list : []).filter(p => {
      const cat = String((p && p.category) || "").trim().toLowerCase();
      return cat && allowedKeys.includes(cat);
    });
  }

  function ensureModalStyles() {
    if (document.getElementById("skingCentralEnquiryStyles")) return;
    const style = document.createElement("style");
    style.id = "skingCentralEnquiryStyles";
    style.textContent = `
      .sking-modal-overlay {
        position: fixed;
        inset: 0;
        z-index: 9999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 18px;
        background: rgba(15, 36, 26, 0.56);
        backdrop-filter: blur(6px);
        overflow-y: auto;
      }

      .sking-modal-overlay.form-group-hidden,
      .sking-modal-overlay.is-hidden {
        display: none !important;
      }

      .sk-enq-dialog {
        width: 100%;
        max-width: 540px;
        max-height: 92vh;
        overflow-y: auto;
        border-radius: 22px;
        background: linear-gradient(180deg, #ffffff 0%, #fdfaf1 100%);
        border: 1.5px solid rgba(200, 138, 43, 0.32);
        box-shadow: 0 24px 60px rgba(15, 36, 26, 0.28);
        position: relative;
      }

      .sk-enq-dialog.is-inline-sticky {
        max-width: 100%;
        max-height: none;
        overflow: visible;
        position: sticky;
        top: 94px;
        z-index: 20;
        box-shadow: 0 12px 32px rgba(20, 54, 39, 0.09);
      }

      .sk-enq-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 14px;
        padding: 20px 24px 16px;
        background: linear-gradient(95deg, #eef6ee 0%, #f7f6e6 50%, #fbf3dc 100%);
        border-bottom: 1px solid rgba(200, 138, 43, 0.24);
        border-radius: 20px 20px 0 0;
      }

      .sk-enq-badge {
        display: inline-block;
        padding: 4px 11px;
        border-radius: 999px;
        background: rgba(254, 243, 199, 0.92);
        border: 1px solid rgba(200, 138, 43, 0.34);
        color: #9a5b13;
        font-size: 0.7rem;
        font-weight: 800;
        letter-spacing: 0.06em;
        margin-bottom: 6px;
      }

      .sk-enq-title {
        margin: 0;
        font-size: 1.25rem;
        font-weight: 800;
        color: #143627;
        line-height: 1.25;
      }

      .sk-enq-subtitle {
        margin: 4px 0 0;
        font-size: 0.85rem;
        color: #52606d;
        line-height: 1.45;
      }

      .sk-enq-close {
        flex-shrink: 0;
        width: 36px;
        height: 36px;
        border-radius: 50%;
        border: 1px solid rgba(200, 138, 43, 0.34);
        background: #ffffff;
        color: #143627;
        font-size: 0.95rem;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: all 0.2s ease;
      }

      .sk-enq-close:hover {
        background: #143627;
        border-color: #143627;
        color: #ffffff;
      }

      .sk-enq-body {
        padding: 20px 24px 24px;
      }

      .sk-enq-live-summary {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px;
        padding: 12px 15px;
        margin-bottom: 16px;
        border-radius: 14px;
        background: linear-gradient(95deg, #eef6ee 0%, #fbf3dc 100%);
        border: 1px solid rgba(200, 138, 43, 0.25);
        font-size: 0.85rem;
        color: #143627;
      }

      .sk-enq-live-summary strong {
        font-size: 1rem;
        font-weight: 800;
        color: #9a5b13;
      }

      .sk-enq-selected-product-box {
        padding: 10px 12px;
        border-radius: 10px;
        background: #f3f8f4;
        border: 1px solid rgba(20, 54, 39, 0.18);
        color: #143627;
        font-weight: 700;
      }

      .sk-enq-submit {
        margin-top: 6px;
        padding: 12px 18px;
        border-radius: 12px;
        font-weight: 700;
      }

      @media (max-width: 900px) {
        .sk-enq-dialog.is-inline-sticky {
          position: static;
          top: auto;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function parsePrice(val) {
    const num = Number(String(val ?? "").replace(/[^0-9.]/g, ""));
    return Number.isFinite(num) ? num : 0;
  }

  function escapeAttr(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function buildEnquiryDialogHTML(opts = {}) {
    const isBulk = Boolean(opts.isBulk);
    const isInline = Boolean(opts.sticky);
    const formId = opts.formId || "modalEnquiryForm";
    const badgeText = isBulk
      ? "📦 SKING AGROTECH • REQUEST BULK QUOTE"
      : "🌿 SKING AGROTECH • DIRECT FARM ORDER";
    const titleText = isBulk ? "Request Bulk Quote" : "Quick Order / Enquiry";
    const subText = isBulk
      ? "Select your category and requirement below. Wholesale pricing applies for bulk orders."
      : "Submit your requirement and our farm team will confirm promptly.";
    const defaultQty = isBulk ? 10 : 1;
    const minQty = isBulk ? 5 : 1;
    const btnText = isBulk ? "Request Bulk Quote" : "Confirm Enquiry";

    const productOrCategoryFieldHTML = isBulk
      ? `
        <div class="form-group">
          <label>Select Category *</label>
          <select name="category" class="form-control" required></select>
        </div>
      `
      : `
        <div class="form-group js-single-product-wrap">
          <label>Selected Product *</label>
          <input type="text" name="product" class="form-control sk-enq-selected-product-box" readonly required>
        </div>
      `;

    return `
      <div class="sk-enq-dialog ${isInline ? "is-inline-sticky" : ""}">
        <div class="sk-enq-header">
          <div>
            <span class="sk-enq-badge">${badgeText}</span>
            <h3 class="sk-enq-title" ${!isInline ? 'id="skEnqModalTitle"' : ""}>${titleText}</h3>
            <p class="sk-enq-subtitle">${subText}</p>
          </div>
          ${!isInline ? '<button type="button" id="closeQuickModalBtn" class="sk-enq-close" aria-label="Close modal">✕</button>' : ""}
        </div>

        <div class="sk-enq-body">
          <div class="sk-enq-live-summary">
            <span>${isBulk ? "Bulk Requirement" : "Estimated Order Value"}</span>
            <strong class="js-enq-live-estimate" ${!isInline ? 'id="skEnqLiveEstimate"' : ""}>${isBulk ? "10 Kg Selected" : "₹100 (1 Kg)"}</strong>
          </div>

          <form id="${formId}">
            <div class="form-alert alert"></div>
            <div class="form-grid">
              <div class="form-group">
                <label>${isBulk ? "Contact Person / Business Name *" : "Full Name *"}</label>
                <input type="text" name="name" class="form-control" placeholder="${isBulk ? "e.g. Hotel Royal / Amit Patil" : "Your full name"}" required>
              </div>
              <div class="form-group">
                <label>Mobile Number *</label>
                <input type="tel" name="mobile" class="form-control" maxlength="10" inputmode="numeric" placeholder="10-digit mobile number" required>
              </div>
              ${productOrCategoryFieldHTML}
              <div class="form-group">
                <label>Quantity *</label>
                <input type="number" name="quantity" class="form-control" min="${minQty}" value="${defaultQty}" required>
              </div>
              <div class="form-group">
                <label>Unit *</label>
                <select name="unit" class="form-control">
                  <option value="Kg">Kg</option>
                  <option value="Pack">Pack</option>
                  <option value="Bag">Bag</option>
                </select>
              </div>
              <div class="form-group">
                <label>City / Village *</label>
                <input type="text" name="city" class="form-control" placeholder="e.g. Phondshiras, Pune" required>
              </div>
              <div class="form-group full">
                <label>Delivery Address ${isBulk ? "*" : ""}</label>
                <input type="text" name="address" class="form-control" placeholder="House / Shop / Street / Landmark" ${isBulk ? "required" : ""}>
              </div>
              <div class="form-group full">
                <label>Notes (Optional)</label>
                <input type="text" name="notes" class="form-control" placeholder="${isBulk ? "e.g. Need 15 Kg every Tuesday & Friday morning" : "Delivery time or packaging preference"}">
              </div>
            </div>
            <button type="submit" class="btn btn-primary btn-full sk-enq-submit">${btnText}</button>
          </form>
        </div>
      </div>
    `;
  }

  function getFilteredProductOptions(list) {
    const defaults = filterProductsToAllowedCategories(
      Array.isArray(window.SKING_DEFAULT_PRODUCTS) ? window.SKING_DEFAULT_PRODUCTS : [],
      modalSettings
    );
    const filteredList = filterProductsToAllowedCategories(list, modalSettings);
    return filteredList.length ? filteredList : defaults;
  }

  function populateCategorySelect(rootEl, list) {
    const catSel = rootEl.querySelector("select[name='category']");
    if (!catSel) return;
    const allowedCats = getAllowedCategories(list, modalSettings);
    catSel.innerHTML = allowedCats
      .map(cat => `<option value="${escapeAttr(cat)}">${escapeAttr(cat)}</option>`)
      .join("");
  }

  function applySelectedProductOnly(rootEl, preselectInput, list) {
    const prodField = rootEl.querySelector("[name='product']");
    if (!prodField) return;

    const source = getFilteredProductOptions(list);
    let chosenName = "";
    let chosenPrice = 0;
    let chosenUnit = "Kg";

    if (typeof preselectInput === "string") {
      chosenName = preselectInput.trim();
    } else if (preselectInput && typeof preselectInput === "object") {
      chosenName = String(preselectInput.productName || preselectInput.name || "").trim();
      chosenPrice = parsePrice(preselectInput.price);
      if (preselectInput.unit) chosenUnit = String(preselectInput.unit).trim();
    }

    if (chosenName) {
      const matched = source.find(p => String(p.name || p.title || "").trim().toLowerCase() === chosenName.toLowerCase());
      if (matched) {
        chosenName = String(matched.name || matched.title || chosenName).trim();
        if (!chosenPrice) chosenPrice = parsePrice(matched.price);
        if (!preselectInput?.unit && matched.unit) chosenUnit = String(matched.unit).trim();
      }
    } else if (source.length) {
      const first = source[0];
      chosenName = String(first.name || first.title || "").trim();
      chosenPrice = parsePrice(first.price);
      chosenUnit = String(first.unit || "Kg").trim();
    }

    prodField.value = chosenName;
    prodField.dataset.selectedPrice = String(chosenPrice);
    prodField.dataset.selectedUnit = chosenUnit;

    const unitSel = rootEl.querySelector("select[name='unit']");
    if (unitSel && chosenUnit) {
      const uLower = chosenUnit.toLowerCase();
      if (uLower.includes("pack")) unitSel.value = "Pack";
      else if (uLower.includes("bag")) unitSel.value = "Bag";
      else unitSel.value = "Kg";
    }
  }

  function prefillFromProfile(rootEl) {
    try {
      const prof = JSON.parse(localStorage.getItem("sking_customer_profile") || "null");
      if (!prof) return;
      const nameInp = rootEl.querySelector("input[name='name']");
      const mobInp = rootEl.querySelector("input[name='mobile']");
      const cityInp = rootEl.querySelector("input[name='city']");
      const addrInp = rootEl.querySelector("input[name='address']");

      if (nameInp && !nameInp.value && prof.name) nameInp.value = prof.name;
      if (mobInp && !mobInp.value && prof.mobile) mobInp.value = String(prof.mobile).replace(/\D/g, "").slice(-10);
      if (cityInp && !cityInp.value && prof.city) cityInp.value = prof.city;
      if (addrInp && !addrInp.value && prof.address) addrInp.value = prof.address;
    } catch (_) {}
  }

  function updateLiveEstimate(rootEl, list) {
    const estEl = rootEl.querySelector(".js-enq-live-estimate");
    const qtyInp = rootEl.querySelector("input[name='quantity']");
    const unitSel = rootEl.querySelector("select[name='unit']");
    if (!estEl || !qtyInp) return;

    const qty = Math.max(1, Number(qtyInp.value) || 1);
    const prodField = rootEl.querySelector("[name='product']");
    const catField = rootEl.querySelector("select[name='category']");
    const unitText = unitSel ? unitSel.value : (prodField?.dataset.selectedUnit || "Kg");

    if (!prodField && catField) {
      const catLabel = catField.value || "Bulk Order";
      estEl.textContent = `${catLabel} • ${qty} ${unitText}`;
      return;
    }

    let unitPrice = prodField ? parsePrice(prodField.dataset.selectedPrice) : 0;
    if (!unitPrice && prodField && Array.isArray(list)) {
      const matched = list.find(p => String(p.name || "").trim().toLowerCase() === String(prodField.value || "").trim().toLowerCase());
      if (matched) unitPrice = parsePrice(matched.price);
    }

    const total = unitPrice * qty;
    estEl.textContent = total > 0
      ? `₹${total.toLocaleString("en-IN")} (${qty} ${unitText})`
      : `${qty} ${unitText} Selected`;
  }

  function bindEnquiryInteractiveEvents(rootEl, formId, list, preselectInput = "") {
    const source = getFilteredProductOptions(list);
    const mobInput = rootEl.querySelector("input[name='mobile']");
    if (mobInput && !mobInput.dataset.digitsBound) {
      mobInput.dataset.digitsBound = "1";
      mobInput.addEventListener("input", () => {
        mobInput.value = mobInput.value.replace(/\D/g, "").slice(0, 10);
      });
    }

    populateCategorySelect(rootEl, source);
    applySelectedProductOnly(rootEl, preselectInput, source);

    if (typeof initEnquiryForm === "function" && !rootEl.dataset.formInitBound) {
      rootEl.dataset.formInitBound = "1";
      initEnquiryForm(source, formId);
    }

    prefillFromProfile(rootEl);
    updateLiveEstimate(rootEl, source);

    if (!rootEl.dataset.estBound) {
      rootEl.dataset.estBound = "1";
      const qtyInp = rootEl.querySelector("input[name='quantity']");
      const unitSel = rootEl.querySelector("select[name='unit']");
      const catSel = rootEl.querySelector("select[name='category']");
      if (qtyInp) qtyInp.addEventListener("input", () => updateLiveEstimate(rootEl, source));
      if (unitSel) unitSel.addEventListener("change", () => updateLiveEstimate(rootEl, source));
      if (catSel) catSel.addEventListener("change", () => updateLiveEstimate(rootEl, source));
    }
  }

  function mountInlineBulkEnquiry(dbOverride) {
    const mountSlot = document.getElementById("bulkEnquiryMount");
    if (!mountSlot) return;

    ensureModalStyles();
    if (!mountSlot.dataset.mounted) {
      mountSlot.dataset.mounted = "1";
      mountSlot.innerHTML = buildEnquiryDialogHTML({
        isBulk: true,
        sticky: true,
        formId: "bulkEnquiryForm"
      });
    }

    const db = dbOverride || ((typeof API !== "undefined") ? (API.getCachedData() || API.getLocalDB()) : {}) || {};
    const list = getFilteredProductOptions(modalProducts.length ? modalProducts : (db.products || []));
    bindEnquiryInteractiveEvents(mountSlot, "bulkEnquiryForm", list);
  }

  function mountInlineContactEnquiry(dbOverride) {
    const mountSlot = document.getElementById("contactEnquiryMount");
    if (!mountSlot) return;

    ensureModalStyles();
    if (!mountSlot.dataset.mounted) {
      mountSlot.dataset.mounted = "1";
      mountSlot.innerHTML = buildEnquiryDialogHTML({
        isBulk: true,
        sticky: true,
        formId: "enquiryForm"
      });
    }

    const db = dbOverride || ((typeof API !== "undefined") ? (API.getCachedData() || API.getLocalDB()) : {}) || {};
    const list = getFilteredProductOptions(modalProducts.length ? modalProducts : (db.products || []));
    bindEnquiryInteractiveEvents(mountSlot, "enquiryForm", list);
  }

  function mountAllInlineEnquiries(dbOverride) {
    mountInlineBulkEnquiry(dbOverride);
    mountInlineContactEnquiry(dbOverride);
  }

  window.setEnquiryModalContext = function (products, settings) {
    if (Array.isArray(products)) {
      modalProducts = filterProductsToAllowedCategories(products, settings || modalSettings);
    }
    if (settings) modalSettings = settings;
    mountAllInlineEnquiries();
  };

  window.closeEnquiryModal = function () {
    const modal = document.getElementById("skingQuickEnquiryModal");
    if (modal) {
      modal.classList.add("form-group-hidden");
      modal.classList.add("is-hidden");
    }
  };

  window.openEnquiryModal = function (preselectInput = "") {
    const db = (typeof API !== "undefined") ? (API.getCachedData() || API.getLocalDB()) : {};
    const list = getFilteredProductOptions(modalProducts.length ? modalProducts : (db.products || []));

    const hasSpecificProduct = Boolean(
      (typeof preselectInput === "string" && preselectInput.trim()) ||
      (preselectInput && typeof preselectInput === "object" && (preselectInput.productName || preselectInput.name))
    );
    const isBulkMode = !hasSpecificProduct || Boolean(preselectInput && typeof preselectInput === "object" && preselectInput.isBulk);

    const inlineMount = document.getElementById("bulkEnquiryMount") || document.getElementById("contactEnquiryMount");
    if (inlineMount) {
      mountAllInlineEnquiries();
      applySelectedProductOnly(inlineMount, preselectInput, list);
      const qtyInp = inlineMount.querySelector("input[name='quantity']");
      if (preselectInput && typeof preselectInput === "object" && qtyInp && preselectInput.quantity) {
        qtyInp.value = Math.max(1, Number(preselectInput.quantity) || 1);
      }
      updateLiveEstimate(inlineMount, list);
      inlineMount.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }

    ensureModalStyles();

    let modal = document.getElementById("skingQuickEnquiryModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "skingQuickEnquiryModal";
      modal.className = "sking-modal-overlay";
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      modal.setAttribute("aria-labelledby", "skEnqModalTitle");
      document.body.appendChild(modal);

      modal.addEventListener("click", (e) => {
        if (e.target === modal || e.target.id === "closeQuickModalBtn") {
          window.closeEnquiryModal();
        }
      });

      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !modal.classList.contains("form-group-hidden")) {
          window.closeEnquiryModal();
        }
      });
    }

    const currentMode = isBulkMode ? "bulk" : "product";
    if (modal.dataset.modalMode !== currentMode) {
      modal.dataset.modalMode = currentMode;
      delete modal.dataset.formInitBound;
      delete modal.dataset.estBound;
      modal.innerHTML = buildEnquiryDialogHTML({
        isBulk: isBulkMode,
        sticky: false,
        formId: "modalEnquiryForm"
      });
    }

    modal.classList.remove("form-group-hidden");
    modal.classList.remove("is-hidden");

    bindEnquiryInteractiveEvents(modal, "modalEnquiryForm", list, preselectInput);

    const qtyInp = modal.querySelector("input[name='quantity']");
    if (preselectInput && typeof preselectInput === "object" && qtyInp && preselectInput.quantity) {
      qtyInp.value = Math.max(1, Number(preselectInput.quantity) || 1);
    }

    updateLiveEstimate(modal, list);
  };

  window.addEventListener("skingDataReady", (e) => mountAllInlineEnquiries(e.detail));
  window.addEventListener("skingCategoriesUpdated", () => mountAllInlineEnquiries());
  document.addEventListener("DOMContentLoaded", () => {
    mountAllInlineEnquiries();
    setTimeout(() => mountAllInlineEnquiries(), 150);
  });
})();