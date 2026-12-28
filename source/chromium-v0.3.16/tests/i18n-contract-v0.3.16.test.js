"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const localeSource = read("locale.js");
const manifest = JSON.parse(read("manifest.json"));
const html = read("popup.html");
const downloadHtml = read("download.html");
const printHtml = read("print.html");
const exp = read("export.js");
const content = read("content.js");
const docx = read("docx.js");
const popup = read("popup.html");

assert.equal(manifest.version, "0.3.16");
assert.equal(manifest.default_locale, "en", "localized manifest metadata requires an English fallback locale");
assert.equal(manifest.name, "__MSG_extensionName__");
assert.equal(manifest.description, "__MSG_extensionDescription__");
assert.equal(manifest.action.default_title, "__MSG_actionTitle__");
for (const locale of ["en", "bg"]) {
  const messages = JSON.parse(read(`_locales/${locale}/messages.json`));
  for (const key of ["extensionName", "extensionDescription", "actionTitle"]) assert.ok(messages[key]?.message, `${locale} manifest localization missing ${key}`);
}
assert.equal(manifest.content_scripts[0].js[0], "build-meta.js", "build metadata must load first");
assert.equal(manifest.content_scripts[0].js[1], "locale.js", "content script must load localization before content.js");
assert.match(popup, /<script src="build-meta\.js"><\/script>[\s\S]*<script src="locale\.js"><\/script>[\s\S]*<script src="math-engine\.js"><\/script>[\s\S]*<script src="docx\.js"><\/script>[\s\S]*<script src="export\.js"><\/script>/);
assert.match(downloadHtml, /<script src="build-meta\.js"><\/script>[\s\S]*<script src="locale\.js"><\/script>[\s\S]*<script src="download\.js"><\/script>/);
assert.match(printHtml, /<script src="build-meta\.js"><\/script>[\s\S]*<script src="locale\.js"><\/script>[\s\S]*<script src="print\.js"><\/script>/);
assert.match(popup, /data-i18n-alt="iconAlt"/);
assert.match(localeSource, /getUILanguage/);
assert.match(localeSource, /navigatorLanguage/);
assert.match(localeSource, /languageSource/);
assert.match(localeSource, /data-i18n-alt/);
assert.match(exp, /getDocumentLang\(\)/);
assert.match(exp, /uiLocale: getUiLocale\(\)/);
assert.match(exp, /await \(i18n\?\.ready/);
assert.match(content, /imageAltGeneratedFigure/);
assert.match(content, /imageAltGeminiGenerated/);
assert.match(content, /imageAltCanvas/);
assert.match(docx, /getUiLocale\(\) === "bg" \? "bg-BG" : "en-US"/);
assert.doesNotMatch(popup, /comment block|коментарен блок/i);

const used = new Set();
for (const file of ["popup.html","download.html","print.html","export.js","content.js","download.js","print.js","docx.js"]) {
  const text = read(file);
  for (const m of text.matchAll(/\b(?:t|tr)\(["']([^"']+)["']/g)) used.add(m[1]);
  for (const m of text.matchAll(/data-i18n(?:-[a-z-]+)?=["']([^"']+)["']/g)) used.add(m[1]);
}
async function load(language) {
  const ctx = {
    navigator:{language, languages:[language], userAgent:"Firefox/128"},
    browser:{
      i18n:{getUILanguage(){return language;}},
      runtime:{getManifest(){return {browser_specific_settings:{gecko:{id:"test@example.org"}}};}}
    },
    location:{protocol:"moz-extension:"},
    document:undefined
  };
  vm.createContext(ctx);
  vm.runInContext(localeSource, ctx, {filename:"locale.js"});
  await ctx.GeminiExporterI18n.ready;
  return ctx.GeminiExporterI18n;
}
(async () => {
  for (const language of ["bg-BG","en-US","de-DE"]) {
    const api = await load(language);
    for (const key of used) assert.notEqual(api.t(key), key, `${language}: missing translation key ${key}`);
  }
  assert.equal((await load("bg-BG")).locale, "bg");
  assert.equal((await load("en-US")).locale, "en");
  assert.equal((await load("de-DE")).locale, "en");
console.log("v0.3.16 localization contract, complete translation-key coverage, popup/helper integration and export language metadata: PASS");
})().catch(error => { console.error(error); process.exitCode = 1; });
