// Layout rules for the counter sheet. Document units are millimetres.
// Change a rule here, then update the layout table in README.md to match.

const PT = 25.4 / 72; // one point in millimetres

export const LAYOUT = {
  /** Font family written into the SVG. Combat and Movement are aligned using this font's bold file. */
  font: 'Liberation Sans',
  /** Background extends this far past any edge with no neighbouring counter in the die. */
  bleed: 1.0,
  /** Combat and Movement: bold. */
  valueSize: 14 * PT,
  /** Buy-Keep: regular weight. */
  costSize: 8 * PT,
  /** Label: bold. */
  labelSize: 7 * PT,
  /** Cap height of the font, as a fraction of the font size. */
  capHeight: 0.729,
  /** Spacing between the label, the icon and the bottom row. */
  gap: 0.5,
  /** The icon may use at most this share of the inner width. */
  iconMaxWidth: 0.78,
  /** The icon may use at most this share of the height between the label and the bottom row. */
  iconMaxHeight: 0.92,
} as const;

/** Inkscape layer names the template must provide. */
export const LAYERS = {
  grid: 'Grid',
  innerGrid: 'Inner Grid',
  background: 'Background',
  foreground: 'Foreground',
  /** Layers hidden in the preview image. They never print. */
  guides: ['Grid', 'Inner Grid', 'Original grid'],
} as const;
