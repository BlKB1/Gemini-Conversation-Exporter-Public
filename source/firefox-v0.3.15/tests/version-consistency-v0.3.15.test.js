"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const manifest = JSON.parse(read("manifest.json"));
const buildMeta = read("build-meta.js");
const popup = read("popup.html");
const exp = read("export.js");
const content = read("content.js");
const VERSION = "0.3.15";
assert.equal(manifest.version, VERSION);
assert.match(buildMeta, new RegExp(`version: \\"${VERSION}\\"`));
assert.match(popup, new RegExp(`id=\\"version\\">v${VERSION}<`));
assert.match(exp, /GeminiExporterBuild\?\.version/);
assert.match(content, /GeminiExporterBuild\?\.version/);
assert.match(exp, /version: EXT_VERSION/);
assert.match(exp, /buildVersion:/);
assert.match(exp, /packageVersion:/);
assert.match(exp, /exportFooter.*EXT_VERSION|version: EXT_VERSION/s);
for (const htmlName of ["popup.html", "download.html", "print.html"]) {
  assert.ok(read(htmlName).includes('<script src="build-meta.js"></script>'));
}
for (const cs of manifest.content_scripts || []) assert.equal(cs.js[0], "build-meta.js");
for (const activeFile of ["manifest.json", "popup.html", "export.js", "content.js", "build-meta.js"]) {
  const txt = read(activeFile);
  assert.doesNotMatch(txt, /0\.3\.(?:9|11|12)(?!\d)/, `${activeFile} contains a stale active version literal`);
}
console.log("v0.3.15 build/version consistency across popup, capture, HTML/PDF and diagnostics: PASS");
