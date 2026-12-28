"use strict";
(async function () {
  const api = globalThis.browser || globalThis.chrome;
  try { await (globalThis.GeminiExporterI18n?.ready || Promise.resolve()); } catch (_) {}
  const t = (key, values) => globalThis.GeminiExporterI18n?.t(key, values) ?? key;
  const params = new URL(location.href).searchParams;
  const key = params.get("key") || "";
  const main = document.querySelector("main");
  const LAST_DOWNLOAD_KEY = "geminiExporterLastDownload";
  const DIAGNOSTIC_KEY = "geminiExporterLastDiagnostic";
  const PREFIX = "geminiExporterDownloadJob_";

  function safeError(error) {
    return String(error?.message || "download-helper-error")
      .replace(/https?:\/\/\S+/gi, "[url]")
      .replace(/(?:[A-Za-z]:\\|\/(?:home|Users|mnt|tmp)\/)[^\s]+/g, "[path]")
      .replace(/[<>]/g, "")
      .slice(0, 160);
  }
  function setMessage(title, detail) {
    if (!main) return;
    main.innerHTML = "";
    const h = document.createElement("h1");
    const p = document.createElement("p");
    h.textContent = title;
    p.textContent = detail;
    main.append(h, p);
  }
  function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    const chunkSize = 0x8000;
    for (let offset = 0; offset < binary.length; offset += chunkSize) {
      const end = Math.min(binary.length, offset + chunkSize);
      for (let i = offset; i < end; i++) bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  async function waitForDownload(id, timeoutMs = 10 * 60 * 1000) {
    const deadline = Date.now() + timeoutMs;
    let lastState = "unknown";
    while (Date.now() < deadline) {
      const items = await api.downloads.search({ id });
      const item = items?.[0];
      if (item?.state) lastState = item.state;
      if (lastState === "complete") return { state: "complete", bytesReceived: item?.bytesReceived ?? null };
      if (lastState === "interrupted") return { state: "interrupted", error: item?.error || null };
      await new Promise(resolve => setTimeout(resolve, 600));
    }
    return { state: "unconfirmed", lastObservedState: lastState };
  }
  async function saveLastResult(result) {
    await api.storage.local.set({ [LAST_DOWNLOAD_KEY]: { ...result, updatedAt: Date.now() } });
  }
  async function appendDiagnosticDownloadResult(format, result) {
    if (!format || format === "DIAGNOSTIC") return;
    const stored = await api.storage.local.get(DIAGNOSTIC_KEY);
    const log = stored?.[DIAGNOSTIC_KEY];
    if (!log || log.schema !== "gemini-exporter-diagnostic@1" || !log.exports?.[format]) return;
    log.exports[format].download = {
      state: result.state || "unknown",
      bytesReceived: result.bytesReceived == null ? null : (Number.isFinite(Number(result.bytesReceived)) ? Number(result.bytesReceived) : null),
      errorCode: result.errorCode || null,
      completedAt: new Date().toISOString()
    };
    log.updatedAt = new Date().toISOString();
    await api.storage.local.set({ [DIAGNOSTIC_KEY]: log });
  }
  async function closeHelperTab(delayMs = 900) {
    try {
      const tab = await api.tabs.getCurrent();
      if (tab?.id) setTimeout(() => api.tabs.remove(tab.id).catch(() => {}), delayMs);
    } catch (_) {}
  }

  if (!api?.storage?.local || !api?.downloads || !key.startsWith(PREFIX)) {
    setMessage(t("downloadUnavailableTitle"), t("downloadUnavailableBody"));
    return;
  }

  let objectUrl = null;
  let job = null;
  try {
    const stored = await api.storage.local.get(key);
    job = stored?.[key];
    if (!job || typeof job.payloadBase64 !== "string" || !job.filename || !job.mimeType) {
      throw new Error("download-job-data-missing");
    }
    if (Date.now() - Number(job.createdAt || 0) > 10 * 60 * 1000) throw new Error("download-job-expired");
    const bytes = base64ToBytes(job.payloadBase64);
    if (!bytes.length || (job.sizeBytes && bytes.length !== Number(job.sizeBytes))) throw new Error("download-payload-size-mismatch");
    const blob = new Blob([bytes], { type: job.mimeType });
    objectUrl = URL.createObjectURL(blob);
    setMessage(t("downloadFileReadyTitle"), t("downloadFileReadyBody"));
    // Keep the canonical HTML/DOCX export filename. `uniquify` explicitly
    // asks the browser to append (1), (2), ... on a name conflict.
    // Diagnostic logs already have timestamped names and remain unique.
    const conflictAction = job.format === "DIAGNOSTIC" ? "uniquify" : "overwrite";
    const downloadId = await api.downloads.download({
      url: objectUrl,
      filename: job.filename,
      saveAs: true,
      conflictAction
    });
    const result = await waitForDownload(downloadId);
    const downloadResult = {
      format: job.format,
      filename: job.filename,
      sizeBytes: job.sizeBytes,
      state: result.state,
      errorCode: result.error || null
    };
    if (job.format !== "DIAGNOSTIC") await saveLastResult(downloadResult);
    await appendDiagnosticDownloadResult(job.format, {
      state: result.state,
      bytesReceived: result.bytesReceived ?? null,
      errorCode: result.error || null
    });
    await api.storage.local.remove(key);
    if (result.state === "complete") {
      setMessage(t("downloadCompleteTitle"), t("downloadCompleteBody", { filename: job.filename }));
    } else if (result.state === "interrupted") {
      setMessage(t("downloadInterruptedTitle"), t("downloadInterruptedBody"));
    } else {
      setMessage(t("downloadStartedTitle"), t("downloadStartedBody"));
    }
    await closeHelperTab(result.state === "complete" ? 1200 : 5000);
  } catch (error) {
    const errorCode = safeError(error);
    try {
      if (job?.format !== "DIAGNOSTIC") {
        await saveLastResult({ format: job?.format || "unknown", filename: job?.filename || "", sizeBytes: job?.sizeBytes || null, state: "error", errorCode });
      }
      await appendDiagnosticDownloadResult(job?.format, { state: "error", errorCode });
      if (key) await api.storage.local.remove(key);
    } catch (_) {}
    setMessage(t("downloadFailedTitle"), errorCode);
    await closeHelperTab(5000);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
})();
