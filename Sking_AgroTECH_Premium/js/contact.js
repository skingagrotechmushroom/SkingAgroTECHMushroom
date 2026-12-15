/**
 * SKING AGROTECH - Contact Page (contact.html) Logic
 * Populates requirement/category field with the 3 allowed categories instead of product names:
 * Fresh Mushroom, Dry Mushroom, Mushroom Powder
 */
(function () {
  const ALLOWED_CATEGORIES = [
    "Fresh Mushroom",
    "Dry Mushroom",
    "Mushroom Powder"
  ];
  const ALLOWED_CATEGORY_KEYS = new Set(ALLOWED_CATEGORIES.map(c => c.toLowerCase()));

  function resolveAllowedCategories(db) {
    const settings = (db && db.settings) || {};
    let adminCats = null;

    if (Array.isArray(settings.productCategories)) {
      adminCats = settings.productCategories;
    } else if (typeof settings.productCategories === "string" && settings.productCategories.trim()) {
      try {
        const parsed = JSON.parse(settings.productCategories);
        if (Array.isArray(parsed)) adminCats = parsed;
      } catch (_) {
        adminCats = settings.productCategories.split(",").map(s => s.trim()).filter(Boolean);
      }
    }

    const sourceCats = (Array.isArray(adminCats) && adminCats.length) ? adminCats : ALLOWED_CATEGORIES;
    const filtered = sourceCats
      .map(c => String(c || "").trim())
      .filter(c => ALLOWED_CATEGORY_KEYS.has(c.toLowerCase()));

    return filtered.length ? filtered : [...ALLOWED_CATEGORIES];
  }

  function applyCategoryRequirementSelect(formEl, categories) {
    if (!formEl) return;
    const targetField =
      formEl.querySelector("select[name='requirement']") ||
      formEl.querySelector("input[name='requirement']") ||
      formEl.querySelector("select[name='category']") ||
      formEl.querySelector("input[name='category']") ||
      formEl.querySelector("select[name='product']") ||
      formEl.querySelector("input[name='product']");

    if (!targetField) return;

    const prevVal = String(targetField.value || "").trim();
    const optionsHtml = categories
      .map(cat => `<option value="${cat.replace(/"/g, "&quot;")}">${cat}</option>`)
      .join("");

    if (targetField.tagName.toLowerCase() === "select") {
      targetField.innerHTML = optionsHtml;
      if (prevVal && categories.some(c => c.toLowerCase() === prevVal.toLowerCase())) {
        targetField.value = categories.find(c => c.toLowerCase() === prevVal.toLowerCase());
      } else {
        targetField.value = categories[0];
      }
      return;
    }

    const selectEl = document.createElement("select");
    selectEl.name = targetField.name || "requirement";
    selectEl.id = targetField.id || "";
    selectEl.className = targetField.className || "form-control";
    if (targetField.required) selectEl.required = true;
    selectEl.innerHTML = optionsHtml;
    if (prevVal && categories.some(c => c.toLowerCase() === prevVal.toLowerCase())) {
      selectEl.value = categories.find(c => c.toLowerCase() === prevVal.toLowerCase());
    } else {
      selectEl.value = categories[0];
    }

    targetField.replaceWith(selectEl);
  }

  function bindFixedContactWhatsapp(formEl, activeDB) {
    const waBtn =
      (formEl && (formEl.querySelector("a[href*='wa.me/']") || formEl.querySelector("a[href*='api.whatsapp.com']"))) ||
      document.getElementById("contactWaBtn") ||
      document.querySelector(".contact-whatsapp-btn, a[href*='wa.me/'], a[href*='api.whatsapp.com']");

    if (!waBtn) return;

    const settings = (activeDB && (activeDB.settings || activeDB.contact)) || {};
    const rawWa = String(settings.whatsapp || settings.phone || "9890486189").replace(/[^0-9]/g, "");
    const waDigits = rawWa.length === 10 ? `91${rawWa}` : rawWa;
    const waMsg = "Hello SKING AGROTECH! I would like to order fresh Oyster Mushrooms.";

    waBtn.href = `https://wa.me/${waDigits}?text=${encodeURIComponent(waMsg)}`;
  }

  const handleContactPage = (db) => {
    const activeDB = db || ((typeof API !== "undefined") ? (API.getCachedData() || API.getLocalDB()) : {}) || {};

    if (activeDB.settings && typeof applyBusinessSettings === "function") {
      applyBusinessSettings(activeDB.settings);
    }

    const categories = resolveAllowedCategories(activeDB);
    const formEl = document.getElementById("enquiryForm");
    if (formEl) {
      applyCategoryRequirementSelect(formEl, categories);
      if (typeof initEnquiryForm === "function") {
        initEnquiryForm(activeDB.products || [], "enquiryForm");
        applyCategoryRequirementSelect(formEl, categories);
      }
    }

    bindFixedContactWhatsapp(formEl, activeDB);
  };

  window.addEventListener("skingDataReady", (e) => handleContactPage(e.detail));
  window.addEventListener("skingCategoriesUpdated", (e) => {
    const currentDB = (typeof API !== "undefined") ? (API.getCachedData() || API.getLocalDB()) : {};
    if (e && e.detail && Array.isArray(e.detail.categories)) {
      currentDB.settings = { ...(currentDB.settings || {}), productCategories: e.detail.categories };
    }
    handleContactPage(currentDB);
  });

  document.addEventListener("DOMContentLoaded", () => {
    handleContactPage();
    setTimeout(() => handleContactPage(), 180);
  });
})();