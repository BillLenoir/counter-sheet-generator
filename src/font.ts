// Minimal TrueType reader. It reads only what digit alignment needs:
// units per em, the character map, advance widths and glyph bounding boxes.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface InkBounds {
  /** Left edge of the ink, relative to the text origin. */
  left: number;
  /** Right edge of the ink, relative to the text origin. */
  right: number;
  /** Lowest point of the ink, relative to the baseline (negative is below). */
  bottom: number;
}

interface Glyph { advance: number; box?: { xMin: number; yMin: number; xMax: number; yMax: number } }

export class FontMetrics {
  private readonly view: DataView;
  private readonly tables = new Map<string, number>();
  readonly unitsPerEm: number;
  private readonly cmap = new Map<number, number>();
  private readonly glyphs = new Map<number, Glyph>();
  private readonly numberOfHMetrics: number;
  private readonly longLoca: boolean;

  constructor(data: Uint8Array) {
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const v = this.view;
    const numTables = v.getUint16(4);
    for (let i = 0; i < numTables; i++) {
      const rec = 12 + i * 16;
      const tag = String.fromCharCode(v.getUint8(rec), v.getUint8(rec + 1), v.getUint8(rec + 2), v.getUint8(rec + 3));
      this.tables.set(tag, v.getUint32(rec + 8));
    }
    for (const t of ['head', 'hhea', 'hmtx', 'cmap', 'loca', 'glyf']) {
      if (!this.tables.has(t)) throw new Error(`Font has no ${t} table. A TrueType (.ttf) font is required.`);
    }
    const head = this.table('head');
    this.unitsPerEm = v.getUint16(head + 18);
    this.longLoca = v.getInt16(head + 50) === 1;
    this.numberOfHMetrics = v.getUint16(this.table('hhea') + 34);
    this.readCmap();
  }

  static fromFile(path: string): FontMetrics {
    return new FontMetrics(readFileSync(path));
  }

  private table(tag: string): number {
    const t = this.tables.get(tag);
    if (t === undefined) throw new Error(`Missing table ${tag}`);
    return t;
  }

  private readCmap(): void {
    const v = this.view;
    const base = this.table('cmap');
    const n = v.getUint16(base + 2);
    let format4: number | undefined, format12: number | undefined;
    for (let i = 0; i < n; i++) {
      const platform = v.getUint16(base + 4 + i * 8);
      const encoding = v.getUint16(base + 6 + i * 8);
      const offset = base + v.getUint32(base + 8 + i * 8);
      const format = v.getUint16(offset);
      if (platform === 3 && encoding === 10 && format === 12) format12 = offset;
      if ((platform === 3 && encoding === 1) || platform === 0) {
        if (format === 4 && format4 === undefined) format4 = offset;
        if (format === 12 && format12 === undefined) format12 = offset;
      }
    }
    if (format12 !== undefined) {
      const groups = v.getUint32(format12 + 12);
      for (let g = 0; g < groups; g++) {
        const o = format12 + 16 + g * 12;
        const start = v.getUint32(o), end = v.getUint32(o + 4), glyph = v.getUint32(o + 8);
        for (let c = start; c <= end && c < 0x10000; c++) this.cmap.set(c, glyph + (c - start));
      }
      return;
    }
    if (format4 === undefined) throw new Error('Font has no usable character map.');
    const segX2 = v.getUint16(format4 + 6);
    const ends = format4 + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
    for (let s = 0; s < segX2 / 2; s++) {
      const end = v.getUint16(ends + s * 2), start = v.getUint16(starts + s * 2);
      const delta = v.getInt16(deltas + s * 2), rangeOffset = v.getUint16(ranges + s * 2);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        let glyph: number;
        if (rangeOffset === 0) glyph = (c + delta) & 0xffff;
        else {
          const at = ranges + s * 2 + rangeOffset + (c - start) * 2;
          glyph = v.getUint16(at);
          if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
        }
        this.cmap.set(c, glyph);
      }
    }
  }

  private glyph(index: number): Glyph {
    const cached = this.glyphs.get(index);
    if (cached) return cached;
    const v = this.view;
    const hmtx = this.table('hmtx');
    const metric = Math.min(index, this.numberOfHMetrics - 1);
    const advance = v.getUint16(hmtx + metric * 4);
    const loca = this.table('loca');
    const [start, end] = this.longLoca
      ? [v.getUint32(loca + index * 4), v.getUint32(loca + index * 4 + 4)]
      : [v.getUint16(loca + index * 2) * 2, v.getUint16(loca + index * 2 + 2) * 2];
    const g: Glyph = { advance };
    if (end > start) {
      const o = this.table('glyf') + start;
      if (v.getInt16(o) !== 0) {
        g.box = { xMin: v.getInt16(o + 2), yMin: v.getInt16(o + 4), xMax: v.getInt16(o + 6), yMax: v.getInt16(o + 8) };
      }
    }
    this.glyphs.set(index, g);
    return g;
  }

  /** Ink bounds of a string set at the given size, in the same units as the size. */
  inkBounds(text: string, size: number): InkBounds {
    let x = 0, left = Infinity, right = -Infinity, bottom = Infinity;
    for (const ch of text) {
      const g = this.glyph(this.cmap.get(ch.codePointAt(0) ?? 0) ?? 0);
      if (g.box) {
        left = Math.min(left, x + g.box.xMin);
        right = Math.max(right, x + g.box.xMax);
        bottom = Math.min(bottom, g.box.yMin);
      }
      x += g.advance;
    }
    if (left === Infinity) return { left: 0, right: (x * size) / this.unitsPerEm, bottom: 0 };
    const k = size / this.unitsPerEm;
    return { left: left * k, right: right * k, bottom: bottom * k };
  }
}

/** Finds LiberationSans-Bold.ttf in the usual font folders. */
export function findFont(explicit?: string): string {
  if (explicit) {
    if (!existsSync(explicit)) throw new Error(`Font file not found: ${explicit}`);
    return explicit;
  }
  const name = 'LiberationSans-Bold.ttf';
  const dirs = [
    // The font bundled with this repo, next to src/ and dist/.
    join(dirname(fileURLToPath(import.meta.url)), '..', 'fonts'),
    join(process.cwd(), 'fonts'),
    join(homedir(), 'Library/Fonts'),
    '/Library/Fonts',
    join(homedir(), '.local/share/fonts'),
    join(homedir(), '.fonts'),
    '/usr/share/fonts',
    '/usr/local/share/fonts',
    'C:/Windows/Fonts',
    join(process.env.LOCALAPPDATA ?? '', 'Microsoft/Windows/Fonts'),
  ];
  for (const dir of dirs) {
    const hit = search(dir, name, 4);
    if (hit) return hit;
  }
  throw new Error(`Could not find ${name}. Put it in ./fonts or pass its path with --font.`);
}

function search(dir: string, name: string, depth: number): string | undefined {
  if (!dir || !existsSync(dir)) return undefined;
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return undefined; }
  for (const e of entries) if (e.isFile() && e.name === name) return join(dir, e.name);
  if (depth > 0) for (const e of entries) if (e.isDirectory()) {
    const hit = search(join(dir, e.name), name, depth - 1);
    if (hit) return hit;
  }
  return undefined;
}
