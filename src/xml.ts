// Thin helpers over xml-js's element tree. Names keep their namespace prefixes
// (for example "inkscape:label"), which matches how Inkscape writes its files.
import { js2xml, xml2js, type Element } from 'xml-js';

export type Node = Element;

export function parseXml(text: string): Node {
  // Keep the file's own whitespace, and add none when writing. Inkscape text uses
  // xml:space="preserve", so indentation inside <text> would render as visible spaces.
  return xml2js(text, { compact: false, captureSpacesBetweenElements: true }) as Node;
}

const escapeText = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s: string): string => escapeText(s).replace(/"/g, '&quot;');

export function serializeXml(doc: Node): string {
  return js2xml(doc, {
    spaces: 0,
    textFn: (v: string) => escapeText(v),
    attributeValueFn: (v: string) => escapeAttr(v),
  }) + '\n';
}

export const localName = (n: Node): string => (n.name ?? '').split(':').pop() ?? '';

export const attr = (n: Node, key: string): string | undefined => {
  const v = n.attributes?.[key];
  return v === undefined ? undefined : String(v);
};

export function setAttr(n: Node, key: string, value: string): void {
  n.attributes = n.attributes ?? {};
  n.attributes[key] = value;
}

export const children = (n: Node): Node[] => (n.elements ?? []).filter((e) => e.type === 'element');

/** The root <svg> element of a parsed document. */
export function svgRoot(doc: Node): Node {
  const root = children(doc).find((e) => localName(e) === 'svg');
  if (!root) throw new Error('No <svg> element found.');
  return root;
}

/** Every element in the subtree, parent before children. */
export function* walk(n: Node): Generator<Node> {
  if (n.type === 'element') yield n;
  for (const c of n.elements ?? []) yield* walk(c);
}

export function element(name: string, attributes: Record<string, string>, kids: Node[] = []): Node {
  return { type: 'element', name, attributes, elements: kids };
}

export const textNode = (text: string): Node => ({ type: 'text', text });

export function append(parent: Node, child: Node): Node {
  parent.elements = parent.elements ?? [];
  parent.elements.push(child);
  return child;
}

export const clone = <T>(n: T): T => structuredClone(n);
