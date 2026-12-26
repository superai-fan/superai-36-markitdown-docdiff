import type { SupportedFormat } from '../types/docdiff';

export function detectFormatFromFilename(filename: string): SupportedFormat {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'md';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.docx')) return 'docx';
  return 'txt';
}

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function escapeMdCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const normalized = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell);
  if (row.some((c) => c.trim().length > 0)) {
    rows.push(row);
  }
  return rows;
}

export function csvToMarkdown(csvText: string, title?: string): string {
  const rows = parseCsvRows(csvText);
  if (rows.length === 0) return '';

  const colCount = Math.max(...rows.map((r) => r.length));
  const padded = rows.map((r) => {
    const copy = [...r];
    while (copy.length < colCount) copy.push('');
    return copy.map(escapeMdCell);
  });

  const header = padded[0];
  const divider = header.map(() => '---');
  const body = padded.slice(1);

  const lines: string[] = [];
  if (title) {
    lines.push(`# ${title}`, '');
  }
  lines.push(`| ${header.join(' | ')} |`);
  lines.push(`| ${divider.join(' | ')} |`);
  for (const r of body) {
    lines.push(`| ${r.join(' | ')} |`);
  }
  return lines.join('\n');
}

function renderJsonValue(value: unknown, depth: number): string {
  if (value === null || value === undefined) return '`null`';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return '（空列表）';
    const allObjects = value.every(
      (item) => typeof item === 'object' && item !== null && !Array.isArray(item)
    );
    if (allObjects) {
      const keys = Array.from(
        new Set(value.flatMap((item) => Object.keys(item as Record<string, unknown>)))
      );
      if (keys.length > 0 && keys.length <= 8) {
        const header = `| ${keys.map(escapeMdCell).join(' | ')} |`;
        const sep = `| ${keys.map(() => '---').join(' | ')} |`;
        const body = value.map((item) => {
          const rec = item as Record<string, unknown>;
          return `| ${keys.map((k) => escapeMdCell(String(rec[k] ?? ''))).join(' | ')} |`;
        });
        return [header, sep, ...body].join('\n');
      }
    }
    return value
      .map((item) => {
        if (typeof item === 'object' && item !== null) {
          return `- ${JSON.stringify(item)}`;
        }
        return `- ${String(item)}`;
      })
      .join('\n');
  }

  const obj = value as Record<string, unknown>;
  const entries = Object.entries(obj);
  if (entries.length === 0) return '（空对象）';
  const headingPrefix = '#'.repeat(Math.min(depth + 1, 6));
  const blocks: string[] = [];
  for (const [k, v] of entries) {
    if (typeof v === 'object' && v !== null) {
      blocks.push(`${headingPrefix} ${k}\n\n${renderJsonValue(v, depth + 1)}`);
    } else {
      blocks.push(`- **${k}**：${renderJsonValue(v, depth + 1)}`);
    }
  }
  return blocks.join('\n\n');
}

export function jsonToMarkdown(jsonText: string, title?: string): string {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    const body = renderJsonValue(parsed, 1);
    return normalizeNewlines(title ? `# ${title}\n\n${body}` : body);
  } catch {
    return normalizeNewlines(`\`\`\`json\n${jsonText.trim()}\n\`\`\``);
  }
}

function htmlNodeToMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent || '').replace(/\s+/g, ' ');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'script' || tag === 'style' || tag === 'noscript') {
    return '';
  }

  const childrenText = () =>
    Array.from(el.childNodes)
      .map((child) => htmlNodeToMarkdown(child))
      .join('');

  switch (tag) {
    case 'h1':
      return `\n# ${childrenText().trim()}\n\n`;
    case 'h2':
      return `\n## ${childrenText().trim()}\n\n`;
    case 'h3':
      return `\n### ${childrenText().trim()}\n\n`;
    case 'h4':
      return `\n#### ${childrenText().trim()}\n\n`;
    case 'h5':
      return `\n##### ${childrenText().trim()}\n\n`;
    case 'h6':
      return `\n###### ${childrenText().trim()}\n\n`;
    case 'p':
    case 'div':
    case 'section':
    case 'article': {
      const inner = childrenText().trim();
      return inner ? `\n${inner}\n\n` : '';
    }
    case 'br':
      return '\n';
    case 'hr':
      return '\n---\n\n';
    case 'strong':
    case 'b': {
      const inner = childrenText().trim();
      return inner ? `**${inner}**` : '';
    }
    case 'em':
    case 'i': {
      const inner = childrenText().trim();
      return inner ? `*${inner}*` : '';
    }
    case 'code': {
      const inner = (el.textContent || '').trim();
      return inner ? `\`${inner}\`` : '';
    }
    case 'pre': {
      const inner = (el.textContent || '').trim();
      return `\n\`\`\`\n${inner}\n\`\`\`\n\n`;
    }
    case 'blockquote': {
      const inner = childrenText()
        .trim()
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n');
      return `\n${inner}\n\n`;
    }
    case 'a': {
      const href = el.getAttribute('href') || '';
      const label = childrenText().trim() || href;
      return href ? `[${label}](${href})` : label;
    }
    case 'ul': {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === 'li')
        .map((li) => `- ${htmlNodeToMarkdown(li).trim()}`);
      return `\n${items.join('\n')}\n\n`;
    }
    case 'ol': {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === 'li')
        .map((li, idx) => `${idx + 1}. ${htmlNodeToMarkdown(li).trim()}`);
      return `\n${items.join('\n')}\n\n`;
    }
    case 'li':
      return childrenText().trim();
    case 'table': {
      const trs = Array.from(el.querySelectorAll('tr'));
      if (trs.length === 0) return '';
      const matrix = trs.map((tr) =>
        Array.from(tr.querySelectorAll('th,td')).map((cell) =>
          escapeMdCell(cell.textContent || '')
        )
      );
      const cols = Math.max(...matrix.map((r) => r.length));
      if (cols === 0) return '';
      const normalized = matrix.map((r) => {
        const copy = [...r];
        while (copy.length < cols) copy.push('');
        return copy;
      });
      const header = `| ${normalized[0].join(' | ')} |`;
      const sep = `| ${normalized[0].map(() => '---').join(' | ')} |`;
      const body = normalized.slice(1).map((r) => `| ${r.join(' | ')} |`);
      return `\n${[header, sep, ...body].join('\n')}\n\n`;
    }
    default:
      return childrenText();
  }
}

