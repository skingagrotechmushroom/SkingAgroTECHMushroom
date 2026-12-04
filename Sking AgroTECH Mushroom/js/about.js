/**
 * SKING AGROTECH - About Page (about.html) Logic
 */
(function () {
  const renderAboutPage = (db) => {
    if (!db || !db.settings) return;
    if (typeof applyBusinessSettings === "function") {
      applyBusinessSettings(db.settings);
    }
  };

  window.addEventListener("skingDataReady", (e) => renderAboutPage(e.detail));

  document.addEventListener("DOMContentLoaded", () => {
    const db = (typeof API !== "undefined") ? (API.getCachedData() || API.getLocalDB()) : null;
    if (db) renderAboutPage(db);
  });
})();
