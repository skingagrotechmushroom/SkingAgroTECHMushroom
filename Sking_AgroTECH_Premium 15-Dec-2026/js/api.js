/**
 * SKING AGROTECH - Local Storage & Google Apps Script API Layer
 * No dummy products or dummy gallery items before live/sheet data arrives.
 */
const API = {
  CACHE_KEY: "sking_db_cache_v1",

  getLocalDB() {
    const defaultSettings =
      typeof CONFIG !== "undefined" && CONFIG && CONFIG.DEFAULT_SETTINGS
        ? { ...CONFIG.DEFAULT_SETTINGS }
        : {};

    return {
      settings: defaultSettings,
      products: [],
      specialOffers: [],
      galleryMedia: { videos: [] },
      enquiries: [],
      orders: [],
      customers: [],
      batches: [],
      expenses: [],
      gallery: []
    };
  },

  getCachedData() {
    try {
      const raw = localStorage.getItem(this.CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  },

  setCachedData(data) {
    try {
      localStorage.setItem(this.CACHE_KEY, JSON.stringify(data));
    } catch (_) {}
  },

  mergeWithCache(incomingData, action) {
    const base = this.getCachedData() || this.getLocalDB();
    if (!incomingData || typeof incomingData !== "object") return base;

    const incomingOffers =
      Array.isArray(incomingData.specialOffers) ? incomingData.specialOffers :
      Array.isArray(incomingData.offers) ? incomingData.offers :
      null;

    if (action === "getAllData") {
      const mergedAll = {
        ...base,
        ...incomingData,
        ...(incomingOffers ? { specialOffers: incomingOffers, offers: incomingOffers } : {})
      };
      this.setCachedData(mergedAll);
      return mergedAll;
    }

    if (action === "getPublicData") {
      const mergedPublic = {
        ...base,
        settings: incomingData.settings !== undefined ? incomingData.settings : base.settings,
        products: Array.isArray(incomingData.products) ? incomingData.products : base.products,
        gallery: Array.isArray(incomingData.gallery) ? incomingData.gallery : base.gallery,
        galleryMedia: incomingData.galleryMedia !== undefined ? incomingData.galleryMedia : base.galleryMedia,
        ...(incomingOffers
          ? { specialOffers: incomingOffers, offers: incomingOffers }
          : (Array.isArray(base.specialOffers) ? { specialOffers: base.specialOffers } : {}))
      };
      this.setCachedData(mergedPublic);
      return mergedPublic;
    }

    const mergedOther = {
      ...base,
      ...incomingData,
      ...(incomingOffers ? { specialOffers: incomingOffers, offers: incomingOffers } : {})
    };
    this.setCachedData(mergedOther);
    return mergedOther;
  },

  async request(action, payload = {}, callback = null) {
    if (typeof CONFIG === "undefined" || !CONFIG || !CONFIG.API_URL) {
      const fallback = this.getCachedData() || this.getLocalDB();
      if (typeof callback === "function") callback(fallback);
      return { success: true, data: payload };
    }
    try {
      const res = await fetch(CONFIG.API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action, payload })
      });
      const json = await res.json();
      let resolvedData = json && json.data ? json.data : null;

      if (json && json.success && resolvedData) {
        if (action === "getAllData" || action === "getPublicData") {
          resolvedData = this.mergeWithCache(resolvedData, action);
        } else if (
          Array.isArray(resolvedData.specialOffers) ||
          Array.isArray(resolvedData.offers)
        ) {
          this.mergeWithCache(resolvedData, action);
        }
      }

      if (typeof callback === "function" && resolvedData) {
        callback(resolvedData);
      }
      return json;
    } catch (err) {
      const fallback = this.getCachedData() || this.getLocalDB();
      if (typeof callback === "function") callback(fallback);
      return { success: false, message: err.message };
    }
  }
};