import type { DiffRow, DiffSummary, InlineToken, RiskRule } from '../types/docdiff';
import { getHighestRisk, scanRiskKeywords } from './riskRules';

/**
 * Tokenize a line into granular units suitable for Chinese + English + numbers:
 * - English words or numbers stay grouped (e.g., "45", "15%", "MarkItDown")
 * - Whitespace runs stay grouped
 * - Each CJK character or punctuation symbol is its own token for surgical diff precision
 */
export function tokenizeText(text: string): string[] {
  if (!text) return [];
  const tokens: string[] = [];
  const pattern = /[A-Za-z0-9]+(?:[._%-][A-Za-z0-9]+)*|\s+|./gu;
  let match: RegExpExecArray | null = pattern.exec(text);
  while (match !== null) {
    tokens.push(match[0]);
    match = pattern.exec(text);
  }
  return tokens;
}

interface RawOp<T> {
  type: 'equal' | 'delete' | 'insert';
  value: T;
}

/**
 * Real Longest Common Subsequence (LCS) dynamic programming diff.
 * Trims common prefix & suffix first for speed and handles large inputs safely.
 */
export function computeLcsOps<T>(a: T[], b: T[]): RawOp<T>[] {
  let start = 0;
  let endA = a.length;
  let endB = b.length;

  while (start < endA && start < endB && a[start] === b[start]) {
    start++;
  }
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }

  const prefixOps: RawOp<T>[] = [];
  for (let i = 0; i < start; i++) {
    prefixOps.push({ type: 'equal', value: a[i] });
  }

  const suffixOps: RawOp<T>[] = [];
  for (let i = endA; i < a.length; i++) {
    suffixOps.push({ type: 'equal', value: a[i] });
  }

  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const m = midA.length;
  const n = midB.length;

  if (m === 0 && n === 0) {
    return [...prefixOps, ...suffixOps];
  }
  if (m === 0) {
    return [
      ...prefixOps,
      ...midB.map((value): RawOp<T> => ({ type: 'insert', value })),
      ...suffixOps,
    ];
  }
  if (n === 0) {
    return [
      ...prefixOps,
      ...midA.map((value): RawOp<T> => ({ type: 'delete', value })),
      ...suffixOps,
    ];
  }

  // Guard extreme matrix size (> 2.5M cells) with greedy anchor fallback
  if (m * n > 2_500_000) {
    return [
      ...prefixOps,
      ...midA.map((value): RawOp<T> => ({ type: 'delete', value })),
      ...midB.map((value): RawOp<T> => ({ type: 'insert', value })),
      ...suffixOps,
    ];
  }

  // Flat Int32Array DP table for memory efficiency
  const cols = n + 1;
  const dp = new Int32Array((m + 1) * cols);

  for (let i = m - 1; i >= 0; i--) {
    const rowOffset = i * cols;
    const nextRowOffset = (i + 1) * cols;
    const itemA = midA[i];
    for (let j = n - 1; j >= 0; j--) {
      if (itemA === midB[j]) {
        dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
      } else {
        const down = dp[nextRowOffset + j];
        const right = dp[rowOffset + j + 1];
        dp[rowOffset + j] = down >= right ? down : right;
      }
    }
  }

  const midOps: RawOp<T>[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (midA[i] === midB[j]) {
      midOps.push({ type: 'equal', value: midA[i] });
      i++;
      j++;
    } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
      midOps.push({ type: 'delete', value: midA[i] });
      i++;
    } else {
      midOps.push({ type: 'insert', value: midB[j] });
      j++;
    }
  }
  while (i < m) {
    midOps.push({ type: 'delete', value: midA[i] });
    i++;
  }
  while (j < n) {
    midOps.push({ type: 'insert', value: midB[j] });
    j++;
  }

  return [...prefixOps, ...midOps, ...suffixOps];
}

function mergeTokens(tokens: InlineToken[]): InlineToken[] {
  const merged: InlineToken[] = [];
  for (const tok of tokens) {
    if (!tok.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.type === tok.type) {
      prev.text += tok.text;
    } else {
      merged.push({ ...tok });
    }
  }
  return merged;
}

