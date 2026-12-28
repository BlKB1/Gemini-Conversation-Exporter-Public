GEMINI CONVERSATION EXPORTER v0.3.15 — FIREFOX BUILD

Exports the currently rendered Gemini conversation directly from the extension popup to standalone HTML, PDF, or DOCX.

WHAT CHANGED IN v0.3.11
- No local original HTML file from Downloads must be selected, uploaded, or attached.
- HTML/PDF/DOCX become available immediately after capture.
- HTML/PDF/DOCX include a link to the original Gemini conversation and, when an inline-preview/web-preview message is detected, a jump link that opens the conversation and scrolls to the HTML Preview message.
- This is a navigation link to the original Gemini source, not a local copy of the HTML artifact. No stable direct file URL is fabricated when Gemini does not provide one.
- No local companion HTML file is created and no conversation ZIP is generated.
- Popup state is stored locally via browser.storage.local for up to 24 hours. IndexedDB is no longer used. On first launch of v0.3.11, capture the conversation once again; v0.3.6 IndexedDB state is not migrated.
- A saved transcript is restored only when the popup is opened from the same Gemini conversation.
- PDF uses a temporary Firefox print-result tab; it is not an exporter UI tab. HTML and DOCX download directly.
- Gemini has no comment blocks or comment controls.


GOOGLE ACCOUNT ROUTING AND LINKS (v0.3.11)
- Gemini links preserve the exact account route from the source Firefox profile, including /u/N and authuser when present.
- v0.3.10 removed those values and could route to the wrong account or a sign-in page.
- This is most reliable when exported documents are opened in the same browser profile used for export. Google /u/N and authuser values are profile-local and are not universally portable across browsers or profiles.
- Opening the document in another browser requires a valid Gemini session for the same Google account; the document cannot transfer cookies or authentication.

WORKFLOW
1. Load manifest.json as a temporary Firefox add-on from about:debugging#/runtime/this-firefox.
2. Open the desired Gemini conversation and make sure the required messages are rendered.
3. Click the extension icon.
4. Click Capture Current Conversation.
5. Choose HTML, PDF, or Word immediately. Do not select a separate original HTML file.
6. For PDF, Firefox opens a temporary print tab; choose Save to PDF.

FORMATS
- HTML: one standalone .html file containing the captured conversation, embedded images/figures, and links to the original conversation and HTML Preview when detected.
- PDF: prints the same content. Formulas are prepared through KaTeX → MathML for Firefox's print pipeline.
- DOCX: Word document with tables, images, and editable math equations through OMML.
- No separate original HTML companion is downloaded because the exporter does not need a local file and cannot reliably create a durable public URL for a temporary Gemini blob/data resource.

STATE RESTORATION
- The captured transcript is stored in the extension's browser.storage.local for up to 24 hours.
- The popup can be closed and reopened without recapturing, provided it is opened from the same conversation.
- If the extension is opened from a different conversation, the old transcript is not restored, preventing accidental export of the wrong conversation.
- Data stays locally in the browser profile; it is not sent to an external server.
- The unlimitedStorage permission is included because generated figures and image payloads can exceed the browser's standard extension-storage quota.

PRESERVED FEATURES
- One normalized transcript is reused for HTML, PDF and DOCX.
- Gemini Thinking UI and related thought-step nodes are excluded during capture.
- Text, tables, code, lists, images and standalone generated figures are preserved.
- PDF: KaTeX HTML → MathML conversion and audit.
- DOCX: KaTeX HTML → OMML; equations are native math objects, not PNG/SVG screenshots.
- DOCX tables, images and the protected 2×2 gallery pagination behavior are retained.

LIMITATIONS
- Only messages already rendered in Gemini's DOM are captured.
- The HTML Preview link is navigational: it opens the original conversation and uses the add-on's content script to jump to the detected Preview message. It is not a permanent direct file URL.
- If no HTML Preview is detected in the current conversation, the export links to the conversation only.
- The temporary PDF print tab is still required for Firefox Save to PDF.
- This is the Firefox build. The separate Chromium build targets Chrome/Edge/Vivaldi/Brave and is tested independently.

Privacy: local processing only; no telemetry.


HTML AND DOCX DOWNLOADS — v0.3.11
HTML and DOCX are generated in the popup. To keep temporary Blob URLs alive after the popup closes, the generated file payload is handed through browser.storage.local to a temporary inactive extension page (download.html). That page starts Firefox Downloads with the save dialog, waits for completion, and closes automatically. It is not an additional exporter interface and does not take focus. PDF continues to use the separate print.html page.


DIAGNOSTIC LOG (v0.3.11)
- Open “Technical diagnostics (only if there is a problem)” in the extension popup.
- The panel shows the full JSON log for the latest capture and the latest HTML/PDF/DOCX attempts.
- Use “Download full diagnostic log (JSON)” to save a standalone .json file.
- The log includes content/image/figure counters, PDF MathML and DOCX statistics, timings, download states and sanitized error codes.
- It excludes conversation text, full URLs, filenames, file payloads, tokens and cookies.
- One log is retained for the latest captured session; a new capture starts a new log.

ICON
- Added a custom extension icon in 16, 32, 48, 96 and 128 px sizes.


AUTOMATIC BG/EN INTERFACE (v0.3.15)
- Both Firefox and Chromium builds use the browser UI locale from `browser.i18n.getUILanguage()` / `chrome.i18n.getUILanguage()` as the primary source. `navigator.language` and `navigator.languages[0]` are fallbacks. `getAcceptLanguages()` does not override the browser UI locale; its values are retained only for diagnostics or as a last-resort fallback.
- Bulgarian (`bg`, `bg-*`, including `bg_BG`) → Bulgarian UI.
- English (`en`, `en-*`) → English UI.
- All other languages → English fallback.
- Detection is independent for each browser/profile. Exported HTML, PDF, and DOCX language metadata follow the browser used to create the export.
- The popup, statuses, helper download/print pages, messages, accessibility labels, diagnostic labels, and DOCX fallback text are localized.
- No manual language switch is included and no persistent language override is stored. Gemini has no comment blocks or controls.


AUTOMATIC BG/EN LOCALIZATION — v0.3.15
- Firefox: browser.i18n.getUILanguage() is primary; navigator.language is fallback. This restores the behavior confirmed in Firefox v0.3.12.
- Chromium (Vivaldi/Brave/Chrome/Edge) also uses chrome.i18n.getUILanguage() as primary, exactly like Firefox. getAcceptLanguages() returns web-content preferences and must not override the browser UI language.
- Bulgarian bg/bg-* = Bulgarian; English en/en-* = English; every other language = English fallback.
- Popup and helper pages wait for locale resolution before showing, avoiding mixed-language UI.
- The full JSON diagnostic records the selected source and language codes.
