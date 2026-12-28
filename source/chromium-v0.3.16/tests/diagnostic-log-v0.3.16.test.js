"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "export.js"), "utf8");
const elements = new Map();
const store = {};
const document = {
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, { textContent:"", disabled:false, className:"", addEventListener(){} });
    return elements.get(id);
  }
};
const sandbox = {
  document, URL, Promise, Date, Math, JSON, Number, String, RegExp, Array, Object, Error,
  Blob, TextEncoder, btoa, DOMParser: class {},
  browser: {
    storage:{local:{
      async get(key){ if(Array.isArray(key)) return Object.fromEntries(key.map(k=>[k,store[k]])); return {[key]:store[key]}; },
      async set(value){Object.assign(store,value);},
      async remove(key){delete store[key];}
    }},
    tabs:{query:async()=>[],get:async()=>null,create:async()=>({id:88}),sendMessage:async()=>null},
    runtime:{getURL:p=>`moz-extension://test/${p}`},
    downloads:{search:async()=>[],download:async()=>99}
  },
  console, setTimeout, clearTimeout
};
vm.createContext(sandbox);
vm.runInContext(source, sandbox, {filename:"export.js"});
(async()=>{
  await vm.runInContext(`(async () => {
    diagnosticLog = newDiagnosticLog();
    report({schema:"gemini-transcript-capture@5",extensionVersion:"0.3.16",capture:"success",messageCount:12,userMessages:6,assistantMessages:6,sourceConversationLinkIncluded:true,result:"READY_TO_EXPORT"});
    beginExportDiagnostic("HTML");
    report({schema:"gemini-export-html@3",extensionVersion:"0.3.16",result:"HTML_READY_FOR_SAVE_DIALOG",transcriptHtmlBytes:12345,sourceLinks:{conversation:true,htmlPreview:true},generatedFigureAudit:{figures:2,dataImagePayloads:2},filename:"private.html",helperTabId:77});
    beginExportDiagnostic("DOCX");
    report({schema:"gemini-export-docx@4",extensionVersion:"0.3.16",result:"DOCX_READY_FOR_SAVE_DIALOG",docxBytes:6789,docxStats:{math:{converted:4},embeddedImages:2}});
    await persistDiagnosticLog();
  })()`, sandbox);
  const log=store.geminiExporterLastDiagnostic;
  assert.equal(log.schema,"gemini-exporter-diagnostic@1");
  assert.equal(log.capture.messageCount,12);
  assert.equal(log.exports.HTML.result,"HTML_READY_FOR_SAVE_DIALOG");
  assert.equal(log.exports.HTML.generatedFigureAudit.figures,2);
  assert.equal(log.exports.DOCX.docxStats.math.converted,4);
  assert.equal(log.exports.PDF,undefined,"formats not used should not appear in the log");
  const text=JSON.stringify(log);
  assert.doesNotMatch(text,/private\.html|helperTabId|gemini\.google\.com|payloadBase64/);
  assert.equal(log.privacy.conversationTextInLog,false);
  assert.equal(log.privacy.fullConversationUrlsInLog,false);
  assert.equal(elements.get("downloadDiagnostic").disabled,false);
  assert.match(elements.get("result").textContent,/gemini-exporter-diagnostic@1/);
  console.log("v0.3.16 full unified diagnostic log, per-format sections and privacy filtering: PASS");
})().catch(e=>{console.error(e);process.exitCode=1;});
