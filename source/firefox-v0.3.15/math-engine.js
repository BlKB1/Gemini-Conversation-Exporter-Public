/*
 * KaTeX MathML -> Office Math (OMML) adapter for ChatGPT Conversation Exporter.
 *
 * The source of truth is KaTeX's MathML presentation tree. The original TeX is
 * kept in the annotation for diagnostics/source fidelity, but is not reparsed
 * for DOCX when MathML is present. This avoids duplicate KaTeX branches and
 * avoids losing structures that KaTeX has already resolved (aligned tables,
 * delimiters, accents, limits and boxed expressions).
 */
(() => {
  "use strict";

  const MATH_NS = "http://www.w3.org/1998/Math/MathML";
  const INVISIBLE_FUNCTION_APPLICATION = "\u2061";

  function nameOf(node) {
    return String(node?.localName || node?.tagName || node?.name || "")
      .replace(/^.*:/, "").toLowerCase();
  }

  function elementChildren(node) {
    if (!node) return [];
    const source = node.children || node.childNodes || [];
    return Array.from(source).filter((child) => {
      if (child.nodeType != null) return child.nodeType === 1;
      return Boolean(child && (child.localName || child.tagName || child.name));
    });
  }

  function attribute(node, name) {
    if (!node) return "";
    if (typeof node.getAttribute === "function") return node.getAttribute(name) || "";
    return node.attrs?.[name] ?? node.attributes?.[name] ?? "";
  }

  function nodeText(node) {
    if (!node) return "";
    if (typeof node.textContent === "string") return node.textContent;
    const own = String(node.text || "");
    return own + elementChildren(node).map((child) => nodeText(child) + String(child.tail || "")).join("");
  }

  function xml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
    })[ch]);
  }

  function row(children) {
    const filtered = (children || []).filter(Boolean);
    if (!filtered.length) return { type: "empty" };
    return filtered.length === 1 ? filtered[0] : { type: "row", children: filtered };
  }

  function matchingFencePair(first, last) {
    const pairs = {
      "(": ")", "[": "]", "{": "}", "|": "|", "∥": "∥",
      "‖": "‖", "⟨": "⟩", "⌈": "⌉", "⌊": "⌋"
    };
    return pairs[first] === last;
  }

  const FUNCTION_NAMES = /^(?:cos|sin|tan|cot|sec|csc|ln|log|lg|exp|lim|max|min|sup|inf|det|arg|sinh|cosh|tanh)$/i;

  const FENCE_PAIRS = { "(": ")", "[": "]", "{": "}", "|": "|", "∥": "∥", "‖": "‖", "⟨": "⟩", "⌈": "⌉", "⌊": "⌋" };

  function groupKatexFences(source) {
    const nodes = (source || []).filter(Boolean);
    const out = [];
    for (let i = 0; i < nodes.length; i += 1) {
      const current = nodes[i];
      const begin = current?.type === "run" ? String(current.text || "") : "";
      const firstClose = FENCE_PAIRS[begin];
      if (!firstClose || !current.normal) { out.push(current); continue; }
      const stack = [firstClose];
      let closeIndex = -1;
      for (let j = i + 1; j < nodes.length; j += 1) {
        const token = nodes[j]?.type === "run" ? String(nodes[j].text || "") : "";
        if (FENCE_PAIRS[token] && nodes[j].normal) stack.push(FENCE_PAIRS[token]);
        else if (stack.length && token === stack[stack.length - 1]) {
          stack.pop();
          if (!stack.length) { closeIndex = j; break; }
        }
      }
      if (closeIndex < 0) { out.push(current); continue; }
      const end = nodes[closeIndex].text;
      const inner = groupKatexFences(nodes.slice(i + 1, closeIndex));
      out.push({ type: "delimiter", begin, end, body: bindNaryOperands(inner) });
      i = closeIndex;
    }
    return out;
  }

  function withFunctionSpacing(source) {
    const nodes = (source || []).filter(Boolean);
    const out = [];
    for (let index = 0; index < nodes.length; index += 1) {
      const current = nodes[index];
      out.push(current);
      if (current?.type !== "run" || !current.normal || !FUNCTION_NAMES.test(String(current.text || ""))) continue;
      const next = nodes[index + 1];
      if (!next) continue;
      if (next.type === "space" || (next.type === "run" && next.text === " ")) continue;
      const nextText = next.type === "run" ? String(next.text || "") : (next.type === "delimiter" ? next.begin : "");
      // TeX operators are upright identifiers. Add a small optical gap before
      // their argument in both cos(s) and cos s; parentheses get a slightly
      // smaller gap, while a bare variable gets a normal thin mathematical gap.
      const parenthesized = /^[([{]/.test(nextText);
      out.push({ type: "space", widthEm: parenthesized ? 0.09 : 0.16 });
    }
    return out;
  }

  function bindNaryOperands(children) {
    const nodes = withFunctionSpacing(groupKatexFences((children || []).filter(Boolean)));
    const output = [];
    for (let i = 0; i < nodes.length; i += 1) {
      const current = nodes[i];
      if (current.type === "nary") {
        // In Presentation MathML an integral/sum and its operand are sibling
        // nodes. OMML's m:nary requires that operand inside m:e. Bind the
        // remaining expression to the current operator; a following n-ary is
        // recursively nested, so double integrals become nested operators.
        const rest = nodes.slice(i + 1);
        output.push({ ...current, body: rest.length ? bindNaryOperands(rest) : { type: "empty" } });
        break;
      }
      output.push(current);
    }
    return row(output);
  }

  function parseRow(node) {
    const sourceChildren = elementChildren(node);
    const children = [];
    for (let index = 0; index < sourceChildren.length; index += 1) {
      const child = sourceChildren[index];

      // U+2061 is MathML's invisible function-application operator. It must
      // not disappear when a function is followed by an unparenthesized
      // argument (for example, cos s), or Word merges the two runs as "coss".
      // Parenthesized calls (cos(s)) and punctuation (sin, cos) need no gap.
      if (nameOf(child) === "mo" && nodeText(child) === INVISIBLE_FUNCTION_APPLICATION) {
        const next = sourceChildren[index + 1];
        const nextName = nameOf(next);
        if (["mi", "mn", "mrow", "mfrac", "msub", "msup", "msubsup", "msqrt", "mroot"].includes(nextName)) {
          children.push({ type: "run", text: " ", normal: true });
        }
        continue;
      }

      const parsed = parseNode(child);
      if (parsed) children.push(parsed);
    }

    // KaTeX marks scalable delimiters with fence="true". Ordinary paired
    // parentheses are also grouped when they are the first and last tokens.
    if (children.length >= 3 && children[0].type === "run" && children.at(-1).type === "run") {
      const begin = children[0].text;
      const end = children.at(-1).text;
      const firstFence = children[0].fence;
      const lastFence = children.at(-1).fence;
      if ((firstFence || lastFence) && matchingFencePair(begin, end)) {
        return { type: "delimiter", begin, end, body: bindNaryOperands(children.slice(1, -1)) };
      }
    }
    return bindNaryOperands(children);
  }

  const NARY = new Set(["∫", "∬", "∭", "∮", "∯", "∰", "∑", "∏", "⋃", "⋂", "⨆", "⨀"]);

  function parseScript(node, kind) {
    const children = elementChildren(node);
    const base = parseNode(children[0]);
    const sub = kind === "msub" || kind === "msubsup" ? parseNode(children[1]) : null;
    const sup = kind === "msup" ? parseNode(children[1]) : kind === "msubsup" ? parseNode(children[2]) : null;
    if (base?.type === "run" && NARY.has(base.text)) {
      return { type: "nary", char: base.text, sub, sup, body: { type: "empty" } };
    }
    if (kind === "msup") return { type: "sup", base, sup };
    if (kind === "msub") return { type: "sub", base, sub };
    return { type: "subsup", base, sub, sup };
  }

  function parseNode(node) {
    if (!node) return null;
    const name = nameOf(node);
    const children = elementChildren(node);

    switch (name) {
      case "math":
      case "semantics": {
        const presentation = children.find((child) => nameOf(child) !== "annotation" && nameOf(child) !== "annotation-xml");
        return parseNode(presentation);
      }
      case "annotation":
      case "annotation-xml":
      case "none":
        return null;
      case "mrow":
        return parseRow(node);
      case "mi":
      case "mn":
      case "mo":
      case "mtext": {
        const value = nodeText(node);
        if (name === "mo" && value === INVISIBLE_FUNCTION_APPLICATION) return null;
        if (!value) return null;
        return {
          type: "run",
          text: value,
          normal: name === "mtext" || (name === "mo" && value === "=") || attribute(node, "mathvariant") === "normal",
          fence: attribute(node, "fence") === "true"
        };
      }
      case "mspace": {
        const width = attribute(node, "width");
        return width && width !== "0em" && width !== "0ex" ? { type: "run", text: " ", normal: true } : null;
      }
      case "mfrac":
        return { type: "frac", numerator: parseNode(children[0]), denominator: parseNode(children[1]) };
      case "msqrt":
        return { type: "radical", degree: null, body: row(children.map(parseNode)) };
      case "mroot":
        return { type: "radical", degree: parseNode(children[1]), body: parseNode(children[0]) };
      case "msup":
      case "msub":
      case "msubsup":
        return parseScript(node, name);
      case "mover": {
        const base = parseNode(children[0]);
        const over = parseNode(children[1]);
        if (attribute(node, "accent") === "true") {
          const mark = over?.text || "ˆ";
          return { type: "accent", mark, body: base };
        }
        return { type: "limit-upper", base, limit: over };
      }
      case "munder": {
        const base = parseNode(children[0]);
        const under = parseNode(children[1]);
        if (base?.type === "run" && NARY.has(base.text)) return { type: "nary", char: base.text, sub: under, sup: null, body: { type: "empty" } };
        return { type: "limit-lower", base, limit: under };
      }
      case "munderover": {
        const base = parseNode(children[0]);
        const under = parseNode(children[1]);
        const over = parseNode(children[2]);
        if (base?.type === "run" && NARY.has(base.text)) return { type: "nary", char: base.text, sub: under, sup: over, body: { type: "empty" } };
        return { type: "subsup", base, sub: under, sup: over };
      }
      case "mtable": {
        const rows = children.filter((child) => nameOf(child) === "mtr" || nameOf(child) === "mlabeledtr").map((tr) =>
          elementChildren(tr).filter((child) => nameOf(child) === "mtd").map((td) => row(elementChildren(td).map(parseNode)))
        );
        const align = attribute(node, "columnalign").trim().split(/\s+/).filter(Boolean);
        // KaTeX emits aligned/alignat-style environments as a two-column
        // right/left table. We preserve the row/column alignment as a native
        // OMML matrix here because LibreOffice currently exposes empty eqArr
        // alignment marks as red placeholders; no text is flattened.
        return { type: "matrix", rows, align, aligned: rows.length > 1 && rows.every((r) => r.length === 2) && align[0] === "right" && align[1] === "left" };
      }
      case "menclose": {
        const notation = attribute(node, "notation").toLowerCase();
        const body = row(children.map(parseNode));
        return notation.includes("box") ? { type: "box", body } : body;
      }
      case "mstyle":
      case "mphantom":
      case "mpadded":
      case "merror":
      case "mtd":
      case "mtr":
        return row(children.map(parseNode));
      default:
        return row(children.map(parseNode));
    }
  }

  function runXml(text, normal = false) {
    if (text == null || text === "") return "";
    const props = normal ? "<m:rPr><m:nor/></m:rPr>" : "";
    return `<m:r>${props}<m:t xml:space="preserve">${xml(text)}</m:t></m:r>`;
  }

  function omml(node) {
    if (!node || node.type === "empty") return "";
    switch (node.type) {
      case "row":
        return node.children.map(omml).join("");
      case "run":
        return runXml(node.text, node.normal);
      case "space":
        return runXml(" ", true);
      case "frac":
        return `<m:f><m:fPr><m:type m:val="bar"/></m:fPr><m:num>${omml(node.numerator)}</m:num><m:den>${omml(node.denominator)}</m:den></m:f>`;
      case "radical":
        return `<m:rad><m:radPr><m:degHide m:val="${node.degree ? "0" : "1"}"/></m:radPr><m:deg>${omml(node.degree)}</m:deg><m:e>${omml(node.body)}</m:e></m:rad>`;
      case "sup":
        return `<m:sSup><m:e>${omml(node.base)}</m:e><m:sup>${omml(node.sup)}</m:sup></m:sSup>`;
      case "sub":
        return `<m:sSub><m:e>${omml(node.base)}</m:e><m:sub>${omml(node.sub)}</m:sub></m:sSub>`;
      case "subsup":
        return `<m:sSubSup><m:e>${omml(node.base)}</m:e><m:sub>${omml(node.sub)}</m:sub><m:sup>${omml(node.sup)}</m:sup></m:sSubSup>`;
      case "accent":
        return `<m:acc><m:accPr><m:chr m:val="${xml(node.mark)}"/></m:accPr><m:e>${omml(node.body)}</m:e></m:acc>`;
      case "delimiter":
        return `<m:d><m:dPr><m:begChr m:val="${xml(node.begin)}"/><m:endChr m:val="${xml(node.end)}"/><m:grow m:val="1"/></m:dPr><m:e>${omml(node.body)}</m:e></m:d>`;
      case "nary":
        return `<m:nary><m:naryPr><m:chr m:val="${xml(node.char)}"/><m:limLoc m:val="undOvr"/><m:grow m:val="1"/><m:subHide m:val="${node.sub ? "0" : "1"}"/><m:supHide m:val="${node.sup ? "0" : "1"}"/></m:naryPr><m:sub>${omml(node.sub)}</m:sub><m:sup>${omml(node.sup)}</m:sup><m:e>${omml(node.body)}</m:e></m:nary>`;
      case "limit-upper":
        return `<m:limUpp><m:e>${omml(node.base)}</m:e><m:lim>${omml(node.limit)}</m:lim></m:limUpp>`;
      case "limit-lower":
        return `<m:limLow><m:e>${omml(node.base)}</m:e><m:lim>${omml(node.limit)}</m:lim></m:limLow>`;
      case "eqArr": {
        const firstLeft = node.rows.map((cells) => cells[0]).find((cell) => omml(cell));
        const phantomLeft = firstLeft
          ? `<m:phant><m:phantPr><m:show m:val="0"/><m:zeroAsc m:val="0"/><m:zeroDesc m:val="0"/><m:zeroWid m:val="0"/></m:phantPr><m:e>${omml(firstLeft)}</m:e></m:phant>`
          : "";
        const rows = node.rows.map((cells) => {
          const left = omml(cells[0]) || phantomLeft;
          const right = omml(cells[1]);
          // m:aln is the OMML alignment point corresponding to TeX's '&'.
          // For rows with an empty left cell, a phantom of the first cell
          // reserves its width and prevents a visible empty-slot marker.
          return `<m:e>${left}<m:aln/>${right}</m:e>`;
        }).join("");
        return `<m:eqArr><m:eqArrPr><m:baseJc m:val="center"/><m:maxDist m:val="1"/><m:objDist m:val="1"/></m:eqArrPr>${rows}</m:eqArr>`;
      }
      case "matrix": {
        const columns = Math.max(1, ...node.rows.map((r) => r.length));
        const alignment = Array.from({ length: columns }, (_, i) => {
          const value = String(node.align[i] || "center").toLowerCase();
          return value === "right" ? "right" : value === "left" ? "left" : "center";
        });
        const mcs = alignment.map((jc) => `<m:mc><m:mcPr><m:count m:val="${node.rows.length}"/><m:mcJc m:val="${jc}"/></m:mcPr></m:mc>`).join("");
        const firstColumnSeed = node.aligned
          ? node.rows.map((r) => r[0]).find((cell) => omml(cell))
          : null;
        const phantomSeed = firstColumnSeed
          ? `<m:phant><m:phantPr><m:show m:val="0"/><m:zeroAsc m:val="0"/><m:zeroDesc m:val="0"/><m:zeroWid m:val="0"/></m:phantPr><m:e>${omml(firstColumnSeed)}</m:e></m:phant>`
          : "";
        const rows = node.rows.map((r) => {
          const cells = Array.from({ length: columns }, (_, i) => {
            const content = omml(r[i]);
            // For aligned equations, an empty first column reserves the width
            // of the first-row label invisibly. This keeps '=' aligned without
            // an empty-cell marker in LibreOffice.
            const fallback = node.aligned && i === 0 ? phantomSeed : runXml(" ", true);
            return `<m:e>${content || fallback}</m:e>`;
          }).join("");
          return `<m:mr>${cells}</m:mr>`;
        }).join("");
        return `<m:m><m:mPr><m:baseJc m:val="center"/><m:plcHide m:val="1"/><m:mcs>${mcs}</m:mcs></m:mPr>${rows}</m:m>`;
      }
      case "box":
        return `<m:borderBox><m:borderBoxPr><m:hideTop m:val="0"/><m:hideBot m:val="0"/><m:hideLeft m:val="0"/><m:hideRight m:val="0"/><m:strikeH m:val="0"/><m:strikeV m:val="0"/><m:strikeBLTR m:val="0"/><m:strikeTLBR m:val="0"/></m:borderBoxPr><m:e>${omml(node.body)}</m:e></m:borderBox>`;
      default:
        return "";
    }
  }

  function fromMathML(mathElement, display = false) {
    if (!mathElement || nameOf(mathElement) !== "math") return null;
    const ast = parseNode(mathElement);
    const body = omml(ast);
    if (!body) return null;
    return display
      ? `<m:oMathPara><m:oMath>${body}</m:oMath></m:oMathPara>`
      : `<m:oMath>${body}</m:oMath>`;
  }

  function getAlignedRows(mathElement) {
    if (!mathElement || nameOf(mathElement) !== "math") return null;
    const semantics = elementChildren(mathElement).find((child) => nameOf(child) === "semantics");
    const table = semantics && elementChildren(semantics).find((child) => nameOf(child) === "mtable");
    if (!table) return null;
    const alignment = attribute(table, "columnalign").trim().split(/\s+/);
    if (alignment[0] !== "right" || alignment[1] !== "left") return null;
    const rows = elementChildren(table).filter((child) => nameOf(child) === "mtr" || nameOf(child) === "mlabeledtr");
    if (!rows.length) return null;
    const converted = rows.map((tr) => {
      const cells = elementChildren(tr).filter((child) => nameOf(child) === "mtd");
      if (cells.length !== 2) return null;
      const leftAst = row(elementChildren(cells[0]).map(parseNode));
      const rightAst = row(elementChildren(cells[1]).map(parseNode));
      const rightChildren = rightAst?.type === "row" ? rightAst.children : [rightAst];
      const boxIndex = rightChildren.findIndex((item) => item?.type === "box");
      if (boxIndex >= 0) {
        const before = row(rightChildren.slice(0, boxIndex));
        const after = row(rightChildren.slice(boxIndex + 1));
        const box = rightChildren[boxIndex];
        return [omml(leftAst), omml(before) + omml(after), omml(box.body), true];
      }
      return [omml(leftAst), omml(rightAst), "", false];
    });
    return converted.some((rowCells) => !rowCells) ? null : converted;
  }

  // Gemini often keeps KaTeX's HTML layout while the hidden MathML branch is
  // empty. Reconstruct a semantic math tree from the rendered KaTeX classes so
  // DOCX can contain native OMML and PDF can use native MathML (not snapshots).
  function hasClass(node, name) { return Boolean(node?.classList?.contains(name)); }
  function directChildren(node) { return Array.from(node?.children || []); }
  function cleanKatexText(node) {
    return String(node?.textContent || "").replace(/[\u200b\u2060\ufeff]/g, "").trim();
  }
  function parseKatexRunText(node, normal = false) {
    const text = cleanKatexText(node);
    return text ? { type: "run", text, normal } : null;
  }
  function rowContent(rowNode) {
    if (!rowNode) return { type: "empty" };
    const nodes = directChildren(rowNode).filter(child =>
      !hasClass(child, "pstrut") && !hasClass(child, "katex-strut") &&
      !hasClass(child, "frac-line") && !hasClass(child, "vlist-s") &&
      !hasClass(child, "katex-overlay") && !hasClass(child, "accent-body")
    );
    return bindNaryOperands(nodes.map(parseKatexNode).filter(Boolean));
  }
  function katexVlistRows(node) {
    const vlist = node?.querySelector?.(":scope > .vlist-t > .vlist-r > .vlist") ||
      node?.querySelector?.(".vlist-t > .vlist-r > .vlist");
    return vlist ? directChildren(vlist).filter(child => !hasClass(child, "vlist-s")) : [];
  }
  function scriptRows(node) {
    const vlistT = node?.querySelector?.(":scope > .vlist-t");
    if (!vlistT) return [];
    const out = [];
    for (const vlistR of directChildren(vlistT).filter(el => hasClass(el, "vlist-r"))) {
      const vlist = directChildren(vlistR).find(el => hasClass(el, "vlist"));
      if (!vlist) continue;
      for (const rowNode of directChildren(vlist).filter(el => !hasClass(el, "vlist-s"))) {
        const style = rowNode.getAttribute("style") || "";
        const inset = style.match(/(?:^|;)\s*inset:\s*([^;]+)/i)?.[1] || "";
        const top = style.match(/(?:^|;)\s*top:\s*([^;]+)/i)?.[1] || inset.split(/\s+/)[0] || "0";
        const topPx = Number.parseFloat(top) || 0;
        out.push({ rowNode, top: topPx, ast: rowContent(rowNode) });
      }
    }
    return out;
  }
  function parseKatexScript(base, scriptNode) {
    const rows = scriptRows(scriptNode).filter(item => item.ast && item.ast.type !== "empty");
    if (!rows.length) return base;
    let sup = null, sub = null;
    if (rows.length === 1) {
      if (rows[0].top < -1) sup = rows[0].ast;
      else sub = rows[0].ast;
    } else {
      const sorted = [...rows].sort((a,b) => a.top - b.top);
      sup = sorted[0].ast;
      sub = sorted[sorted.length - 1].ast;
    }
    if (base?.type === "run" && NARY.has(base.text)) return { type: "nary", char: base.text, sub, sup, body: { type: "empty" } };
    if (sup && sub) return { type: "subsup", base, sub, sup };
    if (sup) return { type: "sup", base, sup };
    if (sub) return { type: "sub", base, sub };
    return base;
  }
  function parseKatexFraction(node) {
    const rows = katexVlistRows(node);
    const contentRows = rows.filter(rowNode => !rowNode.querySelector?.(".frac-line"));
    if (contentRows.length < 2) return null;
    return {
      type: "frac",
      numerator: rowContent(contentRows[0]),
      denominator: rowContent(contentRows[contentRows.length - 1])
    };
  }
  function parseKatexMatrix(node) {
    const columns = directChildren(node).filter(child => hasClass(child, "col-align-r") || hasClass(child, "col-align-l"));
    const right = columns.find(child => hasClass(child, "col-align-r"));
    const left = columns.find(child => hasClass(child, "col-align-l"));
    if (!right || !left) return null;
    const leftRows = katexVlistRows(right);
    const rightRows = katexVlistRows(left);
    if (!leftRows.length || leftRows.length !== rightRows.length) return null;
    const hasFboxInColumn = Boolean(left.querySelector?.(".fbox") || right.querySelector?.(".fbox"));
    const rows = leftRows.map((leftRow, index) => {
      const leftAst = rowContent(leftRow);
      const rightAst = rowContent(rightRows[index]);
      let rightChildren = rightAst?.type === "row" ? [...rightAst.children] : (rightAst?.type === "empty" ? [] : [rightAst]);
      const boxIndex = rightChildren.findIndex(item => item?.type === "box");
      // KaTeX paints \boxed as a separate stretchy glyph row beside the final
      // formula row. It is column-level evidence, so box only the final value.
      if (hasFboxInColumn && index === rightRows.length - 1 && boxIndex < 0 && rightChildren.length) {
        let last = rightChildren.length - 1;
        while (last > 0 && rightChildren[last]?.type === "run" && rightChildren[last].text === " ") last--;
        const boxed = rightChildren[last];
        rightChildren.splice(last, 1, { type: "box", body: boxed });
      }
      return [leftAst, row(rightChildren)];
    });
    return { type: "matrix", rows, align: ["right", "left"], aligned: true };
  }
  function parseKatexNode(node) {
    if (!node || node.nodeType !== 1) return null;
    const cls = node.classList || { contains: () => false };
    // Pure KaTeX layout nodes have no semantic content of their own.
    if (["katex-strut", "pstrut", "vlist-s", "katex-overlay", "frac-line", "nulldelimiter", "delimsizing"].some(name => cls.contains(name))) return null;
    if (cls.contains("mspace")) {
      const style = node.getAttribute("style") || "";
      const direct = (side) => Number.parseFloat(style.match(new RegExp(`(?:^|;)\\s*margin-${side}:\\s*(-?[\\d.]+)px`, "i"))?.[1] || "0");
      const shorthand = style.match(/(?:^|;)\s*margin\s*:\s*([^;]+)/i)?.[1]?.trim().split(/\s+/) || [];
      const values = shorthand.map(value => Number.parseFloat(value) || 0);
      let shortTop = 0, shortRight = 0, shortBottom = 0, shortLeft = 0;
      if (values.length === 1) [shortTop, shortRight, shortBottom, shortLeft] = [values[0], values[0], values[0], values[0]];
      else if (values.length === 2) [shortTop, shortRight, shortBottom, shortLeft] = [values[0], values[1], values[0], values[1]];
      else if (values.length === 3) [shortTop, shortRight, shortBottom, shortLeft] = [values[0], values[1], values[2], values[1]];
      else if (values.length >= 4) [shortTop, shortRight, shortBottom, shortLeft] = values.slice(0, 4);
      const ml = direct("left") || shortLeft;
      const mr = direct("right") || shortRight;
      const fontSize = Number.parseFloat(style.match(/font-size:\s*([\d.]+)px/i)?.[1] || "20");
      const widthEm = Math.max(0, Math.min(0.6, (ml + mr) / Math.max(1, fontSize)));
      return widthEm > 0.025 ? { type: "space", widthEm } : null;
    }
    if (cls.contains("mfrac")) return parseKatexFraction(node);
    if (cls.contains("mtable")) return parseKatexMatrix(node);
    if (cls.contains("fbox")) return null;
    if (cls.contains("msupsub")) return null; // consumed by its .mop/.mord base
    if (cls.contains("mop")) {
      const opSymbol = directChildren(node).find(child => hasClass(child, "op-symbol"));
      if (opSymbol) {
        const char = cleanKatexText(opSymbol);
        const scriptNode = directChildren(node).find(child => hasClass(child, "msupsub"));
        const base = { type: "run", text: char, normal: false };
        return scriptNode ? parseKatexScript(base, scriptNode) : (NARY.has(char) ? { type: "nary", char, sub: null, sup: null, body: { type: "empty" } } : base);
      }
      return parseKatexRunText(node, true);
    }
    if (cls.contains("katex-accent")) {
      const rows = katexVlistRows(node);
      const body = rows.length ? rowContent(rows[0]) : parseKatexRunText(node);
      return body && body.type !== "empty" ? { type: "accent", mark: "˙", body } : null;
    }
    if (cls.contains("mtight") && !node.querySelector?.(".mord,.mop,.mbin,.mrel,.mopen,.mclose")) return parseKatexRunText(node);
    const scriptNode = directChildren(node).find(child => hasClass(child, "msupsub"));
    const meaningful = directChildren(node).filter(child =>
      !["katex-strut", "pstrut", "vlist-s", "msupsub"].some(name => hasClass(child, name)) &&
      !hasClass(child, "katex-overlay") && !hasClass(child, "accent-body") && !hasClass(child, "fbox")
    );
    let parsedChildren = meaningful.map(parseKatexNode).filter(Boolean);
    let base;
    if (parsedChildren.length) base = bindNaryOperands(parsedChildren);
    else {
      const text = cleanKatexText(node);
      if (!text) return null;
      const isNormal = cls.contains("mrel") || cls.contains("mbin") || cls.contains("mopen") || cls.contains("mclose") || cls.contains("mpunct") || cls.contains("mop");
      base = { type: "run", text, normal: isNormal };
    }
    if (scriptNode) base = parseKatexScript(base, scriptNode);
    return base;
  }
  function katexRootAst(katexRoot) {
    if (!katexRoot?.querySelector) return null;
    const table = katexRoot.querySelector(".katex-html .mtable");
    if (table) return parseKatexMatrix(table);
    const bases = Array.from(katexRoot.querySelectorAll(":scope > .katex-html > .katex-base"));
    if (!bases.length) return null;
    const children = [];
    for (const base of bases) {
      for (const child of directChildren(base)) {
        if (hasClass(child, "katex-strut")) continue;
        const parsed = parseKatexNode(child);
        if (parsed) children.push(parsed);
      }
    }
    return bindNaryOperands(children);
  }
  function katexAlignedRows(katexRoot) {
    const ast = katexRootAst(katexRoot);
    if (!ast || ast.type !== "matrix" || !ast.aligned) return null;
    return ast.rows.map(cells => {
      const left = omml(cells[0]);
      const rightAst = cells[1];
      const rightChildren = rightAst?.type === "row" ? rightAst.children : (rightAst ? [rightAst] : []);
      const box = rightChildren.find(item => item?.type === "box");
      if (box) {
        const before = row(rightChildren.slice(0, rightChildren.indexOf(box)));
        const after = row(rightChildren.slice(rightChildren.indexOf(box) + 1));
        return [left, omml(before) + omml(after), omml(box.body), true];
      }
      return [left, omml(rightAst), "", false];
    });
  }
  function fromKatexHtml(katexRoot, display = false) {
    const ast = katexRootAst(katexRoot);
    const body = omml(ast);
    if (!body) return null;
    return display ? `<m:oMathPara><m:oMath>${body}</m:oMath></m:oMathPara>` : `<m:oMath>${body}</m:oMath>`;
  }
  function mathmlFromAst(node) {
    if (!node || node.type === "empty") return "";
    switch (node.type) {
      case "row": return `<mrow>${node.children.map(mathmlFromAst).join("")}</mrow>`;
      case "space": return `<mspace width="${Math.max(0.025, Math.min(0.6, Number(node.widthEm) || 0.16)).toFixed(3)}em"/>`;
      case "run": {
        if (node.text === " ") return '<mspace width="0.16em"/>';
        const letters = /^[\p{L}]+$/u.test(node.text);
        const tag = /^\d+(?:\.\d+)?$/.test(node.text) ? "mn" : ((letters && !node.normal) || (letters && node.normal) ? "mi" : "mo");
        return `<${tag}${node.normal && tag === "mi" ? ' mathvariant="normal"' : ""}>${xml(node.text)}</${tag}>`;
      }
      case "frac": return `<mfrac>${mathmlFromAst(node.numerator)}${mathmlFromAst(node.denominator)}</mfrac>`;
      case "radical": return node.degree ? `<mroot>${mathmlFromAst(node.body)}${mathmlFromAst(node.degree)}</mroot>` : `<msqrt>${mathmlFromAst(node.body)}</msqrt>`;
      case "sup": return `<msup>${mathmlFromAst(node.base)}${mathmlFromAst(node.sup)}</msup>`;
      case "sub": return `<msub>${mathmlFromAst(node.base)}${mathmlFromAst(node.sub)}</msub>`;
      case "subsup": return `<msubsup>${mathmlFromAst(node.base)}${mathmlFromAst(node.sub)}${mathmlFromAst(node.sup)}</msubsup>`;
      case "accent": return `<mover accent="true">${mathmlFromAst(node.body)}<mo>${xml(node.mark || "˙")}</mo></mover>`;
      case "delimiter": return `<mrow><mo fence="true" stretchy="true">${xml(node.begin)}</mo>${mathmlFromAst(node.body)}<mo fence="true" stretchy="true">${xml(node.end)}</mo></mrow>`;
      case "nary": {
        const op = `<mo largeop="true" movablelimits="false">${xml(node.char)}</mo>`;
        const sub = node.sub ? mathmlFromAst(node.sub) : "<none/>";
        const sup = node.sup ? mathmlFromAst(node.sup) : "<none/>";
        let nary = node.sub && node.sup ? `<munderover>${op}${sub}${sup}</munderover>` : node.sub ? `<munder>${op}${sub}</munder>` : node.sup ? `<mover>${op}${sup}</mover>` : op;
        return `<mrow>${nary}${mathmlFromAst(node.body)}</mrow>`;
      }
      case "matrix": return `<mtable columnalign="right left" rowspacing="0.42em" columnspacing="0.34em">${node.rows.map(cells => `<mtr><mtd>${mathmlFromAst(cells[0])}</mtd><mtd>${mathmlFromAst(cells[1])}</mtd></mtr>`).join("")}</mtable>`;
      case "box": return `<menclose notation="box">${mathmlFromAst(node.body)}</menclose>`;
      default: return "";
    }
  }
  function toMathMLFromKatexHtml(katexRoot, display = false) {
    const ast = katexRootAst(katexRoot);
    const body = mathmlFromAst(ast);
    if (!body) return null;
    return `<math xmlns="http://www.w3.org/1998/Math/MathML" display="${display ? "block" : "inline"}">${body}</math>`;
  }

  function getTexAnnotation(mathElement) {
    if (!mathElement?.querySelector) return "";
    const annotation = mathElement.querySelector('semantics > annotation[encoding="application/x-tex"], semantics > annotation[encoding="application/tex"]');
    return String(annotation?.textContent || "").trim();
  }

  globalThis.ChatGPTMath = Object.freeze({
    fromMathML,
    getAlignedRows,
    getTexAnnotation,
    parseMathML: parseNode,
    fromKatexHtml,
    getKatexAlignedRows: katexAlignedRows,
    toMathMLFromKatexHtml
  });
})();
