# Development

Use Node.js 22.13 or newer. Install the pinned packages with `npm ci --ignore-scripts`. Run `npm run dev` and reload the browser after the rebuild message. Run `npm test` before submitting changes. Tests use a canvas-backed DOM, temporary settings files and simulated provider responses.

- Keep all controls accessible by keyboard. Use English for interface text and accessible names.
- Preserve project keys and validate imported values. Test save, re-open and undo.
- Keep credentials, generated projects, real camera captures and private art out of source and fixtures.
- Keep camera analysis local. Check permission denial, tab hiding, late permission grants and closing the preview. Test a real camera before release.
- Compare exports at 1920 × 1080 and 3840 × 2160. Check that the guide and tracking offsets never appear.
- Keep the starter file list in scripts/starter.mjs and the standalone sample in scripts/sample-art.mjs. Record the source and redistribution terms of any proposed third-party materials.

## Contribution license

Submit code and documentation under the project's [MIT License](LICENSE). For artwork, identify the source and the permissions you can grant. Before adding artwork to the sample or starter collection, verify that its terms allow distribution under the [MyShelf Content License](CONTENT-LICENSE.txt). Keep third-party license notices intact.

## Local illustrations

The reviewed images in `artwork/starter/` are tracked. New and replacement material needs a manual review before release. New image paths are ignored by default. The builder selects 30 pairs in objects/ and hd/, four room images in rooms/, and three textures (oak.webp, kew/wall.webp and kew/walnut.webp). For the SD slot, use the preview with the same key and crop as its full-size counterpart. Keep the older mountain and nordic images in objects/ for saved files. Books with custom text and nameplates are drawn by the editor.

The 15 Open scenes use the positions in client/src/core/open-scenes.js and the full collection in interiors.js. Generate previews with the normal build. The tests check shelf bounds, overlap, legacy imports and coverage of all 30 objects.

Run `npm run build` after installing the pack. Missing files in a partially installed pack stop the build before the previous output is removed. A checkout without this directory uses the sample drawings.

## Code map

The browser entry point is client/src/main.js. The core and editor folders define scene data and interactions. The depth and renderer folders handle projection, shading and still export. The vision folder contains object cutouts and optional local motion and light analysis. AI provider calls run in the local server. The build copies only explicitly selected assets.

The starter build uses `dist` on port 5218. The extended catalogue requires private development files excluded from this checkout.

Before publishing, review the [release checklist](docs/release.md). Stage only the intended paths and run `npm run check:release`. Report vulnerabilities using [SECURITY.md](SECURITY.md).
