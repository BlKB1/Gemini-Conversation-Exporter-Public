"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "download.js"), "utf8");
const payload = Buffer.from("test export", "utf8").toString("base64");

async function run(format) {
  const jobKey = `geminiExporterDownloadJob_${format}`;
  const job = { key:jobKey, format, filename:format === "HTML" ? "gemini-conversation-export.html" : format === "DOCX" ? "gemini-conversation-export.docx" : "Gemini-Exporter-Diagnostic-test.json", mimeType:"application/octet-stream", sizeBytes:Buffer.from("test export").length, payloadBase64:payload, createdAt:Date.now() };
  const store = { [jobKey]:job };
  let downloadArgs = null;
  const URLImpl = new URL("moz-extension://test/download.html").constructor;
  URLImpl.createObjectURL = () => "blob:test";
  URLImpl.revokeObjectURL = () => {};
  const main = { innerHTML:"", append(){} };
  const sandbox = {
    URL:URLImpl, Blob, Uint8Array, Date, Math, Promise, String, Number, Error, JSON, RegExp, Array, Object, atob,
    location:{href:`moz-extension://test/download.html?key=${jobKey}`},
    document:{querySelector(){return main;},createElement(){return {textContent:""};}},
    setTimeout(){return 1;},
    browser:{
      storage:{local:{async get(key){return {[key]:store[key]};},async set(value){Object.assign(store,value);},async remove(key){delete store[key];}}},
      downloads:{async download(args){downloadArgs=args;return 9;},async search(){return [{state:"complete",bytesReceived:job.sizeBytes}];}},
      tabs:{async getCurrent(){return {id:5};},async remove(){}}
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(source,sandbox,{filename:"download.js"});
  for(let i=0;i<20 && !downloadArgs;i++) await new Promise(resolve=>setTimeout(resolve,0));
  assert.ok(downloadArgs, `${format} should invoke downloads.download`);
  assert.equal(downloadArgs.filename,job.filename);
  assert.equal(downloadArgs.saveAs,true);
  return downloadArgs.conflictAction;
}

(async()=>{
  assert.equal(await run("HTML"),"overwrite","HTML must keep its canonical name");
  assert.equal(await run("DOCX"),"overwrite","DOCX must keep its canonical name");
  assert.equal(await run("DIAGNOSTIC"),"uniquify","timestamped diagnostics should remain collision-safe");
  console.log("v0.3.15 download filename policy: HTML/DOCX overwrite canonical names; diagnostics uniquify: PASS");
})().catch(error=>{console.error(error);process.exitCode=1;});
