# Counter Sheet Generator

A command line tool that builds counter sheets for board wargames. Give it an Inkscape template, a manifest CSV, and a folder of icon SVGs. It writes an Inkscape SVG with every counter in place, plus an optional PNG preview.

Text stays as text in the output, so you can still edit any counter by hand in Inkscape.

The first game to use it is Barbarian Kings, on a 5/8 inch die template with 160 counters.

## Requirements

- Node.js 22.12 or later
- The Liberation Sans font, installed on your system. The tool reads `LiberationSans-Bold.ttf` to align digits, and Inkscape and the preview need the font to draw the text correctly.

The tool looks for the font file in `fonts/` first, then in the usual system font folders. Use `--font` to point to it directly.

## Quick start

```sh
npm install
npx projen sheet \
  --template path/to/template.svg \
  --manifest path/to/manifest.csv \
  --icons path/to/icons \
  --out counters.svg \
  --preview preview.png
```

The tool reports how many counters it placed, how many spaces are left, and any icon files it could not use.

### Options

| Option              | Required | Meaning                                               |
| ------------------- | -------- | ----------------------------------------------------- |
| `--template <file>` | Yes      | Inkscape template                                     |
| `--manifest <file>` | Yes      | Counter manifest CSV                                  |
| `--icons <folder>`  | Yes      | Folder holding the icon SVGs named in the manifest    |
| `--out <file>`      | No       | Output SVG. The default is `counters.svg`             |
| `--preview <file>`  | No       | Also write a PNG preview with the guide layers hidden |
| `--dpi <number>`    | No       | Preview resolution. The default is 300                |
| `--font <file>`     | No       | Path to `LiberationSans-Bold.ttf` if it is not found  |
| `-h`, `--help`      | No       | Show help                                             |

## Manifest

The manifest is a CSV with one row per kind of counter. All ten columns must be present, in any order.

| Column             | Meaning                                                                          |
| ------------------ | -------------------------------------------------------------------------------- |
| `Name`             | Names the counter's objects in Inkscape. Use a different name on each row        |
| `Count`            | How many copies to place. Blank means 1                                          |
| `Label`            | Text at the top of the counter                                                   |
| `Cost to Buy`      | First half of the Buy-Keep value                                                 |
| `Cost to Keep`     | Second half of the Buy-Keep value                                                |
| `Combat`           | Bottom left value                                                                |
| `Movement`         | Bottom right value                                                               |
| `Background Color` | Required. A hex code, with or without `#`, or `White` or `Black`                 |
| `Icon`             | File name of an SVG in the icons folder                                          |
| `Content Color`    | Color of the text and icon. Blank picks black or white, whichever contrasts more |

Leave a label, value, or icon blank to omit it. For example:

```csv
Name,Count,Label,Cost to Buy,Cost to Keep,Combat,Movement,Background Color,Icon,Content Color
Red Infantry,6,Infantry,2,1,3,4,b5121b,infantry.svg,
Red Leader,1,Leader,,,1,6,b5121b,leader.svg,White
```

The build stops if the manifest needs more counters than the template has spaces.

## Icons

- Each icon needs a `viewBox`. Padding around the drawing is ignored, because the tool measures the drawn shapes.
- Icons are recolored to two colors. White parts take the background color and all other parts take the Content Color.
- If an icon is missing or cannot be read, the counter is still placed without it, and the file is listed under missing icons.

## Template

The template is an Inkscape SVG in millimeters with these top level layers:

| Layer        | Purpose                                                             |
| ------------ | ------------------------------------------------------------------- |
| `Grid`       | One rectangle per counter, matching the die                         |
| `Inner Grid` | One rectangle per counter, marking the safe area for text and icons |
| `Background` | Receives the background colors                                      |
| `Foreground` | Receives the text and icons                                         |

Counter positions come from the two grid layers. Rectangles can be clones and can have transforms. The preview hides `Grid`, `Inner Grid`, and `Original grid` if there is one. Hide them yourself before you print or export from Inkscape.

## Layout rules

These rules live in [src/layout.ts](src/layout.ts) and the code that applies them. This table must match them.

| Element    | Rule                                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------------- |
| Font       | Liberation Sans                                                                                                     |
| Label      | 7 pt bold, centered, with the cap height touching the top of the Inner Grid                                         |
| Combat     | 14 pt bold, with the ink of the digits flush to the bottom left corner of the Inner Grid                            |
| Movement   | 14 pt bold, with the ink of the digits flush to the bottom right corner of the Inner Grid                           |
| Buy-Keep   | 8 pt regular, centered, level with the middle of the Combat and Movement digits                                     |
| Icon       | Centered between the label and the bottom row, at most 78% of the inner width and 92% of the height available       |
| Gap        | 0.5 mm between the label, the icon, and the bottom row                                                              |
| Bleed      | The background extends 1 mm past any edge with no neighboring die cell. A blank cell counts as a neighbor           |
| Fill order | Manifest order, one block at a time. Blocks fill top to bottom, left before right, and row by row inside each block |

## Development

[Projen](https://projen.io) manages the project configuration. Edit [.projenrc.ts](.projenrc.ts) and run `npx projen`. Do not edit generated files such as `package.json` or `tsconfig.json` by hand.

| Command                 | What it does                           |
| ----------------------- | -------------------------------------- |
| `npx projen`            | Regenerate the project files           |
| `npx projen build`      | Regenerate, compile, test, and package |
| `npx projen compile`    | Compile to `lib/`                      |
| `npx projen test`       | Run the tests once with Vitest         |
| `npx projen test:watch` | Run the tests in watch mode            |
| `npx projen eslint`     | Lint, and fix what can be fixed        |
| `npx projen format`     | Format with Prettier                   |
| `npx projen sheet`      | Build a sheet from source              |

### How it works

1. [src/index.ts](src/index.ts) parses the arguments and reports the result.
2. [src/geometry.ts](src/geometry.ts) reads the counter positions from the template and works out blocks, fill order, and bleed.
3. [src/manifest.ts](src/manifest.ts) reads and checks the CSV, with [src/color.ts](src/color.ts) handling colors.
4. [src/build.ts](src/build.ts) places each counter, using [src/font.ts](src/font.ts) to measure digits and [src/icons.ts](src/icons.ts) to measure and recolor icons.
5. [src/preview.ts](src/preview.ts) renders the PNG.

[src/layout.ts](src/layout.ts) holds the layout numbers and layer names. [src/xml.ts](src/xml.ts) holds the SVG helpers.

## License

Apache 2.0. See [LICENSE](LICENSE).
