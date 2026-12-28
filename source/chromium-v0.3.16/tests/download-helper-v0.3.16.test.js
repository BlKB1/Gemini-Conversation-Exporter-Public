"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "download.js"), "utf8");
const payload = Buffer.from("Gemini export payload", "utf8").toString("base64");
const jobKey = "geminiExporterDownloadJob_test";
const job = { key:jobKey, format:"HTML", filename:"test.html", mimeType:"text/html;charset=utf-8", sizeBytes:Buffer.from("Gemini export payload").length, payloadBase64:payload, createdAt:Date.now() };
const DIAGNOSTIC_KEY = "geminiExporterLastDiagnostic";
const store = {
  [jobKey]:job,
  [DIAGNOSTIC_KEY]:{
    schema:"gemini-exporter-diagnostic@1",
    exports:{HTML:{result:"HTML_READY_FOR_SAVE_DIALOG"}},
    updatedAt:"before"
  }
};
let createdUrl = false, revokedUrl = false, removedTab = null, downloadArgs = null;
const main = { innerHTML:"", append(...nodes) { this.nodes = nodes; } };
const URLImpl = new URL("moz-extension://test/download.html").constructor;
URLImpl.createObjectURL = blob => { assert.ok(blob.size > 0); createdUrl = true; return "blob:helper-test"; };
URLImpl.revokeObjectURL = url => { assert.equal(url,"blob:helper-test"); revokedUrl = true; };
const sandbox = {
  URL: URLImpl,
  Blob, Uint8Array, Date, Math, Promise, String, Number, Error, JSON, RegExp, Array, Object, atob,
  location:{href:`moz-extension://test/download.html?key=${jobKey}`},
  document:{querySelector(){return main;},createElement(tag){return {tagName:tag.toUpperCase(),textContent:""};}},
  setTimeout(fn){ Promise.resolve().then(fn); return 1; },
  browser:{
    storage:{local:{
      async get(key){return {[key]:store[key]};},
      async set(value){Object.assign(store,value);},
      async remove(key){delete store[key];}
    }},
    downloads:{
      async download(args){downloadArgs=args;return 44;},
      async search({id}){assert.equal(id,44);return [{id,state:"complete",bytesReceived:job.sizeBytes}];}
    },
    tabs:{async getCurrent(){return {id:91};},async remove(id){removedTab=id;}}
  }
};
vm.createContext(sandbox);
vm.runInContext(source,sandbox,{filename:"download.js"});
(async()=>{
  for(let i=0;i<30 && !removedTab;i++) await new Promise(r=>setTimeout(r,0));
  assert.ok(createdUrl,"helper must create the Blob URL in its own stable page context");
  assert.ok(revokedUrl,"helper must revoke the URL after download completion");
  assert.equal(downloadArgs.filename,"test.html");
  assert.equal(downloadArgs.saveAs,true);
  assert.equal(downloadArgs.conflictAction,"overwrite");
  assert.equal(removedTab,91,"helper should close its inactive tab after a successful download");
  assert.equal(store["geminiExporterLastDownload"].state,"complete");
  assert.equal(store[DIAGNOSTIC_KEY].exports.HTML.download.state,"complete","download completion must be appended to the unified diagnostic log");
  assert.equal(store[DIAGNOSTIC_KEY].exports.HTML.download.bytesReceived,job.sizeBytes);
  assert.equal(store[jobKey],undefined,"payload should be removed after successful download");
  console.log("v0.3.16 durable download helper: PASS (Blob URL lifetime, Chromium downloads API handoff, cleanup)");
})().catch(e=>{console.error(e);process.exitCode=1;});
