/* Automatic BG/EN localization for Gemini Conversation Exporter v0.3.16.
 * Firefox: preserve the proven browser.i18n.getUILanguage() priority.
 * Chromium: prefer navigator.language because Vivaldi's extension i18n API
 * can report the extension locale (bg) while the browser UI and Navigator
 * language are English. Extension UI locale remains the fallback.
 * BG => Bulgarian; EN => English; all other languages => English fallback.
 */
(function installGeminiExporterI18n(root) {
  "use strict";

  const extensionApi = root.browser || root.chrome;
  const extensionI18n = extensionApi?.i18n || root.chrome?.i18n || root.browser?.i18n;
  let extensionUiLanguage = "";
  let manifest = {};
  try { extensionUiLanguage = String(extensionI18n?.getUILanguage?.() || "").trim(); } catch (_) {}
  try { manifest = extensionApi?.runtime?.getManifest?.() || root.chrome?.runtime?.getManifest?.() || {}; } catch (_) {}

  const navigatorLanguage = String(root.navigator?.language || "").trim();
  const navigatorPrimaryLanguage = String(root.navigator?.languages?.[0] || "").trim();
  const isFirefox = Boolean(manifest?.browser_specific_settings?.gecko) || root.location?.protocol === "moz-extension:" || /Firefox\//i.test(String(root.navigator?.userAgent || ""));
  const state = {
    locale: "en",
    rawLanguage: "en",
    languageSource: "fallback-en",
    extensionUiLanguage,
    navigatorLanguage,
    navigatorPrimaryLanguage,
    acceptedLanguages: [],
    platform: isFirefox ? "firefox" : "chromium"
  };

  function normalizeLanguage(value) {
    return String(value || "").trim().toLowerCase().replace(/_/g, "-");
  }
  function setLanguage(value, source) {
    const raw = String(value || "en").trim() || "en";
    const normalized = normalizeLanguage(raw);
    state.rawLanguage = raw;
    state.languageSource = source || "fallback-en";
    state.locale = /^bg(?:-|$)/.test(normalized) ? "bg" : "en";
  }

  const messages = {
    bg: {
      iconAlt: "Икона на Gemini Exporter",
      subtitle: "Локален експорт на разговори",
      intro: "Експортирай текущия разговор в самостоятелен HTML, PDF или Word. Таблиците, формулите и генерираните изображения се обработват от един и същ заснет разговор. Gemini Thinking не се включва.",
      noticeTitle: "Преди експорта",
      noticeBody: "Отвори желания разговор в Gemini и зареди всички съобщения, които искаш да включиш. В експорта автоматично ще има връзка към оригиналния разговор и към HTML Preview, когато е открит.",
      stateWaitingTitle: "Очаквам заснемане",
      stateWaitingText: "Започни със стъпка 1.",
      captureHeading: "Заснеми разговора",
      captureDescription: "Ще бъдат включени съобщенията, които вече са заредени в Gemini.",
      captureButton: "Заснеми текущия разговор",
      captureSummaryEmpty: "Все още няма заснет разговор.",
      exportHeading: "Експортирай",
      exportDescription: "Избери желания формат.",
      htmlDescription: "Един самостоятелен файл с връзка към оригиналния Gemini HTML Preview",
      pdfDescription: "Печат / Save to PDF",
      docxDescription: "Редактируеми математически формули",
      diagnosticsHeading: "Техническа диагностика (само при проблем)",
      diagnosticNote: "Пълният диагностичен лог съдържа заснемането и отделни секции за HTML, PDF и DOCX (само за форматите, които действително са използвани). Не записва текста на разговора, пълните URL адреси, имена на файлове или съдържанието на файловете.",
      downloadDiagnostic: "Изтегли пълния диагностичен лог (JSON)",
      footerLocal: "Локална обработка · Без телеметрия",
      footerFormats: "HTML · PDF · DOCX",
      versionLabel: "Версия",
      otherConversationTitle: "Има запазен друг разговор",
      otherConversationBody: "Тази сесия принадлежи на друг Gemini разговор. Заснеми текущия разговор, за да не експортираш погрешно съдържание.",
      restoredSummary: "Възстановен е последният запис: {total} съобщения ({users} потребителски и {assistants} от Gemini). {preview}",
      previewDetected: "HTML Preview е открит.",
      previewNotDetected: "HTML Preview не е открит.",
      lastResult: " Последен резултат: {format} — {state}.",
      downloadComplete: "изтеглянето е завършено",
      downloadError: "грешка ({code})",
      fileGeneric: "файл",
      downloadInterrupted: "изтеглянето е прекъснато",
      downloadPending: "изчаква запис",
      readyTitle: "Разговорът е готов за експортиране",
      readyBody: "Възстанових заснетия разговор. Избери HTML, PDF или Word.{recent}",
      restoreErrorTitle: "Не успях да възстановя последната сесия",
      diagnosticWaiting: "Очаква се заснемане.",
      diagnosticReadyTitle: "Диагностичният лог е подготвен",
      diagnosticReadyBody: "Браузърът ще отвори диалога за запис на пълния JSON лог, включително последния резултат от навигацията към Preview, ако е наличен.",
      diagnosticErrorTitle: "Не успях да подготвя диагностичния лог",
      captureInProgress: "Заснемането е в ход…",
      captureProgressTitle: "Заснемам разговора…",
      captureProgressBody: "Извличам съобщенията, които вече са визуализирани в Gemini.",
      captureSummary: "Заснети {total} съобщения: {users} потребителски и {assistants} от Gemini. HTML Preview: {preview}.",
      previewFound: "открит",
      previewMissing: "не е открит",
      persistenceWarning: " Сесията остава налична, докато менюто е отворено, но браузърното запазване не успя: {error}.",
      captureDoneTitle: "Разговорът е заснет",
      captureDoneWithPreview: "Вече можеш директно да избереш HTML, PDF или Word. В експорта ще има връзка към оригиналния HTML Preview в Gemini.",
      captureDoneWithoutPreview: "Вече можеш директно да избереш HTML, PDF или Word. В експорта ще има връзка към оригиналния разговор.",
      captureErrorTitle: "Не успях да заснема разговора",
      openGeminiFirst: "Отвори Gemini разговор и стартирай експортера от иконата на този раздел.",
      invalidGeminiTab: "Текущият раздел не е Gemini разговор.",
      noMessages: "Не са намерени заредени съобщения.",
      htmlPreviewLink: "Отиди до HTML Preview в оригиналния разговор ↗",
      conversationLink: "Отвори оригиналния разговор в Gemini ↗",
      noSourceLink: "При заснемането не беше налична връзка към оригиналния разговор.",
      attachmentNoteWithPreview: "Връзката отваря оригиналния Gemini разговор и превърта към съобщението с HTML Preview. Не се създава локално копие и не е необходимо повторно избиране на файл.",
      attachmentNoteWithoutPreview: "HTML Preview не беше разпознат автоматично. Връзката отваря оригиналния Gemini разговор, където можеш да го намериш.",
      attachmentBadgePreview: "ОРИГИНАЛЕН PREVIEW",
      attachmentBadgeConversation: "ОРИГИНАЛЕН РАЗГОВОР",
      attachmentTitle: "HTML Preview в Gemini",
      attachmentMeta: "Връзка към оригиналния източник — не е нужно да качваш или избираш отделен HTML файл.",
      exportedDocumentTitle: "Експортиран разговор",
      documentTitle: "Gemini — експортиран разговор",
      roleUser: "Потребител",
      roleGemini: "Gemini",
      messageIndex: "Съобщение {index}",
      emptyMessage: "(няма налично текстово съдържание)",
      fallbackPreviewTitle: "Оригинален HTML Preview",
      fallbackPreviewNote: "Не беше открито конкретно HTML Preview съобщение; връзката води към оригиналния разговор.",
      exportSummary: "{messages} заснети съобщения · {tables} таблици · {math} математически елемента · {images} img елемента · {figures} самостоятелни фигури вградени · {placeholders} заместители",
      exportFooter: "Самостоятелен HTML експорт · Връзки към оригиналния Gemini разговор и HTML Preview · v{version}",
      htmlCreatingTitle: "Създавам самостоятелен HTML…",
      htmlCreatingBody: "Подготвям разговора, изображенията, формулите и връзките към оригиналния Gemini източник.",
      htmlReadyTitle: "HTML файлът е подготвен",
      htmlReadyBody: "Браузърът ще отвори диалога за запис. Избери къде да запазиш HTML файла; помощният процес продължава независимо от затварянето на менюто.",
      htmlErrorTitle: "Не успях да създам HTML файла",
      pdfPreparingTitle: "Подготвям PDF…",
      pdfPreparingBody: "Предавам нормализирания разговор към локалния прозорец за печат.",
      pdfReadyTitle: "PDF прегледът е отворен",
      pdfReadyBody: "В таба за печат избери „Save to PDF“ / „Запази като PDF“. Самото меню за експортиране остава в иконата на добавката.",
      pdfErrorTitle: "PDF прегледът не се отвори",
      pdfAuditDetail: "{error} · корени {converted}/{source} · MathML {mathml} · SVG fallback {embedded}/{snapshots} · липсващи {missing} · невалидни {invalid}",
      docxCreatingTitle: "Създавам Word документ…",
      docxCreatingBody: "Подготвям таблици, изображения и математически формули.",
      docxReadyTitle: "DOCX файлът е подготвен",
      docxReadyBody: "Браузърът ще отвори диалога за запис. Избери къде да запазиш Word документа; помощният процес продължава независимо от затварянето на менюто.",
      docxErrorTitle: "Не успях да създам DOCX",
      imageAltGeneratedFigure: "Генерирана фигура от Gemini",
      imageAltGeminiGenerated: "Генерирано изображение от Gemini",
      imageAltCanvas: "Изображение от canvas",
      generatedImageUnavailable: "Gemini генерира изображение тук, но браузърът не предостави самостоятелни данни за изображението за експортиране.",
      noticePreviewFound: "Намерих HTML файла в разговора и превъртях до него.",
      noticePreviewMessageFallback: "Не открих отделен HTML Preview елемент. Маркирах съобщението, което съдържа HTML Preview отговора.",
      noticePreviewNotRendered: "Разговорът още не е заредил съобщението с HTML файла. Превърти до него ръчно.",
      downloadPageTitle: "Gemini Exporter — изтегляне",
      downloadPagePreparing: "Подготвям изтеглянето…",
      downloadPageBody: "Файлът се предава към мениджъра за изтегляне на браузъра.",
      downloadUnavailableTitle: "Не може да се изпълни изтеглянето",
      downloadUnavailableBody: "Липсват данни за файла или необходимите разрешения.",
      downloadFileReadyTitle: "Файлът е готов",
      downloadFileReadyBody: "Отвори се диалогът за запис на браузъра. След приключване този помощен раздел ще се затвори.",
      downloadCompleteTitle: "Изтеглянето е завършено",
      downloadCompleteBody: "{filename} е записан успешно.",
      downloadInterruptedTitle: "Изтеглянето е прекъснато",
      downloadInterruptedBody: "Браузърът съобщи, че записът е прекъснат или отменен. Отвори менюто и опитай отново.",
      downloadStartedTitle: "Изтеглянето е стартирано",
      downloadStartedBody: "Не успях да потвърдя крайния статус. Провери папката Downloads.",
      downloadFailedTitle: "Неуспешно изтегляне",
      pdfPageTitle: "Gemini Exporter — PDF преглед",
      pdfPagePreparing: "Подготвям PDF прегледа…",
      pdfPageBody: "Съдържанието се предава локално през временната памет на разширението.",
      pdfUnavailableTitle: "Не може да се отвори PDF прегледът.",
      pdfMissingBody: "Липсва временният документ. Върни се в Gemini Exporter и опитай отново.",
      pdfFailedTitle: "Неуспешен PDF преглед.",
      docxImageFromConversation: "Изображение от разговора",
      docxMathFailed: "[Математическата формула не може да бъде запазена]",
      docxMathMissing: "[Липсва визуален или MathML източник за формулата]",
      docxImage: "[Изображение]",
      docxGraphic: "[Графика]",
      docxSource: "източник",
      docxIconNotEmbedded: "[Икона на {label} – не е вградена]",
      docxTable: "[Таблица]",
      docxCode: "Код: {language}",
      docxGraphicConversionFailed: "[Графика – неуспешно преобразуване]",
      docxChart: "Диаграма",
      docxMathAlt: "Математическа формула {index}",
      docxHtmlGeneratedFallback: "Генериран HTML файл от Gemini",
      docxHtmlOriginalFallback: "Оригиналният HTML източник е достъпен чрез връзката към Gemini.",
      docxHtmlLinkFallback: "Връзката към HTML Preview",
      docxNoText: "Няма откриваем текст за експортиране.",
      userRoleNumber: "Потребител {index}",
      geminiRoleNumber: "Gemini {index}",
      scopeLabel: "Само съобщенията, които са визуализирани и заснети от активния Gemini разговор.",
      privacyLogNote: "Логът съдържа само структурни броячи, статистики за експорта, статуси и безопасни кодове за грешки.",
      browserGeneric: "браузърът"
    },
    en: {
      iconAlt: "Gemini Exporter icon",
      subtitle: "Local conversation export",
      intro: "Export the current conversation as a standalone HTML, PDF, or Word document. Tables, formulas, and generated images are processed from the same captured conversation. Gemini Thinking is excluded.",
      noticeTitle: "Before exporting",
      noticeBody: "Open the Gemini conversation you want and make sure all messages you need are loaded. The export automatically includes links to the original conversation and to the HTML Preview when detected.",
      stateWaitingTitle: "Waiting for capture",
      stateWaitingText: "Start with step 1.",
      captureHeading: "Capture conversation",
      captureDescription: "Only messages already loaded in Gemini will be included.",
      captureButton: "Capture current conversation",
      captureSummaryEmpty: "No conversation has been captured yet.",
      exportHeading: "Export",
      exportDescription: "Choose an export format.",
      htmlDescription: "One standalone file with a link to the original Gemini HTML Preview",
      pdfDescription: "Print / Save to PDF",
      docxDescription: "Editable mathematical equations",
      diagnosticsHeading: "Technical diagnostics (only if there is a problem)",
      diagnosticNote: "The full diagnostic log contains the capture report and separate HTML, PDF, and DOCX sections (only for formats actually used). It does not store conversation text, full URLs, filenames, or file contents.",
      downloadDiagnostic: "Download full diagnostic log (JSON)",
      footerLocal: "Local processing · No telemetry",
      footerFormats: "HTML · PDF · DOCX",
      versionLabel: "Version",
      otherConversationTitle: "A different conversation is saved",
      otherConversationBody: "This session belongs to a different Gemini conversation. Capture the current conversation to avoid exporting the wrong content.",
      restoredSummary: "Restored the latest capture: {total} messages ({users} user and {assistants} Gemini). {preview}",
      previewDetected: "HTML Preview detected.",
      previewNotDetected: "HTML Preview not detected.",
      lastResult: " Last result: {format} — {state}.",
      downloadComplete: "download completed",
      downloadError: "error ({code})",
      fileGeneric: "file",
      downloadInterrupted: "download interrupted",
      downloadPending: "waiting for save",
      readyTitle: "Conversation ready to export",
      readyBody: "The captured conversation has been restored. Choose HTML, PDF, or Word.{recent}",
      restoreErrorTitle: "Could not restore the previous session",
      diagnosticWaiting: "Waiting for capture.",
      diagnosticReadyTitle: "Diagnostic log is ready",
      diagnosticReadyBody: "The browser will open the save dialog for the full JSON log, including the latest Preview navigation result when available.",
      diagnosticErrorTitle: "Could not prepare the diagnostic log",
      captureInProgress: "Capture in progress…",
      captureProgressTitle: "Capturing conversation…",
      captureProgressBody: "Reading messages already rendered in Gemini.",
      captureSummary: "Captured {total} messages: {users} user and {assistants} Gemini. HTML Preview: {preview}.",
      previewFound: "detected",
      previewMissing: "not detected",
      persistenceWarning: " The session remains available while the menu is open, but the browser could not save it: {error}.",
      captureDoneTitle: "Conversation captured",
      captureDoneWithPreview: "You can now choose HTML, PDF, or Word. The export will include a link to the original HTML Preview in Gemini.",
      captureDoneWithoutPreview: "You can now choose HTML, PDF, or Word. The export will include a link to the original conversation.",
      captureErrorTitle: "Could not capture the conversation",
      openGeminiFirst: "Open a Gemini conversation and launch the exporter from this tab's extension icon.",
      invalidGeminiTab: "The active tab is not a Gemini conversation.",
      noMessages: "No rendered messages were found.",
      htmlPreviewLink: "Go to HTML Preview in the original conversation ↗",
      conversationLink: "Open the original conversation in Gemini ↗",
      noSourceLink: "No link to the original conversation was available during capture.",
      attachmentNoteWithPreview: "This link opens the original Gemini conversation and scrolls to the message containing the HTML Preview. No local copy is created, and no separate file selection is required.",
      attachmentNoteWithoutPreview: "The HTML Preview was not detected automatically. The link opens the original Gemini conversation, where you can find it.",
      attachmentBadgePreview: "ORIGINAL PREVIEW",
      attachmentBadgeConversation: "ORIGINAL CONVERSATION",
      attachmentTitle: "HTML Preview in Gemini",
      attachmentMeta: "Link to the original source — there is no need to upload or select a separate HTML file.",
      exportedDocumentTitle: "Exported conversation",
      documentTitle: "Gemini — exported conversation",
      roleUser: "User",
      roleGemini: "Gemini",
      messageIndex: "Message {index}",
      emptyMessage: "(no text content available)",
      fallbackPreviewTitle: "Original HTML Preview",
      fallbackPreviewNote: "A specific HTML Preview message was not detected; the link opens the original conversation.",
      exportSummary: "{messages} messages captured · {tables} tables · {math} math elements · {images} image elements · {figures} standalone figures embedded · {placeholders} placeholders",
      exportFooter: "Standalone HTML export · Links to the original Gemini conversation and HTML Preview · v{version}",
      htmlCreatingTitle: "Creating standalone HTML…",
      htmlCreatingBody: "Preparing the conversation, images, formulas, and links to the original Gemini source.",
      htmlReadyTitle: "HTML file is ready",
      htmlReadyBody: "The browser will open the save dialog. Choose where to save the HTML file; the helper process continues even after the menu closes.",
      htmlErrorTitle: "Could not create the HTML file",
      pdfPreparingTitle: "Preparing PDF…",
      pdfPreparingBody: "Passing the normalized conversation to the local print view.",
      pdfReadyTitle: "PDF preview is open",
      pdfReadyBody: "In the print tab, choose “Save to PDF”. The exporter menu remains available from the extension icon.",
      pdfErrorTitle: "PDF preview could not be opened",
      pdfAuditDetail: "{error} · roots {converted}/{source} · MathML {mathml} · SVG fallback {embedded}/{snapshots} · missing {missing} · invalid {invalid}",
      docxCreatingTitle: "Creating Word document…",
      docxCreatingBody: "Preparing tables, images, and mathematical equations.",
      docxReadyTitle: "DOCX file is ready",
      docxReadyBody: "The browser will open the save dialog. Choose where to save the Word document; the helper process continues even after the menu closes.",
      docxErrorTitle: "Could not create the DOCX file",
      imageAltGeneratedFigure: "Generated figure from Gemini",
      imageAltGeminiGenerated: "Generated image from Gemini",
      imageAltCanvas: "Canvas image",
      generatedImageUnavailable: "Gemini generated an image here, but the browser did not provide a standalone image payload for export.",
      noticePreviewFound: "Found the HTML file in the conversation and scrolled to it.",
      noticePreviewMessageFallback: "No separate HTML Preview element was found. The message containing the HTML Preview response was highlighted.",
      noticePreviewNotRendered: "The conversation has not loaded the message containing the HTML file yet. Scroll to it manually.",
      downloadPageTitle: "Gemini Exporter — download",
      downloadPagePreparing: "Preparing download…",
      downloadPageBody: "The file is being handed to the browser's download manager.",
      downloadUnavailableTitle: "Download cannot be started",
      downloadUnavailableBody: "The file data or required permissions are missing.",
      downloadFileReadyTitle: "File is ready",
      downloadFileReadyBody: "The browser save dialog has opened. This helper tab will close when the download finishes.",
      downloadCompleteTitle: "Download completed",
      downloadCompleteBody: "{filename} was saved successfully.",
      downloadInterruptedTitle: "Download interrupted",
      downloadInterruptedBody: "The browser reported that the save was interrupted or cancelled. Reopen the menu and try again.",
      downloadStartedTitle: "Download started",
      downloadStartedBody: "The final status could not be confirmed. Check your Downloads folder.",
      downloadFailedTitle: "Download failed",
      pdfPageTitle: "Gemini Exporter — PDF preview",
      pdfPagePreparing: "Preparing PDF preview…",
      pdfPageBody: "The content is transferred locally through the extension's temporary storage.",
      pdfUnavailableTitle: "PDF preview cannot be opened.",
      pdfMissingBody: "The temporary document is missing. Return to Gemini Exporter and try again.",
      pdfFailedTitle: "PDF preview failed.",
      docxImageFromConversation: "Image from conversation",
      docxMathFailed: "[Mathematical formula could not be preserved]",
      docxMathMissing: "[No visual or MathML source is available for this formula]",
      docxImage: "[Image]",
      docxGraphic: "[Graphic]",
      docxSource: "source",
      docxIconNotEmbedded: "[The {label} icon was not embedded]",
      docxTable: "[Table]",
      docxCode: "Code: {language}",
      docxGraphicConversionFailed: "[Graphic conversion failed]",
      docxChart: "Chart",
      docxMathAlt: "Mathematical formula {index}",
      docxHtmlGeneratedFallback: "HTML file generated by Gemini",
      docxHtmlOriginalFallback: "The original HTML source is available through the Gemini link.",
      docxHtmlLinkFallback: "HTML Preview link",
      docxNoText: "No exportable text was found.",
      userRoleNumber: "User {index}",
      geminiRoleNumber: "Gemini {index}",
      scopeLabel: "Only messages already rendered and captured from the active Gemini conversation.",
      privacyLogNote: "The log contains structural counters, export metrics, statuses, and sanitized error codes only.",
      browserGeneric: "the browser"
    }
  };

  function t(key, values = {}) {
    const template = messages[state.locale][key] ?? messages.en[key] ?? key;
    return String(template).replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name) => {
      return Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : match;
    });
  }

  function apply(target = root.document) {
    if (!target) return;
    const doc = target.nodeType === 9 ? target : target.ownerDocument;
    if (doc?.documentElement) doc.documentElement.lang = state.locale;
    const scope = target.querySelectorAll ? target : target.documentElement;
    if (!scope?.querySelectorAll) return;
    for (const element of scope.querySelectorAll("[data-i18n]")) {
      element.textContent = t(element.getAttribute("data-i18n"));
    }
    for (const element of scope.querySelectorAll("[data-i18n-title]")) {
      element.setAttribute("title", t(element.getAttribute("data-i18n-title")));
    }
    for (const element of scope.querySelectorAll("[data-i18n-aria-label]")) {
      element.setAttribute("aria-label", t(element.getAttribute("data-i18n-aria-label")));
    }
    for (const element of scope.querySelectorAll("[data-i18n-placeholder]")) {
      element.setAttribute("placeholder", t(element.getAttribute("data-i18n-placeholder")));
    }
    for (const element of scope.querySelectorAll("[data-i18n-alt]")) {
      element.setAttribute("alt", t(element.getAttribute("data-i18n-alt")));
    }
  }

  async function readAcceptedLanguages() {
    try {
      if (typeof extensionI18n?.getAcceptLanguages !== "function") return [];
      const result = await extensionI18n.getAcceptLanguages();
      return Array.isArray(result) ? result.map(value => String(value || "").trim()).filter(Boolean).slice(0, 8) : [];
    } catch (_) {
      return [];
    }
  }

  async function detectLanguage() {
    const acceptedLanguagesPromise = readAcceptedLanguages();

    if (isFirefox) {
      // Firefox's getUILanguage() behavior was verified in v0.3.15. Keep this
      // priority unchanged so the Chromium-specific correction cannot regress it.
      if (extensionUiLanguage) {
        setLanguage(extensionUiLanguage, "i18n.getUILanguage");
      } else if (navigatorLanguage) {
        setLanguage(navigatorLanguage, "navigator.language-fallback");
      } else if (navigatorPrimaryLanguage) {
        setLanguage(navigatorPrimaryLanguage, "navigator.languages[0]-fallback");
      } else {
        state.acceptedLanguages = await acceptedLanguagesPromise;
        if (state.acceptedLanguages.length) setLanguage(state.acceptedLanguages[0], "i18n.getAcceptLanguages[0]-fallback");
        else setLanguage("en", "fallback-en");
      }
    } else {
      // Vivaldi diagnostic (2026-12-14) proved that chrome.i18n.getUILanguage()
      // can return "bg" while navigator.language and navigator.languages[0]
      // both return "en" under an English Vivaldi UI. For Chromium, trust the
      // Navigator primary language first; use the extension API only if it is
      // unavailable. The ordered Accept-Language list is the final fallback.
      if (navigatorLanguage) {
        setLanguage(navigatorLanguage, "navigator.language");
      } else if (navigatorPrimaryLanguage) {
        setLanguage(navigatorPrimaryLanguage, "navigator.languages[0]");
      } else if (extensionUiLanguage) {
        setLanguage(extensionUiLanguage, "i18n.getUILanguage-fallback");
      } else {
        state.acceptedLanguages = await acceptedLanguagesPromise;
        if (state.acceptedLanguages.length) setLanguage(state.acceptedLanguages[0], "i18n.getAcceptLanguages[0]-fallback");
        else setLanguage("en", "fallback-en");
      }
    }

    // Keep accepted-language diagnostics without delaying UI selection.
    if (state.acceptedLanguages.length === 0) {
      acceptedLanguagesPromise.then(languages => { state.acceptedLanguages = languages; }).catch(() => {});
    }

    if (root.document?.documentElement) {
      root.document.documentElement.lang = state.locale;
      // Translate only after the browser UI locale has been resolved.
      if (root.document.readyState === "loading") {
        root.document.addEventListener("DOMContentLoaded", () => {
          apply(root.document);
          root.document.documentElement?.classList?.remove("locale-pending");
        }, { once: true });
      } else {
        apply(root.document);
        root.document.documentElement.classList?.remove("locale-pending");
      }
    }
    return state.locale;
  }

  const ready = detectLanguage().catch(() => {
    if (!state.rawLanguage || state.rawLanguage === "en") setLanguage("en", "fallback-en-after-error");
    if (root.document?.documentElement) {
      root.document.documentElement.lang = state.locale;
      if (root.document.readyState === "loading") {
        root.document.addEventListener("DOMContentLoaded", () => {
          apply(root.document);
          root.document.documentElement?.classList?.remove("locale-pending");
        }, { once: true });
      } else {
        apply(root.document);
        root.document.documentElement.classList?.remove("locale-pending");
      }
    }
    return state.locale;
  });

  const api = {
    get locale() { return state.locale; },
    get rawLanguage() { return state.rawLanguage; },
    get languageSource() { return state.languageSource; },
    get extensionUiLanguage() { return state.extensionUiLanguage; },
    get navigatorLanguage() { return state.navigatorLanguage; },
    get navigatorPrimaryLanguage() { return state.navigatorPrimaryLanguage; },
    get acceptedLanguages() { return [...state.acceptedLanguages]; },
    get platform() { return state.platform; },
    get isBulgarian() { return state.locale === "bg"; },
    ready,
    t,
    apply
  };
  root.GeminiExporterI18n = Object.freeze(api);
})(globalThis);
