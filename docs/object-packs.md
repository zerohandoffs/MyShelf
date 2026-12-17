# Content Packs

## Install a pack

Choose **Check for updates** from **Scenes** or **Objects**. Review the counts and transfer size, then choose **Download all** or **Download selected**. A required object pack stays selected while a room or layout needs it. Shared files count once toward the combined transfer size.

Find the new templates under **Scenes → Rooms** or **Scenes → Custom**. A first edit creates a copy in **My Scenes**. Browse installed objects by pack under **Objects → Collections**. Selecting a name in the installed list jumps to the matching tab.

The editor uses SD previews and loads HD artwork for export. Only the local installation registry is read on startup. Opening the update dialog checks the configured catalogue. The check and download send no scene contents, photos or provider keys.

A checkout with no remote address reads `artwork/packs/catalogue.json`. If no catalogue has been built, the dialog shows **Local catalogue** and no updates. If an older server is still running after an editor upgrade, stop it and relaunch MyShelf Open once.

## Pack licensing

Check the publisher's terms for each additional pack. The [MyShelf Content License 1.0](../CONTENT-LICENSE.txt) applies to an additional pack only when the publisher explicitly says so. The editor's MIT license covers the software.

When publishing, identify the pack ID, version, covered files and license in the release notes. Include the applicable terms with the download. The pack builder does not assign a license or verify distribution rights. Get separate permission before repackaging sample or starter artwork as a standalone download.

## Prepare an object pack

Create a folder such as `artwork/pack-sources/vintage-toys/`. Put `pack.json` at the top of the folder and create two subfolders, `sd` and `hd`. This example expects `sd/tin-train.webp` and `hd/tin-train.webp` with the same framing, transparency and baseline.

```json
{
  "id": "vintage-toys",
  "name": "Vintage Toys",
  "version": 1,
  "objects": [
    {
      "id": "tin-train",
      "name": "Tin train",
      "category": "figures",
      "height": 115
    }
  ]
}
```

- Add one record and one pair of still WebP files per object. The height is the initial size in pixels on a 1920 × 1080 canvas.
- Choose a category from `books`, `figures`, `plants`, `decor`, `art`, `tech`, `hobby` and `light`.
- Use lowercase letters, digits and single hyphens for IDs. Keep the pack ID, folder name and object IDs stable. Different packs may use the same object ID.
- HD dimensions must both exceed the SD dimensions. The aspect ratios must agree within 5%. Each file can be up to 12 MiB and 16 megapixels. A pack supports up to 500 objects.

From the repository root run `npm run packs`. The command validates the images and writes `artwork/packs/catalogue.json` and `artwork/packs/files/`. It runs entirely locally. Review the output before distribution. Only include artwork you have permission to redistribute.

Test with the local catalogue by opening **Check for updates**. Adding a pack does not require rebuilding the editor. To release an update, retain all previous object IDs, add or change the relevant files or metadata, increment the integer version and rerun the command. The publisher retains other packs already listed in its output.

## Prepare rooms and custom layouts

Each folder in `artwork/pack-sources/` contains one kind of content. Use a unique folder name matching the pack ID. Run the same `npm run packs` command after making changes. Keep existing template IDs and increment the version when changing artwork, positions or settings.

Every template needs a 16∶9 WebP thumbnail at `preview/<template-id>.webp` up to 1920 pixels wide. The template rows run from top to bottom. Each placement is `[object, x, height, lift, recess]` in the 1920 × 1080 scene. X is the horizontal centre. Lift is the optional distance above the shelf in pixels, defaulting to zero. Recess is an optional percentage from 0 to 100, defaulting to 44.

Use a bundled object key or `pack-id/object-id`. The latter must resolve to an object in the catalogue. The installer includes the matching object pack if it is needed. The room and the required packs become visible together after all selected files pass validation.

### Photo rooms

Save this example in `artwork/pack-sources/reading-corners/pack.json`. It uses the Vintage Toys example above. Supply `preview/study.webp` and an empty 1672 × 941 room photograph at `plate/study.webp`.

```json
{
  "id": "reading-corners",
  "name": "Reading Corners",
  "kind": "rooms",
  "version": 1,
  "templates": [{
    "id": "study",
    "name": "Window Study",
    "layout": {
      "type": "open", "left": 0, "right": 1440,
      "cells": [[40, 1400]],
      "shelves": [[35, 410, 10, 0], [455, 820, 27, 1]],
      "backing": [[60, 380], [480, 775]]
    },
    "settings": { "direction": "left", "finish": "oak", "light": 72, "shadow": 85 },
    "rows": [[["vintage-toys/tin-train", 500, 150]], [["book", 350, 180]]]
  }]
}
```

Measure the layout on the 1672 × 941 plate. The left and right limits bound the cabinetry. Each cell is a pair of horizontal edges. Each shelf lists its opening top, front edge, visible depth and slope in pixels. Backing pairs identify the clear wall strip inside each opening. Use one shelf and one backing pair per row, up to six rows. Settings may include light, warmth, shadow, grounding, contact, specular, wear, led, falloff, focus, grain, match, aperture and distortion on a scale of 0 to 100.

### 3D parallax rooms

Set `"parallax": true` on the template. Replace the plate with two 1672 × 941 WebP textures in `wall/<id>.webp` and `grain/<id>.webp`. The renderer builds solid boards, draws their shadows and places the objects at their shelf depths. This renderer supports a single continuous opening with `type` set to `open` and a right edge up to 1450. The wall texture should extend behind the shelves. Optional settings include `eyeHeight`, `azimuth`, `fieldAngle`, `boardDepth` and `edgeSize`.

### Custom layouts

Use `"kind": "custom"` in a separate pack. Only a thumbnail is needed. Each template has its own rows and editable furniture settings. Example template for the `templates` array

```json
{
  "id": "double",
  "name": "Double Bay",
  "layout": {
    "type": "cabinet", "cols": 2, "base": true, "woodBack": false,
    "wall": "#939e8c", "thickness": 22, "depth": 10, "heights": [0.42]
  },
  "settings": { "finish": "maple", "light": 78 },
  "rows": [[["book", 370, 190]], [["sign", 1400, 85]]]
}
```

The optional heights are increasing fractions of the available height for each divider. Omit them to space the rows evenly. Changing a downloaded layout or moving a shelf leaves the original template intact.

## Configure distribution

1. Host the generated directory at a trusted, direct HTTPS address. Put the files under `files/` online before replacing `catalogue.json`. Serve the catalogue with revalidation and allow long caching for the hashed images. Redirects are disabled.
2. For a local trial set `MYSHELF_PACKS_URL=https://example.org/myshelf/packs/` in the root `.env`, replacing the example with the real directory URL. Restart the launcher after changing this setting.
3. To ship a default catalogue with a release, set `releaseURL` in `server/packs.mjs` to the HTTPS directory. The environment variable takes precedence. Subsequent object updates only need new artwork and a new catalogue.

## Storage and recovery

Installed files live under `.local/object-packs/` outside the build. The optional extended edition uses `.local/local-object-packs/`. Back up that folder with your project files when moving machines. A project references pack artwork by ID. A photographic or parallax room needs its original template revision. Transfer the installation folder to preserve old room versions.

The installer uses SHA-256 to compare files, recover from incomplete downloads and detect changes. The configured catalogue is the trusted source of the hashes. A batch is limited to 512 MiB. The installation becomes visible when every selected pair passes verification. If a transfer fails, check again to reuse intact files. The editor retains earlier revisions for saved scenes. An imported scene uses the current revision when the destination has never installed the exact revision it references.
