# Privacy in MyShelf Open

MyShelf Open is a single-user editor served by a local process. You can build a background, edit shelves, use pointer parallax and export images without signing in or providing an API key. The editor has no analytics, tracking pixels or automatic crash reports.

## What stays on this device

- **Scenes and pictures** are stored in the browser for the current address. A project file can contain every picture in the upload library, even pictures you took off the shelves. It can also include filenames, text, lighting settings and hidden objects. To share a background, export a PNG or JPEG and inspect the result first.
- **Camera access** is optional. Head tracking processes video frames in the browser. The editor remembers your chosen camera ID locally. Stop capture by closing Preview or hiding the tab. You can revoke permission in your browser. Light settings you apply can be saved with the scene.
- **Provider keys** go to the local server when you test or save them. New keys stay in server memory by default and expire when the server stops. Closing the browser alone does not stop the server. Enabling **Remember key on this computer** stores the key in an unencrypted file under `~/.config/myshelf-open/providers.json`. Existing saved keys remain there until you remove them or save with the box unchecked. Remove environment credentials at their source.
- **Installed content** is saved in `.local/`. Clearing browser storage does not remove provider files or content packs. Back up projects before clearing site data. Check your device backups and sync settings separately.

## When a network connection is used

| Action | Destination and data |
| --- | --- |
| Install dependencies | npm retrieves the packages in the lockfile. |
| Use object selection or head tracking | If the required model is absent, the browser requests the model file from Google Cloud Storage. The request does not include your picture or camera frames. Run `npm run models` in advance for offline use. |
| Check for updates or download packs | The default catalogue is local. If a publisher URL is configured, the local server requests the catalogue and selected assets over HTTPS. It sends no projects or keys. |
| Test a provider | The selected service receives the credential and a model lookup. |
| Enhance or recreate with a cloud provider | The selected provider receives the preview, editing instructions, model settings and authentication. Processing can cost money. Review the preview before sending. |
| Use manual handoff | You decide whether to share the downloaded image and prompt with an external service. |
| Follow a link or send email | The site or recipient receives your request or message. Your email account may reveal your display name and address. |

Network services can see connection information such as your IP address. Their retention policies apply. Avoid sensitive images and use local tools when possible.

Use the editor on a trusted device. Other programs on the same machine may be able to reach the local server. Do not expose its port or sync the settings directory to a shared location.

For privacy questions, contact [zerohandoffs@gmail.com](mailto:zerohandoffs@gmail.com).
