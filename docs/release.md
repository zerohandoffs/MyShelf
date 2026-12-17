# Release checklist

Use a clean checkout of the proposed release. Keep local review logs and private account details outside the repository.

## Source and identity

- [ ] Review the complete staged diff and file list. Run `git diff --cached --check` and `npm run check:release`. Inspect the archive, its metadata and the rendered preview.
- [ ] Verify the author, committer, contact address and complete reachable history. Check the authenticated account and public profile separately. Confirm the exact owner, repository name and visibility before publishing.
- [ ] Review code and artwork permissions, including starter objects, rooms, textures, previews and third-party notices. The [MIT license](../LICENSE) covers code and documentation. Original illustrations have a [separate license](../CONTENT-LICENSE.txt).
- [ ] Update the [security policy](../SECURITY.md) and [privacy guide](../PRIVACY.md) if storage or network behaviour changes.

## Build and test

1. Install with `npm ci --ignore-scripts`. Run `npm audit` with registry access and investigate any advisories. Run `npm test` and `npm start`. Check the operating system matrix and launchers.
2. Check 30 SD/HD pairs, nine furnished Rooms, six furnished Custom layouts and Empty shelves. Open a template, edit it, reload My Scenes, undo, rename, duplicate and delete a copy. Save and reopen a project.
3. Check keyboard navigation, narrow screens and current Safari and Chromium. Try an upload, cutout, Fill, lighting, shadows, camera denial and camera shutdown. Verify 1080p and 4K exports contain no guide or tracking offsets.
4. Verify local editing without credentials. Use simulated cloud responses to test provider errors, session keys and removal. Check for unexpected network requests and private information in build output.

## Optional content updates

Keep the feed local until compatible content has been approved. Follow the [pack guide](object-packs.md) to verify artwork permissions, dependency selection, cancellation, offline use and a second check with no duplicate downloads. Publish approved assets before replacing the catalogue. Retain old revisions for saved scenes.

## Publish

Confirm the approved commit and destination. Publish only that history. Check the public page and test the download in a signed-out browser. Document known limitations and the versions actually tested.
