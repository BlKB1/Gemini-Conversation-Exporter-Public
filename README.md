# Gemini Conversation Exporter

<!-- PUBLIC-RELEASE-LINK -->

## Source and downloads

This repository contains the curated, browsable source. Versioned packages and release notes are available on the [GitHub Releases page](https://github.com/BlKB1/Gemini-Conversation-Exporter-Public/releases).

An independent, AI-assisted browser extension for exporting Gemini conversations and rendered generated figures to HTML, PDF and DOCX.

> Unofficial community software. Not affiliated with, endorsed by, or sponsored by Google.

## Release lines

| Browser | Version | Distribution |
|---|---:|---|
| Firefox | 0.3.15 | Mozilla Add-ons (AMO) |
| Chromium-based browsers | 0.3.16 | Chrome Web Store (CWS) |

These are separate platform builds. Firefox 0.3.15 and Chromium 0.3.16 must not be mislabeled or interchanged. Store listing links will be added when public URLs are verified.

## Features

- HTML, PDF and editable DOCX exports.
- Bulgarian and English UI localization.
- Preserve supported text, tables, code, images and generated figures.
- Editable OMML equations when valid MathML is available.
- Links to the original conversation and navigation to supported HTML Preview messages.
- Local browser-side processing and privacy-conscious diagnostics.

## Platform behavior

Firefox uses the browser's extension UI-language API as its primary locale source. Chromium uses `navigator.language` and `navigator.languages` first, with the extension i18n API as a fallback. This addresses the tested Vivaldi case where the extension API reported Bulgarian while the visible browser language was English.

## Image extraction

Gemini extraction is based on rendered conversation rows such as `user-query` and `model-response`, accessible open Shadow DOM, generated-image elements, supported `img`/data/blob sources, CSS backgrounds and accessible canvas content. This is a DOM-oriented pipeline, not Claude's cross-origin MCP iframe and nested sandbox relay architecture.

The extension processes the rendered content available in the page; it does not claim to reconstruct hidden or not-yet-rendered messages.

## Privacy

Capture and document generation are performed locally in the browser. The project does not operate a developer-controlled conversation collection or analytics backend. Review the platform permissions before installation. Do not post private conversation exports, cookies, account information or tokens in Issues.

## AI-assisted development (vibe coding)

This project was developed through AI-assisted iterative engineering, often called *vibe coding*. ChatGPT generated a substantial part of the implementation, debugging, code drafts and documentation. The human maintainer set goals and constraints, directed the work, reviewed changes, reported regressions, ran real browser tests and accepted releases. This is a workflow disclosure, not a guarantee of correctness.

## Acknowledgements and code provenance

Thank you to the wider open-source, browser-extension and standards communities whose work makes this project possible. The inspected Firefox 0.3.15 and Chromium 0.3.16 packages declare standard WebExtension/browser APIs and no bundled third-party JavaScript library or copied external exporter implementation.

DOCX math support reuses the project's own ChatGPT Conversation Exporter MathML-to-OMML engine (Math POC v2) and dependency-free DOCX writer. This internal reuse is explicitly acknowledged; Gemini's DOM/Shadow-DOM extraction remains separate from Claude's widget-frame capture pipeline.

The package notices had stale version labels. This repository corrects the metadata to identify the actual Firefox 0.3.15 and Chromium 0.3.16 builds.

## Contributing

Issues, browser reproduction cases, documentation and pull requests are welcome. Include browser, OS, extension version, conversation shape and export format. Never upload private conversations, cookies, account data or authentication tokens. Forks are welcome under the applicable license; contributions back are appreciated.

## License and legacy note

The inspected Firefox 0.3.15 and Chromium 0.3.16 packages already contain an MIT project license. This repository preserves that existing MIT grant for the published code; a future change of license cannot retroactively revoke permissions already granted. Preserve the original license and all third-party notices in redistributed packages.
