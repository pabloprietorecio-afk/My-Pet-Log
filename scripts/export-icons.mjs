// Desde la raíz del proyecto: node scripts/export-icons.mjs
import { Resvg } from '@resvg/resvg-js'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { writeFile } from 'node:fs/promises'

const server = await createServer({ optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false } })
try {
  const { IconLayer } = await server.ssrLoadModule('/src/ui/art/AppIconArt.tsx')
  const svg = (layer, kind) => renderToStaticMarkup(createElement(IconLayer, { layer, kind }))
  await writeFile('public/favicon.svg', svg('full', 'cat') + '\n')
  for (const [density, factor] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
    const dir = 'android/app/src/main/res/mipmap-' + density
    for (const kind of ['cat', 'dog', 'rabbit', 'rodent', 'bird', 'reptile']) {
      const prefix = dir + '/ic_launcher' + (kind === 'cat' ? '' : '_' + kind)
      for (const [layer, suffix] of Object.entries({ full: '', round: '_round', fg: '_foreground', bg: '_background' })) {
        if (layer === 'bg' && kind !== 'cat') continue
        const size = (layer === 'fg' || layer === 'bg' ? 108 : 48) * factor
        const renderer = new Resvg(svg(layer, kind), { fitTo: { mode: 'width', value: size } })
        await writeFile(prefix + suffix + '.png', renderer.render().asPng())
      }
    }
  }
} finally {
  await server.close()
}