export function computeInlineTokens(
  leftText: string,
  rightText: string
): { leftTokens: InlineToken[]; rightTokens: InlineToken[] } {
  const tokensA = tokenizeText(leftText);
  const tokensB = tokenizeText(rightText);
  const ops = computeLcsOps(tokensA, tokensB);

  const leftRaw: InlineToken[] = [];
  const rightRaw: InlineToken[] = [];

  for (const op of ops) {
    if (op.type === 'equal') {
      leftRaw.push({ type: 'equal', text: op.value });
      rightRaw.push({ type: 'equal', text: op.value });
    } else if (op.type === 'delete') {
      leftRaw.push({ type: 'delete', text: op.value });
    } else {
      rightRaw.push({ type: 'insert', text: op.value });
    }
  }

  return {
    leftTokens: mergeTokens(leftRaw),
    rightTokens: mergeTokens(rightRaw),
  };
}

function splitLines(text: string): string[] {
  if (!text) return [];
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
}

export function computeDocumentDiff(
  baselineText: string,
  revisedText: string,
  riskRules: RiskRule[]
): { rows: DiffRow[]; summary: DiffSummary } {
  const leftLines = splitLines(baselineText);
  const rightLines = splitLines(revisedText);
  const lineOps = computeLcsOps(leftLines, rightLines);

  const rows: DiffRow[] = [];
  let leftNum = 1;
  let rightNum = 1;
  let rowIndex = 0;

  let idx = 0;
  while (idx < lineOps.length) {
    const op = lineOps[idx];

    if (op.type === 'equal') {
      rows.push({
        id: `row-${rowIndex++}`,
        type: 'equal',
        leftLineNumber: leftNum++,
        rightLineNumber: rightNum++,
        leftText: op.value,
        rightText: op.value,
        risks: [],
        highestRisk: null,
      });
      idx++;
      continue;
    }

    // Collect contiguous delete/insert hunk so we can pair modified lines cleanly
    const deletes: string[] = [];
    const inserts: string[] = [];
    while (idx < lineOps.length && lineOps[idx].type !== 'equal') {
      if (lineOps[idx].type === 'delete') {
        deletes.push(lineOps[idx].value);
      } else {
        inserts.push(lineOps[idx].value);
      }
      idx++;
    }

    const pairedCount = Math.min(deletes.length, inserts.length);
    for (let k = 0; k < pairedCount; k++) {
      const leftText = deletes[k];
      const rightText = inserts[k];
      const { leftTokens, rightTokens } = computeInlineTokens(leftText, rightText);
      const risks = scanRiskKeywords(leftText, rightText, riskRules);
      rows.push({
        id: `row-${rowIndex++}`,
        type: 'modify',
        leftLineNumber: leftNum++,
        rightLineNumber: rightNum++,
        leftText,
        rightText,
        leftTokens,
        rightTokens,
        risks,
        highestRisk: getHighestRisk(risks),
      });
    }

    for (let k = pairedCount; k < deletes.length; k++) {
      const leftText = deletes[k];
      const risks = scanRiskKeywords(leftText, '', riskRules);
      rows.push({
        id: `row-${rowIndex++}`,
        type: 'delete',
        leftLineNumber: leftNum++,
        rightLineNumber: null,
        leftText,
        rightText: '',
        leftTokens: [{ type: 'delete', text: leftText }],
        rightTokens: [],
        risks,
        highestRisk: getHighestRisk(risks),
      });
    }

    for (let k = pairedCount; k < inserts.length; k++) {
      const rightText = inserts[k];
      const risks = scanRiskKeywords('', rightText, riskRules);
      rows.push({
        id: `row-${rowIndex++}`,
        type: 'insert',
        leftLineNumber: null,
        rightLineNumber: rightNum++,
        leftText: '',
        rightText,
        leftTokens: [],
        rightTokens: [{ type: 'insert', text: rightText }],
        risks,
        highestRisk: getHighestRisk(risks),
      });
    }
  }

  let equalCount = 0;
  let insertCount = 0;
  let deleteCount = 0;
  let modifyCount = 0;
  let highRiskCount = 0;
  let mediumRiskCount = 0;
  let lowRiskCount = 0;

  for (const row of rows) {
    if (row.type === 'equal') equalCount++;
    else if (row.type === 'insert') insertCount++;
    else if (row.type === 'delete') deleteCount++;
    else if (row.type === 'modify') modifyCount++;

    if (row.highestRisk === 'high') highRiskCount++;
    else if (row.highestRisk === 'medium') mediumRiskCount++;
    else if (row.highestRisk === 'low') lowRiskCount++;
  }

  const summary: DiffSummary = {
    totalRows: rows.length,
    equalCount,
    insertCount,
    deleteCount,
    modifyCount,
    changeCount: insertCount + deleteCount + modifyCount,
    highRiskCount,
    mediumRiskCount,
    lowRiskCount,
  };

  return { rows, summary };
}
