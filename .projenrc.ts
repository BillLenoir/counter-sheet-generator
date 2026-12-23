import { javascript, typescript } from 'projen';

const project = new typescript.TypeScriptProject({
  name: 'counter-sheet-generator',
  defaultReleaseBranch: 'main',
  projenrcTs: true,
  packageManager: javascript.NodePackageManager.NPM,
  minNodeVersion: '22.12.0',
  jest: false,
  release: false,

  // The code is ES modules with NodeNext resolution (imports end in .js,
  // and font.ts uses import.meta.url to find the bundled font).
  tsconfig: {
    compilerOptions: {
      module: 'NodeNext',
      moduleResolution: javascript.TypeScriptModuleResolution.NODE_NEXT,
      target: 'ES2022',
      lib: ['ES2022'],
    },
  },

  bin: { 'build-counters': 'lib/index.js' },

  // Linting and formatting
  eslint: true,
  eslintOptions: {
    dirs: ['src'],
    devdirs: ['test'],
    prettier: true,
  },
  prettier: true,
  prettierOptions: {
    settings: {
      singleQuote: true,
      trailingComma: javascript.TrailingComma.ALL,
      printWidth: 100,
    },
  },

  deps: ['sharp', 'xml-js'],
  devDeps: ['tsx', 'vitest'],
  gitignore: ['/counters.svg', '/preview.png', '/out/','CLAUDE.md'],
});

project.package.addField('type', 'module');

project.addTask('sheet', { exec: 'tsx src/index.ts', receiveArgs: true });
project.testTask.reset('vitest run');
project.addTask('test:watch', { exec: 'vitest' });
project.addTask('format', { exec: 'prettier --write .' });

project.synth();