import { readFileSync } from 'node:fs';
import { contrastingColor, parseColor } from './color.js';

export interface CounterSpec {
  name: string;
  count: number;
  label: string;
  costToBuy: string;
  costToKeep: string;
  combat: string;
  movement: string;
  background: string;
  icon: string;
  content: string;
  /** 1-based row number in the CSV, for error messages. */
  row: number;
}

export const COLUMNS = ['Name', 'Count', 'Label', 'Cost to Buy', 'Cost to Keep', 'Combat', 'Movement', 'Background Color', 'Icon', 'Content Color'] as const;

/** RFC 4180 style CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

export function readManifest(path: string): CounterSpec[] {
  const [header, ...rows] = parseCsv(readFileSync(path, 'utf8'));
  if (!header) throw new Error(`Manifest is empty: ${path}`);
  const index = new Map(header.map((h, i) => [h.trim(), i]));
  const missing = COLUMNS.filter((c) => !index.has(c));
  if (missing.length) throw new Error(`Manifest is missing columns: ${missing.join(', ')}`);
  const get = (r: string[], col: (typeof COLUMNS)[number]) => (r[index.get(col) ?? -1] ?? '').trim();

  return rows.map((r, i) => {
    const row = i + 2;
    const countText = get(r, 'Count');
    const count = countText === '' ? 1 : Number(countText);
    if (!Number.isInteger(count) || count < 0) throw new Error(`Row ${row}: Count must be a whole number, not "${countText}".`);
    let background: string, content: string;
    try {
      background = parseColor(get(r, 'Background Color'));
      content = get(r, 'Content Color') ? parseColor(get(r, 'Content Color')) : contrastingColor(background);
    } catch (e) {
      throw new Error(`Row ${row}: ${(e as Error).message}`);
    }
    return {
      name: get(r, 'Name'),
      count,
      label: get(r, 'Label'),
      costToBuy: get(r, 'Cost to Buy'),
      costToKeep: get(r, 'Cost to Keep'),
      combat: get(r, 'Combat'),
      movement: get(r, 'Movement'),
      background,
      icon: get(r, 'Icon'),
      content,
      row,
    };
  });
}
