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
  for (const platform of ["firefox", "chromium"]) {
    // Browser UI English wins even when web-content preferences/navigator are Bulgarian.
    let r = await loadLocale({ platform, ui:"en-US", nav:"bg-BG", navs:["bg-BG","en-US"], accepted:["bg-BG","en-US"] });
    assert.equal(r.api.locale, "en", `${platform}: UI English must select English`);
    assert.equal(r.api.languageSource, "i18n.getUILanguage");
    assert.match(r.api.t("captureButton"), /Capture current conversation/);
    assert.equal(r.document.documentElement.lang, "en");

    // Browser UI Bulgarian wins even when web-content preferences/navigator are English.
    r = await loadLocale({ platform, ui:"bg-BG", nav:"en-US", navs:["en-US","bg-BG"], accepted:["en-US","bg-BG"] });
    assert.equal(r.api.locale, "bg", `${platform}: UI Bulgarian must select Bulgarian`);
    assert.equal(r.api.languageSource, "i18n.getUILanguage");
    assert.match(r.api.t("captureButton"), /Заснеми/);
    assert.equal(r.document.documentElement.lang, "bg");

    for (const [ui, expected] of [["bg","bg"],["bg-BG","bg"],["bg_CH","bg"],["en","en"],["en-US","en"],["en-GB","en"],["de-DE","en"],["fr-FR","en"],["zh-CN","en"]]) {
      r = await loadLocale({ platform, ui, nav:"en-US" });
      assert.equal(r.api.locale, expected, `${platform} UI ${ui} should resolve to ${expected}`);
    }
  }

  // Fallback when the browser UI locale API is unavailable.
  let r = await loadLocale({ platform:"chromium", ui:"", nav:"en-US", navs:["en-US"], accepted:["bg-BG"] });
  assert.equal(r.api.locale, "en");
  assert.equal(r.api.languageSource, "navigator.language-fallback");
  r = await loadLocale({ platform:"chromium", uiThrows:true, nav:"", navs:[], accepted:["bg-BG"] });
  assert.equal(r.api.locale, "bg");
  assert.equal(r.api.languageSource, "i18n.getAcceptLanguages[0]-fallback");
  r = await loadLocale({ platform:"chromium", uiThrows:true, nav:"", navs:[], accepted:[], acceptThrows:true });
  assert.equal(r.api.locale, "en");

  console.log("v0.3.15 browser UI locale detection on Firefox and Chromium: PASS");
})().catch(error => { console.error(error); process.exitCode = 1; });
