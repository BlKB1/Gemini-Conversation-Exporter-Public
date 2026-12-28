"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const content = fs.readFileSync(path.join(root, "content.js"), "utf8");
const exp = fs.readFileSync(path.join(root, "export.js"), "utf8");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
assert.equal(manifest.version, "0.3.15");
assert.equal(manifest.content_scripts[0].run_at, "document_start");
assert.match(content, /const initialUrl = new URL\(location\.href\)/);
assert.match(content, /findHtmlPreview\(node\)/);
assert.match(content, /querySelectorAllDeep\(messageNode, selectors\)/);
assert.match(content, /message\.scrollIntoView\(\{ behavior: "auto"/);
assert.match(content, /finish\("preview-found", candidate\)/);
assert.match(content, /geminiExporterLastPreviewJump/);
assert.match(exp, /Preserve the exact Google account route selected by the source browser/);
assert.match(exp, /PREVIEW_JUMP_DIAGNOSTIC_KEY/);
assert.match(exp, /diagnosticLog\.navigation = navigation/);
assert.match(exp, /previewDetection: transcript\.previewDetection/);
// Exercise URL building using a browser-profile-specific Gemini route.
const vm = require("node:vm");
const sandbox = {
  URL, Promise, Date, Math, JSON, Number, String, RegExp, Array, Object, Error,
  document: { getElementById() { return { textContent:"", disabled:false, className:"", addEventListener(){} }; } },
  browser: { storage:{local:{get:async()=>({}),set:async()=>{},remove:async()=>{}}}, tabs:{query:async()=>[],get:async()=>null,create:async()=>({id:2}),sendMessage:async()=>null}, runtime:{getURL:p=>`moz-extension://test/${p}`}, downloads:{search:async()=>[],download:async()=>1} },
  navigator: { userAgent:"Firefox", language:"bg" }, window:{}, console, setTimeout, clearTimeout, Blob, btoa
};
vm.createContext(sandbox);
vm.runInContext(exp, sandbox, {filename:"export.js"});
const source = "https://gemini.google.com/u/1/app/abc123?authuser=1&hl=bg#conversation";
const preserved = vm.runInContext(`safeGeminiConversationUrl(${JSON.stringify(source)})`, sandbox);
assert.equal(preserved, source, "account route, Google query params and hash must be preserved");
vm.runInContext(`transcript = { sourceConversationUrl:${JSON.stringify(source)}, previewMessageIndex:3 }; globalThis.accountRouteCard = buildAttachmentCard();`, sandbox);
assert.ok(sandbox.accountRouteCard.includes("https://gemini.google.com/u/1/app/abc123?authuser=1&amp;hl=bg"), "generated attachment card must preserve the source-profile account route");
assert.match(sandbox.accountRouteCard, /__gce_open_html_preview=1/);
const jump = vm.runInContext(`geminiHtmlPreviewJumpUrl(${JSON.stringify(source)}, 3)`, sandbox);
const jumpUrl = new URL(jump);
assert.equal(jumpUrl.pathname, "/u/1/app/abc123", "the /u/N route must be retained");
assert.equal(jumpUrl.searchParams.get("authuser"), "1", "authuser must be retained");
assert.equal(jumpUrl.searchParams.get("hl"), "bg", "other Google query params must be retained");
assert.equal(jumpUrl.hash, "#conversation", "source hash must be retained");
assert.equal(jumpUrl.searchParams.get("__gce_open_html_preview"), "1");
assert.equal(jumpUrl.searchParams.get("__gce_html_message"), "3");
const marked = "https://gemini.google.com/u/1/app/abc123?authuser=1&__gce_open_html_preview=1&__gce_html_message=3";
const cleaned = vm.runInContext(`safeGeminiConversationUrl(${JSON.stringify(marked)})`, sandbox);
assert.equal(cleaned, "https://gemini.google.com/u/1/app/abc123?authuser=1", "only exporter-owned one-shot markers should be removed");
const identity1 = vm.runInContext(`geminiConversationIdentity(${JSON.stringify(source)})`, sandbox);
const identity2 = vm.runInContext(`geminiConversationIdentity("https://gemini.google.com/u/1/app/abc123?authuser=1&hl=en#other")`, sandbox);
assert.equal(identity1, identity2, "popup restore matching should ignore transient query/hash while retaining account route");
const otherAccount = vm.runInContext(`geminiConversationIdentity("https://gemini.google.com/u/0/app/abc123?authuser=0")`, sandbox);
assert.notEqual(identity1, otherAccount, "popup restore matching must not cross Google account routes");
console.log("v0.3.15 Firefox Preview navigation, source-profile URL preservation and account-aware state matching: PASS");
