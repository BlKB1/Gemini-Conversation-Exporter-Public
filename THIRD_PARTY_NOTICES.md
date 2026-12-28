# Third-party notices

## v0.3.15 Firefox and v0.3.16 Chromium

The inspected release packages contain original project code and use standard WebExtension APIs and browser-provided Web APIs. No third-party JavaScript library or copied upstream exporter implementation was identified in these packages.

The earlier package notice files contained stale version labels. The correct platform/version labels are:
- Firefox / Mozilla Add-ons: **v0.3.15**
- Chromium / Chrome Web Store: **v0.3.16**

## Internal code reuse

DOCX math support reuses the project's own ChatGPT Conversation Exporter MathML-to-OMML engine (Math POC v2) and dependency-free DOCX writer. This is internal code reuse within the same exporter family, not an external dependency.

## Browser APIs

The extension relies on platform-provided WebExtension and browser APIs. No external runtime service or third-party JS library is required by the inspected release packages.

## AI-assisted workflow

The project was developed through an AI-assisted iterative workflow. This is a development-process disclosure, not third-party code attribution.
