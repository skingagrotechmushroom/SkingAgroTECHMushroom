/**
 * SKING AGROTECH - Clean Image-Only Editorial & Swipe Gallery Logic (gallery.html)
 * Live Sheet / API / galleryMedia data.
 * Supports direct video files (.mp4/.webm) and YouTube links/shorts in video reels.
 * Includes smooth auto-scroll across gallery tracks and category-wise video reels.
 */
(function () {
  const FALLBACK_IMG = "./images/fresh-oyster.jpg";

  let lightboxItems = [];
  let lightboxIndex = 0;
  let activeCategoryFilter = "ALL";
  let currentGalleryItems = [];

  function extractYouTubeId(rawUrl) {
    const urlStr = String(rawUrl || "").trim();
    if (!urlStr) return "";

    try {
      const parsed = new URL(urlStr);
      const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();

      if (host === "youtu.be") {
        const seg = parsed.pathname.split("/").filter(Boolean)[0] || "";
        return seg.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 15);
      }

      if (host.includes("youtube.com") || host.includes("youtube-nocookie.com")) {
        const vParam = parsed.searchParams.get("v");
        if (vParam) return vParam.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 15);

        const parts = parsed.pathname.split("/").filter(Boolean);
        const embedIdx = parts.findIndex(p => p === "embed" || p === "shorts" || p === "live" || p === "v");
        if (embedIdx > -1 && parts[embedIdx + 1]) {
          return parts[embedIdx + 1].replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 15);
        }
      }
    } catch (_) {
      const match = urlStr.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|v\/))([a-zA-Z0-9_-]{6,15})/);
      if (match && match[1]) return match[1];
    }

    return "";
  }

  function isDirectVideoFile(rawUrl) {
    const clean = String(rawUrl || "").trim().toLowerCase().split("?")[0];
    return /\.(mp4|webm|ogg|mov|m4v)$/.test(clean) || clean.startsWith("blob:") || clean.startsWith("data:video/");
  }

  function openLightbox(items, startIdx) {
    if (!Array.isArray(items) || !items.length) return;
    lightboxItems = items;
    lightboxIndex = Math.max(0, Math.min(startIdx, items.length - 1));

    const modal = document.getElementById("galleryLightbox");
    if (!modal) return;
    updateLightboxSlide();
    modal.classList.add("is-open");
    document.body.style.overflow = "hidden";
  }

  function closeLightbox() {
    const modal = document.getElementById("galleryLightbox");
    if (modal) modal.classList.remove("is-open");
    document.body.style.overflow = "";
  }

  function updateLightboxSlide() {
    const item = lightboxItems[lightboxIndex];
    if (!item) return;
    const imgEl = document.getElementById("lightboxImg");
    const counterEl = document.getElementById("lightboxCounter");

    if (imgEl) {
      imgEl.src = item.url || item.src || FALLBACK_IMG;
      imgEl.alt = "SKING AGROTECH Gallery";
      imgEl.onerror = () => { imgEl.src = FALLBACK_IMG; };
    }
    if (counterEl) counterEl.textContent = `${lightboxIndex + 1} / ${lightboxItems.length}`;
  }

  function bindLightboxControls() {
    const modal = document.getElementById("galleryLightbox");
    if (!modal || modal.dataset.bound) return;
    modal.dataset.bound = "1";

    const closeBtn = document.getElementById("lightboxCloseBtn");
    const prevBtn = document.getElementById("lightboxPrevBtn");
    const nextBtn = document.getElementById("lightboxNextBtn");

    if (closeBtn) closeBtn.addEventListener("click", closeLightbox);
    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        lightboxIndex = (lightboxIndex - 1 + lightboxItems.length) % lightboxItems.length;
        updateLightboxSlide();
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        lightboxIndex = (lightboxIndex + 1) % lightboxItems.length;
        updateLightboxSlide();
      });
    }

    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeLightbox();
    });

    document.addEventListener("keydown", (e) => {
      if (!modal.classList.contains("is-open")) return;
      if (e.key === "Escape") closeLightbox();
      if (e.key === "ArrowLeft") {
        lightboxIndex = (lightboxIndex - 1 + lightboxItems.length) % lightboxItems.length;
        updateLightboxSlide();
      }
      if (e.key === "ArrowRight") {
        lightboxIndex = (lightboxIndex + 1) % lightboxItems.length;
        updateLightboxSlide();
      }
    });
  }

  function renderGalleryPage(gallery) {
    const container = document.getElementById("galleryGrid");
    if (!container) return;

    const activeItems = (Array.isArray(gallery) ? gallery : []).filter(
      g => g && (g.url || g.src) && String(g.status || "Active").trim().toLowerCase() === "active"
    );

    currentGalleryItems = activeItems;

    const filtered = activeCategoryFilter === "ALL"
      ? activeItems
      : activeItems.filter(item => String(item.category || "").toLowerCase().includes(activeCategoryFilter.toLowerCase()));

    const countLabel = document.getElementById("galleryCountLabel");
    if (countLabel) {
      countLabel.textContent = `Showing ${filtered.length} ${filtered.length === 1 ? "photograph" : "photographs"}`;
    }

    if (!filtered.length) {
      container.innerHTML = `
        <div class="search-empty-state">
          <div class="search-empty-icon">📷</div>
          <h3 class="search-empty-title">No photographs available yet</h3>
          <p class="search-empty-desc">Photos added from Admin Panel will appear here automatically.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = filtered.map((item, idx) => {
      const src = item.url || item.src || FALLBACK_IMG;
      return `
        <article class="gallery-editorial-card" data-idx="${idx}">
          <div class="gallery-editorial-media">
            <img
              src="${src}"
              alt="SKING AGROTECH Gallery"
              loading="lazy"
              onerror="this.onerror=null; this.src='${FALLBACK_IMG}';"
            >
            <span class="gallery-zoom-pill">🔍 View Full</span>
          </div>
        </article>
      `;
    }).join("");

    container.querySelectorAll(".gallery-editorial-card").forEach(card => {
      card.addEventListener("click", () => {
        const idx = Number(card.dataset.idx) || 0;
        openLightbox(filtered, idx);
      });
    });
  }

  function bindFilterPills() {
    const filterBar = document.getElementById("galleryFilterBar");
    if (!filterBar || filterBar.dataset.bound) return;
    filterBar.dataset.bound = "1";

    filterBar.querySelectorAll(".gallery-pill").forEach(btn => {
      btn.addEventListener("click", () => {
        filterBar.querySelectorAll(".gallery-pill").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        activeCategoryFilter = btn.dataset.filter || "ALL";
        renderGalleryPage(currentGalleryItems);
      });
    });
  }

  function bindCarouselArrows() {
    document.querySelectorAll(".gallery-nav-arrow[data-track]").forEach(btn => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => {
        const track = document.getElementById(btn.dataset.track);
        if (!track) return;
        track._autoScrollPaused = true;
        track.classList.remove("is-autoscrolling");
        const dir = Number(btn.dataset.dir) || 1;
        track.scrollBy({ left: dir * 350, behavior: "smooth" });
        clearTimeout(track._arrowResumeTimer);
        track._arrowResumeTimer = setTimeout(() => {
          track._autoScrollPaused = false;
          track.classList.add("is-autoscrolling");
        }, 1800);
      });
    });
  }

  function startTrackAutoScroll(track, speed = 0.85) {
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

  function buildVideoCardElement(v) {
    const rawMedia = String((v && (v.src || v.url || v.link)) || "").trim();
    const card = document.createElement("div");
    card.className = "gallery-video-card";

    if (!rawMedia) return null;

    const mediaBox = document.createElement("div");
    mediaBox.className = "gallery-video-media";

    const ytId = extractYouTubeId(rawMedia);
    if (ytId) {
      const iframe = document.createElement("iframe");
      iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(ytId)}?rel=0&modestbranding=1`;
      iframe.title = "Video";
      iframe.loading = "lazy";
      iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
      iframe.allowFullscreen = true;
      iframe.style.width = "100%";
      iframe.style.height = "100%";
      iframe.style.border = "0";
      mediaBox.appendChild(iframe);
    } else if (isDirectVideoFile(rawMedia) || !/^https?:\/\//i.test(rawMedia)) {
      const video = document.createElement("video");
      video.src = rawMedia;
      if (v && v.poster) video.poster = String(v.poster).trim();
      video.controls = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.preload = "metadata";
      video.addEventListener("error", () => {
        mediaBox.innerHTML = `
          <div class="gallery-video-fallback">
            <a href="${rawMedia.replace(/"/g, "&quot;")}" target="_blank" rel="noopener noreferrer">Open Video ↗</a>
          </div>
        `;
      });
      mediaBox.appendChild(video);
    } else {
      mediaBox.innerHTML = `
        <div class="gallery-video-fallback">
          <a href="${rawMedia.replace(/"/g, "&quot;")}" target="_blank" rel="noopener noreferrer">Open Video ↗</a>
        </div>
      `;
    }

    card.appendChild(mediaBox);
    return card;
  }

  function matchVideoCategory(video, type) {
    const raw = `${video.category || ""} ${video.title || ""} ${video.caption || ""}`.toLowerCase();
    if (type === "harvesting") return raw.includes("harvest");
    if (type === "packaging") return raw.includes("pack") || raw.includes("dispatch") || raw.includes("seal");
    if (type === "farming") {
      return raw.includes("farm") || raw.includes("cultivat") || raw.includes("spawn") || raw.includes("room");
    }
    return false;
  }

  function renderVideoCategoryTrack(trackId, vids, emptyLabel, enableDrag) {
    const videoTrack = document.getElementById(trackId);
    if (!videoTrack) return;
    videoTrack.innerHTML = "";
    enableDrag(videoTrack);

    if (!vids.length) {
      const emptyCard = document.createElement("div");
      emptyCard.className = "gallery-video-empty";
      emptyCard.textContent = emptyLabel;
      videoTrack.appendChild(emptyCard);
      return;
    }

    vids.forEach(v => {
      const card = buildVideoCardElement(v);
      if (card) videoTrack.appendChild(card);
    });
  }

  function renderSectionGallerySections(mediaStore) {
    const customStore =
      mediaStore && typeof mediaStore === "object"
        ? mediaStore
        : (window.SKING_GALLERY_MEDIA && typeof window.SKING_GALLERY_MEDIA.getAll === "function"
            ? window.SKING_GALLERY_MEDIA.getAll()
            : {});

    const store = {
      products: Array.isArray(customStore.products) ? customStore.products : [],
      farming: Array.isArray(customStore.farming) ? customStore.farming : [],
      cultivation: Array.isArray(customStore.cultivation) ? customStore.cultivation : [],
      branding: Array.isArray(customStore.branding) ? customStore.branding : [],
      videos: Array.isArray(customStore.videos) ? customStore.videos : []
    };

    const enableDrag = (track) => {
      if (track.dataset.dragBound) return () => false;
      track.dataset.dragBound = "1";
      let isDown = false;
      let startX = 0;
      let scrollLeft = 0;
      let dragged = false;

      track.addEventListener("mousedown", (e) => {
        if (e.button !== 0 || e.target.closest("video, iframe, a")) return;
        isDown = true;
        track._isPointerDown = true;
        dragged = false;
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
        track.classList.add("is-autoscrolling");
        setTimeout(() => { dragged = false; }, 40);
      });

      track.addEventListener("mousemove", (e) => {
        if (!isDown) return;
        e.preventDefault();
        const x = e.pageX - track.offsetLeft;
        const walk = (x - startX) * 1.3;
        if (Math.abs(walk) > 5) dragged = true;
        track.scrollLeft = scrollLeft - walk;
      });

      return () => dragged;
    };

    const renderImgTrack = (trackId, list, autoSpeed = 0.85) => {
      const track = document.getElementById(trackId);
      if (!track) return;
      track.innerHTML = "";
      const wasDragged = enableDrag(track);
      const validList = (list || []).filter(item => item && (item.src || item.url));

      validList.forEach((item, idx) => {
        const imgSrc = item.src || item.url;
        const slide = document.createElement("div");
        slide.className = "gallery-only-slide";
        slide.innerHTML = `
          <img src="${imgSrc}" alt="SKING AGROTECH Gallery" loading="eager" decoding="async" onerror="this.onerror=null; this.src='${FALLBACK_IMG}';">
        `;
        slide.addEventListener("click", () => {
          if (wasDragged()) return;
          openLightbox(
            validList.map(v => ({ url: v.src || v.url })),
            idx
          );
        });
        track.appendChild(slide);
      });

      startTrackAutoScroll(track, autoSpeed);
    };

    renderImgTrack("gallerySecProducts", store.products, 0.85);
    renderImgTrack("gallerySecFarming", store.farming, 0.8);
    renderImgTrack("gallerySecCultivation", store.cultivation, 0.85);
    renderImgTrack("gallerySecBranding", store.branding, 0.8);

    const allVids = (store.videos || []).filter(v => v && (v.src || v.url || v.link));
    const farmingVids = allVids.filter(v => matchVideoCategory(v, "farming"));
    const harvestingVids = allVids.filter(v => matchVideoCategory(v, "harvesting"));
    const packagingVids = allVids.filter(v => matchVideoCategory(v, "packaging"));

    renderVideoCategoryTrack(
      "galleryVidFarming",
      farmingVids,
      "Videos added from Admin Panel will appear here automatically.",
      enableDrag
    );
    renderVideoCategoryTrack(
      "galleryVidHarvesting",
      harvestingVids,
      "Videos added from Admin Panel will appear here automatically.",
      enableDrag
    );
    renderVideoCategoryTrack(
      "galleryVidPackaging",
      packagingVids,
      "Videos added from Admin Panel will appear here automatically.",
      enableDrag
    );
  }

  window.renderGalleryPage = renderGalleryPage;
  window.renderSectionGallerySections = renderSectionGallerySections;

  const handleGalleryPage = (db) => {
    if (!db) return;
    bindLightboxControls();
    bindFilterPills();
    bindCarouselArrows();
    if (document.getElementById("galleryGrid")) {
      renderGalleryPage(db.gallery || []);
    }
    renderSectionGallerySections(db.galleryMedia);
  };

  window.addEventListener("skingDataReady", (e) => handleGalleryPage(e.detail));
  window.addEventListener("skingGalleryMediaUpdated", (ev) => {
    renderSectionGallerySections(
      ev.detail || (window.SKING_GALLERY_MEDIA && window.SKING_GALLERY_MEDIA.getAll())
    );
  });

  document.addEventListener("DOMContentLoaded", () => {
    bindLightboxControls();
    bindFilterPills();
    bindCarouselArrows();
    const db = (typeof API !== "undefined") ? (API.getCachedData() || API.getLocalDB()) : null;
    if (db) handleGalleryPage(db);
    else renderSectionGallerySections();
  });
})();