GEMINI CONVERSATION EXPORTER v0.3.16 — CHROMIUM BUILD

Purpose
This package targets desktop Chromium-based browsers, including Brave and Vivaldi. It uses Manifest V3 and the confirmed Chromium v0.3.11 baseline with automatic BG/EN localization added in v0.3.12 and Chromium-specific navigation preserved. Links are ordinary Gemini HTTPS URLs; the operating system default browser determines where they open.

INSTALL IN BRAVE
1. Extract the ZIP to a permanent folder.
2. Open brave://extensions.
3. Enable Developer mode.
4. Click Load unpacked.
5. Select the Gemini-Conversation-Exporter-v0.3.16-Chromium folder that directly contains manifest.json.
6. Pin the Gemini Exporter icon to the toolbar if desired.

INSTALL IN VIVALDI
1. Extract the ZIP to a permanent folder.
2. Open vivaldi://extensions.
3. Enable Developer mode.
4. Click Load unpacked.
5. Select the Gemini-Conversation-Exporter-v0.3.16-Chromium folder that directly contains manifest.json.
6. Pin the Gemini Exporter icon to the toolbar if desired.

IMPORTANT
- Do not select the ZIP itself in Load unpacked; extract it first.
- Do not move or delete the folder after loading; the browser loads the extension from that folder.
- This is an unpacked developer build, not a signed or published Chrome Web Store release.
- A Developer mode / unpacked extension notice is expected during local testing.

USAGE
1. Open a Gemini conversation and wait for the messages you want to export to render.
2. Click the Gemini Exporter icon.
3. Click Capture current conversation.
4. Choose HTML, PDF, or Word (DOCX).
5. HTML/DOCX are saved through a temporary helper page and the Chromium Downloads API. PDF opens a temporary print page; use the browser's Save as PDF dialog.

FEATURES AND LIMITATIONS
- One standalone HTML file; no transcript ZIP export.
- PDF with MathML preparation for mathematical expressions.
- DOCX with editable OMML equations.
- Link to the original Gemini conversation and a navigation link to a detected HTML Preview.
- No local HTML file picker.
- No comment blocks or comment controls.
- Full JSON diagnostics are available in the popup under Technical diagnostics (only if there is a problem).
- Only messages already rendered in the DOM are captured.
- Local processing; no telemetry.

TESTING
First verify that the extension loads and the icon appears. Then test HTML, PDF, and DOCX separately in both Brave and Vivaldi. Check equations, tables, images, galleries, source links, and the diagnostic JSON. A real Chromium browser test is required; Firefox PASS does not automatically establish Chromium PASS.

COMPATIBILITY
- Manifest V3.
- Minimum Chromium version: 99 (for the Promise APIs used by the extension).
- No background service worker is required by the current popup/content-script/extension-page architecture.
- Firefox-specific browser_specific_settings is not included in this package.
- Permissions: activeTab, downloads, tabs, storage, unlimitedStorage; host permission for https://gemini.google.com/*.


AUTOMATIC BG/EN INTERFACE (v0.3.16)
- Firefox retains `browser.i18n.getUILanguage()` as its primary locale source. Chromium (Vivaldi/Brave/Chrome/Edge) uses `navigator.language`, then `navigator.languages[0]`, because Vivaldi diagnostics showed `chrome.i18n.getUILanguage()` returning `bg` while the visible English UI and Navigator language were `en`. Chromium uses `chrome.i18n.getUILanguage()` only as a fallback, followed by `getAcceptLanguages()[0]`.
- Bulgarian (`bg`, `bg-*`, including `bg_BG`) → Bulgarian UI.
- English (`en`, `en-*`) → English UI.
- All other languages → English fallback.
- Detection is independent for each browser/profile. Exported HTML, PDF, and DOCX language metadata follow the browser used to create the export.
- The popup, statuses, helper download/print pages, messages, accessibility labels, diagnostic labels, and DOCX fallback text are localized.
- No manual language switch is included and no persistent language override is stored. Gemini has no comment blocks or controls.


AUTOMATIC BG/EN LOCALIZATION — v0.3.16
- Firefox: browser.i18n.getUILanguage() is primary; navigator.language is fallback. This preserves the behavior confirmed in Firefox v0.3.15.
- Chromium (Vivaldi/Brave/Chrome/Edge): navigator.language is primary, then navigator.languages[0]. chrome.i18n.getUILanguage() is fallback only because the Vivaldi diagnostic proved it can disagree with the actual English browser UI. getAcceptLanguages()[0] is the final fallback.
- Bulgarian bg/bg-* = Bulgarian; English en/en-* = English; every other language = English fallback.
- Popup and helper pages wait for locale resolution before showing, avoiding mixed-language UI.
- The full JSON diagnostic records the selected source and language codes.
