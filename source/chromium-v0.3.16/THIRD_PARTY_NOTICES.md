# Third-party notices

This v0.3.16 Chromium build contains original project code and uses only standard WebExtension APIs and browser-provided Web APIs. No third-party JavaScript library or copied upstream implementation is bundled. PDF math is reconstructed from the rendered KaTeX DOM into MathML; DOCX math is emitted as native OMML rather than screenshot images. A one-time internal URL marker lets the installed content script scroll to the captured HTML preview message, including candidates inside accessible open shadow roots; the marker is removed from the address bar after it is consumed. Google account-slot selectors (`/u/N` and `authuser=N`) are stripped from exported links because those slot numbers are profile-local and must not be carried between browsers. Ordinary HTTPS hyperlinks always open through the operating-system default browser; a document cannot force Vivaldi or Brave to launch when another browser is configured as default.

This version excludes Gemini internal Thinking UI from the normalized transcript at capture time.

The project is developed through an AI-assisted iterative workflow. The user sets product goals and performs real-world browser tests; ChatGPT assists with implementation, debugging, and documentation. This disclosure describes the workflow and is not a guarantee that the software is error-free.


DOCX math support reuses the project's existing ChatGPT Conversation Exporter MathML-to-OMML engine (Math POC v2) and dependency-free DOCX writer from the same user-maintained exporter family. The code is bundled locally; no external service or runtime library is required. KaTeX without MathML is preserved as a raster snapshot rather than falsely labelled editable OMML.
