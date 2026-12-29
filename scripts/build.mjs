import { buildIndex } from './index-pages.mjs'
import fs from 'node:fs'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
export async function buildSite() {
  process.chdir(fileURLToPath(new URL('..', import.meta.url)))
  const result = await build({
    entryPoints: ['src/main.js'],
    plugins: [
      {
        name: 'exclude-map-screenshots',
        setup(builder) {
          builder.onLoad({ filter: /[\\/]data[\\/]design\.json$/ }, ({ path }) => {
            // Keep the original Figma layers in the editable source, but exclude their image URLs on the web.
            const frames = JSON.parse(fs.readFileSync(path, 'utf8'))
            for (const frame of frames)
              for (const layer of frame.children)
                if (['3421:9864', '3421:9877', '3421:9891'].includes(layer.id)) delete layer.src
            return { contents: JSON.stringify(frames), loader: 'json' }
          })
        }
      }
    ],
    bundle: true,
    minify: true,
    charset: 'utf8',
    write: false,
    target: 'es2020',
    legalComments: 'inline'
  })
  const css =
    fs.readFileSync('node_modules/leaflet/dist/leaflet.css', 'utf8') +
    '\n' +
    fs.readFileSync('src/style.css', 'utf8')
  const files = {
    'app.js': result.outputFiles[0].contents,
    'index.html': fs.readFileSync('src/index.html'),
    'style.css': css
  }
  fs.mkdirSync('site', { recursive: true })
  if (!fs.existsSync('site/config.js')) fs.copyFileSync('public/config.js', 'site/config.js')
  fs.cpSync('node_modules/leaflet/dist/images', 'site/images', { recursive: true })
  fs.copyFileSync('node_modules/leaflet/LICENSE', 'site/Leaflet-LICENSE.txt')
  for (const [name, content] of Object.entries(files)) fs.writeFileSync('site/' + name + '.tmp', content)
  for (const name of Object.keys(files)) fs.renameSync('site/' + name + '.tmp', 'site/' + name)
  buildIndex()

  console.log('已构建 site/index.html')
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildSite()
