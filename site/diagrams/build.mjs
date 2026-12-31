import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { render } from './render.mjs'

const site = resolve(import.meta.dirname, '..')
const page = join(site, 'dist/language-models/index.html')
const html = await readFile(page, 'utf8')
const output = await render(html, join(site, 'guides/01-language-models'), join(site, 'dist/assets'))
await writeFile(page, output)
