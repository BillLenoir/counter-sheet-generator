import sharp from 'sharp';
import { findLayers } from './build.js';
import { LAYERS } from './layout.js';
import { attr, parseXml, serializeXml, setAttr, svgRoot } from './xml.js';

const INCHES_PER_UNIT: Record<string, number> = { in: 1, mm: 1 / 25.4, cm: 1 / 2.54, pt: 1 / 72, pc: 1 / 6, px: 1 / 96, '': 1 / 96 };

/** Converts an SVG length such as "11in" or "279.4mm" to inches. */
export function toInches(length: string | undefined): number | undefined {
  const m = /^\s*([\d.]+)\s*([a-z]*)\s*$/i.exec(length ?? '');
  if (!m) return undefined;
  const per = INCHES_PER_UNIT[(m[2] ?? '').toLowerCase()];
  return per === undefined ? undefined : Number(m[1]) * per;
}

/** Renders the sheet to PNG with the non-printing guide layers hidden. */
export async function renderPreview(svg: string, outPath: string, dpi = 300): Promise<void> {
  const doc = parseXml(svg);
  const root = svgRoot(doc);
  const layers = findLayers(root);
  for (const name of LAYERS.guides) {
    const layer = layers.get(name);
    if (!layer) continue;
    const style = (attr(layer, 'style') ?? '').replace(/display\s*:\s*[^;]+;?/g, '');
    setAttr(layer, 'style', `display:none${style ? ';' + style : ''}`);
  }
  // Give the page an exact pixel size for the requested resolution. Letting the renderer
  // convert physical units with a density setting scales inconsistently between versions.
  const w = toInches(attr(root, 'width')), h = toInches(attr(root, 'height'));
  if (w && h) {
    setAttr(root, 'width', String(Math.round(w * dpi)));
    setAttr(root, 'height', String(Math.round(h * dpi)));
  }
  await sharp(Buffer.from(serializeXml(doc)), { limitInputPixels: false })
    .flatten({ background: '#ffffff' })
    .png()
    .toFile(outPath);
}
