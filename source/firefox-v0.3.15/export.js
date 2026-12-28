/* Gemini Conversation Exporter v0.3.15 — in-popup export menu, standalone HTML, PDF and editable DOCX.
 * The currently rendered transcript is captured only after user action.
 * HTML Preview is linked back to its source Gemini conversation; no local file selection is required.
 */
"use strict";
const api = globalThis.browser || globalThis.chrome;
const $ = id => document.getElementById(id);
const EXT_VERSION = globalThis.GeminiExporterBuild?.version || api.runtime?.getManifest?.().version || "0.3.15";
const i18n = globalThis.GeminiExporterI18n;
const t = (key, values) => i18n?.t(key, values) ?? key;
const getUiLocale = () => i18n?.locale || "en";
const getDocumentLang = () => getUiLocale() === "bg" ? "bg" : "en";
let transcript = null;
let sourceTabId = null;
const STATE_KEY = "geminiExporterPopupState";
const STATE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
async function savePopupState() {
  if (!transcript) return;
  const payload = { transcript, savedAt: Date.now() };
  await api.storage.local.set({ [STATE_KEY]: payload });
}
async function restorePopupState() {
  try {
    const stored = await api.storage.local.get(STATE_KEY);
    const payload = stored?.[STATE_KEY];
    if (!payload) return;
    if (!payload.transcript || Date.now() - Number(payload.savedAt || 0) > STATE_MAX_AGE_MS) {
      await api.storage.local.remove(STATE_KEY);
      return;
    }
    const activeTabs = await api.tabs.query({ active: true, currentWindow: true });
    const currentConversation = geminiConversationIdentity(activeTabs?.[0]?.url);
    const savedConversation = geminiConversationIdentity(payload.transcript.sourceConversationUrl);
    if (!currentConversation || !savedConversation || currentConversation !== savedConversation) {
      setState(t("otherConversationTitle"), t("otherConversationBody"), "warn");
      return;
    }
    transcript = payload.transcript;
    const hasPreview = Number(transcript.previewMessageIndex) > 0;
    $("captureSummary").textContent = t("restoredSummary", {
      total: transcript.messageCount,
      users: transcript.userMessages,
      assistants: transcript.assistantMessages,
      preview: t(hasPreview ? "previewDetected" : "previewNotDetected")
    });
    $("build").disabled = false;
    $("pdf").disabled = false;
    $("docx").disabled = false;
    const lastDownload = (await api.storage.local.get(LAST_DOWNLOAD_KEY))?.[LAST_DOWNLOAD_KEY];
    const recentResult = lastDownload && Date.now() - Number(lastDownload.updatedAt || 0) < 24 * 60 * 60 * 1000
      ? t("lastResult", {
          format: lastDownload.format || t("fileGeneric"),
          state: lastDownload.state === "complete" ? t("downloadComplete") : lastDownload.state === "error" ? t("downloadError", { code: lastDownload.errorCode || "unknown" }) : lastDownload.state === "interrupted" ? t("downloadInterrupted") : t("downloadPending")
        })
      : "";
    setState(t("readyTitle"), t("readyBody", { recent: recentResult }), "ok");
  } catch (error) {
    setState(t("restoreErrorTitle"), safeError(error), "warn");
  }
}

function setState(title, detail, kind="") {
  $("stateTitle").textContent = title;
  $("stateText").textContent = detail;
  $("state").className = "state" + (kind ? " " + kind : "");
}

const versionNode = $("version");
if (versionNode) versionNode.textContent = `v${EXT_VERSION}`;
const DIAGNOSTIC_KEY = "geminiExporterLastDiagnostic";
const PREVIEW_JUMP_DIAGNOSTIC_KEY = "geminiExporterLastPreviewJump";
let diagnosticLog = null;
let diagnosticWriteQueue = Promise.resolve();

function newDiagnosticLog() {
  const ua = String(globalThis.navigator?.userAgent || "");
  return {
    schema: "gemini-exporter-diagnostic@1",
    extension: {
      name: "Gemini Conversation Exporter",
      version: EXT_VERSION,
      buildVersion: String(globalThis.GeminiExporterBuild?.version || EXT_VERSION),
      packageVersion: String(api.runtime?.getManifest?.().version || EXT_VERSION),
      manifestVersion: 3
    },
    generatedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    environment: {
      browserFamily: /Firefox\//i.test(ua) ? "Firefox" : /Chrome\//i.test(ua) ? "Chromium-based" : "unknown",
      browserLanguage: String(i18n?.rawLanguage || globalThis.navigator?.language || "unknown"),
      uiLocale: getUiLocale(),
      languageDetection: {
        selectedSource: String(i18n?.languageSource || "unknown"),
        extensionUiLanguage: String(i18n?.extensionUiLanguage || ""),
        navigatorLanguage: String(i18n?.navigatorLanguage || ""),
        navigatorPrimaryLanguage: String(i18n?.navigatorPrimaryLanguage || ""),
        acceptedLanguages: Array.isArray(i18n?.acceptedLanguages) ? i18n.acceptedLanguages : [],
        platform: String(i18n?.platform || "unknown")
      },
      execution: "extension-popup",
      accountRoutePolicy: "preserve-source-profile-route"
    },
    scope: t("scopeLabel"),
    privacy: {
      conversationTextInLog: false,
      fullConversationUrlsInLog: false,
      filenamesInLog: false,
      filePayloadsInLog: false,
      credentialsOrCookiesInLog: false,
      note: t("privacyLogNote")
    },
    capture: null,
    exports: {}
  };
}