export function htmlToMarkdown(htmlText: string): string {
  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlText, 'text/html');
    const body = doc.body || doc.documentElement;
    return normalizeNewlines(htmlNodeToMarkdown(body));
  }
  // Minimal regex fallback for non-DOM environments
  const stripped = htmlText
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return normalizeNewlines(stripped);
}

/**
 * Pure TypeScript offline DOCX reader using native ZIP parsing + DecompressionStream('deflate-raw')
 * for word/document.xml. Zero WASM, zero external dependencies.
 */
async function extractZipEntryUtf8(buffer: ArrayBuffer, targetName: string): Promise<string | null> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('utf-8');

  // Find End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return null;

  const cdEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  for (let idx = 0; idx < cdEntries; idx++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const entryName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (entryName !== targetName) continue;

    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) return null;
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize);

    if (compressionMethod === 0) {
      return decoder.decode(compressed);
    }
    if (compressionMethod === 8 && typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(compressed);
      writer.close();
      const chunks: Uint8Array[] = [];
      const reader = ds.readable.getReader();
      for (;;) {
        const res = await reader.read();
        if (res.done) break;
        chunks.push(res.value);
      }
      const total = chunks.reduce((sum, c) => sum + c.length, 0);
      const out = new Uint8Array(total);
      let pos = 0;
      for (const c of chunks) {
        out.set(c, pos);
        pos += c.length;
      }
      return decoder.decode(out);
    }
    return null;
  }

  return null;
}

export function docxXmlToMarkdown(xmlText: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const body = doc.getElementsByTagName('w:body')[0] || doc.documentElement;
  const blocks: string[] = [];

  for (const child of Array.from(body.childNodes)) {
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    const localName = el.localName || el.tagName.split(':').pop() || '';

    if (localName === 'p') {
      const styleEl = el.getElementsByTagName('w:pStyle')[0];
      const styleVal = styleEl?.getAttribute('w:val') || styleEl?.getAttribute('val') || '';
      const textNodes = Array.from(el.getElementsByTagName('w:t'));
      const text = textNodes.map((n) => n.textContent || '').join('').trim();
      if (!text) continue;

      const headingMatch = styleVal.match(/Heading(\d)|标题\s*(\d)/i);
      if (headingMatch) {
        const level = Math.min(Number(headingMatch[1] || headingMatch[2] || 1), 6);
        blocks.push(`${'#'.repeat(level)} ${text}`);
      } else {
        blocks.push(text);
      }
    } else if (localName === 'tbl') {
      const rows = Array.from(el.getElementsByTagName('w:tr'));
      const matrix = rows.map((tr) =>
        Array.from(tr.getElementsByTagName('w:tc')).map((tc) => {
          const cellText = Array.from(tc.getElementsByTagName('w:t'))
            .map((t) => t.textContent || '')
            .join('');
          return escapeMdCell(cellText);
        })
      );
      if (matrix.length > 0) {
        const cols = Math.max(...matrix.map((r) => r.length));
        const normalized = matrix.map((r) => {
          const c = [...r];
          while (c.length < cols) c.push('');
          return c;
        });
        const tableLines = [
          `| ${normalized[0].join(' | ')} |`,
          `| ${normalized[0].map(() => '---').join(' | ')} |`,
          ...normalized.slice(1).map((r) => `| ${r.join(' | ')} |`),
        ];
        blocks.push(tableLines.join('\n'));
      }
    }
  }

  return normalizeNewlines(blocks.join('\n\n'));
}

export async function convertDocxBufferToMarkdown(buffer: ArrayBuffer): Promise<string> {
  const xml = await extractZipEntryUtf8(buffer, 'word/document.xml');
  if (!xml) {
    throw new Error('未能解析 DOCX 文档内容，请确认文件未加密且格式完整，或连接本地解析服务处理。');
  }
  return docxXmlToMarkdown(xml);
}

export function convertTextToMarkdown(
  content: string,
  format: SupportedFormat,
  filename?: string
): string {
  const baseTitle = filename ? filename.replace(/\.[^.]+$/, '') : undefined;
  switch (format) {
    case 'md':
      return normalizeNewlines(content);
    case 'txt':
      return normalizeNewlines(content);
    case 'html':
      return htmlToMarkdown(content);
    case 'csv':
      return csvToMarkdown(content, baseTitle);
    case 'json':
      return jsonToMarkdown(content, baseTitle);
    case 'docx':
      return normalizeNewlines(content);
  }
}
