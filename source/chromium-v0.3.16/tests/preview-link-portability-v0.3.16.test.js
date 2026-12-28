"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const content = fs.readFileSync(path.join(root, "content.js"), "utf8");
const exportJs = fs.readFileSync(path.join(root, "export.js"), "utf8");

// Extract the actual pure DOM traversal/preview locator and execute it against
// a light-DOM host with the preview element nested under an open shadow root.
const start = content.indexOf("  function querySelectorAllDeep(root, selector) {");
const end = content.indexOf("  function orderedRenderedMessages()", start);
assert.ok(start >= 0 && end > start, "deep preview locator must be present");
const locatorSource = content.slice(start, end);
const fakePreview = {
  tagName: "WEB-PREVIEW", id: "", className: "",
  getAttribute(name) { return name === "aria-label" ? "HTML Preview" : null; }
};
const fakeShadowRoot = {
  querySelectorAll(selector) {
    if (selector === "*") return [fakePreview];
    return selector.includes("web-preview") ? [fakePreview] : [];
  }
};
const fakeShadowHost = { shadowRoot: fakeShadowRoot };
const fakeMessage = {
  querySelectorAll(selector) {
    if (selector === "*") return [fakeShadowHost];
    return [];
  }
};
const locatorSandbox = { Set, Math, String, Boolean };
vm.createContext(locatorSandbox);
vm.runInContext(locatorSource + "\nglobalThis.locator = findHtmlPreview;", locatorSandbox);
const hit = locatorSandbox.locator(fakeMessage);
assert.equal(hit.element, fakePreview, "Preview nested in an open shadow root must be found");
assert.equal(hit.matchKind, "web-preview");
assert.equal(hit.shadowRootsScanned, 1);
assert.equal(hit.candidateCount, 1);

// Exercise the actual URL normalizer and jump builder from export.js.
const elements = new Map();
const document = { getElementById(id) { if (!elements.has(id)) elements.set(id, {textContent:"",disabled:false,className:"",addEventListener(){}}); return elements.get(id); } };
const sandbox = {
  document, URL, Promise, Date, Math, JSON, Number, String, RegExp, Array, Object, Error,
  Blob, TextEncoder, btoa, DOMParser: class {}, console, setTimeout, clearTimeout,
  browser: {storage:{local:{get:async()=>({}),set:async()=>{},remove:async()=>{}}},tabs:{query:async()=>[],get:async()=>null,create:async()=>({id:11}),sendMessage:async()=>null},runtime:{getURL:p=>`chrome-extension://test/${p}`},downloads:{search:async()=>[],download:async()=>1}}
};
vm.createContext(sandbox);
vm.runInContext(exportJs, sandbox, {filename:"export.js"});
const normalized = vm.runInContext('safeGeminiConversationUrl("https://gemini.google.com/u/1/app/abc123?authuser=1&usp=share")', sandbox);
assert.equal(normalized, "https://gemini.google.com/app/abc123", "profile-local account selectors and tracking params must be removed while retaining the conversation id");
const jump = vm.runInContext('geminiHtmlPreviewJumpUrl("https://gemini.google.com/u/1/app/abc123?authuser=1", 7)', sandbox);
const jumpUrl = new URL(jump);
assert.equal(jumpUrl.pathname, "/app/abc123");
assert.equal(jumpUrl.searchParams.get("authuser"), null);
assert.equal(jumpUrl.searchParams.get("__gce_open_html_preview"), "1");
assert.equal(jumpUrl.searchParams.get("__gce_html_message"), "7");
console.log("v0.3.16 deep-shadow HTML Preview detection and portable Gemini URL tests: PASS");