function sanitizeDiagnosticValue(value) {
  if (Array.isArray(value)) return value.map(sanitizeDiagnosticValue);
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, child] of Object.entries(value)) {
      if (/^(?:helperTabId|tabId|filename|fileName|url|href|token|cookie|payloadBase64|conversationId|messageHtml|textContent)$/i.test(key)) continue;
      out[key] = sanitizeDiagnosticValue(child);
    }
    return out;
  }
  if (typeof value === "string") {
    return value
      .replace(/https?:\/\/\S+/gi, "[url]")
      .replace(/(?:[A-Za-z]:\\|\/(?:home|Users|mnt|tmp)\/)[^\s]+/g, "[path]")
      .slice(0, 500);
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null) return value;
  return String(value).slice(0, 200);
}

function renderDiagnosticLog() {
  const target = $("result");
  const button = $("downloadDiagnostic");
  if (!diagnosticLog) {
    if (target) target.textContent = JSON.stringify({ schema: "gemini-exporter-diagnostic@1", result: "WAITING_FOR_CAPTURE", message: t("diagnosticWaiting") }, null, 2);
    if (button) button.disabled = true;
    return;
  }
  if (target) target.textContent = JSON.stringify(diagnosticLog, null, 2);
  if (button) button.disabled = false;
}

function persistDiagnosticLog() {
  if (!diagnosticLog) return Promise.resolve();
  diagnosticLog.updatedAt = new Date().toISOString();
  const snapshot = JSON.parse(JSON.stringify(diagnosticLog));
  diagnosticWriteQueue = diagnosticWriteQueue.catch(() => {}).then(() => api.storage.local.set({ [DIAGNOSTIC_KEY]: snapshot }));
  return diagnosticWriteQueue;
}

async function restoreDiagnosticLog() {
  try {
    const stored = await api.storage.local.get([DIAGNOSTIC_KEY, PREVIEW_JUMP_DIAGNOSTIC_KEY]);
    const saved = stored?.[DIAGNOSTIC_KEY];
    const navigation = stored?.[PREVIEW_JUMP_DIAGNOSTIC_KEY];
    if (saved?.schema === "gemini-exporter-diagnostic@1") {
      diagnosticLog = saved;
      const navAt = Date.parse(navigation?.recordedAt || "");
      const captureAt = Date.parse(saved.capture?.recordedAt || saved.generatedAt || "");
      if (navigation && Number.isFinite(navAt) && navAt >= captureAt) diagnosticLog.navigation = navigation;
    }
  } catch (_) {}
  renderDiagnosticLog();
}

function report(value) {
  if (!diagnosticLog) diagnosticLog = newDiagnosticLog();
  const safeValue = sanitizeDiagnosticValue(value);
  const schema = String(safeValue?.schema || "");
  if (schema.includes("transcript-capture")) {
    diagnosticLog.capture = { recordedAt: new Date().toISOString(), ...safeValue };
  } else {
    const formatMatch = schema.match(/gemini-export-(html|pdf|docx)/i);
    if (formatMatch) {
      const format = formatMatch[1].toUpperCase();
      const previous = diagnosticLog.exports[format] || {};
      const completedAt = new Date().toISOString();
      const startedAtMs = Date.parse(previous.startedAt || "");
      diagnosticLog.exports[format] = {
        ...previous,
        ...safeValue,
        completedAt,
        ...(Number.isFinite(startedAtMs) ? { durationMs: Math.max(0, Date.now() - startedAtMs) } : {})
      };
    } else {
      diagnosticLog.lastEvent = safeValue;
    }
  }
  renderDiagnosticLog();
  void persistDiagnosticLog();
}

function beginExportDiagnostic(format) {
  if (!diagnosticLog) diagnosticLog = newDiagnosticLog();
  diagnosticLog.exports[format] = {
    schema: `gemini-export-${format.toLowerCase()}-attempt@1`,
    startedAt: new Date().toISOString(),
    result: "IN_PROGRESS"
  };
  renderDiagnosticLog();
  void persistDiagnosticLog();
}

async function downloadDiagnosticLog() {
  try {
    const navigationStore = await api.storage.local.get(PREVIEW_JUMP_DIAGNOSTIC_KEY);
    const navigation = navigationStore?.[PREVIEW_JUMP_DIAGNOSTIC_KEY];
    const navAt = Date.parse(navigation?.recordedAt || "");
    const captureAt = Date.parse(diagnosticLog?.capture?.recordedAt || diagnosticLog?.generatedAt || "");
    if (diagnosticLog && navigation && Number.isFinite(navAt) && navAt >= captureAt) diagnosticLog.navigation = navigation;
    await persistDiagnosticLog();
    const stored = await api.storage.local.get(DIAGNOSTIC_KEY);
    const current = stored?.[DIAGNOSTIC_KEY] || diagnosticLog;
    if (!current) throw new Error("diagnostic-log-not-available");
    const blob = new Blob([JSON.stringify(current, null, 2) + "\n"], { type: "application/json;charset=utf-8" });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    await handoffDownload(blob, `Gemini-Exporter-Diagnostic-${stamp}.json`, "DIAGNOSTIC");
    setState(t("diagnosticReadyTitle"), t("diagnosticReadyBody"), "ok");
  } catch (error) {
    setState(t("diagnosticErrorTitle"), safeError(error), "bad");
  }
}

