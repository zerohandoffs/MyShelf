# MyShelf Open

Create a 16:9 background for video calls. Place your own objects on a bookshelf, adjust the light, and export a PNG or JPEG up to 3840 × 2160.

![Kew room with a walnut bookshelf, a camera, books and plants](docs/kew.webp)

[Getting started](GETTING_STARTED.md) · [Development](CONTRIBUTING.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md)

## Try it

Use Node.js 22.13 or newer. From a clean checkout, run

```sh
npm ci --ignore-scripts
npm run build
npm start
```

Open [the local editor](http://127.0.0.1:5218). The Mac and Windows launchers can also prepare the first build and open your browser.

1. Choose **Objects → Add your own object**. Upload an image, then choose **Cut out an object** or **Enhance with AI**. You can also place a transparent image directly.
2. Drag the item onto a shelf. Double-click to edit it. You can also personalise a book or add a frame to an upload.
3. Open **Scenes → Rooms → Kew · Walnut** for solid shelves with perspective and depth. **Preview** lets you try parallax by moving the pointer or enabling **Head tracking**. Camera access is optional. **Apply light** copies the measured light to the design.
4. Save an editable project from the project menu or export a still background. Preview motion and the alignment silhouette stay out of the export.

The included starter collection includes 30 objects, nine **Rooms** scenes and six **Custom** layouts. **Keep my objects** adapts the current objects to new shelves. **Custom → Empty shelves** starts with a blank scene and keeps your uploaded images.

Opening a template leaves it unchanged. The first edit creates a personal copy in **My Scenes**. Reopen a copy to continue editing, or use its menu to rename, duplicate or delete it. Scenes are local to this browser and site address. Use **Save project file** before switching browsers or clearing site data.

Editing and parallax preview use small images. Export automatically loads the matching full-size images for visible objects and keeps their placement. If an HD file fails to load, the editor uses the SD version and shows a warning.

Choose **Check for updates** in **Scenes** or **Objects** to add furnished rooms, editable custom layouts and SD/HD objects. Required object packs are selected automatically. Installed packs work offline. This checkout uses a local catalogue until an HTTPS source is configured. See [Content Packs](docs/object-packs.md) for the folder layout, local publisher and distribution settings.

The 30 illustrated objects and all 15 furnished scenes are included. No account or image provider is required.

## Privacy and AI

- The server listens on the loopback interface. Keep it local to a single user. Set `PORT` to change the port.
- Autosave uses browser storage. Project files can contain uploaded pictures, including pictures removed from the canvas but kept in the library.
- Manual cutouts and detail sharpening run locally. Click selection and camera tracking may download model files from Google. Camera analysis runs in the browser. Closing Preview or hiding the tab stops capture.
- Under **Settings · AI providers** in the sidebar, you can choose on-device processing, manual ChatGPT handoff, OpenAI, Gemini or fal. Provider connection tests and generation requests are explicit actions. Cloud processing sends the reference image shown in the object editor. Review the image and provider before starting. Export runs locally.
- New keys stay in server memory until you stop the server. Select **Remember key on this computer** only if you want to save one in an unencrypted file outside the project. See [Privacy](PRIVACY.md) for storage locations and network requests.

## Project status

Version 0.1.0 is a local preview. The editor supports still export and interactive preview. Video publishing, live person compositing and native camera drivers are outside this repository.

## Contact

Email [zerohandoffs@gmail.com](mailto:zerohandoffs@gmail.com). Please report security issues [privately](SECURITY.md).

## Licenses

The MyShelf Open code and accompanying documentation are licensed under the [MIT License](LICENSE). Keep the copyright and permission notices when distributing copies or substantial portions of the software.

The [MyShelf Content License 1.0](CONTENT-LICENSE.txt) covers the original sample and starter artwork. You can edit the artwork and share finished backgrounds for personal or commercial use without attribution. MyShelf forks can include the artwork with its license. Redistributing individual assets, selling asset packs or adding the artwork to an unrelated application's library requires separate permission.

Check the terms for each additional pack. User uploads, third-party components and model files retain their own terms. Open **Help & shortcuts → Licenses and notices** to read the notices for your build in `notices.txt`.
