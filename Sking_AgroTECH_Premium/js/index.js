/**
 * SKING AGROTECH - Editorial Home Page Logic (index.js)
 * Delegates product card rendering to centralized window.SkingProductCard
 * while preserving #featuredProductsGrid, cache & enquiry hooks.
 * Includes smooth auto-scroll on #homeLookbookTrack with hover/drag/arrow pause.
 */
(function () {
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

  function renderCardList(container, items, emptyText) {
    if (!container) return;
    if (!Array.isArray(items) || !items.length) {
      container.innerHTML = `<p class="card-muted-copy">${emptyText || "Fresh harvest updates arriving shortly."}</p>`;
      return;
    }

    const normalizedItems = items.map(p => ({
      ...p,
      stockStatus: p.stockStatus || "Fresh Stock"
    }));

    if (window.SkingProductCard && typeof window.SkingProductCard.renderList === "function") {
      window.SkingProductCard.renderList(normalizedItems, container, {
        gridClass: "home-shelf-cards"
      });
    }
    enableDragScroll(container);
  }

  function startHomeTrackAutoScroll(track, speed = 0.85) {
    if (!track) return;
    if (track._autoScrollRaf) {
      cancelAnimationFrame(track._autoScrollRaf);
      track._autoScrollRaf = null;
    }

    if (!track.dataset.autoScrollEventsBound) {
      track.dataset.autoScrollEventsBound = "1";
      track._autoScrollPaused = false;

      const pause = () => {
        track._autoScrollPaused = true;
        track.classList.remove("is-autoscrolling");
      };
      const resume = () => {
        if (!track._isPointerDown) {
          track._autoScrollPaused = false;
          track.classList.add("is-autoscrolling");
        }
      };

      track.addEventListener("mouseenter", pause);
      track.addEventListener("mouseleave", resume);
      track.addEventListener("touchstart", pause, { passive: true });
      track.addEventListener("touchend", () => setTimeout(resume, 1000));
    }

    const canScroll = track.scrollWidth > track.clientWidth + 4;
    if (!canScroll) {
      track.classList.remove("is-autoscrolling");
      return;
    }

    track.classList.add("is-autoscrolling");

    const animate = () => {
      if (!track._autoScrollPaused && !track._isPointerDown && track.scrollWidth > track.clientWidth + 4) {
        if (track.scrollLeft + track.clientWidth >= track.scrollWidth - 2) {
          track.scrollLeft = 0;
        } else {
          track.scrollLeft += speed;
        }
      }
      track._autoScrollRaf = requestAnimationFrame(animate);
    };

    track._autoScrollRaf = requestAnimationFrame(animate);
  }

  function enableDragScroll(track) {
    if (!track || track.dataset.dragBound) return;
    track.dataset.dragBound = "1";
    let isDown = false;
    let startX = 0;
    let scrollLeft = 0;

    track.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || e.target.closest("video, a, button, input, select")) return;
      isDown = true;
      track._isPointerDown = true;
      track._autoScrollPaused = true;
      track.classList.remove("is-autoscrolling");
      track.classList.add("is-dragging");
      startX = e.pageX - track.offsetLeft;
      scrollLeft = track.scrollLeft;
    });

    window.addEventListener("mouseup", () => {
      if (!isDown) return;
      isDown = false;
      track._isPointerDown = false;
      track._autoScrollPaused = false;
      track.classList.remove("is-dragging");
      if (track._autoScrollRaf) track.classList.add("is-autoscrolling");
    });

    track.addEventListener("mousemove", (e) => {
      if (!isDown) return;
      e.preventDefault();
      const x = e.pageX - track.offsetLeft;
      const walk = (x - startX) * 1.3;
      track.scrollLeft = scrollLeft - walk;
    });
  }

  function matchCategory(product, keywords) {
    const cat = String((product && product.category) || "").toLowerCase();
    const name = String((product && product.name) || "").toLowerCase();
    return keywords.some(kw => cat.includes(kw) || name.includes(kw));
  }

  function renderSpecialOffersBox(db) {
    const offersGrid = document.getElementById("homeSpecialOffersGrid");
    if (!offersGrid) return;

    if (window.SkingSpecialOffers && typeof window.SkingSpecialOffers.syncFromDB === "function") {
      window.SkingSpecialOffers.syncFromDB(db || {});
    }

    const fromEngine = (window.SkingSpecialOffers && typeof window.SkingSpecialOffers.getAll === "function")
      ? window.SkingSpecialOffers.getAll()
      : [];
    const fromDB = Array.isArray(db && db.specialOffers)
      ? db.specialOffers
      : (Array.isArray(db && db.offers) ? db.offers : []);
    const list = fromEngine.length ? fromEngine : fromDB;

    if (window.SkingSpecialOffers && typeof window.SkingSpecialOffers.render === "function") {
      window.SkingSpecialOffers.render(offersGrid, list, {
        layout: "shelf",
        emptyHtml: `<p class="card-muted-copy">No active special offers right now. Browse Curated Best-Sellers below.</p>`
      });
    }
    enableDragScroll(offersGrid);
  }

  function renderLookbookAndVideos(db) {
    const lookbookTrack = document.getElementById("homeLookbookTrack");
    if (lookbookTrack) {
      enableDragScroll(lookbookTrack);
      const sheetGallery = (db && Array.isArray(db.gallery))
        ? db.gallery
            .filter(g => String(g.status || "Active").trim().toLowerCase() === "active" && g.url)
            .map(g => g.url)
        : [];
      const slides = Array.from(new Set(sheetGallery));

      if (!slides.length) {
        lookbookTrack.innerHTML = `
          <div class="home-lookbook-empty">
            📷 Gallery photographs added from Admin Panel will appear here automatically.
          </div>
        `;
      } else {
        lookbookTrack.innerHTML = slides.map(src => `
          <div class="home-lookbook-slide">
            <img src="${src}" alt="SKING AGROTECH Farm Lookbook" loading="eager" decoding="async">
          </div>
        `).join("");
        requestAnimationFrame(() => startHomeTrackAutoScroll(lookbookTrack, 0.85));
      }
    }

    const videoTrack = document.getElementById("homeVideoTrack");
    if (videoTrack) {
      enableDragScroll(videoTrack);
      const vids = (db && db.galleryMedia && Array.isArray(db.galleryMedia.videos))
        ? db.galleryMedia.videos.filter(v => v && v.src)
        : [];

      if (!vids.length) {
        videoTrack.innerHTML = `
          <div class="home-video-empty">
            🎬 Farm harvest &amp; cultivation videos added from Admin Panel will appear here automatically.
          </div>
        `;
      } else {
        videoTrack.innerHTML = vids.map(v => `
          <div class="home-video-card">
            <video src="${v.src}" ${v.poster ? `poster="${v.poster}"` : ""} controls playsinline preload="metadata"></video>
          </div>
        `).join("");
      }
    }
  }

  function renderHomePage(db) {
    const heroWa = document.getElementById("homeHeroWaBtn");
    if (heroWa) {
      const { waDigits } = getContactChannels();
      heroWa.href = `https://wa.me/${waDigits}?text=${encodeURIComponent("Hello SKING AGROTECH! I would like to order fresh Oyster Mushrooms.")}`;
    }

    // Boxed Special Offers right above Curated Best-Sellers
    renderSpecialOffersBox(db || {});

    // Active sheet products
    const sheetProds = (db && Array.isArray(db.products))
      ? db.products.filter(p => String(p.status || "Active").trim().toLowerCase() === "active")
      : [];

    // 1. Top Selling Fresh Mushroom
    const freshList = sheetProds.filter(p => matchCategory(p, ["fresh"]));
    renderCardList(
      document.getElementById("topFreshProductsGrid"),
      freshList.length ? freshList : sheetProds,
      "Fresh mushroom harvest arriving soon."
    );

    // 2. Top Selling Dry Mushroom
    const dryList = sheetProds.filter(p => matchCategory(p, ["dry", "dried"]));
    renderCardList(
      document.getElementById("topDryProductsGrid"),
      dryList,
      "Top selling dry mushroom packs coming soon."
    );

    // 3. Top Selling Mushroom Powder
    const powderList = sheetProds.filter(p => matchCategory(p, ["powder"]));
    renderCardList(
      document.getElementById("topPowderProductsGrid"),
      powderList,
      "Top selling mushroom powder packs coming soon."
    );

    // Preserve #featuredProductsGrid hook without altering old behavior
    const featuredGrid = document.getElementById("featuredProductsGrid");
    if (featuredGrid && !featuredGrid.classList.contains("home-hidden-hook")) {
      renderCardList(featuredGrid, sheetProds.slice(0, 6));
    }

    renderLookbookAndVideos(db || {});
  }

  function bindArrows() {
    document.querySelectorAll(".home-arrow-btn[data-track]").forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => {
        const track = document.getElementById(btn.dataset.track);
        if (!track) return;
        track._autoScrollPaused = true;
        track.classList.remove("is-autoscrolling");
        const dir = Number(btn.dataset.dir) || 1;
        track.scrollBy({ left: dir * 340, behavior: "smooth" });
        clearTimeout(track._arrowResumeTimer);
        track._arrowResumeTimer = setTimeout(() => {
          track._autoScrollPaused = false;
          if (track._autoScrollRaf) track.classList.add("is-autoscrolling");
        }, 1800);
      });
    });
  }

  window.renderHomePage = renderHomePage;

  window.addEventListener("skingDataReady", (e) => renderHomePage(e.detail));
  window.addEventListener("skingSpecialOffersUpdated", () => {
    const db = (typeof API !== "undefined") ? (API.getCachedData() || API.getLocalDB()) : null;
    renderSpecialOffersBox(db || {});
  });

  document.addEventListener("DOMContentLoaded", () => {
    bindArrows();
    const db = (typeof API !== "undefined") ? (API.getCachedData() || API.getLocalDB()) : null;
    renderHomePage(db || {});
  });
})();