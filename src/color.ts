const NAMED: Record<string, string> = { white: '#ffffff', black: '#000000' };

/** Accepts a hex code with or without "#", or the words White and Black. Returns "#rrggbb". */
export function parseColor(value: string): string {
  const v = value.trim();
  const named = NAMED[v.toLowerCase()];
  if (named) return named;
  const hex = v.replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{6}$/.test(hex)) return `#${hex}`;
  if (/^[0-9a-f]{3}$/.test(hex)) return `#${[...hex].map((c) => c + c).join('')}`;
  throw new Error(`Not a color: "${value}". Use a hex code like b5121b, or White or Black.`);
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Black or white, whichever has more contrast against the background. */
export function contrastingColor(background: string): string {
  const L = luminance(background);
  return (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? '#000000' : '#ffffff';
}

export const isWhite = (v: string): boolean => ['#fff', '#ffffff', 'white'].includes(v.trim().toLowerCase());
