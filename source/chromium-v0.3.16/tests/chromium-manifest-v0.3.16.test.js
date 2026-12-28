"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

test("Chromium MV3 manifest target: PASS", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, "0.3.16");
  assert.equal(manifest.minimum_chrome_version, "99");
  assert.equal(manifest.default_locale, "en");
  assert.equal(manifest.name, "__MSG_extensionName__");
  assert.equal(manifest.action.default_title, "__MSG_actionTitle__");
  for (const locale of ["en", "bg"]) assert.ok(require("node:fs").existsSync(require("node:path").join(root, "_locales", locale, "messages.json")));
  assert.equal("browser_specific_settings" in manifest, false);
  assert.deepEqual(manifest.permissions, ["activeTab", "downloads", "tabs", "storage", "unlimitedStorage"]);
  assert.deepEqual(manifest.host_permissions, ["https://gemini.google.com/*"]);
  assert.equal(manifest.action.default_popup, "popup.html");
  assert.equal(Array.isArray(manifest.background?.service_worker), false);
  for (const size of [16, 32, 48, 96, 128]) {
    const icon = `icons/icon-${size}.png`;
    assert.equal(manifest.icons[String(size)], icon);
    assert.equal(manifest.action.default_icon[String(size)], icon);
    assert.ok(fs.existsSync(path.join(root, icon)), `missing ${icon}`);
  }
});
