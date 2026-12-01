import type { CardDto, ImportRow } from '@/lib/api/flashcard';

/**
 * CSV of a deck: one card per row, columns type, front, back, ref.
 * type is word, kanji, grammar or custom; ref is the dictionary word id, the kanji, or the grammar pattern id,
 * so kanji and grammar cards are rebuilt from the dictionary when imported again.
 */
export const CSV_HEADER = ['type', 'front', 'back', 'ref'];

const TYPES = new Set(['word', 'kanji', 'grammar', 'custom']);

function quote(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function cardsToCsv(cards: CardDto[]): string {
  const lines = [CSV_HEADER.join(',')];
  for (const c of cards) {
    const type = c.kind ?? (c.wordId ? 'word' : 'custom');
    const ref =
      type === 'kanji' ? c.kanji ?? '' : type === 'grammar' ? String(c.grammarId ?? '') : type === 'word' ? String(c.wordId ?? '') : '';
    lines.push([type, c.front, c.back, ref].map(quote).join(','));
  }
  // BOM so Excel opens the Japanese and Vietnamese text as UTF-8
  return '﻿' + lines.join('\r\n') + '\r\n';
}

/** Splits delimited text into rows, with quoted fields that may hold the delimiter, quotes ("") and line breaks. */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

/** Tab when the first real line has one (Quizlet, Anki), otherwise semicolon or comma, whichever appears more. */
function detectDelimiter(text: string): string {
  const first = text.split(/\r?\n/).find((l) => l.trim() && !l.startsWith('#')) ?? '';
  if (first.includes('\t')) return '\t';
  const commas = (first.match(/,/g) ?? []).length;
  const semis = (first.match(/;/g) ?? []).length;
  return semis > commas ? ';' : ',';
}

/**
 * Rows to import from a CSV or TSV file: this app's own export (type, front, back, ref, with a header), or any
 * two-column file of front and back (Quizlet, Anki "notes in plain text"). Anki's "#separator:" lines are skipped.
 */
export function csvToRows(raw: string): ImportRow[] {
  const text = raw.replace(/^﻿/, '');
  const body = text
    .split(/\r?\n/)
    .filter((l) => !/^#[a-z ]+:/i.test(l))
    .join('\n');
  const table = parseDelimited(body, detectDelimiter(body));
  if (table.length === 0) return [];

  const head = table[0].map((h) => h.trim().toLowerCase());
  let cols = { type: -1, front: 0, back: 1, ref: -1 };
  let start = 0;
  if (head.includes('front') && head.includes('back')) {
    cols = { type: head.indexOf('type'), front: head.indexOf('front'), back: head.indexOf('back'), ref: head.indexOf('ref') };
    start = 1;
  } else if (table[0].length >= 4 && TYPES.has(head[0])) {
    cols = { type: 0, front: 1, back: 2, ref: 3 };
  }

  const at = (row: string[], i: number) => (i >= 0 && i < row.length ? row[i].trim() : '');
  return table.slice(start).map((row) => ({
    type: at(row, cols.type).toLowerCase(),
    front: at(row, cols.front),
    back: at(row, cols.back),
    ref: at(row, cols.ref),
  }));
}
