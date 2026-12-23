#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { buildSheet } from './build.js';
import { renderPreview } from './preview.js';

const USAGE = `Usage: build-counters --template <svg> --manifest <csv> --icons <folder> [options]

Options:
  --template <file>   Inkscape template with Grid, Inner Grid, Background and Foreground layers
  --manifest <file>   Counter manifest CSV
  --icons <folder>    Folder holding the icon SVG files named in the manifest
  --out <file>        Output SVG (default: counters.svg)
  --preview <file>    Also write a PNG preview with the guide layers hidden
  --dpi <number>      Preview resolution (default: 300)
  --font <file>       Path to LiberationSans-Bold.ttf if it is not found automatically
  -h, --help          Show this help`;

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      template: { type: 'string' },
      manifest: { type: 'string' },
      icons: { type: 'string' },
      out: { type: 'string', default: 'counters.svg' },
      preview: { type: 'string' },
      dpi: { type: 'string', default: '300' },
      font: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) { console.log(USAGE); return 0; }
  if (!values.template || !values.manifest || !values.icons) { console.error(USAGE); return 2; }

  const result = await buildSheet({ template: values.template, manifest: values.manifest, icons: values.icons, font: values.font });
  writeFileSync(values.out, result.svg);
  console.log(`Placed ${result.placed} counters; ${result.spaces} spaces left. Wrote ${values.out}`);
  if (result.missingIcons.length) console.log(`Missing icon files: ${result.missingIcons.join(', ')}`);

  if (values.preview) {
    await renderPreview(result.svg, values.preview, Number(values.dpi));
    console.log(`Wrote preview ${values.preview}`);
  }
  return 0;
}

main().then((code) => process.exit(code), (err: Error) => { console.error(`Error: ${err.message}`); process.exit(1); });
