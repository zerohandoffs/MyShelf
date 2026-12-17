import { createCanvas } from '@napi-rs/canvas'
import { writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

export async function sceneSources(source, ref, version = 1) {
  const layout = {
    left: 0, right: 1440, type: 'open', cells: [[40, 1400]],
    shelves: [[35, 410, 10, 0], [455, 820, 27, 1]], backing: [[60, 380], [480, 775]]
  }
  const rows = [[[ref, 490, 170, 0, 45]], [['book', 312, 130]]]
  const packs = [
    { id: 'studio-rooms', name: 'Studio Rooms', kind: 'rooms', version, templates: [
      { id: 'sunny', name: 'Bright studio', layout, rows, settings: { light: 72 + version, shadow: 85 } },
      { id: 'loft', name: 'Loft & <Oak>', layout, rows, parallax: true,
        settings: { finish: 'oak', eyeHeight: 156, azimuth: 7, boardDepth: 26 } }
    ] },
    { id: 'open-layouts', name: 'Open layouts', kind: 'custom', version: 1, templates: [
      { id: 'minimal', name: 'Custom twin', rows, layout: { cols: 2, heights: [0.42], wall: '#ccbb88' } }
    ] }
  ]
  for (const pack of packs) {
    const folder = join(source, pack.id)
    for (const item of pack.templates) {
      const layers = pack.kind === 'custom' ? [] : item.parallax ? ['wall', 'grain'] : ['plate']
      for (const layer of ['preview', ...layers]) {
        const board = layer === 'preview' ? createCanvas(320, 180) : createCanvas(1672, 941)
        const ctx = board.getContext('2d')
        ctx.fillStyle = { plate: '#907666', wall: '#ddddaa', grain: '#995533', preview: '#557766' }[layer]
        ctx.fillRect(0, 0, board.width, board.height)
        await mkdir(join(folder, layer), { recursive: true })
        await writeFile(join(folder, layer, item.id + '.webp'), board.toBuffer('image/webp', 90))
      }
    }
    await writeFile(join(folder, 'pack.json'), JSON.stringify(pack))
  }
}
