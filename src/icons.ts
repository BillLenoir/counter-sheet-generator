import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { isWhite } from './color.js';
import { attr, children, localName, parseXml, serializeXml, setAttr, svgRoot, walk, type Node } from './xml.js';

export interface Icon {
  /** The drawable top-level elements of the icon file. */
  content: Node[];
  /** Bounds of the drawn shapes in the icon's own coordinates (padding excluded). */
  box: { x0: number; y0: number; x1: number; y1: number };
}

const SKIP = new Set(['defs', 'namedview', 'metadata', 'title', 'desc']);
const SHAPES = new Set(['path', 'circle', 'rect', 'ellipse', 'polygon']);
const SCALE = 20; // render resolution, in pixels per icon unit, for measuring bounds

export class IconLibrary {
  private readonly cache = new Map<string, Icon>();
  constructor(private readonly folder: string) {}

  async get(name: string): Promise<Icon> {
    const cached = this.cache.get(name);
    if (cached) return cached;
    const text = readFileSync(join(this.folder, name), 'utf8');
    const doc = parseXml(text);
    const root = svgRoot(doc);
    const vb = (attr(root, 'viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
    if (vb.length !== 4 || vb.some((n) => !Number.isFinite(n))) throw new Error(`${name} has no usable viewBox.`);
    const [vx, vy, vw, vh] = vb as [number, number, number, number];

    // Render the icon and find its drawn pixels, so padding in the file does not shrink the icon.
    const sized = structuredClone(doc);
    const sizedRoot = svgRoot(sized);
    const pw = Math.round(vw * SCALE), ph = Math.round(vh * SCALE);
    setAttr(sizedRoot, 'width', String(pw));
    setAttr(sizedRoot, 'height', String(ph));
    const { data, info } = await sharp(Buffer.from(serializeXml(sized))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        if ((data[(y * info.width + x) * info.channels + 3] ?? 0) > 8) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (minX === Infinity) throw new Error(`${name} draws nothing.`);
    const kx = info.width / vw, ky = info.height / vh;
    const icon: Icon = {
      content: children(root).filter((e) => !SKIP.has(localName(e))),
      box: { x0: vx + minX / kx, y0: vy + minY / ky, x1: vx + (maxX + 1) / kx, y1: vy + (maxY + 1) / ky },
    };
    this.cache.set(name, icon);
    return icon;
  }
}

/** Dark parts take the content color. White parts take the background color, so they read as cutouts. */
export function recolor(n: Node, content: string, background: string): void {
  const map = (v: string): string => (v.trim() === 'none' ? v : isWhite(v) ? background : content);
  for (const e of walk(n)) {
    for (const key of ['fill', 'stroke']) {
      const v = attr(e, key);
      if (v !== undefined) setAttr(e, key, map(v));
    }
    const style = attr(e, 'style');
    if (style) setAttr(e, 'style', style.replace(/(fill|stroke):([^;]+)/g, (_, k: string, v: string) => `${k}:${map(v)}`));
    else if (SHAPES.has(localName(e)) && attr(e, 'fill') === undefined) setAttr(e, 'fill', content);
  }
}