function safeError(error) {
  const message = String(error?.message || "unknown-error");
  return message.replace(/https?:\/\/\S+/gi, "[url]").replace(/(?:[A-Za-z]:\\|\/(?:home|Users|mnt|tmp)\/)[^\s]+/g, "[path]").slice(0,120);
}

const DOWNLOAD_JOB_PREFIX = "geminiExporterDownloadJob_";
const LAST_DOWNLOAD_KEY = "geminiExporterLastDownload";
function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}
async function handoffDownload(blob, filename, format) {
  if (!(blob instanceof Blob) || !blob.size) throw new Error(`${format}-empty-output`);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const payloadBase64 = bytesToBase64(bytes);
  const key = `${DOWNLOAD_JOB_PREFIX}${Date.now()}_${Math.random().toString(36).slice(2,10)}`;
  const job = {
    key, format, filename, mimeType: blob.type || "application/octet-stream",
    sizeBytes: bytes.byteLength, payloadBase64, createdAt: Date.now()
  };
  await api.storage.local.set({ [key]: job });
  try {
    const tab = await api.tabs.create({
      url: api.runtime.getURL(`download.html?key=${encodeURIComponent(key)}`),
      active: false
    });
    if (!tab?.id) throw new Error("download-helper-tab-not-created");
    return { key, helperTabId: tab.id, sizeBytes: bytes.byteLength };
  } catch (error) {
    try { await api.storage.local.remove(key); } catch (_) {}
    throw error;
  }
}

