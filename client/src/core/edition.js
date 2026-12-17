// esbuild selects the local catalogue, the paired Open artwork, or the source-only sample.
export const localArt = process.env.MYSHELF_OPEN_ART === 'local'
export const sampleArt = process.env.MYSHELF_OPEN_ART === 'sample'
export const openArt = !localArt && !sampleArt
export const starterRows = [
  [['design', 149, 149], ['ring', 350, 126], ['mountain', 613, 180],
    ['poetry', 865, 136], ['clock', 1008, 99], ['monstera', 1273, 190]],
  [['orange', 130, 164], ['classics', 349, 135], ['stack', 570, 81],
    ['cactus', 894, 125], ['nordic', 1092, 146], ['jug', 1300, 156]],
  [['monstera', 146, 198], ['leather', 386, 108], ['ring', 617, 125],
    ['stack', 949, 88], ['design', 1239, 166]]
]
export const starterKeys = new Set(['book', 'sign', ...starterRows.flat().map(([id]) => id)])
