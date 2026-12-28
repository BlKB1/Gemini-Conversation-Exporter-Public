"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const popup = read("popup.html");
const exportJs = read("export.js");
const manifest = JSON.parse(read("manifest.json"));
const printJs = read("print.js");
const downloadHtml = read("download.html");
const downloadJs = read("download.js");

for (const id of ["stateTitle","stateText","state","result","capture","build","pdf","docx","captureSummary","downloadDiagnostic"]) {
  assert.equal((popup.match(new RegExp(`id=[\\"']${id}[\\"']`, "g")) || []).length, 1, `popup must contain exactly one #${id}`);
}
assert.equal(manifest.version, "0.3.15");
assert.equal(manifest.action.default_popup, "popup.html");
assert.equal(manifest.version, "0.3.15");
assert.deepEqual(Object.keys(manifest.icons).sort(), ["128","16","32","48","96"].sort());
assert.deepEqual(manifest.action.default_icon, manifest.icons);
for (const size of [16,32,48,96,128]) assert.ok(fs.existsSync(path.join(root, `icons/icon-${size}.png`)), `missing ${size}px icon`);
assert.match(popup, /Изтегли пълния диагностичен лог \(JSON\)/);
assert.match(exportJs, /geminiExporterLastDiagnostic/);
assert.match(exportJs, /gemini-exporter-diagnostic@1/);
assert.match(exportJs, /beginExportDiagnostic\("HTML"\)/);
assert.match(exportJs, /beginExportDiagnostic\("PDF"\)/);
assert.match(exportJs, /beginExportDiagnostic\("DOCX"\)/);
assert.match(downloadJs, /appendDiagnosticDownloadResult/);
assert.match(exportJs, /conversationTextInLog: false/);
assert.match(exportJs, /fullConversationUrlsInLog: false/);
assert.match(exportJs, /filenamesInLog: false/);
assert.match(exportJs, /credentialsOrCookiesInLog: false/);
assert.ok(manifest.permissions.includes("storage"));
assert.ok(manifest.permissions.includes("unlimitedStorage"));
assert.ok(manifest.permissions.includes("downloads"));
assert.ok(manifest.permissions.includes("tabs"));
assert.equal(fs.existsSync(path.join(root, "export.html")), false);
assert.equal(fs.existsSync(path.join(root, "popup.js")), false);
assert.doesNotMatch(popup, /filePicker|fileSummary|избери оригиналния HTML файл|Downloads\. Той ще бъде вграден/i);
assert.doesNotMatch(exportJs, /indexedDB|selectedAsset|selectedStats|companionHtmlAsset|ensureCompanionHtmlAsset|filePicker|chooseHtml|gce-original-html-payload|original-html-asset-not-selected/);
assert.doesNotMatch(exportJs, /downloads\.search\(\{\s*filename:/);
assert.match(exportJs, /api\.storage\.local\.set/);
assert.match(exportJs, /api\.storage\.local\.get/);
assert.match(exportJs, /gemini-export-html@3/);
assert.match(exportJs, /gemini-export-pdf@3/);
assert.match(exportJs, /gemini-export-docx@4/);
assert.match(exportJs, /handoffDownload\(blob, "gemini-conversation-export\.html", "HTML"\)/);
assert.match(exportJs, /handoffDownload\(blob, "gemini-conversation-export\.docx", "DOCX"\)/);
assert.doesNotMatch(exportJs, /api\.downloads\.download/, "popup must not own downloadable Blob URLs");
assert.match(exportJs, /active: false/);
assert.match(downloadHtml, /download\.js/);
assert.match(downloadJs, /api\.downloads\.download/);
assert.match(downloadJs, /URL\.createObjectURL/);
assert.match(downloadJs, /URL\.revokeObjectURL/);
assert.match(downloadJs, /api\.tabs\.remove/);
assert.match(downloadJs, /saveAs: true/);
assert.match(exportJs, /t\("htmlPreviewLink"\)/);
assert.match(exportJs, /t\("conversationLink"\)/);
assert.match(exportJs, /gemini-conversation-export\.html/);
assert.match(exportJs, /api\.tabs\.query\(\{ active: true, currentWindow: true \}\)/);
assert.match(exportJs, /api\.tabs\.create\(\{ url: api\.runtime\.getURL\(`print\.html/);
assert.equal((exportJs.match(/api\.tabs\.create/g) || []).length, 2, "one inactive helper tab handles HTML/DOCX downloads and one tab handles PDF print");
assert.doesNotMatch(printJs, /HTML ZIP/);
assert.doesNotMatch(popup, /Коментар|коментарен блок|comment block/i, "Gemini UI must not contain comment-block controls");

// Execute the actual card builder with realistic source links.
const fakeElements = new Map();
const document = { getElementById(id) { if (!fakeElements.has(id)) fakeElements.set(id, { textContent:"", disabled:false, className:"", addEventListener(){} }); return fakeElements.get(id); } };
const sandbox = {
  document, URL, Promise, Date, Math, JSON, Number, String, RegExp, Array, Object, Error,
  browser: { i18n:{getUILanguage:()=>"bg-BG"}, storage:{ local:{ get:async()=>({}), set:async()=>{}, remove:async()=>{} } }, tabs:{ query:async()=>[], get:async()=>null, create:async()=>({id:77}), sendMessage:async()=>null }, runtime:{getManifest:()=>({browser_specific_settings:{gecko:{id:"test@example.org"}}}),getURL:path=>`moz-extension://test/${path}`}, downloads:{ search:async()=>[], download:async()=>1 } },
  navigator:{language:"bg-BG",languages:["bg-BG"]},
  window:{}, console, setTimeout, clearTimeout, Blob, btoa
};
vm.createContext(sandbox);
vm.runInContext(read("locale.js"), sandbox, { filename:"locale.js" });
vm.runInContext(exportJs, sandbox, { filename:"export.js" });
vm.runInContext(`transcript = { sourceConversationUrl:"https://gemini.google.com/app/abc123", previewMessageIndex:4 }; globalThis.card = buildAttachmentCard();`, sandbox);
assert.match(sandbox.card, /__gce_open_html_preview=1/);
assert.match(sandbox.card, /__gce_html_message=4/);
assert.match(sandbox.card, /Отвори оригиналния разговор в Gemini/);
assert.doesNotMatch(sandbox.card, /Изтегли оригиналния HTML файл|byte-for-byte|ВГРАДЕН ФАЙЛ/);

// Build the actual transcript HTML and verify the preview link is a navigation link only.
vm.runInContext(`transcript = {
  sourceConversationUrl:"https://gemini.google.com/app/abc123",
  previewMessageIndex:4,
  messageCount:1,
  counts:{tables:0,mathElements:0,imageElementsSeen:0,generatedFigurePayloadsInserted:0,generatedFigurePlaceholders:0},
  messages:[{role:"assistant",index:4,html:"<p>Generated HTML preview</p>"}]
}; globalThis.exportHtml = buildTranscriptHtml("html");`, sandbox);
assert.match(sandbox.exportHtml, /Отиди до HTML Preview в оригиналния разговор/);
assert.match(sandbox.exportHtml, /Отвори оригиналния разговор в Gemini/);
assert.doesNotMatch(sandbox.exportHtml, /gce-original-html-payload|data\.base64|Изтегли оригиналния HTML файл/);

// Verify storage.local save/restore, without IndexedDB.
(async () => {
  const stored = {};
  sandbox.browser.storage.local.set = async value => Object.assign(stored, value);
  sandbox.browser.storage.local.get = async key => ({ [key]: stored[key] });
  sandbox.browser.storage.local.remove = async key => { delete stored[key]; };
  sandbox.browser.tabs.query = async () => [{ id: 9, url:"https://gemini.google.com/app/abc123" }];
  sandbox.browser.tabs.get = async id => ({ id, url:"https://gemini.google.com/app/abc123" });
  sandbox.browser.tabs.sendMessage = async () => ({ ok:true, data:{
    messageCount:2,userMessages:1,assistantMessages:1,previewMessageIndex:2,
    counts:{tables:0,mathElements:0,imageElementsSeen:0,generatedFigureHosts:0,generatedFigurePayloadsInserted:0,generatedFigurePlaceholders:0},
    messages:[{role:"user",index:1,html:"<p>Question</p>"},{role:"assistant",index:2,html:"<p>Answer</p>"}]
  }});
  await vm.runInContext("capture()", sandbox);
  assert.equal(fakeElements.get("build").disabled, false, "HTML should be enabled immediately after capture");
  assert.equal(fakeElements.get("pdf").disabled, false, "PDF should be enabled immediately after capture");
  assert.equal(fakeElements.get("docx").disabled, false, "DOCX should be enabled immediately after capture");
  assert.ok(stored.geminiExporterPopupState, "capture should save the transcript in browser.storage.local");
  vm.runInContext("transcript = null", sandbox);
  await vm.runInContext("savePopupState()", sandbox);
  assert.ok(stored.geminiExporterPopupState, "transcript should be persisted in browser.storage.local");
  vm.runInContext("transcript = null", sandbox);
  sandbox.browser.tabs.query = async () => [{url:"https://gemini.google.com/app/abc123"}];
  await vm.runInContext("restorePopupState()", sandbox);
  assert.equal(vm.runInContext("transcript.messageCount", sandbox), 2, "matching conversation should be restored");
  assert.equal(fakeElements.get("build").disabled, false);
  sandbox.browser.tabs.query = async () => [{url:"https://gemini.google.com/app/different"}];
  vm.runInContext("transcript = null", sandbox);
  await vm.runInContext("restorePopupState()", sandbox);
  assert.equal(vm.runInContext("transcript", sandbox), null, "state from another conversation must not be restored");
  // The popup hands the prepared bytes to a stable inactive extension tab.
  let queued = null;
  sandbox.browser.storage.local.set = async value => { queued = value; Object.assign(stored, value); };
  const blob = new Blob(["HTML output"], {type:"text/html;charset=utf-8"});
  const handoff = await vm.runInContext('handoffDownload', sandbox)(blob, "test.html", "HTML");
  assert.ok(queued && queued[handoff.key], "download payload must be persisted before the helper tab opens");
  assert.equal(handoff.helperTabId, 77, "the helper tab must be created without replacing the popup UI");
  assert.equal(queued[handoff.key].filename, "test.html");
  assert.equal(queued[handoff.key].sizeBytes, 11);
  console.log("v0.3.15 transcript, source links, storage persistence and durable download handoff: PASS");
})().catch(error => { console.error(error); process.exitCode = 1; });

