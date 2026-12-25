import type { InlineNode, MarkdownDetectionResult, MdBlockNode, TableAlign } from './types';

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/**
 * Validates URLs strictly to block javascript:, vbscript:, data:, and malformed schemes.
 */
export function sanitizeUrl(raw: string): { href: string; safe: boolean } {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { href: '#', safe: false };

  // Strip control characters and whitespace tricks before parsing
  const cleaned = trimmed.replace(/[\u0000-\u001F\u007F]/g, '');

  // Safe relative anchors and root-relative paths
  if (cleaned.startsWith('#') || (cleaned.startsWith('/') && !cleaned.startsWith('//'))) {
    return { href: cleaned, safe: true };
  }

  try {
    const parsed = new URL(cleaned);
    if (ALLOWED_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return { href: parsed.toString(), safe: true };
    }
    return { href: '#', safe: false };
  } catch {
    // Reject protocol-relative or ambiguous executable strings
    if (cleaned.includes(':') || cleaned.startsWith('//')) {
      return { href: '#', safe: false };
    }
    return { href: cleaned, safe: true };
  }
}

/**
 * Auto-detect whether pasted text contains Markdown syntax worth converting into structured elements.
 */
export function detectMarkdownSyntax(text: string): MarkdownDetectionResult {
  if (!text || !text.trim()) {
    return { hasMarkdown: false, score: 0, features: [] };
  }
  const features: string[] = [];
  let score = 0;

  if (/^#{1,6}\s+.+/m.test(text)) {
    features.push('Headings');
    score += 2;
  }
  if (/```[\s\S]*?```/m.test(text)) {
    features.push('Code blocks');
    score += 3;
  }
  if (/^\|.+\|\s*\n\|[\s:|-]+\|/m.test(text)) {
    features.push('Tables');
    score += 3;
  }
  if (/^>\s+.+/m.test(text)) {
    features.push('Blockquotes');
    score += 2;
  }
  if (/^(\s*[-*+]|\s*\d+\.)\s+.+/m.test(text)) {
    features.push('Lists');
    score += 2;
  }
  if (/\*\*[^*\n]+\*\*|__[^_\n]+__/.test(text)) {
    features.push('Bold');
    score += 1;
  }
  if (/(^|[^*])\*[^*\n]+\*([^*]|$)/.test(text)) {
    features.push('Italic');
    score += 1;
  }
  if (/`[^`\n]+`/.test(text)) {
    features.push('Inline code');
    score += 1;
  }
  if (/\[[^\]]+\]\([^)]+\)/.test(text)) {
    features.push('Links');
    score += 2;
  }
  if (/^(\s*[-*_]){3,}\s*$/m.test(text)) {
    features.push('Dividers');
    score += 1;
  }

  return { hasMarkdown: score >= 2, score, features };
}

/**
 * Safe inline Markdown tokenizer -> InlineNode[].
 * Never interprets raw HTML tags; HTML characters stay literal text nodes for safe React rendering.
 */
export function parseInline(input: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let i = 0;
  let buffer = '';

  const flushText = () => {
    if (buffer) {
      nodes.push({ type: 'text', value: buffer });
      buffer = '';
    }
  };

  while (i < input.length) {
    // 1. Inline code: `...`
    if (input[i] === '`') {
      const end = input.indexOf('`', i + 1);
      if (end !== -1) {
        flushText();
        nodes.push({ type: 'code', value: input.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    // 2. Link: [label](url)
    if (input[i] === '[') {
      const closeBracket = input.indexOf(']', i + 1);
      if (closeBracket !== -1 && input[closeBracket + 1] === '(') {
        const closeParen = input.indexOf(')', closeBracket + 2);
        if (closeParen !== -1) {
          flushText();
          const labelStr = input.slice(i + 1, closeBracket);
          const urlRaw = input.slice(closeBracket + 2, closeParen).trim();
          const { href, safe } = sanitizeUrl(urlRaw);
          nodes.push({
            type: 'link',
            href,
            label: parseInline(labelStr),
            blocked: !safe,
          });
          i = closeParen + 1;
          continue;
        }
      }
    }

    // 3. Bold+Italic: ***...***
    if (input.startsWith('***', i) || input.startsWith('___', i)) {
      const delim = input.slice(i, i + 3);
      const end = input.indexOf(delim, i + 3);
      if (end !== -1 && end > i + 3) {
        flushText();
        nodes.push({
          type: 'strong',
          children: [{ type: 'em', children: parseInline(input.slice(i + 3, end)) }],
        });
        i = end + 3;
        continue;
      }
    }

    // 4. Bold: **...** or __...__
    if (input.startsWith('**', i) || input.startsWith('__', i)) {
      const delim = input.slice(i, i + 2);
      const end = input.indexOf(delim, i + 2);
      if (end !== -1 && end > i + 2) {
        flushText();
        nodes.push({ type: 'strong', children: parseInline(input.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }

    // 5. Italic: *...* or _..._
    if ((input[i] === '*' || input[i] === '_') && input[i + 1] !== ' ') {
      const delim = input[i];
      const end = input.indexOf(delim, i + 1);
      if (end !== -1 && end > i + 1 && input[end - 1] !== ' ') {
        // Avoid breaking snake_case words like foo_bar_baz
        const prevChar = i > 0 ? input[i - 1] : ' ';
        if (delim === '_' && /[a-zA-Z0-9]/.test(prevChar)) {
          buffer += input[i];
          i++;
          continue;
        }
        flushText();
        nodes.push({ type: 'em', children: parseInline(input.slice(i + 1, end)) });
        i = end + 1;
        continue;
      }
    }

    buffer += input[i];
    i++;
  }

  flushText();
  return nodes;
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((c) => c.trim());
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') && !trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function parseTableAlignments(line: string): TableAlign[] {
  return splitTableRow(line).map((c) => {
    const left = c.startsWith(':');
    const right = c.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });
}

function isHrLine(line: string): boolean {
  return /^\s*(?:-\s*){3,}$|^\s*(?:\*\s*){3,}$|^\s*(?:_\s*){3,}$/.test(line);
}

/**
 * Pure, safe Markdown -> Block AST parser supporting:
 * Headings (H1-H6), paragraphs, inline formatting, links, blockquotes,
 * ordered/unordered lists, fenced code blocks, horizontal rules, and GFM tables.
 */
export function parseMarkdown(source: string, idPrefix = 'b'): MdBlockNode[] {
  const lines = source.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const blocks: MdBlockNode[] = [];
  let i = 0;
  let seq = 0;

  const nextId = () => `${idPrefix}_${seq++}`;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (!line.trim()) {
      i++;
      continue;
    }

    // 1. Fenced code block
    const fenceMatch = line.match(/^\s*```([a-zA-Z0-9_+-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || '';
      const codeLines: string[] = [];
      const start = i;
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // consume closing fence
      blocks.push({
        id: nextId(),
        type: 'code_block',
        lang,
        value: codeLines.join('\n'),
        raw: lines.slice(start, i).join('\n'),
      });
      continue;
    }

    // 2. Horizontal rule
    if (isHrLine(line)) {
      blocks.push({ id: nextId(), type: 'hr', raw: line });
      i++;
      continue;
    }

    // 3. Heading (H1 - H6)
    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      const content = headingMatch[2].replace(/\s+#+\s*$/, '').trim();
      blocks.push({
        id: nextId(),
        type: 'heading',
        level,
        children: parseInline(content),
        raw: line,
      });
      i++;
      continue;
    }

    // 4. Table (header row + separator row)
    if (line.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1])) {
      const start = i;
      const headers = splitTableRow(line).map((cell) => parseInline(cell));
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2;
      const rows: InlineNode[][][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        const cells = splitTableRow(lines[i]);
        const normalized = headers.map((_, colIdx) => parseInline(cells[colIdx] || ''));
        rows.push(normalized);
        i++;
      }
      blocks.push({
        id: nextId(),
        type: 'table',
        headers,
        alignments,
        rows,
        raw: lines.slice(start, i).join('\n'),
      });
      continue;
    }

    // 5. Blockquote
    if (/^\s*>\s?/.test(line)) {
      const start = i;
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      const qid = nextId();
      blocks.push({
        id: qid,
        type: 'blockquote',
        children: parseMarkdown(quoteLines.join('\n'), `${qid}_q`),
        raw: lines.slice(start, i).join('\n'),
      });
      continue;
    }

    // 6. Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const start = i;
      const items: InlineNode[][] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(parseInline(lines[i].replace(/^\s*[-*+]\s+/, '').trim()));
        i++;
      }
      blocks.push({
        id: nextId(),
        type: 'list',
        ordered: false,
        items,
        raw: lines.slice(start, i).join('\n'),
      });
      continue;
    }

    // 7. Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const start = i;
      const items: InlineNode[][] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(parseInline(lines[i].replace(/^\s*\d+[.)]\s+/, '').trim()));
        i++;
      }
      blocks.push({
        id: nextId(),
        type: 'list',
        ordered: true,
        items,
        raw: lines.slice(start, i).join('\n'),
      });
      continue;
    }

    // 8. Paragraph (collect contiguous non-special lines)
    const start = i;
    const pLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*```/.test(lines[i]) &&
      !isHrLine(lines[i]) &&
      !/^#{1,6}\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1]))
    ) {
      pLines.push(lines[i].trim());
      i++;
    }
    if (pLines.length > 0) {
      blocks.push({
        id: nextId(),
        type: 'paragraph',
        children: parseInline(pLines.join(' ')),
        raw: lines.slice(start, i).join('\n'),
      });
    } else {
      i++;
    }
  }

  return blocks;
}

export function extractPlainTextFromInline(nodes: InlineNode[]): string {
  return nodes
    .map((n) => {
      if (n.type === 'text' || n.type === 'code') return n.value;
      if (n.type === 'link') return extractPlainTextFromInline(n.label);
      return extractPlainTextFromInline(n.children);
    })
    .join('');
}

export function escapeHtml(str: string): string {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function inlineToSafeHtml(nodes: InlineNode[]): string {
  return nodes
    .map((n) => {
      if (n.type === 'text') return escapeHtml(n.value);
      if (n.type === 'code') return `<code>${escapeHtml(n.value)}</code>`;
      if (n.type === 'strong') return `<strong>${inlineToSafeHtml(n.children)}</strong>`;
      if (n.type === 'em') return `<em>${inlineToSafeHtml(n.children)}</em>`;
      if (n.type === 'link') {
        if (n.blocked) return `<span>${inlineToSafeHtml(n.label)}</span>`;
        return `<a href="${escapeHtml(n.href)}" rel="noopener noreferrer">${inlineToSafeHtml(n.label)}</a>`;
      }
      return '';
    })
    .join('');
}

/**
 * Generates sanitized HTML export from parsed AST (never passes raw user HTML through).
 */
export function blocksToSafeHtml(blocks: MdBlockNode[]): string {
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'heading':
          return `<h${b.level}>${inlineToSafeHtml(b.children)}</h${b.level}>`;
        case 'paragraph':
          return `<p>${inlineToSafeHtml(b.children)}</p>`;
        case 'hr':
          return '<hr />';
        case 'code_block':
          return `<pre><code>${escapeHtml(b.value)}</code></pre>`;
        case 'blockquote':
          return `<blockquote>${blocksToSafeHtml(b.children)}</blockquote>`;
        case 'list': {
          const tag = b.ordered ? 'ol' : 'ul';
          const items = b.items.map((it) => `<li>${inlineToSafeHtml(it)}</li>`).join('');
          return `<${tag}>${items}</${tag}>`;
        }
        case 'table': {
          const head = `<thead><tr>${b.headers
            .map((h, i) => `<th style="text-align:${b.alignments[i] || 'left'}">${inlineToSafeHtml(h)}</th>`)
            .join('')}</tr></thead>`;
          const body = `<tbody>${b.rows
            .map(
              (r) =>
                `<tr>${r
                  .map((c, i) => `<td style="text-align:${b.alignments[i] || 'left'}">${inlineToSafeHtml(c)}</td>`)
                  .join('')}</tr>`
            )
            .join('')}</tbody>`;
          return `<table>${head}${body}</table>`;
        }
      }
    })
    .join('\n');
}

export const SAMPLE_MARKDOWN = `# FICHERO_6181 Field Spec

Concise hardware notes for **50 mm thermal label rolls**. Supports *italic emphasis*, \`inline code\`, [protocol reference](https://example.com/spec), and custom per-element styling.

## Key Capabilities

- Maximum print head width: **1648 dots (50 mm)**
- Supported dithering: \`threshold\` and \`floyd\`
- Density command range: **1 through 10**

> High burn density paired with slow feed speed increases dot spread on coated receipt stock.

### Command Reference

| Command | Bytes | Purpose |
| :--- | :---: | ---: |
| Density | \`10 FF 10 00 <d>\` | Burn level |
| Speed | \`10 FF 40\` | Feed rate |
| Battery | \`10 FF 50 F1\` | Charge % |

\`\`\`txt
GS v 0 payload:
1D 76 30 00 xL xH yL yH <packed 1-bit rows>
\`\`\`

---

1. Drop a \`.md\` or \`.txt\` file into the editor pane.
2. Adjust typography, spacing, colors, or accent bars live.
3. Click any rendered element to override its style individually.
`;
