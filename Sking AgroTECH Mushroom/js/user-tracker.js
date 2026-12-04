/**
 * SKING AGROTECH - User Activity & Event Tracker (js/user-tracker.js)
 * Tracks visitor sessions, page views, product detail views, offer checks,
 * enquiry clicks, form submissions, WhatsApp/Call clicks, login, my orders, profile
 * and sends to Google Sheet.
 */
(function () {
  const VISITOR_KEY = "sking_visitor_id_v1";
  const SESSION_KEY = "sking_session_id_v1";
  const QUEUE_KEY = "sking_event_queue_v1";
  const OFFER_SEEN_KEY = "sking_offer_seen_v1";

  function generateId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function getVisitorId() {
    try {
      let id = localStorage.getItem(VISITOR_KEY);
      if (!id) {
        id = generateId("vis");
        localStorage.setItem(VISITOR_KEY, id);
      }
      return id;
    } catch (_) {
      return generateId("vis");
    }
  }

  function getSessionId() {
    try {
      let id = sessionStorage.getItem(SESSION_KEY);
      if (!id) {
        id = generateId("ses");
        sessionStorage.setItem(SESSION_KEY, id);
      }
      return id;
    } catch (_) {
      return generateId("ses");
    }
  }

  function getDeviceType() {
    const ua = navigator.userAgent || "";
    if (/Mobi|Android|iPhone|iPad|iPod/i.test(ua)) {
      return /iPad|Tablet/i.test(ua) ? "Tablet" : "Mobile";
    }
    return "Desktop";
  }

  function getCurrentPageName() {
    const path = window.location.pathname || "";
    const file = path.split("/").pop();
    return file || "index.html";
  }

  function getUserIdentity() {
    let name = "";
    let mobile = "";
    let address = "";

    try {
      const profile = JSON.parse(localStorage.getItem("sking_customer_profile") || "null");
      if (profile && typeof profile === "object") {
        name = String(profile.name || "").trim();
        mobile = String(profile.mobile || "").replace(/\D/g, "").slice(-10);
        const addrParts = [String(profile.address || "").trim(), String(profile.city || "").trim()].filter(Boolean);
        address = addrParts.join(", ");
      }
    } catch (_) {}

    try {
      const session = JSON.parse(localStorage.getItem("sking_user_session") || "null");
      if (session && typeof session === "object") {
        if (!mobile) mobile = String(session.mobile || "").replace(/\D/g, "").slice(-10);
        if (!name && session.name) name = String(session.name || "").trim();
      }
    } catch (_) {}

    return { name, mobile, address };
  }

  function getApiUrl() {
    if (typeof CONFIG !== "undefined" && CONFIG && CONFIG.API_URL) {
      return String(CONFIG.API_URL).trim();
    }

    const candidates = [
      window.SKING_CONFIG,
      window.CONFIG,
      window.APP_CONFIG,
      window.SKING_AGROTECH_CONFIG,
      window.API_CONFIG
    ];

    for (let i = 0; i < candidates.length; i++) {
      const cfg = candidates[i];
      if (!cfg) continue;
      if (typeof cfg === "string" && cfg.trim()) return cfg.trim();
      const url = String(
        cfg.API_URL ||
          cfg.apiUrl ||
          cfg.APPS_SCRIPT_URL ||
          cfg.appsScriptUrl ||
          cfg.WEB_APP_URL ||
          cfg.webAppUrl ||
          cfg.ENDPOINT ||
          cfg.endpoint ||
          cfg.SCRIPT_URL ||
          ""
      ).trim();
      if (url) return url;
    }

    try {
      const stored = String(localStorage.getItem("sking_api_url") || "").trim();
      if (stored) return stored;
    } catch (_) {}

    return "";
  }

  function readQueue() {
    try {
      const raw = localStorage.getItem(QUEUE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function writeQueue(list) {
    try {
      localStorage.setItem(QUEUE_KEY, JSON.stringify(list.slice(-200)));
    } catch (_) {}
  }

  async function sendEventPayload(payload) {
    const apiUrl = getApiUrl();
    if (!apiUrl) {
      return false;
    }

    const body = JSON.stringify({
      action: "logUserEvent",
      payload,
      ...payload
    });

    try {
      await fetch(apiUrl, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body
      });
      return true;
    } catch (_) {
      try {
        if (navigator.sendBeacon) {
          const blob = new Blob([body], { type: "text/plain;charset=UTF-8" });
          return navigator.sendBeacon(apiUrl, blob);
        }
      } catch (__) {}
      return false;
    }
  }

  async function flushQueue() {
    const queue = readQueue();
    if (!queue.length) return;
    const remaining = [];
    for (let i = 0; i < queue.length; i++) {
      const sent = await sendEventPayload(queue[i]);
      if (!sent) {
        remaining.push(...queue.slice(i));
        break;
      }
    }
    writeQueue(remaining);
  }

  function trackEvent(eventType, meta = {}) {
    const identity = getUserIdentity();
    const resolvedName = String(meta.name || identity.name || "").trim();
    const resolvedMobile = String(meta.mobile || identity.mobile || "").replace(/\D/g, "").slice(-10);
    const resolvedAddress = String(meta.address || meta.city || identity.address || "").trim();

    const eventObj = {
      timestamp: new Date().toISOString(),
      eventType: String(eventType || "action").trim(),
      event_type: String(eventType || "action").trim(),
      page: String(meta.page || getCurrentPageName()).trim(),
      sessionId: getSessionId(),
      session_id: getSessionId(),
      visitorId: getVisitorId(),
      visitor_id: getVisitorId(),
      name: resolvedName,
      mobile: resolvedMobile,
      address: resolvedAddress,
      productId: String(meta.productId || meta.product_id || "").trim(),
      product_id: String(meta.productId || meta.product_id || "").trim(),
      productName: String(meta.productName || meta.product_name || "").trim(),
      product_name: String(meta.productName || meta.product_name || "").trim(),
      category: String(meta.category || "").trim(),
      target: String(meta.target || "").trim(),
      details: meta.details !== undefined ? meta.details : "",
      device: getDeviceType(),
      referrer: document.referrer || "",
      url: window.location.href || ""
    };

    const queue = readQueue();
    queue.push(eventObj);
    writeQueue(queue);
    flushQueue();
  }

  function extractCardInfo(el) {
    const card = el ? el.closest(".sk-pcard, [data-product-id], [data-offer-id]") : null;
    if (!card) return { productId: "", productName: "", category: "", isOffer: false };

    const titleEl = card.querySelector(".sk-pcard-title, h3, h4");
    const catEl = card.querySelector(".sk-pcard-eyebrow");
    const offerBadge = card.querySelector(".sk-pcard-offer-tag, .sk-discount-pill");
    const offerSection = card.closest("#defaultProductsGrid, #productsSpecialOffersTrack, #specialOffersGrid, [id*='offer' i], [class*='offer' i]");

    const productId = card.dataset.productId || card.dataset.offerId || "";
    const productName = titleEl ? titleEl.textContent.trim() : "";
    const category = catEl ? catEl.textContent.trim() : "";
    const isOffer = Boolean(offerBadge || offerSection || /offer/i.test(category));

    return { productId, productName, category, isOffer };
  }

  function bindGlobalListeners() {
    const pageName = getCurrentPageName();
    trackEvent("page_view", {
      page: pageName,
      target: window.location.href,
      details: document.title || pageName
    });

    if (/product-details/i.test(pageName)) {
      const params = new URLSearchParams(window.location.search);
      trackEvent("product_details_view", {
        page: pageName,
        productId: params.get("id") || params.get("pid") || "",
        target: window.location.href
      });
    }

    if (/offer/i.test(pageName)) {
      trackEvent("offer_view", {
        page: pageName,
        category: "Special Offer",
        target: window.location.href
      });
    }

    document.addEventListener("click", (e) => {
      const target = e.target;
      if (!target || !(target instanceof Element)) return;

      const info = extractCardInfo(target);
      const actionEl = target.closest("button, a, [role='button'], [data-action]");

      // 1. Enquiry CTA click
      const enqBtn = target.closest(
        ".js-sk-pcard-enquire, #pdpEnquireBtn, #openBulkQuoteBtn, [data-open-enquiry], .btn-enquiry, [id*='enquir' i], [class*='enquir' i]"
      );
      if (enqBtn && (enqBtn.tagName === "BUTTON" || enqBtn.tagName === "A" || enqBtn.getAttribute("role") === "button")) {
        trackEvent("enquiry_click", {
          productId: enqBtn.dataset.pid || info.productId,
          productName: enqBtn.dataset.pname || info.productName,
          category: info.category || (info.isOffer ? "Special Offer" : ""),
          target: enqBtn.textContent.trim().slice(0, 80),
          details: {
            unit: enqBtn.dataset.punit || "",
            buttonId: enqBtn.id || ""
          }
        });
      }

      // 2. WhatsApp & Call CTA clicks
      const anchor = target.closest("a");
      if (anchor) {
        const href = String(anchor.getAttribute("href") || "").trim();
        if (/wa\.me|whatsapp\.com/i.test(href)) {
          trackEvent("whatsapp_click", {
            productId: info.productId,
            productName: info.productName,
            category: info.category,
            target: href.slice(0, 120)
          });
        } else if (/^tel:/i.test(href)) {
          trackEvent("call_click", {
            productId: info.productId,
            productName: info.productName,
            category: info.category,
            target: href
          });
        }
      }

      // 3. Login / My Orders / Profile CTA clicks
      if (actionEl) {
        const elId = String(actionEl.id || "").toLowerCase();
        const elClass = String(actionEl.className || "").toLowerCase();
        const elHref = String(actionEl.getAttribute("href") || "").toLowerCase();
        const elText = String(actionEl.textContent || "").trim().toLowerCase();
        const combined = `${elId} ${elClass} ${elHref} ${elText}`;

        if (/my[\s_-]*orders?|order[\s_-]*history/i.test(combined)) {
          trackEvent("my_orders", {
            productId: info.productId,
            productName: info.productName,
            category: info.category,
            target: actionEl.textContent.trim().slice(0, 80),
            details: { href: elHref, id: actionEl.id || "" }
          });
        } else if (/\bprofile\b|my[\s_-]*profile|edit[\s_-]*profile/i.test(combined)) {
          trackEvent("profile", {
            productId: info.productId,
            productName: info.productName,
            category: info.category,
            target: actionEl.textContent.trim().slice(0, 80),
            details: { href: elHref, id: actionEl.id || "" }
          });
        } else if (/\blogin\b|sign[\s_-]*in|customer[\s_-]*login/i.test(combined)) {
          trackEvent("login", {
            productId: info.productId,
            productName: info.productName,
            category: info.category,
            target: actionEl.textContent.trim().slice(0, 80),
            details: { href: elHref, id: actionEl.id || "" }
          });
        }
      }

      // 4. Offer CTA click
      const offerCta = target.closest(
        "[data-offer-cta], .offer-cta, .btn-offer, [id*='offer' i] button, [id*='offer' i] a, [class*='offer' i] button, [class*='offer' i] a"
      );
      if (offerCta && (offerCta.tagName === "BUTTON" || offerCta.tagName === "A" || offerCta.getAttribute("role") === "button")) {
        trackEvent("offer_click", {
          productId: offerCta.dataset.pid || offerCta.dataset.offerId || info.productId,
          productName: offerCta.dataset.pname || info.productName,
          category: info.category || "Special Offer",
          target: offerCta.textContent.trim().slice(0, 80),
          details: { buttonId: offerCta.id || "", href: offerCta.getAttribute("href") || "" }
        });
      } else {
        const card = target.closest(".sk-pcard, [data-product-id], [data-offer-id]");
        if (card && !target.closest("a, button") && info.isOffer) {
          trackEvent("offer_click", {
            productId: info.productId,
            productName: info.productName,
            category: info.category || "Special Offer",
            target: card.dataset.detailUrl || window.location.href
          });
        }
      }
    }, true);

    // 5. Form submissions (Enquiry, Login, Profile)
    document.addEventListener("submit", (e) => {
      const form = e.target;
      if (!form || !(form instanceof HTMLFormElement)) return;
      const formMetaText = `${form.id || ""} ${form.className || ""} ${form.getAttribute("aria-label") || ""}`.toLowerCase();

      const fd = new FormData(form);
      const rawMobile = String(fd.get("mobile") || fd.get("phone") || "").replace(/\D/g, "").slice(-10);
      const rawName = String(fd.get("name") || "").trim();
      const rawAddr = [String(fd.get("address") || "").trim(), String(fd.get("city") || "").trim()].filter(Boolean).join(", ");

      const fields = {};
      fd.forEach((val, key) => {
        if (/phone|mobile|email|password|otp/i.test(key)) {
          fields[key] = val ? "provided" : "";
        } else {
          fields[key] = String(val || "").slice(0, 120);
        }
      });

      if (/enquir|quote|contact|order/i.test(formMetaText)) {
        trackEvent("enquiry_submit", {
          name: rawName,
          mobile: rawMobile,
          address: rawAddr,
          productName: fields.product || fields.productName || fields.item || "",
          category: fields.category || "",
          target: form.id || "enquiry_form",
          details: fields
        });
      } else if (/profile/i.test(formMetaText)) {
        trackEvent("profile", {
          name: rawName,
          mobile: rawMobile,
          address: rawAddr,
          target: form.id || "profile_form",
          details: fields
        });
      } else if (/login|signin|auth/i.test(formMetaText)) {
        trackEvent("login", {
          name: rawName,
          mobile: rawMobile,
          address: rawAddr,
          target: form.id || "login_form",
          details: fields
        });
      }
    }, true);

    const offerContainer =
      document.getElementById("defaultProductsGrid") ||
      document.getElementById("productsSpecialOffersTrack") ||
      document.getElementById("specialOffersGrid");

    if (offerContainer && "IntersectionObserver" in window) {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          const key = `${getCurrentPageName()}_${getSessionId()}`;
          try {
            if (sessionStorage.getItem(OFFER_SEEN_KEY) === key) return;
            sessionStorage.setItem(OFFER_SEEN_KEY, key);
          } catch (_) {}

          trackEvent("offer_view", {
            category: "Special Offer",
            target: offerContainer.id || "offers_section",
            details: { offerCardsCount: offerContainer.children.length }
          });
          observer.disconnect();
        });
      }, { threshold: 0.25 });

      observer.observe(offerContainer);
    }

    window.addEventListener("online", flushQueue);
  }

  window.SkingTracker = {
    track: trackEvent,
    flush: flushQueue,
    getSessionId,
    getVisitorId
  };
  window.trackUserEvent = trackEvent;

  document.addEventListener("DOMContentLoaded", () => {
    bindGlobalListeners();
    flushQueue();
  });
})();