async function capture() {
  transcript = null;
  diagnosticLog = newDiagnosticLog();
  renderDiagnosticLog();
  $("build").disabled = true;
  $("pdf").disabled = true;
  $("docx").disabled = true;
  $("capture").disabled = true;
  $("captureSummary").textContent = t("captureInProgress");
  try {
    setState(t("captureProgressTitle"), t("captureProgressBody"));
    const activeTabs = await api.tabs.query({ active: true, currentWindow: true });
    sourceTabId = Number(activeTabs?.[0]?.id);
    if (!Number.isInteger(sourceTabId) || sourceTabId <= 0) throw new Error(t("openGeminiFirst"));
    const tab = await api.tabs.get(sourceTabId);
    if (!tab?.id || !/^https:\/\/gemini\.google\.com\//i.test(tab.url || "")) throw new Error(t("invalidGeminiTab"));
    const response = await api.tabs.sendMessage(tab.id, { type: "GEMINI_CAPTURE_RENDERED_TRANSCRIPT" });
    if (!response?.ok || !response.data) throw new Error(response?.errorCode || "conversation-capture-failed");
    transcript = response.data;
    transcript.sourceConversationUrl = safeGeminiConversationUrl(tab.url);
    if (!transcript.messageCount) throw new Error(t("noMessages"));
    const hasPreview = Number(transcript.previewMessageIndex) > 0;
    $("captureSummary").textContent = t("captureSummary", {
      total: transcript.messageCount,
      users: transcript.userMessages,
      assistants: transcript.assistantMessages,
      preview: t(hasPreview ? "previewFound" : "previewMissing")
    });
    $("build").disabled = false;
    $("pdf").disabled = false;
    $("docx").disabled = false;
    report({ schema: "gemini-transcript-capture@5", extensionVersion: EXT_VERSION, capture: "success", messageCount: transcript.messageCount, userMessages: transcript.userMessages, assistantMessages: transcript.assistantMessages, previewMessageIndex: transcript.previewMessageIndex, previewDetection: transcript.previewDetection, contentCounts: transcript.counts, sourceConversationLinkIncluded: Boolean(transcript.sourceConversationUrl), result: "READY_TO_EXPORT" });
    let persistenceWarning = "";
    try { await savePopupState(); } catch (storageError) { persistenceWarning = t("persistenceWarning", { error: safeError(storageError) }); }
    setState(t("captureDoneTitle"), `${t(hasPreview ? "captureDoneWithPreview" : "captureDoneWithoutPreview")}${persistenceWarning}`, persistenceWarning ? "warn" : "ok");
  } catch (error) {
    report({ schema: "gemini-transcript-capture@5", extensionVersion: EXT_VERSION, result: "ERROR", errorCode: safeError(error) });
    setState(t("captureErrorTitle"), safeError(error), "bad");
  } finally {
    $("capture").disabled = false;
  }
}
function escapeHtml(value) { return String(value).replace(/[&<>\"]/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[ch])); }
function safeGeminiConversationUrl(rawUrl) {
  try {
    const url = new URL(String(rawUrl || ""));
    if (url.protocol !== "https:" || url.hostname !== "gemini.google.com") return "";
    if (!/^\/(?:u\/\d+\/)?app\/[^/]+/.test(url.pathname)) return "";
    // Preserve the exact Google account route selected by the source browser
    // profile (/u/N and/or authuser=N). These values are profile-local, so
    // stripping them can send an already-authenticated user to the wrong
    // account and trigger an unnecessary sign-in page. The exported document
    // should reopen in the originating browser/profile whenever possible.
    // Remove only our own one-shot navigation markers; keep Google query
    // parameters, conversation routing and the original hash intact.
    url.searchParams.delete("__gce_open_html_preview");
    url.searchParams.delete("__gce_html_message");
    return url.href;
  } catch (_) { return ""; }
}
function geminiConversationIdentity(rawUrl) {
  try {
    const url = new URL(String(rawUrl || ""));
    if (url.protocol !== "https:" || url.hostname !== "gemini.google.com") return "";
    if (!/^\/(?:u\/\d+\/)?app\/[^/]+/.test(url.pathname)) return "";
    // Popup-state matching ignores transient UI query parameters and hash,
    // but retains the source account route and authuser selector.
    const identity = new URL(`${url.origin}${url.pathname}`);
    for (const value of url.searchParams.getAll("authuser")) identity.searchParams.append("authuser", value);
    return identity.href;
  } catch (_) { return ""; }
}
function geminiHtmlPreviewJumpUrl(rawUrl, messageIndex) {
  const canonical = safeGeminiConversationUrl(rawUrl);
  if (!canonical) return "";
  try {
    const url = new URL(canonical);
    const index = Number(messageIndex);
    if (Number.isInteger(index) && index > 0) {
      url.searchParams.set("__gce_open_html_preview", "1");
      url.searchParams.set("__gce_html_message", String(index));
    }
    return url.href;
  } catch (_) { return ""; }
}
function buildAttachmentCard() {
  const sourceUrl = safeGeminiConversationUrl(transcript?.sourceConversationUrl);
  const previewJumpUrl = geminiHtmlPreviewJumpUrl(transcript?.sourceConversationUrl, transcript?.previewMessageIndex);
  const links = [];
  if (previewJumpUrl) links.push(`<p class="attachment-source"><a href="${escapeHtml(previewJumpUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t("htmlPreviewLink"))}</a></p>`);
  if (sourceUrl) links.push(`<p class="attachment-source"><a href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t("conversationLink"))}</a></p>`);
  if (!links.length) links.push(`<p class="attachment-source">${escapeHtml(t("noSourceLink"))}</p>`);
  const note = t(previewJumpUrl ? "attachmentNoteWithPreview" : "attachmentNoteWithoutPreview");
  const badge = t(previewJumpUrl ? "attachmentBadgePreview" : "attachmentBadgeConversation");
  return `<section class="attachment-card"><div class="attachment-icon">HTML</div><div class="attachment-info"><strong>${escapeHtml(t("attachmentTitle"))}</strong><div class="attachment-meta">${escapeHtml(t("attachmentMeta"))}</div>${links.join("")}<p class="attachment-note">${escapeHtml(note)}</p></div><span class="attachment-badge">${escapeHtml(badge)}</span></section>`;
}
function inspectTranscriptFigures(htmlText) {
  const doc = new DOMParser().parseFromString(htmlText, "text/html");
  const figures = [...doc.querySelectorAll("figure[data-export-generated-figure]")];
  const images = figures.flatMap(figure => [...figure.querySelectorAll("img")]);
  const dataImages = images.filter(image => /^data:image\//i.test(image.getAttribute("src") || ""));
  const dimensioned = images.filter(image => Number(image.getAttribute("width")) > 0 && Number(image.getAttribute("height")) > 0);
  const placeholders = figures.filter(figure => figure.querySelector(".export-image-unavailable"));
  const remainingGeneratedImageHosts = doc.querySelectorAll("generated-image").length;
  const remainingSingleImageHosts = doc.querySelectorAll("single-image").length;
  const mimeCounts = {png:0,jpeg:0,webp:0,gif:0,svg:0,other:0};
  for (const image of dataImages) {
    const mime = ((image.getAttribute("src") || "").match(/^data:(image\/[a-z0-9.+-]+)[;,]/i) || [])[1]?.toLowerCase() || "";
    if (mime === "image/png") mimeCounts.png++;
    else if (mime === "image/jpeg" || mime === "image/jpg") mimeCounts.jpeg++;
    else if (mime === "image/webp") mimeCounts.webp++;
    else if (mime === "image/gif") mimeCounts.gif++;
    else if (mime === "image/svg+xml") mimeCounts.svg++;
    else mimeCounts.other++;
  }
  return {figures:figures.length,images:images.length,dataImagePayloads:dataImages.length,dimensionedImages:dimensioned.length,placeholders:placeholders.length,remainingGeneratedImageHosts,remainingSingleImageHosts,mimeCounts};
}

function inspectThinkingOmission(htmlText) {
  const doc = new DOMParser().parseFromString(htmlText, "text/html");
  const remainingThinkingNodes = doc.querySelectorAll("thinking-overlay,.thought-step-container,.thought-steps").length;
  return {
    thinkingElementsRemoved: Number(transcript?.counts?.thinkingUiNodesRemoved || 0),
    remainingThinkingNodes,
    thinkingElementsIncluded: 0
  };
}

function escapeXml(value) {
  return String(value ?? "").replace(/[&<>\"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'\"':"&quot;", "'":"&apos;"}[ch]));
}
function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}
function makeMathSnapshotSvg(snapshot) {
  const width = Math.max(24, Math.min(2400, Number(snapshot?.width) || 320));
  const height = Math.max(20, Math.min(1800, Number(snapshot?.height) || 64));
  if (!Array.isArray(snapshot?.runs) || !snapshot.runs.length) return null;
  const parts = [`<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`];
  for (const item of snapshot.runs.slice(0, 1200)) {
    if (typeof item.text !== "string") continue;
    const x = Number(item.x) || 0, y = Number(item.y) || 0;
    const fontSize = Math.max(1, Math.min(240, Number(item.fontSize) || 16));
    const fontFamily = escapeXml(String(item.fontFamily || "serif").slice(0, 300));
    const fontWeight = escapeXml(String(item.fontWeight || "400").slice(0, 40));
    const fontStyle = escapeXml(String(item.fontStyle || "normal").slice(0, 40));
    const letterSpacing = Number(item.letterSpacing) || 0;
    parts.push(`<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" fill="#202938" font-family="${fontFamily}" font-size="${fontSize}" font-weight="${fontWeight}" font-style="${fontStyle}" letter-spacing="${letterSpacing}" xml:space="preserve">${escapeXml(item.text)}</text>`);
  }
  for (const line of (Array.isArray(snapshot.lines) ? snapshot.lines.slice(0, 400) : [])) {
    const x1 = Number(line.x1) || 0, y1 = Number(line.y1) || 0;
    const x2 = Number(line.x2) || 0, y2 = Number(line.y2) || 0;
    const lineWidth = Math.max(0.4, Math.min(12, Number(line.width) || 0.8));
    parts.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="#202938" stroke-width="${lineWidth}"/>`);
  }
  return {width, height, svg:`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join("")}</svg>`};
}
function preparePdfMathSnapshots(htmlText) {
  const doc = new DOMParser().parseFromString(htmlText, "text/html");
  const audit = {sourceMathRoots:0,nativeMathMlConverted:0,sourceSnapshots:0,embeddedSnapshots:0,missingSnapshots:0,invalidSnapshots:0};
  const mathRootSelector = ".katex,.MathJax,.MathJax_Display,mjx-container";
  // .export-math-root also marks ordinary outer wrappers such as Gemini's
  // .math-block. Only the actual KaTeX/MathJax rendering roots own math data,
  // snapshots and a convertible semantic tree. Counting both levels caused
  // false PDF audit failures even when every real equation converted.
  const roots = [...doc.querySelectorAll(".export-math-root")]
    .filter(node => node.matches(mathRootSelector))
    .filter(node => !node.parentElement?.closest(mathRootSelector));
  audit.sourceMathRoots = roots.length;
  for (const node of roots) {
    const display = node.classList.contains("katex-display") || node.classList.contains("MathJax_Display") ||
      node.parentElement?.classList.contains("katex-display") || node.parentElement?.classList.contains("MathJax_Display");
    let nativeMath = null;
    try {
      const source = window.ChatGPTMath?.toMathMLFromKatexHtml?.(node, display);
      if (source) {
        const mathDoc = new DOMParser().parseFromString(source, "text/html");
        const candidate = mathDoc.querySelector("math");
        if (candidate) {
          nativeMath = doc.importNode(candidate, true);
          nativeMath.classList.add("pdf-native-math");
          nativeMath.setAttribute("data-pdf-native-math", "true");
          nativeMath.style.cssText = display
            ? "display:block;max-width:100%;margin:9px auto;text-align:center;white-space:normal;"
            : "display:inline-block;max-width:100%;vertical-align:middle;white-space:normal;";
        }
      }
    } catch (_) { nativeMath = null; }
    if (nativeMath) {
      node.replaceWith(nativeMath);
      audit.nativeMathMlConverted++;
      continue;
    }
    const snapshotText = node.getAttribute("data-gai-math-snapshot");
    if (!snapshotText) { audit.missingSnapshots++; continue; }
    audit.sourceSnapshots++;
    let parsed;
    try { parsed = JSON.parse(snapshotText); }
    catch (_) { audit.invalidSnapshots++; continue; }
    const rendered = makeMathSnapshotSvg(parsed);
    if (!rendered) { audit.missingSnapshots++; continue; }
    const data = bytesToBase64(new TextEncoder().encode(rendered.svg));
    const img = doc.createElement("img");
    img.className = "pdf-math-snapshot";
    img.setAttribute("src", `data:image/svg+xml;base64,${data}`);
    img.setAttribute("width", String(rendered.width));
    img.setAttribute("height", String(rendered.height));
    img.setAttribute("alt", t("docxMathAlt", { index: "" }).trim());
    img.setAttribute("data-pdf-math-snapshot", "true");
    img.style.cssText = `display:${display ? "block" : "inline-block"};width:auto;height:auto;max-width:100%;vertical-align:middle;object-fit:contain;${display ? "margin:6px 0;" : "margin:0 2px;"}`;
    node.replaceWith(img);
    audit.embeddedSnapshots++;
  }
  audit.convertedMathRoots = audit.nativeMathMlConverted + audit.embeddedSnapshots;
  audit.unconvertedMathRoots = Math.max(0, audit.sourceMathRoots - audit.convertedMathRoots);
  return {html:"<!doctype html>\n" + doc.documentElement.outerHTML, audit};
}

function buildTranscriptHtml(format="html") {
  const previewIndex=transcript.previewMessageIndex;
  let cardInserted=false;
  const messageHtml=transcript.messages.map(m=>{
    const label=m.role==="user"?t("roleUser"):t("roleGemini");
    let card="";
    if(!cardInserted && previewIndex===m.index) { card=buildAttachmentCard();cardInserted=true; }
    return `<article class="message ${m.role}"><header><span class="role">${escapeHtml(label)}</span><span class="index">${escapeHtml(t("messageIndex", { index: m.index }))}</span></header><div class="message-content">${m.html||`<p class='empty'>${escapeHtml(t("emptyMessage"))}</p>`}</div>${card}</article>`;
  }).join("\n");
  const fallbackCard=cardInserted?"":`<section class="attachment-fallback"><h2>${escapeHtml(t("fallbackPreviewTitle"))}</h2>${buildAttachmentCard()}<p class="meta">${escapeHtml(t("fallbackPreviewNote"))}</p></section>`;
  const counts=transcript.counts;
  const summaryText = t("exportSummary", { messages: transcript.messageCount, tables: counts.tables, math: counts.mathElements, images: counts.imageElementsSeen, figures: counts.generatedFigurePayloadsInserted, placeholders: counts.generatedFigurePlaceholders });
  return `<!doctype html><html lang="${getDocumentLang()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(t("documentTitle"))}</title><style>
:root{font-family:Arial,Helvetica,sans-serif;color:#202938;background:#f3f6fa;color-scheme:light}*{box-sizing:border-box}body{margin:0;padding:28px 16px;line-height:1.55;background:#f3f6fa;color:#202938}main{max-width:1000px;margin:0 auto;min-width:0}.document-head{background:#fff;border:1px solid #dce3ec;border-radius:14px;padding:22px;margin-bottom:20px}.eyebrow{font-size:11px;letter-spacing:.13em;color:#68778b;font-weight:700}.document-head h1{font-size:24px;margin:5px 0}.summary{color:#667085;font-size:13px}.message{background:#fff;border:1px solid #dfe5ed;border-radius:14px;padding:20px;margin:16px 0;overflow-wrap:anywhere;min-width:0;max-width:100%;color:#202938}.message.user{border-left:4px solid #8da5c5}.message.assistant{border-left:4px solid #6da98b}.message>header{display:flex;gap:12px;align-items:center;border-bottom:1px solid #edf0f3;padding-bottom:10px;margin-bottom:14px}.role{font-weight:750}.index{font-size:12px;color:#8792a2}.message-content{display:block;min-width:0;max-width:100%;width:100%;color:#202938;overflow-wrap:anywhere}.message-content *{box-sizing:border-box;max-width:100%;color:inherit}.message-content .export-shadow-content{display:contents}.message-content .export-math-root{color:#202938!important;max-width:100%;overflow-x:auto}.message-content .export-math-root *{color:inherit!important;border-color:currentColor!important}.message-content .export-math-preserved{box-sizing:content-box}.message-content p{margin:8px 0}.message-content a{color:#155da8;text-decoration:underline;overflow-wrap:anywhere}.message-content table{border-collapse:collapse;width:100%;max-width:100%;margin:12px 0;table-layout:auto;color:#202938}.export-table-scroll{display:block;max-width:100%;width:100%;overflow-x:auto;overscroll-behavior-inline:contain;margin:12px 0}.message-content th,.message-content td{border:1px solid #c7d0dc;padding:8px 10px;vertical-align:top;white-space:normal;overflow-wrap:anywhere;min-width:0}.message-content th{background:#edf2f7;font-weight:700}.message-content img{display:block;max-width:100%;width:auto;height:auto;max-height:none;object-fit:contain;margin:12px auto}.message-content img.export-captured-image,.message-content img.export-generated-image-payload{display:block;max-width:100%;width:auto;height:auto;max-height:none;object-fit:contain;margin:14px auto;border-radius:8px}.message-content user-query,.message-content model-response,.message-content response-element,.message-content attachment-container,.message-content model-response-content,.message-content message-content,.message-content user-query-content,.message-content table-block{display:block;width:auto;max-width:100%;height:auto;max-height:none;margin:12px 0;padding:0}.message-content .export-generated-figure{display:block;width:100%;max-width:100%;margin:16px 0;padding:12px;border:1px solid #dfe5ed;border-radius:12px;background:#fff;break-inside:avoid}.message-content .export-generated-figure-image{display:block;max-width:100%;width:auto;height:auto;max-height:none;object-fit:contain;margin:0 auto}.message-content .export-image-unavailable{display:flex;align-items:center;justify-content:center;min-height:120px;padding:18px;border:1px dashed #aab5c3;border-radius:10px;background:#f7f9fc;color:#596579;font-size:13px;text-align:center}.message-content pre{white-space:pre-wrap;overflow-wrap:anywhere;overflow:auto;background:#f1f4f8;color:#202938;padding:12px;border-radius:8px;max-width:100%}.message-content code{font-family:ui-monospace,monospace;overflow-wrap:anywhere}.message-content blockquote{border-left:3px solid #9aa8ba;margin:12px 0;padding:4px 14px;color:#526176}.attachment-card{display:flex;gap:14px;align-items:center;border:1px solid #cbd7e6;border-radius:12px;padding:15px;margin:20px 0;background:#f7faff;color:#202938}.attachment-icon{background:#e4edf8;color:#285b91;padding:12px 10px;border-radius:9px;font-weight:800;font-size:13px}.attachment-info{flex:1;min-width:0}.attachment-meta,.meta{font-size:12px;color:#758195}.attachment-note{font-size:12px;color:#65748a;line-height:1.45}.attachment-source{font-size:13px;font-weight:700;margin:8px 0}.attachment-source a{color:#175ca8;text-decoration:underline}.attachment-card p{margin:7px 0 0}.attachment-card a{color:#1558a0;text-decoration:none;font-weight:650}.attachment-card a:hover{text-decoration:underline}.attachment-badge{font-size:10px;letter-spacing:.06em;color:#286b46;background:#e4f3e9;padding:4px 8px;border-radius:30px;font-weight:800}.attachment-fallback{background:#fff;border:1px solid #dfe4eb;border-radius:14px;padding:18px}.attachment-fallback h2{font-size:17px}.footer{color:#87909d;font-size:11px;text-align:center;margin:25px 0}@media print{body{background:#fff;padding:0}.document-head,.message,.attachment-fallback{break-inside:avoid;box-shadow:none}.message{border-color:#bbb}.attachment-card{break-inside:avoid}}</style></head><body><main><section class="document-head"><div class="eyebrow">GEMINI CONVERSATION EXPORTER · v${EXT_VERSION}</div><h1>${escapeHtml(t("exportedDocumentTitle"))}</h1><div class="summary">${escapeHtml(summaryText)}</div></section>${messageHtml}${fallbackCard}<div class="footer">${escapeHtml(t("exportFooter", { version: EXT_VERSION }))}</div></main></body></html>`;
}

async function createStandaloneHtml() {
  if (!transcript) return;
  beginExportDiagnostic("HTML");
  $("build").disabled = true;
  try {
    setState(t("htmlCreatingTitle"), t("htmlCreatingBody"));
    const htmlText = buildTranscriptHtml("html");
    const figureAudit = inspectTranscriptFigures(htmlText);
    const thinkingOmissionAudit = inspectThinkingOmission(htmlText);
    if (thinkingOmissionAudit.remainingThinkingNodes !== 0 || thinkingOmissionAudit.thinkingElementsIncluded !== 0) throw new Error("thinking-omission-html-audit-mismatch");
    const expectedFigureCount = transcript.counts.generatedFigureHosts || 0;
    const insertedFigureCount = transcript.counts.generatedFigurePayloadsInserted || 0;
    const placeholderFigureCount = transcript.counts.generatedFigurePlaceholders || 0;
    if (figureAudit.figures !== expectedFigureCount || figureAudit.dataImagePayloads !== insertedFigureCount || figureAudit.placeholders !== placeholderFigureCount || figureAudit.remainingGeneratedImageHosts !== 0) throw new Error("generated-figure-html-audit-mismatch");
    const previewLinkIncluded = htmlText.includes("__gce_open_html_preview");
    const sourceLinkIncluded = Boolean(transcript.sourceConversationUrl) && htmlText.includes(escapeHtml(transcript.sourceConversationUrl));
    const blob = new Blob([htmlText], { type: "text/html;charset=utf-8" });
    if (!blob.size) throw new Error("html-empty-output");
    const handoff = await handoffDownload(blob, "gemini-conversation-export.html", "HTML");
    report({ schema: "gemini-export-html@3", extensionVersion: EXT_VERSION, capture: "success", messageCount: transcript.messageCount, userMessages: transcript.userMessages, assistantMessages: transcript.assistantMessages, contentCounts: transcript.counts, generatedFigureAudit: figureAudit, thinkingOmissionAudit, sourceLinks: { conversation: sourceLinkIncluded, htmlPreview: previewLinkIncluded }, transcriptHtmlBytes: blob.size, downloadHandoff: "background-helper", helperTabId: handoff.helperTabId, result: "HTML_READY_FOR_SAVE_DIALOG" });
    setState(t("htmlReadyTitle"), t("htmlReadyBody"), "ok");
  } catch (error) {
    report({ schema: "gemini-export-html@2", extensionVersion: EXT_VERSION, result: "HTML_BUILD_ERROR", errorCode: safeError(error) });
    setState(t("htmlErrorTitle"), safeError(error), "bad");
  } finally {
    $("build").disabled = !transcript;
  }
  try { await savePopupState(); } catch (_) {}
}

async function openPdfPreview() {
  if (!transcript) return;
  beginExportDiagnostic("PDF");
  $("pdf").disabled = true;
  const key = `geminiPdf_${Date.now()}_${Math.random().toString(36).slice(2,10)}`;
  let pdfMathAudit = null;
  let pdfMathValidationFailures = [];
  try {
    setState(t("pdfPreparingTitle"), t("pdfPreparingBody"));
    const baseHtml = buildTranscriptHtml("pdf");
    const pdfPrepared = preparePdfMathSnapshots(baseHtml);
    pdfMathAudit = pdfPrepared.audit;
    const html = pdfPrepared.html;
    if (pdfMathAudit.missingSnapshots > 0) pdfMathValidationFailures.push("missingSnapshots");
    if (pdfMathAudit.invalidSnapshots > 0) pdfMathValidationFailures.push("invalidSnapshots");
    if (pdfMathAudit.embeddedSnapshots !== pdfMathAudit.sourceSnapshots) pdfMathValidationFailures.push("snapshotCountMismatch");
    if (pdfMathAudit.convertedMathRoots !== pdfMathAudit.sourceMathRoots) pdfMathValidationFailures.push("convertedRootCountMismatch");
    if (pdfMathAudit.unconvertedMathRoots > 0) pdfMathValidationFailures.push("unconvertedMathRoots");
    if (pdfMathValidationFailures.length) throw new Error("pdf-math-conversion-audit-mismatch");
    await api.storage.local.set({ [key]: html });
    await api.tabs.create({ url: api.runtime.getURL(`print.html?key=${encodeURIComponent(key)}`) });
    report({ schema:"gemini-export-pdf@3", extensionVersion: EXT_VERSION, result:"PDF_PRINT_PREVIEW_OPENED", transcriptHtmlBytes:new TextEncoder().encode(html).byteLength, pdfMathAudit:pdfPrepared.audit, sourceLinks:{conversation:Boolean(transcript.sourceConversationUrl),htmlPreview:Boolean(geminiHtmlPreviewJumpUrl(transcript.sourceConversationUrl,transcript.previewMessageIndex))}, printMode:"browser-save-to-pdf" });
    setState(t("pdfReadyTitle"), t("pdfReadyBody"), "ok");
    try { await savePopupState(); } catch (_) {}
  } catch (error) {
    try { await api.storage.local.remove(key); } catch (_) {}
    report({ schema:"gemini-export-pdf@2", extensionVersion: EXT_VERSION, result:"PDF_PREVIEW_ERROR", errorCode:safeError(error), pdfMathAudit, pdfMathValidationFailures });
    const detail = pdfMathAudit
      ? t("pdfAuditDetail", { error: safeError(error), converted: pdfMathAudit.convertedMathRoots, source: pdfMathAudit.sourceMathRoots, mathml: pdfMathAudit.nativeMathMlConverted, embedded: pdfMathAudit.embeddedSnapshots, snapshots: pdfMathAudit.sourceSnapshots, missing: pdfMathAudit.missingSnapshots, invalid: pdfMathAudit.invalidSnapshots })
      : safeError(error);
    setState(t("pdfErrorTitle"), detail, "bad");
  } finally { $("pdf").disabled = false; }
}

async function createDocx() {
  if (!transcript) return;
  beginExportDiagnostic("DOCX");
  $("docx").disabled = true;
  try {
    setState(t("docxCreatingTitle"), t("docxCreatingBody"));
    try { await savePopupState(); } catch (_) {}
    const html = buildTranscriptHtml("docx");
    const blob = await window.buildGaiDocx(html, t("documentTitle"));
    const stats = blob.gaiExportStats || {};
    if (!blob.size) throw new Error("docx-empty-output");
    const handoff = await handoffDownload(blob, "gemini-conversation-export.docx", "DOCX");
    report({ schema:"gemini-export-docx@4", extensionVersion: EXT_VERSION, capture:"success", docxBytes:blob.size, downloadHandoff:"background-helper", helperTabId:handoff.helperTabId, docxStats:stats, sourceLinks:{conversation:Boolean(transcript.sourceConversationUrl),htmlPreview:Boolean(geminiHtmlPreviewJumpUrl(transcript.sourceConversationUrl,transcript.previewMessageIndex))}, result:"DOCX_READY_FOR_SAVE_DIALOG" });
    setState(t("docxReadyTitle"), t("docxReadyBody"), "ok");
    try { await savePopupState(); } catch (_) {}
  } catch (error) {
    report({ schema:"gemini-export-docx@2", extensionVersion: EXT_VERSION, result:"DOCX_BUILD_ERROR", errorCode:safeError(error) });
    setState(t("docxErrorTitle"), safeError(error), "bad");
  } finally {
    $("docx").disabled = false;
  }
}


$("capture").addEventListener("click",capture);
$("build").addEventListener("click",createStandaloneHtml);
$("pdf").addEventListener("click",openPdfPreview);
$("docx").addEventListener("click",createDocx);
$("downloadDiagnostic").addEventListener("click",downloadDiagnosticLog);

async function initializePopupAfterLocale() {
  try { await (i18n?.ready || Promise.resolve()); } catch (_) {}
  i18n?.apply?.(document);
  await restoreDiagnosticLog();
  await restorePopupState();
}
void initializePopupAfterLocale();
