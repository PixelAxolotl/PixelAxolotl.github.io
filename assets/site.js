/* ============================================================
   site.js — shared behaviour for the non-gallery pages
   Handles AOS safely: if the CDN is blocked or the visitor
   prefers reduced motion, elements are simply shown instead of
   being left at opacity 0 by the AOS stylesheet.
   ============================================================ */
(function () {
  "use strict";

  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hasAOS = typeof window.AOS !== "undefined";

  if (hasAOS && !reduce) {
    try {
      window.AOS.init({
        duration: 700,
        easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
        once: true,
        offset: 60
      });
      return;
    } catch (e) {
      hasAOS = false;
    }
  }

  if (!hasAOS || reduce) {
    Array.prototype.forEach.call(document.querySelectorAll("[data-aos]"), function (el) {
      el.removeAttribute("data-aos");
      el.removeAttribute("data-aos-delay");
      el.removeAttribute("data-aos-duration");
    });
  }
})();
