import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

// Library mode embeds font assets. Bundle only sample screens for file:// review.
const result = await build({
  envFile: false,
  mode: 'review',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    write: false,
    lib: { entry: fileURLToPath(new URL('../src/review.tsx', import.meta.url)), formats: ['iife'], name: 'DesignReview' },
  },
})
const { output } = Array.isArray(result) ? result[0] : result
const js = output.find(file => file.type === 'chunk').code
const css = output.find(file => file.fileName.endsWith('.css')).source
const html = [
  '<!doctype html><html lang="en"><head><meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<meta http-equiv="Content-Security-Policy" content="connect-src \'none\'; font-src data:; img-src data:">',
  '<title>WhoPayWho · Design review</title>',
  '<style>', css, '</style></head><body><div id="root"></div>',
  '<script>', js.replace(/<\/script/gi, '<\\/script'), '</script></body></html>',
].join('')
await mkdir('dist', { recursive: true })
await writeFile('dist/review.html', html)
