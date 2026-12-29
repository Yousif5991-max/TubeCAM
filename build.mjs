/**
 * Bundles the app into one HTML file with fonts inside, so it runs offline in
 * the Android WebView. `--preview` also writes the version framed for review.
 */

import { build } from 'esbuild';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const src = name => join(root, 'src', name);

async function bundle(entry) {
  const result = await build({
    entryPoints: [src(entry)],
    bundle: true,
    minify: true,
    write: false,
    outdir: join(root, 'dist'),
    format: 'iife',
    target: ['chrome111'],
    loader: { '.woff2': 'dataurl' },
    external: ['occt-import-js'],
    legalComments: 'none',
    logLevel: 'warning',
  });
  const text = ext => result.outputFiles.find(f => f.path.endsWith(ext))?.text ?? '';
  return { js: text('.js').replaceAll('</script', '<\\/script'), css: text('.css') };
}

const withOcct = process.argv.includes('--with-occt');
const occtTag = withOcct ? '<script src="./occt/occt-import-js.js" defer></script>' : '';

// occt-import-js (Emscripten embind) calls Function() when registering C++ bindings.
const pageRaw = await readFile(src('index.html'), 'utf8');
const page = withOcct
  ? pageRaw
    .replace("script-src 'unsafe-inline'", "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'")
    .replace('connect-src https://api.anthropic.com', "connect-src 'self' https://api.anthropic.com")
  : pageRaw;
const fill = ({ js, css }, body = '<div id="app"></div>') => page
  .replace('<!-- styles -->', () => `<style>${css}</style>`)
  .replace('<!-- body -->', () => body)
  .replace('<!-- occt -->', () => occtTag)
  .replace('<!-- script -->', () => `<script>${js}</script>`);

await mkdir(join(root, 'dist'), { recursive: true });
const outputs = { 'index.html': fill(await bundle('main.mjs')) };
if (process.argv.includes('--preview')) {
  outputs['preview.html'] = fill(await bundle('preview.mjs'), '<div id="stage"><div id="app"></div></div>');
}
for (const [name, html] of Object.entries(outputs)) {
  await writeFile(join(root, 'dist', name), html);
  console.log(`dist/${name}  ${(html.length / 1024).toFixed(0)} KB`);
}
if (withOcct) {
  const occtSrc = join(root, 'node_modules', 'occt-import-js', 'dist');
  const occtDst = join(root, 'dist', 'occt');
  await cp(occtSrc, occtDst, { recursive: true });
  console.log('dist/occt/  (OpenCascade WASM kernel copied)');
}
