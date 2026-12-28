"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "locale.js"), "utf8");

async function loadLocale({ platform, ui = "bg-BG", nav = "bg-BG", navs = [nav], accepted = [], uiThrows = false, acceptThrows = false } = {}) {
  const textNode = { textContent:"fallback", getAttribute(name){ return name === "data-i18n" ? "captureButton" : null; }, setAttribute(){} };
  const document = {
    readyState:"complete",
    documentElement:{ lang:"", classList:{ removed:false, remove(name){ if(name === "locale-pending") this.removed = true; } } },
    querySelectorAll(selector){ return selector === "[data-i18n]" ? [textNode] : []; }
  };
  const i18n = {
    getUILanguage(){ if (uiThrows) throw new Error("ui-language-unavailable"); return ui; },
    async getAcceptLanguages(){ if (acceptThrows) throw new Error("accept-languages-unavailable"); return accepted; }
  };
  const manifest = platform === "firefox" ? { browser_specific_settings:{ gecko:{ id:"test@example.org" } } } : { manifest_version:3 };
  const api = { i18n, runtime:{ getManifest(){ return manifest; } } };
  const sandbox = {
    navigator:{ language:nav, languages:navs, userAgent:platform === "firefox" ? "Firefox/128" : "Chrome/130" },
    document,
    location:{ protocol:platform === "firefox" ? "moz-extension:" : "chrome-extension:" },
    ...(platform === "firefox" ? { browser:api } : { chrome:api })
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename:"locale.js" });
  const localeApi = sandbox.GeminiExporterI18n;
  await localeApi.ready;
  return { api:localeApi, document, textNode };
}

(async () => {
  // Firefox keeps the v0.3.15-proven extension UI locale priority.
  let r = await loadLocale({ platform:"firefox", ui:"en-US", nav:"bg-BG", navs:["bg-BG","en-US"], accepted:["bg-BG","en-US"] });
  assert.equal(r.api.locale, "en", "Firefox UI English must select English");
  assert.equal(r.api.languageSource, "i18n.getUILanguage");
  assert.match(r.api.t("captureButton"), /Capture current conversation/);
  assert.equal(r.document.documentElement.lang, "en");

  r = await loadLocale({ platform:"firefox", ui:"bg-BG", nav:"en-US", navs:["en-US","bg-BG"], accepted:["en-US","bg-BG"] });
  assert.equal(r.api.locale, "bg", "Firefox UI Bulgarian must select Bulgarian");
  assert.equal(r.api.languageSource, "i18n.getUILanguage");
  assert.match(r.api.t("captureButton"), /Заснеми/);
  assert.equal(r.document.documentElement.lang, "bg");

  // Chromium/Vivaldi: Navigator language wins over the extension API.
  // This reproduces the real diagnostic values: UI API=bg, Navigator=en.
  r = await loadLocale({ platform:"chromium", ui:"bg", nav:"en", navs:["en","de","ru","bg-BG","bg"], accepted:["en","de","ru","bg-BG","bg"] });
  assert.equal(r.api.locale, "en", "Chromium must choose English when Navigator says en but extension i18n says bg");
  assert.equal(r.api.languageSource, "navigator.language");
  assert.match(r.api.t("captureButton"), /Capture current conversation/);
  assert.equal(r.document.documentElement.lang, "en");

  r = await loadLocale({ platform:"chromium", ui:"en-US", nav:"bg-BG", navs:["bg-BG","en-US"], accepted:["bg-BG","en-US"] });
  assert.equal(r.api.locale, "bg", "Chromium Navigator Bulgarian must select Bulgarian even if extension i18n says en");
  assert.equal(r.api.languageSource, "navigator.language");
  assert.match(r.api.t("captureButton"), /Заснеми/);

  // Platform locale mapping remains BG / EN / English fallback.
  for (const [language, expected] of [["bg","bg"],["bg-BG","bg"],["bg_CH","bg"],["en","en"],["en-US","en"],["en-GB","en"],["de-DE","en"],["fr-FR","en"],["zh-CN","en"]]) {
    r = await loadLocale({ platform:"chromium", ui:"bg-BG", nav:language, navs:[language], accepted:[language] });
    assert.equal(r.api.locale, expected, `Chromium Navigator ${language} should resolve to ${expected}`);
  }

  // Chromium fallbacks are used only when higher-priority Navigator values are absent.
  r = await loadLocale({ platform:"chromium", ui:"bg-BG", nav:"", navs:[], accepted:[] });
  assert.equal(r.api.locale, "bg");
  assert.equal(r.api.languageSource, "i18n.getUILanguage-fallback");

  r = await loadLocale({ platform:"chromium", ui:"", uiThrows:true, nav:"", navs:[], accepted:["bg-BG"] });
  assert.equal(r.api.locale, "bg");
  assert.equal(r.api.languageSource, "i18n.getAcceptLanguages[0]-fallback");

  r = await loadLocale({ platform:"chromium", ui:"", uiThrows:true, nav:"", navs:[], accepted:[], acceptThrows:true });
  assert.equal(r.api.locale, "en");

  // Firefox fallback path remains functional if getUILanguage() is unavailable.
  r = await loadLocale({ platform:"firefox", ui:"", uiThrows:true, nav:"en-US", navs:["en-US"], accepted:["bg-BG"] });
  assert.equal(r.api.locale, "en");
  assert.equal(r.api.languageSource, "navigator.language-fallback");

  console.log("v0.3.16 platform-specific locale detection: Firefox UI API preserved; Chromium Navigator-first Vivaldi correction: PASS");
})().catch(error => { console.error(error); process.exitCode = 1; });
