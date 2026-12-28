/* Hide extension helper UI until the browser-specific locale source resolves. */
(() => {
  const protocol = globalThis.location?.protocol;
  if ((protocol === "chrome-extension:" || protocol === "moz-extension:") && globalThis.document?.documentElement) {
    document.documentElement.classList.add("locale-pending");
  }
})();
