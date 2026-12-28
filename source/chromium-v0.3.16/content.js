/* Gemini Conversation Exporter v0.3.16 — HTML, PDF, DOCX, standalone figures, and resilient HTML-preview jump links.
 * Captures rendered message DOM after explicit user action. Accessible open shadow roots
 * and data/blob CSS image backgrounds are inspected for generated-image payloads.
 * No message text, raw URLs or image bytes are logged or transmitted.
 */
"use strict";
(() => {
  if (globalThis.__geminiTranscriptCaptureInstalled) return;
  globalThis.__geminiTranscriptCaptureInstalled = true;
  const localeApi = globalThis.GeminiExporterI18n;
  const t = (key, values) => localeApi?.t(key, values) ?? key;
  const extensionVersion = globalThis.GeminiExporterBuild?.version || globalThis.browser?.runtime?.getManifest?.().version || globalThis.chrome?.runtime?.getManifest?.().version || "0.3.16";

  const MATH_SELECTOR = "math,mjx-container,.katex,.MathJax,[data-math],[class*='math-render'],[class*='mathjax']";
  // Gemini's internal Thinking UI is not part of the user-facing answer. Omit
  // these exact UI containers at clone time so HTML and any downstream format
  // built from this transcript never contains Thinking text or empty shells.
  const THINKING_UI_SELECTOR = "thinking-overlay,.thought-step-container,.thought-steps";
  function isThinkingUiNode(node) {
    if (!(node instanceof Element)) return false;
    const tag = node.tagName.toLowerCase();
    return tag === "thinking-overlay" ||
      node.classList.contains("thought-step-container") ||
      node.classList.contains("thought-steps");
  }
  // Copy only typography/inline semantics. Never copy Gemini's computed geometry
  // (margins, widths, heights, padding, positions, backgrounds or colors) into the export.
  const STYLE_PROPS = [
    "font-family","font-size","font-weight","font-style","line-height",
    "text-align","white-space","overflow-wrap","word-break","vertical-align",
    "text-decoration","letter-spacing","list-style-type"
  ];
  // KaTeX/MathJax use positioned spans, table cells, exact dimensions and
  // offsets for fractions, radicals, limits and large operators. Preserve this
  // geometry only inside math subtrees; ordinary transcript layout stays clean.
  const MATH_LAYOUT_PROPS = [
    "display","box-sizing","position","top","right","bottom","left","z-index",
    "width","min-width","max-width","height","min-height","max-height",
    "margin","margin-top","margin-right","margin-bottom","margin-left",
    "padding","padding-top","padding-right","padding-bottom","padding-left",
    "border","border-top","border-right","border-bottom","border-left",
    "border-width","border-top-width","border-right-width","border-bottom-width","border-left-width",
    "border-style","border-top-style","border-right-style","border-bottom-style","border-left-style",
    "border-collapse","border-spacing","border-radius",
    "vertical-align","text-align","white-space","overflow","overflow-x","overflow-y",
    "transform","transform-origin","float","clear","table-layout",
    "flex","flex-basis","flex-grow","flex-shrink","align-items","align-self","justify-content",
    "grid-template-columns","grid-template-rows","grid-column","grid-row","gap","column-gap","row-gap",
    "clip","clip-path","visibility","opacity","direction","text-indent","word-spacing"
  ];
  const round = n => Number.isFinite(n) ? Math.round(n) : 0;
  const count = (node, selector) => { try { return node.querySelectorAll(selector).length; } catch (_) { return 0; } };
  const toDataUrl = async blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("image-read-failed"));
    reader.readAsDataURL(blob);
  });
  const copyComputedStyle = (source, target, preserveMathLayout = false) => {
    if (!(source instanceof Element) || !(target instanceof Element)) return;
    if (source.namespaceURI === "http://www.w3.org/2000/svg") { target.removeAttribute("style"); return; }
    try {
      // Drop source inline styles first: ordinary content must not inherit
      // Gemini's fixed widths, margins, dark-theme colors or page geometry.
      target.removeAttribute("style");
      const computed = getComputedStyle(source);
      const properties = preserveMathLayout ? [...new Set([...STYLE_PROPS, ...MATH_LAYOUT_PROPS])] : STYLE_PROPS;
      const bits = [];
      for (const prop of properties) {
        const value = computed.getPropertyValue(prop);
        if (!value || value === "normal" || value === "none") continue;
        // Keep computed `auto` for math geometry only where it is meaningful;
        // omitting it from regular text avoids unnecessary layout constraints.
        if (!preserveMathLayout && value === "auto") continue;
        bits.push(`${prop}:${value}`);
      }
      if (bits.length) target.setAttribute("style", bits.join(";"));
      if (preserveMathLayout) {
        // KaTeX fraction bars and radical rules inherit the page's text color.
        // The export is light-themed, so do not carry the source dark-theme color.
        target.style.setProperty("color", "inherit", "important");
        target.style.setProperty("background-color", "transparent", "important");
        target.style.setProperty("border-color", "currentColor", "important");
      }
    } catch (_) { target.removeAttribute("style"); }
  };

  // Record the actual, already-rendered KaTeX glyph positions while still in
  // Gemini's page. Some Gemini pages omit KaTeX's external CSS from the
  // exported file; in that case reconstructing fractions/limits later from
  // the cloned DOM loses the original vertical offsets. This compact sidecar
  // is geometry only (no conversation text outside formula glyphs and no URLs).
  function captureMathSnapshotGeometry(sourceRoot, pairs, stats) {
    const targetBySource = new Map(pairs);
    const roots = pairs
      .map(([source]) => source)
      .filter(source => source instanceof Element && source.matches('.katex,.MathJax,.MathJax_Display,mjx-container'))
      .filter(source => !source.parentElement?.closest('.katex,.MathJax,.MathJax_Display,mjx-container'));
    for (const source of roots) {
      const target = targetBySource.get(source);
      if (!target) continue;
      try {
        const rootRect = source.getBoundingClientRect();
        let minLeft = rootRect.left, minTop = rootRect.top;
        let maxRight = rootRect.right, maxBottom = rootRect.bottom;
        const includeRect = rect => {
          if (!rect || (!rect.width && !rect.height)) return;
          minLeft = Math.min(minLeft, rect.left);
          minTop = Math.min(minTop, rect.top);
          maxRight = Math.max(maxRight, rect.right);
          maxBottom = Math.max(maxBottom, rect.bottom);
        };
        const runs = [];
        const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
        let textNode;
        while ((textNode = walker.nextNode())) {
          const text = String(textNode.nodeValue || '').replace(/[\u200b\u2060\ufeff]/g, '');
          if (!text.trim() || !textNode.parentElement) continue;
          const range = document.createRange();
          range.selectNodeContents(textNode);
          const computed = getComputedStyle(textNode.parentElement);
          const fontSize = Number.parseFloat(computed.fontSize) || 16;
          for (const rect of Array.from(range.getClientRects())) {
            if (rect.width <= 0.1 || rect.height <= 0.1) continue;
            includeRect(rect);
            runs.push({
              text,
              rect,
              fontSize,
              fontFamily: computed.fontFamily || 'serif',
              fontWeight: computed.fontWeight || '400',
              fontStyle: computed.fontStyle || 'normal',
              letterSpacing: Number.parseFloat(computed.letterSpacing) || 0
            });
            if (runs.length > 1200) throw new Error('math-snapshot-run-limit');
          }
        }
        if (!runs.length) continue;

        const lines = [];
        const elements = [source, ...Array.from(source.querySelectorAll('*'))];
        for (const element of elements) {
          const rect = element.getBoundingClientRect();
          if (!rect.width && !rect.height) continue;
          const computed = getComputedStyle(element);
          for (const side of ['top','bottom','left','right']) {
            const width = Number.parseFloat(computed.getPropertyValue(`border-${side}-width`)) || 0;
            const style = computed.getPropertyValue(`border-${side}-style`);
            if (width <= 0 || style === 'none' || style === 'hidden') continue;
            const line = side === 'top' ? [rect.left,rect.top,rect.right,rect.top]
              : side === 'bottom' ? [rect.left,rect.bottom,rect.right,rect.bottom]
              : side === 'left' ? [rect.left,rect.top,rect.left,rect.bottom]
              : [rect.right,rect.top,rect.right,rect.bottom];
            includeRect({left:Math.min(line[0],line[2])-width/2,top:Math.min(line[1],line[3])-width/2,right:Math.max(line[0],line[2])+width/2,bottom:Math.max(line[1],line[3])+width/2,width:Math.abs(line[2]-line[0])+width,height:Math.abs(line[3]-line[1])+width});
            lines.push({x1:line[0],y1:line[1],x2:line[2],y2:line[3],width});
            if (lines.length > 400) throw new Error('math-snapshot-line-limit');
          }
        }
        const padding = 4;
        const originX = minLeft - padding;
        const originY = minTop - padding;
        const width = Math.max(24, Math.min(2400, Math.ceil(maxRight-minLeft+padding*2)));
        const height = Math.max(20, Math.min(1800, Math.ceil(maxBottom-minTop+padding*2)));
        const payload = {
          version: 1,
          width,
          height,
          runs: runs.map(run => ({
            text: run.text,
            x: Number((run.rect.left-originX).toFixed(3)),
            y: Number((run.rect.bottom-originY-Math.max(1,(run.rect.height-run.fontSize)*0.24)).toFixed(3)),
            fontSize: Number(run.fontSize.toFixed(3)),
            fontFamily: run.fontFamily,
            fontWeight: run.fontWeight,
            fontStyle: run.fontStyle,
            letterSpacing: Number(run.letterSpacing.toFixed(3))
          })),
          lines: lines.map(line => ({
            x1: Number((line.x1-originX).toFixed(3)), y1: Number((line.y1-originY).toFixed(3)),
            x2: Number((line.x2-originX).toFixed(3)), y2: Number((line.y2-originY).toFixed(3)),
            width: Number(line.width.toFixed(3))
          }))
        };
        const serialized = JSON.stringify(payload);
        if (serialized.length > 180000) throw new Error('math-snapshot-payload-limit');
        target.setAttribute('data-gai-math-snapshot', serialized);
        stats.mathSnapshotsCaptured = (stats.mathSnapshotsCaptured || 0) + 1;
        stats.mathSnapshotTextRuns = (stats.mathSnapshotTextRuns || 0) + runs.length;
      } catch (_) {
        stats.mathSnapshotCaptureFailed = (stats.mathSnapshotCaptureFailed || 0) + 1;
      }
    }
  }

  function normalizeCapturedImage(source, target) {
    if (!(target instanceof HTMLImageElement)) return;
    const naturalWidth = source instanceof HTMLImageElement ? source.naturalWidth : 0;
    const naturalHeight = source instanceof HTMLImageElement ? source.naturalHeight : 0;
    if (naturalWidth > 0 && naturalHeight > 0) {
      target.setAttribute("width", String(naturalWidth));
      target.setAttribute("height", String(naturalHeight));
    }
    target.style.setProperty("display", "block", "important");
    target.style.setProperty("width", "auto", "important");
    target.style.setProperty("height", "auto", "important");
    target.style.setProperty("max-width", "100%", "important");
    target.style.setProperty("max-height", "none", "important");
    target.style.setProperty("object-fit", "contain", "important");
    target.style.setProperty("visibility", "visible", "important");
    target.style.setProperty("opacity", "1", "important");
    target.removeAttribute("loading");
    target.removeAttribute("decoding");
  }

  function isTopLevelGeneratedImageHost(host, root) {
    let current = host?.parentElement || getRootHost(host);
    const seen = new Set();
    while (current && current !== root && !seen.has(current)) {
      seen.add(current);
      if (current.tagName?.toLowerCase() === "generated-image") return false;
      current = current.parentElement || getRootHost(current);
    }
    return true;
  }

  async function getDataImageDimensions(dataUrl, fallbackWidth = 0, fallbackHeight = 0) {
    if (fallbackWidth > 0 && fallbackHeight > 0) return {width:fallbackWidth,height:fallbackHeight};
    const probe = new Image();
    probe.src = dataUrl;
    try { await probe.decode(); } catch (_) {}
    return {width:probe.naturalWidth || fallbackWidth || 0,height:probe.naturalHeight || fallbackHeight || 0};
  }

  async function buildStandaloneGeneratedFigure(sourceHost, targetHost, pairs, stats) {
    const figure = document.createElement("figure");
    figure.className = "export-generated-figure";
    figure.setAttribute("data-export-generated-figure", "true");
    figure.style.setProperty("display", "block", "important");
    figure.style.setProperty("width", "100%", "important");
    figure.style.setProperty("max-width", "100%", "important");
    figure.style.setProperty("margin", "16px 0", "important");
    figure.style.setProperty("padding", "0", "important");
    figure.style.setProperty("break-inside", "avoid", "important");

    const candidates = [];
    const seenPayloads = new Set();
    const sourceForTarget = new Map(pairs.map(([source,target]) => [target,source]));
    for (const image of targetHost.querySelectorAll?.("img") || []) {
      const dataUrl = image.getAttribute("src") || "";
      if (!/^data:image\//i.test(dataUrl) || seenPayloads.has(dataUrl)) continue;
      seenPayloads.add(dataUrl);
      const sourceImage = sourceForTarget.get(image);
      const width = sourceImage instanceof HTMLImageElement ? sourceImage.naturalWidth : 0;
      const height = sourceImage instanceof HTMLImageElement ? sourceImage.naturalHeight : 0;
      const dimensions = await getDataImageDimensions(
        dataUrl,
        width || image.naturalWidth || Number(image.getAttribute("width")) || 0,
        height || image.naturalHeight || Number(image.getAttribute("height")) || 0
      );
      const mime = (dataUrl.match(/^data:(image\/[a-z0-9.+-]+)[;,]/i) || [])[1]?.toLowerCase() || "image/unknown";
      candidates.push({dataUrl,width:dimensions.width,height:dimensions.height,mime,area:dimensions.width*dimensions.height});
    }

    // One generated-image host represents one figure in the transcript. If Gemini
    // exposes duplicate light/shadow previews, choose the largest real image payload.
    candidates.sort((a,b) => b.area-a.area);
    const selected = candidates[0];
    if (selected) {
      const image = document.createElement("img");
      image.className = "export-generated-figure-image";
      image.alt = t("imageAltGeneratedFigure");
      image.src = selected.dataUrl;
      if (selected.width > 0) image.setAttribute("width", String(selected.width));
      if (selected.height > 0) image.setAttribute("height", String(selected.height));
      image.style.setProperty("display", "block", "important");
      image.style.setProperty("width", "auto", "important");
      image.style.setProperty("height", "auto", "important");
      image.style.setProperty("max-width", "100%", "important");
      image.style.setProperty("max-height", "none", "important");
      image.style.setProperty("object-fit", "contain", "important");
      image.style.setProperty("margin", "0 auto", "important");
      image.style.setProperty("visibility", "visible", "important");
      image.style.setProperty("opacity", "1", "important");
      figure.appendChild(image);
      figure.setAttribute("data-export-image-mime", selected.mime);
      if (selected.width > 0 && selected.height > 0) {
        stats.generatedFigurePayloadsRenderedCandidates++;
        stats.generatedFigureDimensionsKnown++;
      }
      if (selected.mime === "image/png") stats.generatedFigureMimePng++;
      else if (selected.mime === "image/jpeg" || selected.mime === "image/jpg") stats.generatedFigureMimeJpeg++;
      else if (selected.mime === "image/webp") stats.generatedFigureMimeWebp++;
      else if (selected.mime === "image/gif") stats.generatedFigureMimeGif++;
      else if (selected.mime === "image/svg+xml") stats.generatedFigureMimeSvg++;
      else stats.generatedFigureMimeOther++;
      stats.generatedFigurePayloadsCaptured++;
      stats.generatedFigurePayloadsInserted++;
    } else {
      const placeholder = document.createElement("div");
      placeholder.className = "export-image-unavailable";
      placeholder.textContent = t("generatedImageUnavailable");
      figure.appendChild(placeholder);
      stats.generatedFigurePlaceholders++;
      stats.generatedImageHostsWithoutPayload++;
    }

    // Replace the Gemini custom element completely. The export no longer depends
    // on Gemini's custom-element registry, shadow rendering, or page CSS.
    targetHost.replaceWith(figure);
    stats.generatedImageHostsWithImage += selected ? 1 : 0;
  }

  // cloneNode() does not include shadow trees. Copy open roots into inert light-DOM
  // wrappers so their already-rendered content can be exported without app scripts.
  function cloneWithOpenShadow(source, pairs, stats) {
    if (source.nodeType === Node.ELEMENT_NODE && isThinkingUiNode(source)) {
      stats.thinkingUiNodesRemoved++;
      return null;
    }
    if (source.nodeType !== Node.ELEMENT_NODE) return source.cloneNode(true);
    const clone = source.cloneNode(false);
    pairs.push([source, clone]);
    for (const child of [...source.childNodes]) {
      const childClone = cloneWithOpenShadow(child, pairs, stats);
      if (childClone) clone.appendChild(childClone);
    }
    if (source.shadowRoot) {
      stats.openShadowRootsCopied++;
      const wrapper = document.createElement("div");
      wrapper.className = "export-shadow-content";
      wrapper.setAttribute("aria-hidden", "true");
      for (const child of [...source.shadowRoot.childNodes]) {
        if (child.nodeType === Node.ELEMENT_NODE && child.tagName === "SLOT") {
          const assigned = child.assignedNodes?.({flatten:true}) || [];
          if (assigned.length) {
            for (const assignedNode of assigned) {
              const assignedClone = cloneWithOpenShadow(assignedNode, pairs, stats);
              if (assignedClone) wrapper.appendChild(assignedClone);
            }
          }
          continue;
        }
        const childClone = cloneWithOpenShadow(child, pairs, stats);
        if (childClone) wrapper.appendChild(childClone);
      }
      if (wrapper.childNodes.length) clone.appendChild(wrapper);
    }
    return clone;
  }

  function getRootHost(node) {
    try {
      const root = node.getRootNode();
      return root && root !== document && root.host instanceof Element ? root.host : null;
    } catch (_) { return null; }
  }
  function findGeneratedImageHost(node, root) {
    let current = node, single = null;
    const seen = new Set();
    while (current && current !== root && !seen.has(current)) {
      seen.add(current);
      const tag = current.tagName?.toLowerCase() || "";
      if (tag === "generated-image") return current;
      if (tag === "single-image" && !single) single = current;
      current = current.parentElement || getRootHost(current);
    }
    return single;
  }
  function parseCssUrls(value) {
    const out = [];
    if (!value || value === "none") return out;
    const re = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi;
    let match;
    while ((match = re.exec(value))) {
      const raw = (match[1] ?? match[2] ?? match[3] ?? "").trim();
      if (raw) out.push(raw);
    }
    return out;
  }
  async function imageUrlToDataUrl(src) {
    if (/^data:image\//i.test(src)) return src;
    if (!/^blob:/i.test(src)) return null;
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error("background-image-fetch-failed");
      const blob = await response.blob();
      if (!/^image\//i.test(blob.type || "")) throw new Error("background-image-not-image");
      return await toDataUrl(blob);
    } catch (fetchError) {
      const image = new Image();
      image.src = src;
      try { await image.decode(); return await decodedImageToDataUrl(image); }
      catch (_) { throw fetchError; }
    }
  }

  async function decodedImageToDataUrl(image) {
    if (!(image instanceof HTMLImageElement)) throw new Error("image-not-image-element");
    if (!image.complete || !image.naturalWidth || !image.naturalHeight) {
      try { await image.decode(); } catch (_) {}
    }
    if (!image.complete || !image.naturalWidth || !image.naturalHeight) throw new Error("image-not-decoded");
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d", {willReadFrequently:false});
    if (!context) throw new Error("canvas-context-unavailable");
    context.drawImage(image, 0, 0);
    return canvas.toDataURL("image/png");
  }

  async function imageElementToDataUrl(image, src) {
    try {
      const response = await fetch(src);
      if (!response.ok) throw new Error("image-fetch-failed");
      const blob = await response.blob();
      if (!/^image\//i.test(blob.type || "")) throw new Error("image-payload-not-image");
      return await toDataUrl(blob);
    } catch (fetchError) {
      // The already-rendered same-page blob may still be serializable through canvas.
      try { return await decodedImageToDataUrl(image); }
      catch (_) { throw fetchError; }
    }
  }

  async function sanitizeClone(sourceRoot, cloneRoot, pairs, stats) {
    // Preserve detailed computed geometry only for formula trees (e.g. KaTeX).
    const mathRoots = pairs
      .filter(([source]) => source instanceof Element && source.matches(MATH_SELECTOR))
      .map(([source]) => source);
    stats.mathRootsSeen += mathRoots.length;
    const isMathNode = source => mathRoots.some(root => root === source || root.contains(source));

    // Copy typography for ordinary nodes; copy full math layout only inside formula trees.
    for (const [source, target] of pairs) {
      if (!(target instanceof Element)) continue;
      const inMath = isMathNode(source);
      copyComputedStyle(source, target, inMath);
      if (inMath) {
        target.classList.add("export-math-preserved");
        stats.mathLayoutElementsPreserved++;
        if (mathRoots.includes(source)) target.classList.add("export-math-root");
      }
      for (const attr of [...target.attributes]) {
        const name = attr.name.toLowerCase();
        if (name.startsWith("on") || name === "srcset" || name === "sizes" || name === "nonce" || name === "integrity") target.removeAttribute(attr.name);
        if (name === "id") target.removeAttribute(attr.name);
        if ((name === "width" || name === "height") && !["IMG","VIDEO","CANVAS"].includes(target.tagName)) target.removeAttribute(attr.name);
      }
      if (target instanceof HTMLAnchorElement) {
        const href = target.getAttribute("href") || "";
        try {
          const parsed = new URL(href, location.href);
          if (!["http:","https:","mailto:","tel:"].includes(parsed.protocol) && !href.startsWith("#")) target.removeAttribute("href");
        } catch (_) { target.removeAttribute("href"); }
        target.removeAttribute("target");
      }
    }

    // Capture exact on-page glyph/rule geometry before the clone leaves the
    // Gemini document. DOCX can then rasterize formulas without depending on
    // Gemini's non-exported KaTeX stylesheet.
    captureMathSnapshotGeometry(sourceRoot, pairs, stats);

    // Existing <img> nodes, including those in accessible open shadow roots.
    const generatedHostsWithPayload = new Set();
    for (const [source, target] of pairs) {
      if (!(source instanceof HTMLImageElement) || !(target instanceof HTMLImageElement)) continue;
      stats.imageElementsSeen++;
      const host = findGeneratedImageHost(source, sourceRoot);
      const src = source.currentSrc || source.getAttribute("src") || "";
      if (!src) { stats.imageElementsMissing++; continue; }
      if (/^data:image\//i.test(src)) {
        target.setAttribute("src", src);
        target.classList.add("export-captured-image");
        normalizeCapturedImage(source, target);
        stats.imageElementsEmbedded++;
        if (host) { stats.generatedImageAssetsEmbedded++; generatedHostsWithPayload.add(host); }
      } else if (/^blob:/i.test(src)) {
        try {
          const dataUrl = await imageElementToDataUrl(source, src);
          if (!dataUrl.startsWith("data:image/")) throw new Error("blob-image-not-image");
          target.setAttribute("src", dataUrl);
          target.classList.add("export-captured-image");
          normalizeCapturedImage(source, target);
          stats.imageElementsEmbedded++;
          if (host) { stats.generatedImageAssetsEmbedded++; generatedHostsWithPayload.add(host); }
        } catch (_) {
          target.removeAttribute("src");
          target.setAttribute("data-export-image-status", "not-embedded");
          stats.imageElementsNotEmbedded++;
          if (host) stats.generatedImageAssetsFailed++;
        }
      } else if (/^https?:/i.test(src)) {
        target.setAttribute("src", src);
        target.classList.add("export-captured-image");
        normalizeCapturedImage(source, target);
        stats.imageElementsExternal++;
        if (host) { stats.generatedImageAssetsExternal++; generatedHostsWithPayload.add(host); }
      } else {
        target.removeAttribute("src");
        stats.imageElementsNotEmbedded++;
        if (host) stats.generatedImageAssetsFailed++;
      }
    }

    // Generated images may be painted through CSS backgrounds rather than <img>.
    // Only data: and blob: image URLs are embedded; remote URLs are never copied into CSS.
    const cssImageAssets = new Map();
    for (const [source] of pairs) {
      if (!(source instanceof Element)) continue;
      const host = findGeneratedImageHost(source, sourceRoot);
      if (!host || generatedHostsWithPayload.has(host)) continue;
      const cssValues = [];
      try {
        const normal = getComputedStyle(source);
        const before = getComputedStyle(source, "::before");
        const after = getComputedStyle(source, "::after");
        cssValues.push(normal.backgroundImage, normal.maskImage, normal.webkitMaskImage);
        cssValues.push(before.backgroundImage, before.content, before.maskImage, before.webkitMaskImage);
        cssValues.push(after.backgroundImage, after.content, after.maskImage, after.webkitMaskImage);
      } catch (_) {}
      for (const value of cssValues) {
        for (const src of parseCssUrls(value)) {
          stats.cssImageUrlsSeen++;
          if (!/^data:image\//i.test(src) && !/^blob:/i.test(src)) continue;
          if (!cssImageAssets.has(host)) cssImageAssets.set(host, new Map());
          const hostMap = cssImageAssets.get(host);
          if (!hostMap.has(src)) hostMap.set(src, null);
        }
      }
    }
    for (const [sourceHost, assets] of cssImageAssets) {
      const targetHost = pairs.find(pair => pair[0] === sourceHost)?.[1];
      if (!(targetHost instanceof Element)) continue;
      const targetContainer = targetHost.querySelector?.(".image-container") || targetHost;
      for (const src of assets.keys()) {
        try {
          const dataUrl = await imageUrlToDataUrl(src);
          if (!dataUrl) continue;
          const image = document.createElement("img");
          image.className = "export-generated-image-payload";
          image.alt = t("imageAltGeminiGenerated");
          image.src = dataUrl;
          image.setAttribute("data-export-captured", "css-background");
          normalizeCapturedImage(null, image);
          targetContainer.appendChild(image);
          stats.cssImageUrlsEmbedded++;
          stats.generatedImageAssetsEmbedded++;
          generatedHostsWithPayload.add(sourceHost);
        } catch (_) {
          stats.cssImageUrlsFailed++;
          stats.generatedImageAssetsFailed++;
        }
      }
    }

    const sourceHosts = pairs.map(pair=>pair[0]).filter(el =>
      el instanceof Element && el.tagName.toLowerCase()==="generated-image" && isTopLevelGeneratedImageHost(el, sourceRoot)
    );
    stats.generatedImageHostsSeen += sourceHosts.length;
    stats.generatedFigureHosts += sourceHosts.length;
    for (const sourceHost of sourceHosts) {
      const targetHost = pairs.find(pair=>pair[0]===sourceHost)?.[1];
      if (!(targetHost instanceof Element)) continue;
      await buildStandaloneGeneratedFigure(sourceHost, targetHost, pairs, stats);
    }

    // Keep canvases only when the browser allows safe serialization.
    for (const [source, target] of pairs) {
      if (!(source instanceof HTMLCanvasElement) || !(target instanceof HTMLCanvasElement)) continue;
      stats.canvasesSeen++;
      try {
        const image = document.createElement("img");
        image.src = source.toDataURL("image/png");
        image.alt = t("imageAltCanvas");
        target.replaceWith(image);
        stats.canvasesConverted++;
      } catch (_) { stats.canvasesNotConverted++; }
    }

    // Normalize wide tables for the standalone document.
    for (const table of [...cloneRoot.querySelectorAll("table")]) {
      table.removeAttribute("width");
      table.removeAttribute("height");
      const parent = table.parentElement;
      if (parent?.classList.contains("export-table-scroll")) continue;
      const wrapper = document.createElement("div");
      wrapper.className = "export-table-scroll";
      table.parentNode?.insertBefore(wrapper, table);
      wrapper.appendChild(table);
    }

    // Remove interface-only controls and active content after assets have been collected.
    cloneRoot.querySelectorAll("script,style,link,base,meta,button,[role='button'],[role='menu'],[role='menuitem'],mat-menu,gem-menu,gem-button,gem-icon-button,download-generated-image-button,edit-button,share-button,copy-button,message-actions,model-response-disclaimers,sources-list,iframe,object,embed,form,input,textarea,select").forEach(n => n.remove());
    cloneRoot.querySelectorAll("inline-preview,web-preview").forEach(n => n.remove());
    // Defensive second pass: no Thinking UI node may survive into the transcript.
    for (const node of [...cloneRoot.querySelectorAll(THINKING_UI_SELECTOR)]) {
      node.remove();
      stats.thinkingUiNodesRemoved++;
    }
    return cloneRoot.outerHTML;
  }

  async function captureConversation() {
    const main = document.querySelector("main") || document.body || document.documentElement;
    const nodes = [...new Set(main.querySelectorAll("user-query,model-response"))].sort((a,b) => {
      const p = a.compareDocumentPosition(b);
      return p & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : p & Node.DOCUMENT_POSITION_PRECEDING ? 1 : 0;
    });
    if (!nodes.length) throw new Error("no-rendered-messages-found");
    const result = [];
    const totals = {
      tables:0,mathElements:0,mathRootsSeen:0,mathLayoutElementsPreserved:0,mathSnapshotsCaptured:0,mathSnapshotTextRuns:0,mathSnapshotCaptureFailed:0,codeElements:0,svgElements:0,imgElements:0,
      imageElementsSeen:0,imageElementsEmbedded:0,imageElementsNotEmbedded:0,imageElementsExternal:0,imageElementsMissing:0,
      generatedImageHostsSeen:0,generatedImageHostsWithImage:0,generatedImageAssetsEmbedded:0,generatedImageAssetsExternal:0,generatedImageAssetsFailed:0,generatedImageHostsWithoutPayload:0,
      generatedFigureHosts:0,generatedFigurePayloadsCaptured:0,generatedFigurePayloadsInserted:0,generatedFigurePayloadsRenderedCandidates:0,generatedFigurePlaceholders:0,generatedFigureDimensionsKnown:0,
      generatedFigureMimePng:0,generatedFigureMimeJpeg:0,generatedFigureMimeWebp:0,generatedFigureMimeGif:0,generatedFigureMimeSvg:0,generatedFigureMimeOther:0,
      cssImageUrlsSeen:0,cssImageUrlsEmbedded:0,cssImageUrlsFailed:0,openShadowRootsCopied:0,
      canvasesSeen:0,canvasesConverted:0,canvasesNotConverted:0,thinkingUiNodesRemoved:0
    };
    let previewMessageIndex = null;
    const previewDetection = { messagesScanned: nodes.length, messagesWithPreview: 0, candidateElements: 0, shadowRootsScanned: 0, selectedKind: "none" };
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const role = node.tagName.toLowerCase() === "user-query" ? "user" : "assistant";
      const previewHit = findHtmlPreview(node);
      const preview = Boolean(previewHit.element);
      previewDetection.candidateElements += previewHit.candidateCount;
      previewDetection.shadowRootsScanned += previewHit.shadowRootsScanned;
      if (preview && previewMessageIndex === null) {
        previewMessageIndex = i + 1;
        previewDetection.messagesWithPreview++;
        previewDetection.selectedKind = previewHit.matchKind;
      } else if (preview) {
        previewDetection.messagesWithPreview++;
      }
      // Clone the whole top-level message: Gemini may place generated-image hosts
      // beside message-content, not inside it. Restricting capture to message-content
      // silently omitted the five rendered blob images in the benchmark conversation.
      const sourceRoot = node;
      const pairs = [];
      const cloneStats = {openShadowRootsCopied:0,thinkingUiNodesRemoved:0};
      const clone = cloneWithOpenShadow(sourceRoot, pairs, cloneStats);
      const imageStats = {
        imageElementsSeen:0,imageElementsEmbedded:0,imageElementsNotEmbedded:0,imageElementsExternal:0,imageElementsMissing:0,
        mathRootsSeen:0,mathLayoutElementsPreserved:0,mathSnapshotsCaptured:0,mathSnapshotTextRuns:0,mathSnapshotCaptureFailed:0,
        generatedImageHostsSeen:0,generatedImageHostsWithImage:0,generatedImageAssetsEmbedded:0,generatedImageAssetsExternal:0,generatedImageAssetsFailed:0,generatedImageHostsWithoutPayload:0,
        generatedFigureHosts:0,generatedFigurePayloadsCaptured:0,generatedFigurePayloadsInserted:0,generatedFigurePayloadsRenderedCandidates:0,generatedFigurePlaceholders:0,generatedFigureDimensionsKnown:0,
        generatedFigureMimePng:0,generatedFigureMimeJpeg:0,generatedFigureMimeWebp:0,generatedFigureMimeGif:0,generatedFigureMimeSvg:0,generatedFigureMimeOther:0,
        cssImageUrlsSeen:0,cssImageUrlsEmbedded:0,cssImageUrlsFailed:0,openShadowRootsCopied:cloneStats.openShadowRootsCopied,
        canvasesSeen:0,canvasesConverted:0,canvasesNotConverted:0,
        thinkingUiNodesRemoved:cloneStats.thinkingUiNodesRemoved
      };
      const messageHtml = await sanitizeClone(sourceRoot, clone, pairs, imageStats);
      const messageCounts = {
        tables:count(sourceRoot,"table"),mathElements:count(sourceRoot,MATH_SELECTOR),
        codeElements:count(sourceRoot,"pre,code"),svgElements:count(sourceRoot,"svg"),
        imgElements:count(sourceRoot,"img"),generatedImageHosts:pairs.filter(pair=>pair[0] instanceof Element && pair[0].tagName.toLowerCase()==="generated-image").length
      };
      for (const key of Object.keys(imageStats)) totals[key] += imageStats[key] || 0;
      totals.tables += messageCounts.tables;
      totals.mathElements += messageCounts.mathElements;
      totals.codeElements += messageCounts.codeElements;
      totals.svgElements += messageCounts.svgElements;
      totals.imgElements += messageCounts.imgElements;
      result.push({role,index:i+1,preview,html:messageHtml,counts:messageCounts});
    }
    return {
      schema:"gemini-transcript-capture@2",pageReadyState:document.readyState,
      messageCount:result.length,userMessages:result.filter(x=>x.role==="user").length,
      assistantMessages:result.filter(x=>x.role==="assistant").length,previewMessageIndex,
      counts:totals,previewDetection,messages:result
    };
  }

  // An exported attachment card can open the original Gemini conversation and
  // ask this content script to jump to the message that contained the HTML
  // preview. These query parameters are private extension instructions, not
  // Gemini deep-link syntax; remove them from the address bar immediately.
  const HTML_JUMP_FLAG = "__gce_open_html_preview";
  const HTML_JUMP_INDEX = "__gce_html_message";

  // Query through accessible open shadow roots as well as light DOM. Gemini's
  // preview surface is composed differently across Firefox and Chromium builds;
  // a light-DOM-only query can silently miss the HTML artifact in Chromium.
  function querySelectorAllDeep(root, selector) {
    const matches = [];
    const visitedRoots = new Set();
    const visit = currentRoot => {
      if (!currentRoot || visitedRoots.has(currentRoot)) return;
      visitedRoots.add(currentRoot);
      let descendants = [];
      try { descendants = [...currentRoot.querySelectorAll("*")]; } catch (_) {}
      try { matches.push(...currentRoot.querySelectorAll(selector)); } catch (_) {}
      for (const element of descendants) {
        try { if (element.shadowRoot) visit(element.shadowRoot); } catch (_) {}
      }
    };
    visit(root);
    return { elements: [...new Set(matches)], shadowRootsScanned: Math.max(0, visitedRoots.size - 1) };
  }

  function findHtmlPreview(messageNode) {
    const selectors = [
      "inline-preview", "web-preview", "artifact-preview", "code-preview",
      "[data-testid*='html-preview' i]", "[data-testid*='artifact-preview' i]",
      "[data-test-id*='html-preview' i]", "[data-test-id*='artifact-preview' i]",
      "[aria-label*='html preview' i]", "[aria-label*='artifact preview' i]",
      "iframe[src*='preview' i]", "iframe[src*='artifact' i]", "iframe[src*='html' i]",
      "a[href*='preview' i]", "a[href*='artifact' i]", "a[href*='.html' i]",
      "[class*='html-preview' i]", "[class*='artifact-preview' i]"
    ].join(",");
    const scan = querySelectorAllDeep(messageNode, selectors);
    const scored = scan.elements.map(element => {
      const tag = String(element.tagName || "").toLowerCase();
      const attrs = [
        element.id,
        typeof element.className === "string" ? element.className : "",
        element.getAttribute?.("data-testid") || "",
        element.getAttribute?.("data-test-id") || "",
        element.getAttribute?.("aria-label") || "",
        element.getAttribute?.("title") || "",
        element.getAttribute?.("src") || "",
        element.getAttribute?.("href") || ""
      ].join(" ").toLowerCase();
      let score = 0;
      if (["inline-preview", "web-preview", "artifact-preview", "code-preview"].includes(tag)) score = 100;
      else if (/html[-_ ]?preview|artifact[-_ ]?preview|inline[-_ ]?preview|web[-_ ]?preview/.test(attrs)) score = 90;
      else if (tag === "iframe" && /preview|artifact|html/.test(attrs)) score = 75;
      else if (tag === "a" && /preview|artifact|\.html(?:\b|$)/.test(attrs)) score = 65;
      if (element.getAttribute?.("aria-label") && /html|artifact|preview/i.test(element.getAttribute("aria-label"))) score += 5;
      return { element, score, tag };
    }).filter(item => item.score >= 65).sort((a,b) => b.score - a.score);
    return {
      element: scored[0]?.element || null,
      candidateCount: scored.length,
      shadowRootsScanned: scan.shadowRootsScanned,
      matchKind: scored[0] ? (scored[0].tag || "element") : "none"
    };
  }

  function orderedRenderedMessages() {
    const main = document.querySelector("main") || document.body || document.documentElement;
    return [...new Set(main.querySelectorAll("user-query,model-response"))].sort((a,b) => {
      const p = a.compareDocumentPosition(b);
      return p & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : p & Node.DOCUMENT_POSITION_PRECEDING ? 1 : 0;
    });
  }

  function showHtmlJumpNotice(message) {
    const old = document.getElementById("gce-html-jump-notice");
    old?.remove();
    const notice = document.createElement("div");
    notice.id = "gce-html-jump-notice";
    notice.setAttribute("role", "status");
    notice.textContent = message;
    notice.style.cssText = "position:fixed;z-index:2147483647;right:20px;bottom:20px;max-width:min(420px,calc(100vw - 40px));padding:12px 16px;border-radius:10px;background:#172b45;color:#fff;font:600 14px/1.45 system-ui,sans-serif;box-shadow:0 6px 28px #0005";
    (document.body || document.documentElement).appendChild(notice);
    setTimeout(() => notice.remove(), 6500);
  }

  function highlightHtmlPreview(target) {
    if (!(target instanceof Element)) return;
    const oldOutline = target.style.getPropertyValue("outline");
    const oldOutlinePriority = target.style.getPropertyPriority("outline");
    const oldShadow = target.style.getPropertyValue("box-shadow");
    const oldShadowPriority = target.style.getPropertyPriority("box-shadow");
    target.style.setProperty("outline", "3px solid #2684d9", "important");
    target.style.setProperty("outline-offset", "4px", "important");
    target.style.setProperty("box-shadow", "0 0 0 8px rgb(38 132 217 / 14%)", "important");
    setTimeout(() => {
      if (!target.isConnected) return;
      if (oldOutline) target.style.setProperty("outline", oldOutline, oldOutlinePriority);
      else target.style.removeProperty("outline");
      target.style.removeProperty("outline-offset");
      if (oldShadow) target.style.setProperty("box-shadow", oldShadow, oldShadowPriority);
      else target.style.removeProperty("box-shadow");
    }, 6500);
  }

  const HTML_JUMP_DIAGNOSTIC_KEY = "geminiExporterLastPreviewJump";

  async function storeHtmlJumpDiagnostic(details) {
    try {
      const api = globalThis.browser || globalThis.chrome;
      if (!api?.storage?.local) return;
      // This navigation audit is intentionally structural only: no URL, text,
      // account identifier, filename, token, cookie or asset payload is stored.
      await api.storage.local.set({ [HTML_JUMP_DIAGNOSTIC_KEY]: {
        recordedAt: new Date().toISOString(),
        extensionVersion,
        ...details
      }});
    } catch (_) {}
  }

  function jumpToHtmlPreview(messageIndex) {
    const startedAt = Date.now();
    const deadline = startedAt + 30000;
    let lastMessageNode = null;
    let scrolledToTargetMessage = false;
    let attempts = 0;
    let lastCandidateCount = 0;
    let lastRenderedMessageCount = 0;
    let lastMatchKind = "none";
    let finished = false;
    const finish = (result, candidate = null) => {
      if (finished) return;
      finished = true;
      void storeHtmlJumpDiagnostic({
        result,
        requestedMessageIndex: messageIndex,
        renderedMessageCount: lastRenderedMessageCount,
        previewCandidateCount: lastCandidateCount,
        selectedKind: candidate?.matchKind || lastMatchKind,
        scrolledToTargetMessage,
        attempts,
        durationMs: Date.now() - startedAt
      });
    };
    const tryFind = () => {
      attempts++;
      const nodes = orderedRenderedMessages();
      lastRenderedMessageCount = nodes.length;
      const message = nodes[messageIndex - 1] || null;
      if (message) {
        lastMessageNode = message;
        // Gemini may lazy-mount the inline-preview component only after its
        // owning message enters the viewport. Bring that message into view
        // before polling for the preview element; the previous code waited
        // without scrolling and therefore never triggered the lazy mount.
        if (!scrolledToTargetMessage) {
          try {
            message.scrollIntoView({ behavior: "auto", block: "center", inline: "nearest" });
            scrolledToTargetMessage = true;
          } catch (_) {}
        }
      }
      const previews = nodes.map((node, index) => {
        const hit = findHtmlPreview(node);
        return { message: node, preview: hit.element, index: index + 1, matchKind: hit.matchKind };
      }).filter(item => item.preview);
      lastCandidateCount = previews.length;
      lastMatchKind = previews[0]?.matchKind || "none";
      // Exact ordinal is the primary locator. When the conversation is only
      // partially mounted and there is exactly one preview candidate, use that
      // unique candidate rather than assuming earlier messages are in the DOM.
      const exact = previews.find(item => item.index === messageIndex);
      const candidate = exact || (previews.length === 1 ? previews[0] : null);
      if (candidate?.preview) {
        candidate.preview.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        highlightHtmlPreview(candidate.preview);
        showHtmlJumpNotice(t("noticePreviewFound"));
        finish("preview-found", candidate);
        return true;
      }
      if (Date.now() >= deadline) {
        if (lastMessageNode) {
          lastMessageNode.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
          highlightHtmlPreview(lastMessageNode);
          showHtmlJumpNotice(t("noticePreviewMessageFallback"));
          finish("message-only-fallback");
        } else {
          showHtmlJumpNotice(t("noticePreviewNotRendered"));
          finish("target-message-not-rendered");
        }
        return true;
      }
      return false;
    };
    if (tryFind()) return;
    const timer = setInterval(() => {
      if (tryFind()) clearInterval(timer);
    }, 300);
  }

  function consumeHtmlJumpRequest() {
    try {
      // Capture the one-shot marker at document_start. Gemini's SPA may
      // normalize its URL during boot, so reading it only at document_idle
      // can lose the requested Preview jump before the content script sees it.
      const initialUrl = new URL(location.href);
      if (initialUrl.searchParams.get(HTML_JUMP_FLAG) !== "1") return;
      const index = Number.parseInt(initialUrl.searchParams.get(HTML_JUMP_INDEX) || "", 10);
      if (!Number.isInteger(index) || index <= 0) return;
      const startJump = () => {
        try {
          // Remove only our marker after Gemini has initialized, preserving
          // the current route, all Google-owned query parameters and the hash.
          const currentUrl = new URL(location.href);
          currentUrl.searchParams.delete(HTML_JUMP_FLAG);
          currentUrl.searchParams.delete(HTML_JUMP_INDEX);
          history.replaceState(history.state, "", `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`);
        } catch (_) {}
        setTimeout(() => jumpToHtmlPreview(index), 100);
      };
      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", startJump, { once: true });
        // Fallback in case the host app's startup ordering changes.
        setTimeout(startJump, 1200);
      } else {
        setTimeout(startJump, 0);
      }
    } catch (_) { /* A failed jump must never interfere with normal capture. */ }
  }

  consumeHtmlJumpRequest();

  const api = globalThis.browser || globalThis.chrome;
  api.runtime.onMessage.addListener(message => {
    if (!message || message.type !== "GEMINI_CAPTURE_RENDERED_TRANSCRIPT") return undefined;
    return captureConversation().then(data => ({ok:true,data})).catch(error => ({ok:false,errorCode:String(error?.message || "capture-failed").slice(0,100)}));
  });
})();
