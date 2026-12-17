# Security

## Report an issue privately

Email [zerohandoffs@gmail.com](mailto:zerohandoffs@gmail.com) with the affected version, platform, impact and steps to reproduce using synthetic data. Please keep sensitive details out of public issues. Omit credentials, project files, photos, private paths and unredacted logs.

If a key may have been exposed, revoke it at the provider before sending a report. Removing a key from the editor does not revoke it.

## Run locally

- Use a maintained Node.js release and install from the lockfile. Keep the editor on the loopback interface. It has no multi-user authentication. Do not use a public tunnel, port forwarding or a reverse proxy.
- Use a trusted computer and browser profile. Leave **Remember key on this computer** off on shared devices. Stop the local server when done.
- Open projects and content packs from trusted sources. File hashes validate downloads against the selected catalogue. They do not verify the publisher's identity.
- Keep your application settings, project files, developer credentials and private artwork out of source control. Read the [privacy guide](PRIVACY.md) before sharing.

## Review a contribution

Run `npm run check:release` after staging changes, then `npm test` and `npm audit`. Review new dependencies, network destinations and binary files manually. The automated checks cover selected patterns and cannot establish that a release is free of security issues.
