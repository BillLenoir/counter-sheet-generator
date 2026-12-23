// Reads counter positions from the template's Grid and Inner Grid layers.
import { LAYOUT } from './layout.js';
import { attr, children, localName, walk, type Node } from './xml.js';

export interface Rect { x: number; y: number; w: number; h: number }

/** A 2D affine matrix [a, b, c, d, e, f], as in SVG's matrix(a b c d e f). */
type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function multiply(m: Matrix, n: Matrix): Matrix {
  const [a, b, c, d, e, f] = m;
  const [A, B, C, D, E, F] = n;
  return [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f];
}

export function parseTransform(s: string | undefined): Matrix {
  let m = IDENTITY;
  for (const [, fn, args] of (s ?? '').matchAll(/(\w+)\(([^)]*)\)/g)) {
    const v = (args ?? '').trim().split(/[\s,]+/).map(Number);
    const at = (i: number, fallback: number) => v[i] ?? fallback;
    let t: Matrix;
    switch (fn) {
      case 'translate': t = [1, 0, 0, 1, at(0, 0), at(1, 0)]; break;
      case 'scale': t = [at(0, 1), 0, 0, at(1, at(0, 1)), 0, 0]; break;
      case 'matrix': t = [at(0, 1), at(1, 0), at(2, 0), at(3, 1), at(4, 0), at(5, 0)]; break;
      case 'rotate': {
        const r = (at(0, 0) * Math.PI) / 180;
        t = [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
        break;
      }
      default: continue;
    }
    m = multiply(m, t);
  }
  return m;
}

const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const round3 = (v: number) => Math.round(v * 1000) / 1000;

/** Every rectangle in a layer, following <use> clones, in document coordinates. Duplicates are removed. */
export function layerRects(root: Node, layer: Node): Rect[] {
  const byId = new Map<string, Node>();
  for (const e of walk(root)) {
    const id = attr(e, 'id');
    if (id) byId.set(id, e);
  }
  const seen = new Map<string, Rect>();

  const visit = (e: Node, m: Matrix): void => {
    const tag = localName(e);
    const m2 = tag === 'use' ? m : multiply(m, parseTransform(attr(e, 'transform')));
    if (tag === 'rect') {
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((k) => Number(attr(e, k) ?? 0)) as [number, number, number, number];
      const [x0, y0] = apply(m2, x, y);
      const [x1, y1] = apply(m2, x + w, y + h);
      const r = { x: round3(Math.min(x0, x1)), y: round3(Math.min(y0, y1)), w: round3(Math.abs(x1 - x0)), h: round3(Math.abs(y1 - y0)) };
      seen.set(`${r.x},${r.y},${r.w},${r.h}`, r);
    } else if (tag === 'use') {
      const href = (attr(e, 'xlink:href') ?? attr(e, 'href') ?? '').replace(/^#/, '');
      const ref = byId.get(href);
      if (ref) visit(ref, multiply(m, parseTransform(attr(e, 'transform'))));
    } else {
      for (const c of children(e)) visit(c, m2);
    }
  };

  visit(layer, parseTransform(attr(layer, 'transform')));
  return [...seen.values()].sort((a, b) => a.x - b.x || a.y - b.y || a.w - b.w || a.h - b.h);
}

export interface Slot {
  /** Top-left corner of the counter (Grid rectangle). */
  x: number;
  y: number;
  /** The counter's safe area (Inner Grid rectangle). */
  inner: Rect;
  /** Background bleed on each side: zero where another die cell touches that side. */
  bleed: { left: number; right: number; top: number; bottom: number };
}

export interface Sheet {
  cell: number;
  /** Counter spaces in fill order: block by block, row by row inside each block. */
  slots: Slot[];
  blocks: number;
}

export function readSheet(root: Node, gridLayer: Node, innerLayer: Node): Sheet {
  const cells = layerRects(root, gridLayer);
  const inners = layerRects(root, innerLayer);
  if (cells.length === 0) throw new Error('The Grid layer has no rectangles.');
  const sizes = cells.map((c) => c.w).sort((a, b) => a - b);
  const cell = sizes[Math.floor(sizes.length / 2)] ?? 0;

  const near = (a: number, b: number) => Math.abs(a - b) < 0.05;
  const has = (x: number, y: number) => cells.some((c) => near(c.x, x) && near(c.y, y));

  const innerOf = (c: Rect): Rect => {
    const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
    let best: Rect | undefined, dist = Infinity;
    for (const r of inners) {
      const d = Math.abs(r.x + r.w / 2 - cx) + Math.abs(r.y + r.h / 2 - cy);
      if (d < dist) { dist = d; best = r; }
    }
    if (!best) throw new Error('The Inner Grid layer has no rectangles.');
    return best;
  };

  // Rows and columns that sit within one cell of each other belong to the same block.
  const groups = (values: number[]): number[][] => {
    const v = [...new Set(values.map((n) => Math.round(n * 100) / 100))].sort((a, b) => a - b);
    const out: number[][] = [];
    for (const n of v) {
      const last = out.at(-1);
      if (last && n - (last.at(-1) ?? 0) < cell + 0.5) last.push(n);
      else out.push([n]);
    }
    return out;
  };
  const rowGroups = groups(cells.map((c) => c.y));
  const colGroups = groups(cells.map((c) => c.x));

  const slots: Slot[] = [];
  for (const ys of rowGroups) {
    for (const xs of colGroups) {
      for (const y of ys) {
        for (const x of xs) {
          const c = cells.find((r) => near(r.x, x) && near(r.y, y));
          if (!c) continue;
          slots.push({
            x: c.x,
            y: c.y,
            inner: innerOf(c),
            bleed: {
              left: has(c.x - cell, c.y) ? 0 : LAYOUT.bleed,
              right: has(c.x + cell, c.y) ? 0 : LAYOUT.bleed,
              top: has(c.x, c.y - cell) ? 0 : LAYOUT.bleed,
              bottom: has(c.x, c.y + cell) ? 0 : LAYOUT.bleed,
            },
          });
        }
      }
    }
  }
  return { cell, slots, blocks: rowGroups.length * colGroups.length };
}
