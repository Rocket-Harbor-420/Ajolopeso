// Host this panel on the same HTTPS origin as the merchant API so the
// Secure, HttpOnly, SameSite session cookie remains first-party.
window.AJOLOPESO_DASHBOARD_CONFIG = Object.freeze({
  apiBaseUrl: "",
  checkoutBaseUrl: "",
});
