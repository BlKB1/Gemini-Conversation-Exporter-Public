/* Dependency-free HTML -> DOCX writer.
 * Supports embedded raster images/SVG charts, rich tables (row/column spans),
 * headings, inline formatting, lists, links, blockquotes and code blocks.
 */
(() => {
  const tr = (key, values) => globalThis.GeminiExporterI18n?.t(key, values) ?? key;
  const getUiLocale = () => globalThis.GeminiExporterI18n?.locale || "en";
  const enc = new TextEncoder();
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
  const MAX_TOTAL_MEDIA_BYTES = 36 * 1024 * 1024;
  const MAX_IMAGE_COUNT = 80;
  const MAX_IMAGE_SIDE = 2200;
  const MAX_CONTENT_WIDTH_EMU = 6.65 * 914400;
  const EMU_PER_DXA = 635;
  const TABLE_CELL_HORIZONTAL_MARGIN_DXA = 200;
  const DOCX_TABLE_WIDTH_DXA = 9000;

  function xml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
  }

  function run(value, state = {}) {
    if (!value) return "";
    const props = [];
    if (state.bold) props.push("<w:b/>");
    if (state.italic) props.push("<w:i/>");
    if (state.underline) props.push('<w:u w:val="single"/>');
    if (state.strike) props.push("<w:strike/>");
    if (state.code) props.push('<w:rFonts w:ascii="Liberation Mono" w:hAnsi="Liberation Mono"/><w:sz w:val="19"/>');
    if (state.link) props.push('<w:color w:val="0563C1"/><w:u w:val="single"/>');
    if (state.color) props.push(`<w:color w:val="${xml(state.color)}"/>`);
    const rPr = props.length ? `<w:rPr>${props.join("")}</w:rPr>` : "";
    return `<w:r>${rPr}<w:t xml:space="preserve">${xml(value)}</w:t></w:r>`;
  }

  function addHyperlinkRelationship(href, ctx) {
    const raw = String(href || "").trim();
    if (!raw || !ctx) return "";
    let url;
    try { url = new URL(raw, ctx.baseURI || document.baseURI); }
    catch (_) { return ""; }
    if (!["http:", "https:", "mailto:", "file:"].includes(url.protocol)) return "";
    const target = url.href;
    if (!ctx.hyperlinkMap) ctx.hyperlinkMap = new Map();
    if (!ctx.hyperlinks) ctx.hyperlinks = [];
    if (ctx.hyperlinkMap.has(target)) return ctx.hyperlinkMap.get(target);
    const relId = `rIdHyperlink${ctx.hyperlinks.length + 1}`;
    ctx.hyperlinkMap.set(target, relId);
    ctx.hyperlinks.push({ relId, target });
    return relId;
  }

  function textRuns(value, state = {}) {
    const normalized = String(value ?? "").replace(/\r\n?/g, "\n");
    return normalized.split("\n").map((line, index) => {
      const parts = line.split("\t").map((part) => run(part, state));
      const withTabs = parts.join("<w:r><w:tab/></w:r>");
      return (index ? "<w:r><w:br/></w:r>" : "") + withTabs;
    }).join("");
  }

  function pxToEmu(value) {
    const px = Number(value);
    return Number.isFinite(px) && px > 0 ? Math.round(px * 9525) : 0;
  }

  function imageDrawing(asset, node, ctx = {}) {
    if (!asset) return "";
    const relationId = asset.relId;
    const naturalW = Math.max(1, asset.width || 640);
    const naturalH = Math.max(1, asset.height || 360);
    const displayW = Number(asset.displayWidth || node?.getAttribute("data-gai-display-width"));
    const displayH = Number(asset.displayHeight || node?.getAttribute("data-gai-display-height"));
    // Prefer the rendered ChatGPT size when it was captured in the source tab.
    // This prevents large intrinsic files (for example 1024px logos displayed
    // as 32px icons) from expanding to nearly the full Word content width.
    // Older HTML without the captured dimensions keeps the intrinsic-size fallback.
    let targetW = Number.isFinite(displayW) && displayW >= 1 ? displayW : naturalW;
    let targetH = Number.isFinite(displayH) && displayH >= 1 ? displayH : naturalH;
    if (!(Number.isFinite(displayH) && displayH >= 1) && targetW !== naturalW) {
      targetH = targetW * naturalH / naturalW;
    } else if (!(Number.isFinite(displayW) && displayW >= 1) && targetH !== naturalH) {
      targetW = targetH * naturalW / naturalH;
    }
    // Images inside Word table cells must fit the usable cell width, not the
    // full page width. tableXml supplies this per-cell limit; nested tables
    // inherit the stricter of their own width and the parent cell width.
    const cellMaxWidth = Number(ctx?.imageMaxWidthEmu);
    const maxWidthEmu = Number.isFinite(cellMaxWidth) && cellMaxWidth > 0
      ? Math.min(MAX_CONTENT_WIDTH_EMU, cellMaxWidth)
      : MAX_CONTENT_WIDTH_EMU;
    const scale = Math.min(1, maxWidthEmu / pxToEmu(targetW));
    const cx = Math.max(1, Math.round(pxToEmu(targetW) * scale));
    const cy = Math.max(1, Math.round(pxToEmu(targetH) * scale));
    const descr = xml(asset.alt || tr("docxImageFromConversation"));
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${asset.docPrId}" name="${xml(asset.fileName)}" descr="${descr}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${asset.docPrId}" name="${xml(asset.fileName)}" descr="${descr}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relationId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }

  function isMathElement(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
    const tag = node.tagName.toLowerCase();
    return tag === "math" || node.classList?.contains("katex") || node.classList?.contains("MathJax") ||
      node.classList?.contains("MathJax_Display");
  }

  function mathElementFrom(node) {
    if (!node) return null;
    if (node.tagName?.toLowerCase() === "math") return node;
    return node.querySelector?.("math") || null;
  }

  function recordMathResult(ctx, display, success) {
    if (!ctx?.mathStats) return;
    ctx.mathStats.found += 1;
    if (success) {
      ctx.mathStats.converted += 1;
      if (display) ctx.mathStats.displayConverted += 1;
      else ctx.mathStats.inlineConverted += 1;
    } else {
      ctx.mathStats.failed += 1;
      if (display) ctx.mathStats.displayFailed += 1;
      else ctx.mathStats.inlineFailed += 1;
    }
  }

  function alignedMathTable(rows) {
    if (!Array.isArray(rows) || !rows.length) return "";
    // Use a stable two-column equation table: the optional final boxed result
    // is merged into the same OMML object as its preceding '='. This keeps it
    // on the same baseline in Word, ONLYOFFICE and LibreOffice (nested tables
    // and third columns can move the final value far away from the equation).
    const totalWidth = 9000;
    const labelWidth = 620;
    const expressionWidth = totalWidth - labelWidth;
    const borderless = '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>';
    const margins = '<w:tblCellMar><w:top w:w="55" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="55" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar>';
    const makeCell = (content, width, align) => {
      const body = content
        ? `<w:p><w:pPr><w:jc w:val="${align}"/><w:spacing w:before="0" w:after="0"/></w:pPr><m:oMath>${content}</m:oMath></w:p>`
        : '<w:p><w:r><w:t xml:space="preserve"> </w:t></w:r></w:p>';
      return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${body}</w:tc>`;
    };
    const rowXml = rows.map((cells) => {
      const left = cells[0] || "";
      const expression = `${cells[1] || ""}${cells[3] && cells[2] ? cells[2] : ""}`;
      return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${makeCell(left,labelWidth,"right")}${makeCell(expression,expressionWidth,"left")}</w:tr>`;
    }).join("");
    return `<w:tbl><w:tblPr><w:tblW w:w="${totalWidth}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${margins}${borderless}</w:tblPr><w:tblGrid><w:gridCol w:w="${labelWidth}"/><w:gridCol w:w="${expressionWidth}"/></w:tblGrid>${rowXml}</w:tbl>`;
  }

  function renderMath(node, display, ctx) {
    const mathElement = mathElementFrom(node);
    const tex = mathElement && window.ChatGPTMath?.getTexAnnotation
      ? window.ChatGPTMath.getTexAnnotation(mathElement)
      : "";
    const katexNode = node?.matches?.('.katex,.MathJax,.MathJax_Display,mjx-container')
      ? node
      : node?.querySelector?.('.katex,.MathJax,.MathJax_Display,mjx-container');
    const alignedRows = (display && mathElement && window.ChatGPTMath?.getAlignedRows
      ? window.ChatGPTMath.getAlignedRows(mathElement)
      : null) || (display && katexNode && window.ChatGPTMath?.getKatexAlignedRows
      ? window.ChatGPTMath.getKatexAlignedRows(katexNode)
      : null);
    if (alignedRows) {
      recordMathResult(ctx, display, true);
      if (!mathElement || !window.ChatGPTMath?.fromMathML?.(mathElement, display)) {
        ctx.mathStats.katexHtmlConverted = (ctx.mathStats.katexHtmlConverted || 0) + 1;
      }
      ctx.mathStats.alignedTables += 1;
      ctx.mathStats.ommlObjects += alignedRows.reduce((count, cells) => count + cells.slice(0, 3).filter(Boolean).length, 0);
      return alignedMathTable(alignedRows);
    }
    const result = mathElement && window.ChatGPTMath?.fromMathML
      ? window.ChatGPTMath.fromMathML(mathElement, display)
      : null;
    if (result) {
      recordMathResult(ctx, display, true);
      ctx.mathStats.ommlObjects += 1;
      return result;
    }
    const katexResult = katexNode && window.ChatGPTMath?.fromKatexHtml
      ? window.ChatGPTMath.fromKatexHtml(katexNode, display)
      : null;
    if (katexResult) {
      recordMathResult(ctx, display, true);
      ctx.mathStats.katexHtmlConverted = (ctx.mathStats.katexHtmlConverted || 0) + 1;
      ctx.mathStats.ommlObjects += 1;
      return katexResult;
    }

    // Keep a visual snapshot fallback only for unsupported KaTeX structures.
    // (its MathML node is present but empty). Use the faithful visual snapshot
    // captured from that branch rather than emitting raw TeX or a warning.
    const asset = ctx?.mathAssetsByNode?.get(node) || (katexNode && ctx?.mathAssetsByNode?.get(katexNode));
    if (asset) {
      recordMathResult(ctx, display, true);
      ctx.mathStats.rasterFallback += 1;
      return imageDrawing(asset, node, ctx);
    }
    recordMathResult(ctx, display, false);
    ctx.mathStats.unrendered += 1;
    const marker = tex
      ? tr("docxMathFailed")
      : tr("docxMathMissing");
    return run(marker, { italic: true, color: "9A3412" });
  }

  function inline(node, state = {}, ctx) {
    if (node.nodeType === Node.TEXT_NODE) return textRuns(node.nodeValue, state);
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const tag = node.tagName.toLowerCase();
    // KaTeX is atomic for DOCX. Do not walk its MathML annotation, accessible
    // presentation tree and visual HTML branch as three separate text copies.
    if (isMathElement(node)) return renderMath(node, false, ctx);
    if (tag === "br") return "<w:r><w:br/></w:r>";
    if (tag === "img" || tag === "svg") {
      const asset = ctx?.assetsByNode.get(node);
      if (asset) return imageDrawing(asset, node, ctx);
      const alt = tag === "img" ? (node.getAttribute("alt") || tr("docxImage")) : tr("docxGraphic");
      const src = tag === "img" ? (node.getAttribute("src") || "") : "";
      if (src) {
        try {
          const url = new URL(src, document.baseURI);
          if (url.hostname === "www.google.com" && url.pathname === "/s2/favicons") {
            const requestedDomain = url.searchParams.get("domain") || tr("docxSource");
            let label = requestedDomain;
            try { label = new URL(requestedDomain).hostname || requestedDomain; } catch (_) {}
            return run(tr("docxIconNotEmbedded", { label }), { ...state, italic: true });
          }
        } catch (_) {}
      }
      return run(src ? `${alt} (${src})` : alt, { ...state, italic: true, link: !!src });
    }
    if (["script", "style", "button", "canvas", "video", "audio"].includes(tag)) return "";
    if (tag === "a") {
      const nextLink = { ...state, link: true };
      const childRuns = Array.from(node.childNodes).map((child) => inline(child, nextLink, ctx)).join("");
      const relId = addHyperlinkRelationship(node.getAttribute("href"), ctx);
      return relId ? `<w:hyperlink r:id="${relId}" w:history="1">${childRuns}</w:hyperlink>` : childRuns;
    }
    const next = { ...state };
    if (tag === "strong" || tag === "b") next.bold = true;
    if (tag === "em" || tag === "i") next.italic = true;
    if (tag === "u") next.underline = true;
    if (["s", "del", "strike"].includes(tag)) next.strike = true;
    if (tag === "code" || tag === "pre" || node.classList?.contains("language-")) next.code = true;
    return Array.from(node.childNodes).map((child) => inline(child, next, ctx)).join("");
  }

  function paragraph(runs, options = {}) {
    const p = [];
    if (options.style) p.push(`<w:pStyle w:val="${options.style}"/>`);
    if (options.indent) p.push(`<w:ind w:left="${options.indent}"/>`);
    if (options.keepNext) p.push("<w:keepNext/>");
    if (options.keepLines) p.push("<w:keepLines/>");
    if (options.before || options.after || options.line) {
      p.push(`<w:spacing${options.before ? ` w:before="${options.before}"` : ""}${options.after ? ` w:after="${options.after}"` : ""}${options.line ? ` w:line="${options.line}" w:lineRule="auto"` : ""}/>`);
    }
    if (options.fill) p.push(`<w:shd w:val="clear" w:color="auto" w:fill="${xml(options.fill)}"/>`);
    if (options.borderBottom) p.push('<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="B8C2CC"/></w:pBdr>');
    if (options.leftBorder) p.push('<w:pBdr><w:left w:val="single" w:sz="14" w:space="8" w:color="CBD5E1"/></w:pBdr>');
    return `<w:p>${p.length ? `<w:pPr>${p.join("")}</w:pPr>` : ""}${runs || "<w:r><w:t></w:t></w:r>"}</w:p>`;
  }

  function tableCellBlocks(cell, ctx, spanWidthDxa) {
    const out = [];
    const usableWidthDxa = Math.max(1, Number(spanWidthDxa || 0) - TABLE_CELL_HORIZONTAL_MARGIN_DXA);
    const cellMaxWidthEmu = usableWidthDxa * EMU_PER_DXA;
    const inheritedMax = Number(ctx?.imageMaxWidthEmu);
    const cellCtx = {
      ...(ctx || {}),
      imageMaxWidthEmu: Number.isFinite(inheritedMax) && inheritedMax > 0
        ? Math.min(inheritedMax, cellMaxWidthEmu)
        : cellMaxWidthEmu
    };
    Array.from(cell.childNodes).forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        if (child.nodeValue.trim()) out.push(paragraph(textRuns(child.nodeValue)));
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        blocks(child, out, {}, cellCtx);
      }
    });
    return out.length ? out.join("") : paragraph("");
  }

  function isFourImageGalleryTable(table) {
    if (!table || table.tagName?.toLowerCase() !== "table") return false;
    const rows = Array.from(table.querySelectorAll("tr")).filter((row) => row.closest("table") === table);
    if (rows.length < 2) return false;
    const columnCount = rows.reduce((max, row) => {
      const count = Array.from(row.children)
        .filter((cell) => ["td", "th"].includes(cell.tagName.toLowerCase()))
        .reduce((sum, cell) => sum + Math.max(1, Math.min(20, Number(cell.colSpan) || 1)), 0);
      return Math.max(max, count);
    }, 0);
    if (columnCount !== 2) return false;
    const imageCount = Array.from(table.querySelectorAll("img, svg"))
      .filter((image) => image.closest("table") === table).length;
    return imageCount === 4;
  }

  function keepTogetherTable(innerTableXml) {
    const noBorders = '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>';
    const zeroMargins = '<w:tcMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tcMar>';
    // A single outer row makes the complete 2×2 image gallery an atomic
    // pagination block. The inner table retains its normal cell borders.
    return `<w:tbl><w:tblPr><w:tblW w:w="${DOCX_TABLE_WIDTH_DXA}" w:type="dxa"/><w:tblLayout w:type="fixed"/>${noBorders}</w:tblPr><w:tblGrid><w:gridCol w:w="${DOCX_TABLE_WIDTH_DXA}"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr><w:tc><w:tcPr><w:tcW w:w="${DOCX_TABLE_WIDTH_DXA}" w:type="dxa"/>${zeroMargins}</w:tcPr>${paragraph("")}${innerTableXml}${paragraph("")}</w:tc></w:tr></w:tbl>`;
  }

  function tableXml(table, ctx) {
    // Ignore rows belonging to nested tables; they are handled recursively in
    // their containing cell.
    const sourceRows = Array.from(table.querySelectorAll("tr")).filter((row) => row.closest("table") === table);
    if (!sourceRows.length) return paragraph(tr("docxTable"));

    const occupancy = Array.from({ length: sourceRows.length }, () => []);
    let maxCols = 0;
    for (let rowIndex = 0; rowIndex < sourceRows.length; rowIndex += 1) {
      const cells = Array.from(sourceRows[rowIndex].children).filter((el) => ["td", "th"].includes(el.tagName.toLowerCase()));
      let col = 0;
      for (const cell of cells) {
        while (occupancy[rowIndex][col]) col += 1;
        const colSpan = Math.max(1, Math.min(20, Number(cell.colSpan) || 1));
        const rowSpan = Math.max(1, Math.min(sourceRows.length - rowIndex, Number(cell.rowSpan) || 1));
        const entry = { cell, startRow: rowIndex, startCol: col, colSpan, rowSpan };
        for (let r = rowIndex; r < rowIndex + rowSpan; r += 1) {
          for (let c = col; c < col + colSpan; c += 1) occupancy[r][c] = entry;
        }
        col += colSpan;
        maxCols = Math.max(maxCols, col);
      }
      maxCols = Math.max(maxCols, occupancy[rowIndex].length);
    }
    maxCols = Math.max(1, maxCols);
    const colWidth = Math.max(1, Math.floor(DOCX_TABLE_WIDTH_DXA / maxCols));
    const imageCount = Array.from(table.querySelectorAll("img, svg"))
      .filter((image) => image.closest("table") === table).length;
    const isImageGallery = maxCols === 2 && imageCount === 4;

    const rowsXml = sourceRows.map((row, rowIndex) => {
      const cells = [];
      for (let col = 0; col < maxCols;) {
        const entry = occupancy[rowIndex][col];
        if (!entry) {
          cells.push(`<w:tc><w:tcPr><w:tcW w:w="${colWidth}" w:type="dxa"/></w:tcPr>${paragraph("")}</w:tc>`);
          col += 1;
          continue;
        }
        if (entry.startCol !== col) { col += 1; continue; }
        const spanWidth = colWidth * entry.colSpan;
        const gridSpan = entry.colSpan > 1 ? `<w:gridSpan w:val="${entry.colSpan}"/>` : "";
        if (entry.startRow < rowIndex) {
          cells.push(`<w:tc><w:tcPr><w:tcW w:w="${spanWidth}" w:type="dxa"/>${gridSpan}<w:vMerge/></w:tcPr>${paragraph("")}</w:tc>`);
        } else {
          const isHeader = entry.cell.tagName.toLowerCase() === "th";
          const fill = isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="E9EEF5"/>' : "";
          const vMerge = entry.rowSpan > 1 ? '<w:vMerge w:val="restart"/>' : "";
          const margins = '<w:tcMar><w:top w:w="90" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tcMar>';
          cells.push(`<w:tc><w:tcPr><w:tcW w:w="${spanWidth}" w:type="dxa"/>${gridSpan}${vMerge}${fill}${margins}</w:tcPr>${tableCellBlocks(entry.cell, ctx, spanWidth)}</w:tc>`);
        }
        col += entry.colSpan;
      }
      // A picture gallery can use TH cells as visual labels, but those labels
      // must not repeat as Word's table header when the gallery is moved.
      const headerRow = !isImageGallery && rowIndex === 0 && !!row.querySelector("th");
      return `<w:tr><w:trPr><w:cantSplit/>${headerRow ? '<w:tblHeader w:val="true"/>' : ""}</w:trPr>${cells.join("")}</w:tr>`;
    }).join("");

    const borders = '<w:tblBorders><w:top w:val="single" w:sz="4" w:color="B8C2CC"/><w:left w:val="single" w:sz="4" w:color="B8C2CC"/><w:bottom w:val="single" w:sz="4" w:color="B8C2CC"/><w:right w:val="single" w:sz="4" w:color="B8C2CC"/><w:insideH w:val="single" w:sz="4" w:color="B8C2CC"/><w:insideV w:val="single" w:sz="4" w:color="B8C2CC"/></w:tblBorders>';
    const grid = Array.from({ length: maxCols }, () => `<w:gridCol w:w="${colWidth}"/>`).join("");
    const innerTable = `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblLayout w:type="autofit"/><w:tblCellMar><w:top w:w="90" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar>${borders}</w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rowsXml}</w:tbl>`;
    return isImageGallery ? keepTogetherTable(innerTable) : innerTable;
  }

  function listItemRuns(li, ctx) {
    const parts = [];
    Array.from(li.childNodes).forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) parts.push(textRuns(child.nodeValue));
      else if (child.nodeType === Node.ELEMENT_NODE && !["ul", "ol"].includes(child.tagName.toLowerCase())) {
        const tag = child.tagName.toLowerCase();
        if (["p", "div", "section"].includes(tag)) {
          const nested = Array.from(child.childNodes).map((n) => inline(n, {}, ctx)).join("");
          if (nested) parts.push(nested);
        } else parts.push(inline(child, {}, ctx));
      }
    });
    return parts.join("");
  }

  function blocks(node, out, inherited = {}, ctx) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.tagName.toLowerCase();

    // ChatGPT wraps each display equation in a data-gai-component="math"
    // div containing a direct .katex-display child. Treat that whole subtree
    // as one block-level equation and skip every nested rendering branch.
    // Treat only the display-math wrapper itself as atomic. A generic DIV may
    // contain a display equation plus a table or other content; collapsing
    // that parent would silently discard the sibling blocks in DOCX.
    const mathDisplay = node.classList?.contains("katex-display")
      ? node
      : (tag === "math" && node.getAttribute("display") === "block" ? node : null);
    if (mathDisplay) {
      out.push(paragraph(renderMath(mathDisplay, true, ctx), { before: 80, after: 120, line: 300 }));
      return;
    }
    if (tag === "math" || node.classList?.contains("katex")) {
      out.push(paragraph(renderMath(node, false, ctx), { after: 80 }));
      return;
    }
    if (tag === "table") { out.push(tableXml(node, ctx)); return; }
    if (/^h[1-6]$/.test(tag)) {
      const level = Math.min(3, Number(tag.slice(1)));
      out.push(paragraph(Array.from(node.childNodes).map((n) => inline(n, {}, ctx)).join(""), { style: `Heading${level}`, keepNext: true }));
      return;
    }
    if (tag === "p") {
      const keepWithGallery = isFourImageGalleryTable(node.nextElementSibling);
      const paragraphOptions = keepWithGallery ? { ...inherited, keepNext: true } : inherited;
      out.push(paragraph(Array.from(node.childNodes).map((n) => inline(n, inherited, ctx)).join(""), paragraphOptions));
      return;
    }
    if (tag === "pre") {
      const code = node.innerText || node.textContent || "";
      const language = Array.from(node.classList || []).find((name) => name.startsWith("language-"))?.slice(9) || "";
      const langRuns = language ? paragraph(run(tr("docxCode", { language }), { bold: true, color: "64748B" }), { before: 80, after: 30 }) : "";
      out.push(langRuns + paragraph(textRuns(code, { code: true }), { indent: 180, before: 40, after: 120, fill: "F3F4F6", line: 240 }));
      return;
    }
    if (tag === "blockquote") {
      const before = out.length;
      Array.from(node.children).forEach((child) => blocks(child, out, { ...inherited, indent: 360, leftBorder: true }, ctx));
      if (out.length === before) out.push(paragraph(Array.from(node.childNodes).map((n) => inline(n, {}, ctx)).join(""), { indent: 360, leftBorder: true }));
      return;
    }
    if (tag === "ul" || tag === "ol") {
      const items = Array.from(node.children).filter((child) => child.tagName.toLowerCase() === "li");
      const levelIndent = inherited.indent || 300;
      items.forEach((li, index) => {
        const marker = tag === "ol" ? `${index + 1}. ` : "• ";
        out.push(paragraph(run(marker) + listItemRuns(li, ctx), { indent: levelIndent, after: 60, line: 260 }));
        Array.from(li.children).filter((child) => ["ul", "ol"].includes(child.tagName.toLowerCase())).forEach((child) => blocks(child, out, { indent: levelIndent + 360 }, ctx));
      });
      return;
    }
    if (tag === "hr") { out.push(paragraph("", { borderBottom: true, after: 100 })); return; }
    if (tag === "a") {
      const runs = inline(node, inherited, ctx);
      if (runs) out.push(paragraph(runs, inherited));
      return;
    }
    if (tag === "img" || tag === "svg") {
      const asset = ctx?.assetsByNode.get(node);
      if (asset) out.push(paragraph(imageDrawing(asset, node), { before: 80, after: 120 }));
      else if (tag === "img") out.push(paragraph(run(node.getAttribute("alt") || tr("docxImage"), { italic: true })));
      else out.push(paragraph(run(tr("docxGraphicConversionFailed"), { italic: true, color: "64748B" })));
      return;
    }
    if (["script", "style", "button", "nav", "canvas", "video", "audio"].includes(tag)) return;

    const children = Array.from(node.children);
    const blockPattern = /^(p|h[1-6]|ul|ol|table|pre|blockquote|hr|article|section|main|div|figure|img|svg)$/;
    // Gemini may place structural content inside custom-element wrappers such
    // as <response-element>. Detect real block descendants through those
    // wrappers so table-block-component/table nodes are not flattened into
    // inline text and silently dropped from the DOCX.
    const containsStructuralDescendant = (element) => {
      if (blockPattern.test(element.tagName.toLowerCase())) return true;
      return Array.from(element.children || []).some(containsStructuralDescendant);
    };
    const hasBlockChildren = children.some(containsStructuralDescendant);
    if (!hasBlockChildren) {
      const runs = Array.from(node.childNodes).map((child) => inline(child, inherited, ctx)).join("");
      if (runs.replace(/<[^>]*>/g, "").trim() || /<w:drawing>/.test(runs)) out.push(paragraph(runs, inherited));
      return;
    }
    children.forEach((child) => blocks(child, out, inherited, ctx));
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i += 1) {
      crc ^= bytes[i];
      for (let j = 0; j < 8; j += 1) crc = (crc >>> 1) ^ (-(crc & 1) & 0xedb88320);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  function u16(value) { return [value & 255, (value >>> 8) & 255]; }
  function u32(value) { return [value & 255, (value >>> 8) & 255, (value >>> 16) & 255, (value >>> 24) & 255]; }
  function join(parts) {
    const length = parts.reduce((sum, part) => sum + part.length, 0);
    const out = new Uint8Array(length);
    let offset = 0;
    for (const part of parts) { out.set(part, offset); offset += part.length; }
    return out;
  }

  function makeZip(entries) {
    const local = [];
    const central = [];
    let offset = 0;
    const now = new Date();
    const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
    const dosDate = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    for (const [name, content] of entries) {
      const nameBytes = enc.encode(name);
      const data = content instanceof Uint8Array ? content : enc.encode(content);
      const crc = crc32(data);
      const localHeader = new Uint8Array([
        ...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(dosTime), ...u16(dosDate),
        ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nameBytes.length), ...u16(0)
      ]);
      local.push(localHeader, nameBytes, data);
      const centralHeader = new Uint8Array([
        ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(dosTime), ...u16(dosDate),
        ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nameBytes.length), ...u16(0), ...u16(0),
        ...u16(0), ...u16(0), ...u32(0), ...u32(offset)
      ]);
      central.push(centralHeader, nameBytes);
      offset += localHeader.length + nameBytes.length + data.length;
    }
    const localBytes = join(local);
    const centralBytes = join(central);
    const end = new Uint8Array([
      ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(entries.length), ...u16(entries.length),
      ...u32(centralBytes.length), ...u32(localBytes.length), ...u16(0)
    ]);
    return join([localBytes, centralBytes, end]);
  }

  function hostIsAllowed(url) {
    const host = url.hostname.toLowerCase();
    return host === "chatgpt.com" || host.endsWith(".chatgpt.com") ||
      host === "openai.com" || host.endsWith(".openai.com") ||
      host === "oaiusercontent.com" || host.endsWith(".oaiusercontent.com") ||
      host === "oaistatic.com" || host.endsWith(".oaistatic.com");
  }

  function isGoogleFaviconUrl(url) {
    return url.hostname.toLowerCase() === "www.google.com" && url.pathname === "/s2/favicons";
  }

  async function hasGoogleFaviconPermission() {
    try {
      return Boolean(globalThis.browser?.permissions?.contains && await browser.permissions.contains({ origins: ["https://www.google.com/*"] }));
    } catch (_) {
      return false;
    }
  }

  async function blobToRaster(blob, outputMime = "image/png") {
    const objectUrl = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.decoding = "async";
      image.src = objectUrl;
      if (image.decode) await image.decode();
      else await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
      const originalWidth = image.naturalWidth || image.width || 640;
      const originalHeight = image.naturalHeight || image.height || 360;
      const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(originalWidth, originalHeight));
      const width = Math.max(1, Math.round(originalWidth * scale));
      const height = Math.max(1, Math.round(originalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { alpha: outputMime !== "image/jpeg" });
      if (!context) throw new Error("Canvas is unavailable");
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      if (outputMime === "image/jpeg") {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, width, height);
      }
      context.drawImage(image, 0, 0, width, height);
      const quality = outputMime === "image/jpeg" ? 0.9 : undefined;
      const rasterBlob = await new Promise((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Image conversion failed")), outputMime, quality));
      const ext = outputMime === "image/jpeg" ? "jpg" : "png";
      return { blob: rasterBlob, width, height, ext, mime: outputMime };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function loadImageBlob(source) {
    if (!source) throw new Error("Missing image source");
    if (/^data:image\//i.test(source)) {
      const response = await fetch(source);
      if (!response.ok) throw new Error("Cannot read embedded image");
      return response.blob();
    }
    const url = new URL(source, document.baseURI);
    const googleFavicon = isGoogleFaviconUrl(url);
    const allowed = hostIsAllowed(url) || (googleFavicon && await hasGoogleFaviconPermission());
    if (url.protocol !== "https:" || !allowed) throw new Error("Image host is outside the privacy allow-list");
    // Google favicons are public icons; never attach the user's Google cookies.
    const response = await fetch(url.href, { credentials: googleFavicon ? "omit" : "include", cache: "force-cache", redirect: "follow" });
    if (!response.ok) throw new Error(`Image request failed (${response.status})`);
    const blob = await response.blob();
    if (!/^image\//i.test(blob.type || "")) throw new Error("Unsupported image response");
    return blob;
  }

  async function makeImageAsset(source, alt, name) {
    const blob = await loadImageBlob(source);
    if (!blob.size || blob.size > MAX_IMAGE_BYTES) throw new Error("Image exceeds the 12 MB limit");
    const mime = (blob.type || "").toLowerCase().split(";")[0];

    if (mime === "image/png" || mime === "image/jpeg") {
      const url = URL.createObjectURL(blob);
      try {
        const image = new Image();
        image.src = url;
        if (image.decode) await image.decode();
        else await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
        const width = image.naturalWidth || 640;
        const height = image.naturalHeight || 360;
        const needsResize = Math.max(width, height) > MAX_IMAGE_SIDE || blob.size > 6 * 1024 * 1024;
        if (!needsResize) {
          const ext = mime === "image/jpeg" ? "jpg" : "png";
          return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height, ext, mime, alt, source, fileName: name };
        }
        const resized = await blobToRaster(blob, mime);
        if (resized.blob.size > MAX_IMAGE_BYTES) throw new Error("Resized image exceeds the 12 MB limit");
        return { bytes: new Uint8Array(await resized.blob.arrayBuffer()), width: resized.width, height: resized.height, ext: resized.ext, mime: resized.mime, alt, source, fileName: name };
      } finally { URL.revokeObjectURL(url); }
    }

    const converted = await blobToRaster(blob, "image/png");
    if (converted.blob.size > MAX_IMAGE_BYTES) throw new Error("Converted image exceeds the 12 MB limit");
    return { bytes: new Uint8Array(await converted.blob.arrayBuffer()), width: converted.width, height: converted.height, ext: converted.ext, mime: converted.mime, alt, source, fileName: name };
  }

  async function makeSvgAsset(svg, alt, name) {
    const clone = svg.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    if (!clone.getAttribute("width") && !clone.getAttribute("viewBox")) clone.setAttribute("viewBox", "0 0 900 500");
    const markup = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([markup], { type: "image/svg+xml;charset=utf-8" });
    const converted = await blobToRaster(blob, "image/png");
    if (converted.blob.size > MAX_IMAGE_BYTES) throw new Error("Converted chart exceeds the 12 MB limit");
    return { bytes: new Uint8Array(await converted.blob.arrayBuffer()), width: converted.width, height: converted.height, ext: "png", mime: "image/png", alt: alt || tr("docxChart"), source: `svg:${name}`, fileName: name };
  }

  async function prepareImageAssets(root) {
    const assetsByNode = new WeakMap();
    const assets = [];
    let totalBytes = 0;
    let skipped = 0;
    const diagnostics = {
      imageNodesFound: 0,
      formulaGlyphImagesIgnored: 0,
      uniqueImageSources: 0,
      imageNodesConsidered: 0,
      embeddedImages: 0,
      skippedImages: 0,
      duplicateSourceReferences: 0,
      embeddedByKind: { img: 0, svg: 0 },
      skippedByKind: { img: 0, svg: 0 },
      embeddedByHost: {},
      skippedByHost: {},
      skippedByReason: {},
      mediaBytes: 0
    };

    function sourceHost(source, isSvg) {
      if (isSvg) return "inline-svg";
      if (!source) return "missing-source";
      if (/^data:/i.test(source)) return "inline-data";
      if (/^blob:/i.test(source)) return "blob-url";
      try { return new URL(source, document.baseURI).hostname.toLowerCase() || "unknown-host"; }
      catch (_) { return "invalid-url"; }
    }

    function reasonCode(error) {
      const message = String(error?.message || error || "");
      if (/outside the privacy allow-list/i.test(message)) return "domain-not-allowed";
      if (/request failed \((\d+)\)/i.test(message)) return "http-error";
      if (/unsupported image response/i.test(message)) return "unsupported-response";
      if (/12 MB|36 MB|media limit|image count/i.test(message)) return "size-or-count-limit";
      if (/missing image source/i.test(message)) return "missing-source";
      if (/canvas|convert|decode|image/i.test(message)) return "image-decode-or-conversion";
      return "other-error";
    }

    const allNodes = Array.from(root.querySelectorAll("img, svg"));
    const nodes = allNodes.filter(node => !node.closest?.(".katex,.MathJax,.MathJax_Display,mjx-container"));
    diagnostics.imageNodesFound = allNodes.length;
    diagnostics.formulaGlyphImagesIgnored = allNodes.length - nodes.length;

    // Group by source before applying the count limit. Repeated favicons and
    // reused SVGs therefore consume one asset slot but remain mapped to every
    // occurrence in the document.
    const groupsBySource = new Map();
    nodes.forEach((node, originalIndex) => {
      const isSvg = node.tagName.toLowerCase() === "svg";
      const kind = isSvg ? "svg" : "img";
      const source = isSvg ? `svg:${node.outerHTML}` : (node.getAttribute("src") || node.getAttribute("data-src") || "");
      const key = source || `missing:${originalIndex}`;
      let group = groupsBySource.get(key);
      if (!group) {
        const semanticSvg = isSvg && (
          node.getAttribute("role") === "img" || node.hasAttribute("aria-label") ||
          node.hasAttribute("title") || Boolean(node.querySelector("title"))
        );
        // Content-bearing raster images (including favicon IMG elements) come
        // first, then labelled SVG graphics, then decorative inline SVG icons.
        const priority = kind === "img" ? 0 : semanticSvg ? 1 : 2;
        group = { key, source, kind, host: sourceHost(source, isSvg), nodes: [], originalIndex, priority };
        groupsBySource.set(key, group);
      }
      group.nodes.push(node);
    });

    const groups = Array.from(groupsBySource.values()).sort((a, b) => a.priority - b.priority || a.originalIndex - b.originalIndex);
    diagnostics.uniqueImageSources = groups.length;
    diagnostics.duplicateSourceReferences = nodes.length - groups.length;
    diagnostics.imageNodesConsidered = Math.min(groups.length, MAX_IMAGE_COUNT);

    function recordSkipped(group, reason) {
      skipped += 1;
      diagnostics.skippedByKind[group.kind] += 1;
      diagnostics.skippedByHost[group.host] = (diagnostics.skippedByHost[group.host] || 0) + 1;
      diagnostics.skippedByReason[reason] = (diagnostics.skippedByReason[reason] || 0) + 1;
    }

    const selectedGroups = groups.slice(0, MAX_IMAGE_COUNT);
    const excessGroups = groups.slice(MAX_IMAGE_COUNT);
    excessGroups.forEach((group) => recordSkipped(group, "image-count-limit"));

    async function register(group, index) {
      if (!group.source) {
        recordSkipped(group, "missing-source");
        return;
      }
      if (totalBytes >= MAX_TOTAL_MEDIA_BYTES) {
        recordSkipped(group, "media-limit");
        return;
      }
      try {
        const firstNode = group.nodes[0];
        const isSvg = group.kind === "svg";
        const alt = firstNode.getAttribute("alt") || firstNode.getAttribute("aria-label") || (isSvg ? tr("docxChart") : tr("docxImageFromConversation"));
        const name = `image${index}.${isSvg ? "png" : "bin"}`;
        const asset = isSvg
          ? await makeSvgAsset(firstNode, alt, name)
          : await makeImageAsset(group.source, alt, name);
        if (totalBytes + asset.bytes.length > MAX_TOTAL_MEDIA_BYTES) throw new Error("DOCX media limit reached");
        asset.docPrId = index;
        asset.relId = `rIdImage${index}`;
        asset.fileName = `image${index}.${asset.ext}`;
        assets.push(asset);
        group.nodes.forEach((node) => assetsByNode.set(node, asset));
        totalBytes += asset.bytes.length;
        diagnostics.embeddedImages += 1;
        diagnostics.embeddedByKind[group.kind] += 1;
        diagnostics.embeddedByHost[group.host] = (diagnostics.embeddedByHost[group.host] || 0) + 1;
      } catch (error) {
        const code = reasonCode(error);
        recordSkipped(group, code);
        console.warn("ChatGPT Exporter: image was not embedded", code, group.host);
      }
    }

    // A small concurrency limit reduces peak memory on conversations containing
    // many screenshots while keeping independent source fetches in parallel.
    for (let i = 0; i < selectedGroups.length; i += 3) {
      await Promise.all(selectedGroups.slice(i, i + 3).map((group, offset) => register(group, i + offset + 1)));
    }
    diagnostics.mediaBytes = totalBytes;
    diagnostics.skippedImages = skipped;
    return { assetsByNode, assets, skipped, totalBytes, diagnostics };
  }

  async function rasterizeMathSvg(svg, width, height, index, source = 'captured-katex-geometry') {
    const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const objectUrl = URL.createObjectURL(svgBlob);
    try {
      const image = new Image();
      image.decoding = 'async';
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('math-snapshot-decode-timeout')), 3500);
        image.onload = () => { clearTimeout(timer); resolve(); };
        image.onerror = () => { clearTimeout(timer); reject(new Error('math-snapshot-svg-decode-failed')); };
        image.src = objectUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = width * 2;
      canvas.height = height * 2;
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('math-snapshot-canvas-unavailable');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('math-snapshot-png-failed')), 'image/png'));
      if (!blob?.size || blob.size > MAX_IMAGE_BYTES) throw new Error('math-snapshot-size-invalid');
      return {
        bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height,
        displayWidth: width, displayHeight: height, ext: 'png', mime: 'image/png',
        alt: tr("docxMathAlt", { index }), fileName: `math${index}.png`, source
      };
    } finally { URL.revokeObjectURL(objectUrl); }
  }

  async function rasterizeMathSnapshot(node, index) {
    // Preferred path: content.js captured real glyph/rule coordinates while
    // the formula was still laid out by Gemini. This avoids reflow differences
    // caused by the missing page-level KaTeX stylesheet in the export page.
    const capturedGeometry = node.getAttribute('data-gai-math-snapshot');
    if (capturedGeometry) {
      try {
        const snapshot = JSON.parse(capturedGeometry);
        if (snapshot?.version === 1 && Array.isArray(snapshot.runs) && snapshot.runs.length) {
          const width = Math.max(24, Math.min(2400, Number(snapshot.width) || 320));
          const height = Math.max(20, Math.min(1800, Number(snapshot.height) || 64));
          const parts = [`<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`];
          for (const item of snapshot.runs.slice(0, 1200)) {
            if (typeof item.text !== 'string') continue;
            const x = Number(item.x) || 0;
            const y = Number(item.y) || 0;
            const fontSize = Math.max(1, Math.min(240, Number(item.fontSize) || 16));
            const family = xml(String(item.fontFamily || 'serif').slice(0, 300));
            const weight = xml(String(item.fontWeight || '400').slice(0, 40));
            const style = xml(String(item.fontStyle || 'normal').slice(0, 40));
            const letterSpacing = Number(item.letterSpacing) || 0;
            parts.push(`<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" fill="#202938" font-family="${family}" font-size="${fontSize}" font-weight="${weight}" font-style="${style}" letter-spacing="${letterSpacing}" xml:space="preserve">${xml(item.text)}</text>`);
          }
          for (const line of (Array.isArray(snapshot.lines) ? snapshot.lines.slice(0, 400) : [])) {
            const x1 = Number(line.x1) || 0, y1 = Number(line.y1) || 0;
            const x2 = Number(line.x2) || 0, y2 = Number(line.y2) || 0;
            const lineWidth = Math.max(0.4, Math.min(12, Number(line.width) || 0.8));
            parts.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="#202938" stroke-width="${lineWidth}"/>`);
          }
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 2}" height="${height * 2}" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`;
          return await rasterizeMathSvg(svg, width, height, index, 'captured-katex-geometry');
        }
      } catch (error) {
        console.warn('Gemini Exporter: captured math geometry unavailable; using local layout fallback', String(error?.message || error));
      }
    }
    const parsePx = value => {
      const n = Number.parseFloat(String(value || ""));
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    const styleWidth = parsePx(node.style?.width);
    const clone = node.cloneNode(true);
    clone.querySelectorAll('.katex-mathml,math').forEach(el => el.remove());
    clone.style.setProperty('display', 'block', 'important');
    clone.style.setProperty('width', styleWidth ? `${styleWidth}px` : 'max-content', 'important');
    clone.style.setProperty('height', 'auto', 'important');
    clone.style.setProperty('max-width', 'none', 'important');
    clone.style.setProperty('max-height', 'none', 'important');
    clone.style.setProperty('overflow', 'visible', 'important');
    clone.style.setProperty('color', '#202938', 'important');
    clone.style.setProperty('background', 'transparent', 'important');
    clone.querySelectorAll('*').forEach(el => {
      el.style.setProperty('color', '#202938', 'important');
      el.style.setProperty('border-color', '#202938', 'important');
      el.style.setProperty('background-color', 'transparent', 'important');
    });

    // Attach the normalized KaTeX subtree off-screen and measure the actual
    // visual bounds of every glyph and rule. KaTeX uses vertical lists for
    // fractions, limits, scripts and multi-line expressions; these often
    // overflow the compact .katex root box. Cropping only to that root box
    // cuts off precisely those parts, so the snapshot canvas must use the
    // union of the root, text fragments and visible fraction/overbar rules.
    const holder = document.createElement('div');
    holder.style.cssText = 'position:fixed!important;left:-100000px!important;top:0!important;display:block!important;visibility:visible!important;opacity:1!important;z-index:-1!important;overflow:visible!important;contain:layout style!important;pointer-events:none!important;background:#fff!important;color:#202938!important;';
    holder.appendChild(clone);
    document.body.appendChild(holder);
    try {
      const rootRect = clone.getBoundingClientRect();
      let minLeft = rootRect.left;
      let minTop = rootRect.top;
      let maxRight = rootRect.right;
      let maxBottom = rootRect.bottom;
      const includeRect = rect => {
        if (!rect || (!rect.width && !rect.height)) return;
        minLeft = Math.min(minLeft, rect.left);
        minTop = Math.min(minTop, rect.top);
        maxRight = Math.max(maxRight, rect.right);
        maxBottom = Math.max(maxBottom, rect.bottom);
      };

      const textRecords = [];
      const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
      let textNode;
      while ((textNode = walker.nextNode())) {
        const value = String(textNode.nodeValue || "");
        // KaTeX inserts zero-width spaces to control line wrapping; they are
        // layout markers, not visible formula content.
        if (!value || !value.replace(/[\u200b\u2060\ufeff]/g, '').trim()) continue;
        const parent = textNode.parentElement;
        if (!parent) continue;
        const range = document.createRange();
        range.selectNodeContents(textNode);
        const rects = Array.from(range.getClientRects()).filter(r => r.width > 0.1 && r.height > 0.1);
        const computed = getComputedStyle(parent);
        const fontSize = parsePx(computed.fontSize) || 16;
        const fontFamily = computed.fontFamily || 'serif';
        const fontWeight = computed.fontWeight || '400';
        const fontStyle = computed.fontStyle || 'normal';
        const letterSpacing = Number.parseFloat(computed.letterSpacing) || 0;
        for (const rect of rects) {
          includeRect(rect);
          textRecords.push({ value: value.replace(/[\u200b\u2060\ufeff]/g, ''), rect, fontSize, fontFamily, fontWeight, fontStyle, letterSpacing });
        }
      }

      const borderRecords = [];
      const allElements = [clone, ...Array.from(clone.querySelectorAll('*'))];
      for (const el of allElements) {
        const rect = el.getBoundingClientRect();
        if (!rect.width && !rect.height) continue;
        const cs = getComputedStyle(el);
        const sides = [
          ['top', rect.left, rect.top, rect.right, rect.top],
          ['bottom', rect.left, rect.bottom, rect.right, rect.bottom],
          ['left', rect.left, rect.top, rect.left, rect.bottom],
          ['right', rect.right, rect.top, rect.right, rect.bottom]
        ];
        for (const [side, x1, y1, x2, y2] of sides) {
          const w = parsePx(cs.getPropertyValue(`border-${side}-width`));
          const style = cs.getPropertyValue(`border-${side}-style`);
          if (w <= 0 || style === 'none' || style === 'hidden') continue;
          includeRect({left:Math.min(x1,x2)-w/2,top:Math.min(y1,y2)-w/2,right:Math.max(x1,x2)+w/2,bottom:Math.max(y1,y2)+w/2,width:Math.abs(x2-x1)+w,height:Math.abs(y2-y1)+w});
          borderRecords.push({x1,y1,x2,y2,width:w});
        }
      }

      const padding = 4;
      const originX = minLeft - padding;
      const originY = minTop - padding;
      const width = Math.max(40, Math.min(2400, Math.ceil(maxRight - minLeft + padding * 2)));
      const height = Math.max(24, Math.min(1800, Math.ceil(maxBottom - minTop + padding * 2)));
      const parts = [`<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`];

      for (const record of textRecords) {
        const {value,rect,fontSize,fontFamily,fontWeight,fontStyle,letterSpacing} = record;
        const x = rect.left - originX;
        // SVG text y is a baseline. The DOM text-fragment box includes a
        // small font-dependent descent area; subtract that to align glyphs
        // with their measured browser position (including scripts/limits).
        const y = rect.bottom - originY - Math.max(1, (rect.height - fontSize) * 0.24);
        parts.push(`<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" fill="#202938" font-family="${xml(fontFamily)}" font-size="${fontSize}" font-weight="${xml(fontWeight)}" font-style="${xml(fontStyle)}" letter-spacing="${letterSpacing}" xml:space="preserve">${xml(value)}</text>`);
      }
      for (const line of borderRecords) {
        parts.push(`<line x1="${(line.x1-originX).toFixed(2)}" y1="${(line.y1-originY).toFixed(2)}" x2="${(line.x2-originX).toFixed(2)}" y2="${(line.y2-originY).toFixed(2)}" stroke="#202938" stroke-width="${Math.max(0.6,line.width)}"/>`);
      }

      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 2}" height="${height * 2}" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`;
      const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const objectUrl = URL.createObjectURL(svgBlob);
      try {
        const image = new Image();
        image.decoding = 'async';
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('math-snapshot-decode-timeout')), 3500);
          image.onload = () => { clearTimeout(timer); resolve(); };
          image.onerror = () => { clearTimeout(timer); reject(new Error('math-snapshot-svg-decode-failed')); };
          image.src = objectUrl;
        });
        const canvas = document.createElement('canvas');
        canvas.width = width * 2;
        canvas.height = height * 2;
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) throw new Error('math-snapshot-canvas-unavailable');
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('math-snapshot-png-failed')), 'image/png'));
        if (!blob?.size || blob.size > MAX_IMAGE_BYTES) throw new Error('math-snapshot-size-invalid');
        return {
          bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height,
          displayWidth: width, displayHeight: height, ext: 'png', mime: 'image/png',
          alt: tr("docxMathAlt", { index }), fileName: `math${index}.png`, source: 'rendered-katex-vector-snapshot'
        };
      } finally { URL.revokeObjectURL(objectUrl); }
    } finally {
      holder.remove();
    }
  }

  async function prepareMathAssets(root, firstId) {
    // DOCX math must stay editable. Do not silently rasterize unsupported
    // formulas: the document builder will reject a DOCX with any unconverted
    // math element, rather than giving the user non-editable PNG equations.
    const assetsByNode = new WeakMap();
    const assets = [];
    const stats = { candidates: 0, nativeMathMlAvailable: 0, nativeKatexHtmlAvailable: 0, unsupported: 0, rasterFallback: 0, failed: 0, snapshotBytes: 0 };
    const nodes = Array.from(root.querySelectorAll('.katex,.MathJax,.MathJax_Display,mjx-container'))
      .filter(node => !node.parentElement?.closest('.katex,.MathJax,.MathJax_Display,mjx-container'));
    stats.candidates = nodes.length;
    for (const node of nodes) {
      const math = mathElementFrom(node);
      const display = node.classList.contains('katex-display') || node.classList.contains('MathJax_Display') || node.parentElement?.classList?.contains('katex-display') || node.parentElement?.classList?.contains('MathJax_Display');
      let nativeAvailable = false;
      if (math && window.ChatGPTMath?.fromMathML) {
        try { nativeAvailable = Boolean(window.ChatGPTMath.fromMathML(math, display)); }
        catch (_) { nativeAvailable = false; }
      }
      if (nativeAvailable) {
        stats.nativeMathMlAvailable++;
        continue;
      }
      if (window.ChatGPTMath?.fromKatexHtml) {
        try { nativeAvailable = Boolean(window.ChatGPTMath.fromKatexHtml(node, display)); }
        catch (_) { nativeAvailable = false; }
      }
      if (nativeAvailable) stats.nativeKatexHtmlAvailable++;
      else stats.unsupported++;
    }
    return { assets, assetsByNode, stats };
  }

  function buildDocumentRelationships(assets, hyperlinks = []) {
    const rels = [
      `<Relationship Id="rIdStyles" Type="${R}/styles" Target="styles.xml"/>`
    ];
    for (const asset of assets) {
      rels.push(`<Relationship Id="${asset.relId}" Type="${R}/image" Target="media/${asset.fileName}"/>`);
    }
    for (const link of hyperlinks) {
      rels.push(`<Relationship Id="${link.relId}" Type="${R}/hyperlink" Target="${xml(link.target)}" TargetMode="External"/>`);
    }
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`;
  }

  window.buildGaiDocx = async function buildGaiDocx(html, title) {
    const parsed = new DOMParser().parseFromString(html, "text/html");
    const root = parsed.querySelector("main") || parsed.querySelector(".gai-export") || parsed.body;
    const docTitle = title || parsed.title || tr("documentTitle");
    const media = await prepareImageAssets(root);
    const maxDocPrId = Math.max(0, ...media.assets.map(asset => Number(asset.docPrId) || 0));
    const mathMedia = await prepareMathAssets(root, maxDocPrId + 1);
    media.assets.push(...mathMedia.assets);
    const ctx = {
      assetsByNode: media.assetsByNode,
      mathAssetsByNode: mathMedia.assetsByNode,
      baseURI: parsed.baseURI || document.baseURI,
      hyperlinkMap: new Map(),
      hyperlinks: [],
      mathStats: { found: 0, converted: 0, failed: 0, displayConverted: 0, inlineConverted: 0, displayFailed: 0, inlineFailed: 0, alignedTables: 0, ommlObjects: 0, katexHtmlConverted: 0, rasterFallback: 0, unrendered: 0 }
    };
    const content = [];
    content.push(paragraph(run(docTitle, { bold: true }), { style: "Title", after: 300 }));

    const articles = Array.from(root.querySelectorAll(":scope > article.message"));
    if (articles.length) {
      let userCount = 0, geminiCount = 0;
      articles.forEach((article) => {
        const isUser = article.classList.contains("user");
        const role = isUser ? tr("userRoleNumber", { index: ++userCount }) : tr("geminiRoleNumber", { index: ++geminiCount });
        content.push(paragraph(run(role, { bold: true, color: "64748B" }), { style: "Subtitle", before: 160, after: 60, keepNext: true }));
        const body = article.querySelector(".message-content") || article;
        Array.from(body.children).forEach((child) => blocks(child, content, {}, ctx));
        const card = article.querySelector(".attachment-card");
        if (card) {
          const cardTitle = card.querySelector("strong")?.textContent?.trim() || tr("docxHtmlGeneratedFallback");
          const cardMeta = card.querySelector(".attachment-meta")?.textContent?.trim() || tr("docxHtmlOriginalFallback");
          content.push(paragraph(run(cardTitle, { bold: true, color: "285B91" }), { before: 100, after: 20, keepNext: true }));
          content.push(paragraph(run(cardMeta, { italic: true, color: "64748B" }), { after: 30 }));
          const note = card.querySelector(".attachment-note")?.textContent?.trim() || tr("attachmentNoteWithoutPreview");
          if (note) content.push(paragraph(run(note, { italic: true, color: "64748B" }), { after: 30 }));
          const anchors = Array.from(card.querySelectorAll("a[href]"));
          let linkCount = 0;
          for (const anchor of anchors) {
            const linkText = anchor.textContent?.trim() || tr("docxHtmlLinkFallback");
            const relId = addHyperlinkRelationship(anchor.getAttribute("href"), ctx);
            if (!relId) continue;
            content.push(paragraph(`<w:hyperlink r:id="${relId}" w:history="1">${run(linkText, { link: true })}</w:hyperlink>`, { after: 60 }));
            linkCount++;
          }
          if (!linkCount) {
            content.push(paragraph(run(tr("docxHtmlOriginalFallback"), { italic: true, color: "64748B" }), { after: 120 }));
          }
        }
      });
    } else {
      Array.from(root.children).filter(child => !child.classList?.contains("document-head") && !child.classList?.contains("footer")).forEach((child) => blocks(child, content, {}, ctx));
    }
    if (!content.length) content.push(paragraph(run(tr("docxNoText"))));
    if (ctx.mathStats.failed > 0 || ctx.mathStats.unrendered > 0 || ctx.mathStats.rasterFallback > 0) {
      throw new Error(`docx-math-not-editable:${ctx.mathStats.failed + ctx.mathStats.unrendered + ctx.mathStats.rasterFallback}`);
    }

    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${content.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="22"/><w:lang w:val="${getUiLocale() === "bg" ? "bg-BG" : "en-US"}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/><w:sz w:val="34"/><w:color w:val="172033"/></w:rPr><w:pPr><w:spacing w:after="300"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:rPr><w:b/><w:sz w:val="18"/><w:color w:val="64748B"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:rPr><w:b/><w:sz w:val="30"/><w:color w:val="172033"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:rPr><w:b/><w:sz w:val="26"/><w:color w:val="172033"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:rPr><w:b/><w:sz w:val="23"/><w:color w:val="172033"/></w:rPr></w:style></w:styles>`;

    const contentTypes = [
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
      '<Default Extension="xml" ContentType="application/xml"/>',
      '<Default Extension="png" ContentType="image/png"/>',
      '<Default Extension="jpg" ContentType="image/jpeg"/>',
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>',
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
    ];
    const typesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${contentTypes.join("")}</Types>`;
    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
    const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(docTitle)}</dc:title><dc:creator>Gemini Conversation Exporter</dc:creator><cp:lastModifiedBy>Gemini Conversation Exporter</cp:lastModifiedBy></cp:coreProperties>`;

    const entries = [
      ["[Content_Types].xml", typesXml],
      ["_rels/.rels", rootRels],
      ["word/document.xml", documentXml],
      ["word/styles.xml", stylesXml],
      ["word/_rels/document.xml.rels", buildDocumentRelationships(media.assets, ctx.hyperlinks)],
      ["docProps/core.xml", core]
    ];
    media.assets.forEach((asset) => entries.push([`word/media/${asset.fileName}`, asset.bytes]));
    const bytes = makeZip(entries);
    const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    blob.gaiExportStats = {
      embeddedImages: media.assets.length,
      skippedImages: media.skipped,
      mediaBytes: media.totalBytes,
      math: { ...ctx.mathStats, snapshots: { ...mathMedia.stats } },
      ...media.diagnostics
    };
    return blob;
  };
})();
