import { readFileSync } from 'node:fs';
import { FontMetrics, findFont } from './font.js';
import { readSheet } from './geometry.js';
import { IconLibrary, recolor } from './icons.js';
import { LAYERS, LAYOUT } from './layout.js';
import { readManifest } from './manifest.js';
import { append, attr, children, clone, element, parseXml, serializeXml, setAttr, svgRoot, textNode, walk, type Node } from './xml.js';

export interface BuildOptions {
  template: string;
  manifest: string;
  icons: string;
  font?: string;
}

export interface BuildResult {
  svg: string;
  placed: number;
  spaces: number;
  blocks: number;
  missingIcons: string[];
}

const f3 = (n: number) => n.toFixed(3);
const f4 = (n: number) => n.toFixed(4);
const f5 = (n: number) => n.toFixed(5);

function textStyle(size: number, fill: string, anchor: 'start' | 'middle' | 'end', bold: boolean): string {
  const align = { start: 'start', middle: 'center', end: 'end' }[anchor];
  return [
    `font-size:${f3(size)}px`,
    `font-family:'${LAYOUT.font}'`,
    `-inkscape-font-specification:'${LAYOUT.font}${bold ? ' Bold' : ''}'`,
    `font-weight:${bold ? 'bold' : 'normal'}`,
    `text-anchor:${anchor}`,
    `text-align:${align}`,
    `fill:${fill}`,
    'stroke:none',
  ].join(';');
}

function addText(parent: Node, x: number, y: number, text: string, size: number, fill: string,
  anchor: 'start' | 'middle' | 'end', id: string, bold = true): void {
  append(parent, element('text', { x: f3(x), y: f3(y), style: textStyle(size, fill, anchor, bold), id, 'xml:space': 'preserve' }, [
    element('tspan', { x: f3(x), y: f3(y), id: `${id}-t` }, [textNode(text)]),
  ]));
}

export function findLayers(root: Node): Map<string, Node> {
  const layers = new Map<string, Node>();
  for (const e of children(root)) {
    if (attr(e, 'inkscape:groupmode') === 'layer') layers.set(attr(e, 'inkscape:label') ?? '', e);
  }
  return layers;
}

export async function buildSheet(opts: BuildOptions): Promise<BuildResult> {
  const doc = parseXml(readFileSync(opts.template, 'utf8'));
  const root = svgRoot(doc);
  const layers = findLayers(root);
  const need = [LAYERS.grid, LAYERS.innerGrid, LAYERS.background, LAYERS.foreground];
  const absent = need.filter((n) => !layers.has(n));
  if (absent.length) throw new Error(`Template is missing layers: ${absent.join(', ')}`);
  const background = layers.get(LAYERS.background)!;
  const foreground = layers.get(LAYERS.foreground)!;

  const sheet = readSheet(root, layers.get(LAYERS.grid)!, layers.get(LAYERS.innerGrid)!);
  const counters = readManifest(opts.manifest);
  const total = counters.reduce((n, c) => n + c.count, 0);
  if (total > sheet.slots.length) {
    throw new Error(`The manifest needs ${total} counters but the template has ${sheet.slots.length} spaces.`);
  }

  const font = FontMetrics.fromFile(findFont(opts.font));
  const icons = new IconLibrary(opts.icons);
  const missing = new Set<string>();
  const { capHeight: CAP, gap: GAP, valueSize, costSize, labelSize } = LAYOUT;

  let next = 0;
  for (const c of counters) {
    for (let k = 0; k < c.count; k++) {
      const slot = sheet.slots[next++]!;
      const { x: ix, y: iy, w: iw, h: ih } = slot.inner;
      const ib = iy + ih;
      const id = `${c.name.replace(/\W+/g, '_').replace(/^_+|_+$/g, '')}_${k + 1}`;
      const fg = c.content;

      const b = slot.bleed;
      append(background, element('rect', {
        id: `bg_${id}`,
        'inkscape:label': id,
        x: f3(slot.x - b.left),
        y: f3(slot.y - b.top),
        width: f3(sheet.cell + b.left + b.right),
        height: f3(sheet.cell + b.top + b.bottom),
        style: `fill:${c.background};stroke:none`,
      }));

      const group = append(foreground, element('g', { id: `fg_${id}`, 'inkscape:label': id }));
      let top = iy;
      if (c.label) {
        addText(group, ix + iw / 2, iy + labelSize * CAP, c.label, labelSize, fg, 'middle', `label_${id}`);
        top = iy + labelSize * CAP + GAP;
      }
      // Combat and Movement sit with their ink flush to the inner grid's bottom corners.
      if (c.combat) {
        const ink = font.inkBounds(c.combat, valueSize);
        addText(group, ix - ink.left, ib + ink.bottom, c.combat, valueSize, fg, 'start', `combat_${id}`);
      }
      if (c.movement) {
        const ink = font.inkBounds(c.movement, valueSize);
        addText(group, ix + iw - ink.right, ib + ink.bottom, c.movement, valueSize, fg, 'start', `move_${id}`);
      }
      // Buy-Keep is centred, level with the middle of the Combat and Movement digits.
      if (c.costToBuy || c.costToKeep) {
        const middle = ib - (valueSize * CAP) / 2;
        addText(group, ix + iw / 2, middle + (costSize * CAP) / 2, `${c.costToBuy}-${c.costToKeep}`, costSize, fg, 'middle', `cost_${id}`, false);
      }

      if (c.icon) {
        let icon;
        try { icon = await icons.get(c.icon); } catch { missing.add(c.icon); continue; }
        const bottom = ib - valueSize * CAP - GAP;
        const bw = icon.box.x1 - icon.box.x0, bh = icon.box.y1 - icon.box.y0;
        const aw = iw, ah = bottom - top - GAP;
        const s = Math.min((LAYOUT.iconMaxWidth * aw) / bw, (LAYOUT.iconMaxHeight * ah) / bh);
        const tx = ix + (aw - bw * s) / 2 - icon.box.x0 * s;
        const ty = top + (bottom - top - bh * s) / 2 - icon.box.y0 * s;
        const g = append(group, element('g', { id: `icon_${id}`, 'inkscape:label': c.icon, transform: `matrix(${f5(s)},0,0,${f5(s)},${f4(tx)},${f4(ty)})` }));
        for (const part of icon.content) {
          const copy = clone(part);
          let q = 0;
          for (const e of walk(copy)) {
            const old = attr(e, 'id');
            if (old) setAttr(e, 'id', `${id}_${old}_${q}`);
            q++;
          }
          recolor(copy, fg, c.background);
          append(g, copy);
        }
      }
    }
  }

  return { svg: serializeXml(doc), placed: next, spaces: sheet.slots.length - next, blocks: sheet.blocks, missingIcons: [...missing].sort() };
}
