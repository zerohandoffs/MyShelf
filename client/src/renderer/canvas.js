// Renderer surfaces are also used inside the live lighting worker.
export const blankCanvas = () =>
  typeof document === 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas')
