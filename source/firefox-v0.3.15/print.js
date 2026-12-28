"use strict";
(async function () {
  const api = globalThis.browser || globalThis.chrome;
  try { await (globalThis.GeminiExporterI18n?.ready || Promise.resolve()); } catch (_) {}
  const t = (key, values) => globalThis.GeminiExporterI18n?.t(key, values) ?? key;
  const key = new URL(location.href).searchParams.get("key");
  const main = document.querySelector("main");
  if (!key || !api?.storage?.local) {
    main.innerHTML = `<h1>${t("pdfUnavailableTitle")}</h1><p>${t("pdfMissingBody")}</p>`;
    return;
  }

  const PRINT_CSS = `
@page{size:A4;margin:14mm 13mm 15mm}
@media print{
 html,body{background:#fff!important;color:#202938!important;margin:0!important;padding:0!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
 body *{opacity:1!important;filter:none!important}
 main{max-width:none!important;width:auto!important;margin:0!important;padding:0!important}
 .message-content,.message-content *{color:#202938!important;-webkit-text-fill-color:#202938!important;background-color:transparent!important}
 /* Gemini's saved inline layout can carry desktop viewport offsets into A4. Reset
    ordinary blocks for print, but leave every preserved math subtree untouched. */
 .message-content{width:auto!important;max-width:100%!important;margin-left:0!important;margin-right:0!important;height:auto!important;min-height:0!important;max-height:none!important}
 .message-content *:not(.export-math-preserved):not(.export-math-preserved *):not(math):not(math *){box-sizing:border-box!important;width:auto!important;min-width:0!important;max-width:100%!important;height:auto!important;min-height:0!important;max-height:none!important;margin-left:0!important;margin-right:0!important}
 .message-content math.pdf-native-math{font-family:"Cambria Math","STIX Two Math","DejaVu Serif",serif!important;font-size:1.12em!important;line-height:1.35!important;color:#202938!important;overflow:visible!important;max-width:100%!important}
 .message-content math.pdf-native-math[display="block"]{display:block!important;text-align:center!important;margin:9px auto!important}
 .message-content math.pdf-native-math mtable{display:table!important;margin:0 auto!important;border-collapse:separate!important;border-spacing:.34em .42em!important}
 .message-content math.pdf-native-math mtr{display:table-row!important}
 .message-content math.pdf-native-math mtd{display:table-cell!important;padding:0 .18em!important;vertical-align:middle!important}
 .message-content math.pdf-native-math mtd:first-child{text-align:right!important}
 .message-content math.pdf-native-math mtd:last-child{text-align:left!important}
 .message-content table{width:100%!important}
 .message-content img{width:auto!important;height:auto!important;max-width:100%!important}
 .message-content .export-math-root{max-width:none!important;overflow:visible!important}
 .message-content pre{background:#f1f4f8!important}
 .message-content th{background:#edf2f7!important}
 .message-content .export-generated-figure{background:#fff!important}
 .document-head,.message,.attachment-fallback{box-shadow:none!important}
 .document-head{break-inside:avoid;page-break-inside:avoid}
 .message{break-inside:auto!important;page-break-inside:auto!important;margin:0 0 12px!important;border-radius:0!important;border-left-width:3px!important;padding:12px!important}
 .message>header{break-after:avoid-page;page-break-after:avoid}
 .message-content{overflow:visible!important}
 .message-content *{max-width:100%!important}
 .export-table-scroll{display:block!important;overflow:visible!important;width:100%!important}
 table{width:100%!important;max-width:100%!important;break-inside:auto;page-break-inside:auto;border-collapse:collapse!important}
 thead{display:table-header-group}
 tr,th,td{break-inside:avoid;page-break-inside:avoid}
 figure,.export-generated-figure,img,svg,canvas{break-inside:avoid;page-break-inside:avoid}
 img{max-width:100%!important;height:auto!important}
 pre{white-space:pre-wrap!important;overflow:visible!important;word-break:break-word}
 h1,h2,h3,h4{break-after:avoid-page;page-break-after:avoid}
 a{color:#155da8!important;text-decoration:underline}
 .footer{margin-top:10px}
}
`;

  async function waitForImage(img, timeoutMs = 9000) {
    const loaded = () => img.complete && img.naturalWidth > 0 && img.naturalHeight > 0;
    if (loaded()) {
      try { if (img.decode) await Promise.race([img.decode(), new Promise(r => setTimeout(r, 1800))]); } catch (_) {}
      return loaded();
    }
    await new Promise(resolve => {
      let settled = false;
      const finish = () => { if (settled) return; settled = true; clearTimeout(timer); img.removeEventListener("load", finish); img.removeEventListener("error", finish); resolve(); };
      const timer = setTimeout(finish, timeoutMs);
      img.addEventListener("load", finish, { once:true });
      img.addEventListener("error", finish, { once:true });
      if (img.complete) finish();
    });
    if (loaded() && img.decode) { try { await Promise.race([img.decode(), new Promise(r => setTimeout(r, 1800))]); } catch (_) {} }
    return loaded();
  }

  try {
    const stored = await api.storage.local.get(key);
    const html = stored[key];
    if (typeof html !== "string" || !/^<!doctype html>/i.test(html.trim())) throw new Error("pdf-preview-data-missing");
    await api.storage.local.remove(key);
    const withPrintCss = html.replace(/<\/head>/i, `<style id="gemini-pdf-print-overrides">${PRINT_CSS}</style></head>`);
    document.open();
    document.write(withPrintCss);
    document.close();
    if (document.fonts?.ready) await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 4500))]).catch(() => {});
    const images = Array.from(document.images || []);
    const loaded = await Promise.all(images.map(img => waitForImage(img)));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    document.documentElement.setAttribute("data-pdf-images-total", String(images.length));
    document.documentElement.setAttribute("data-pdf-images-loaded", String(loaded.filter(Boolean).length));
    window.focus();
    window.print();
  } catch (error) {
    const safe = String(error?.message || "pdf-preview-failed").replace(/[<>]/g, "").slice(0,120);
    document.body.innerHTML = `<main><h1>${t("pdfFailedTitle")}</h1><p>${safe}</p><p>${t("pdfMissingBody")}</p></main>`;
  }
})();
