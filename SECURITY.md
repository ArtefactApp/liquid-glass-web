# Security Policy

## Supported versions

Security fixes are made on the latest `main` branch, which is also what the [live site](https://artefactapp.github.io/liquid-glass-web/) serves.

## Report a vulnerability privately

Please do not open a public issue or pull request with vulnerability details. Use GitHub's [private vulnerability reporting form](https://github.com/ArtefactApp/liquid-glass-web/security/advisories/new).

Include a short description, the affected commit or page, the impact, and reproduction steps or a minimal proof of concept. Do not include personal information, access tokens, or private files.

Reports are reviewed by the maintainers. Please allow reasonable time for verification and a fix before public disclosure.

For non-security bugs, use the public [bug report form](https://github.com/ArtefactApp/liquid-glass-web/issues/new?template=bug_report.yml).

## What the library touches

The library draws to a canvas and reads the page's own text and icons to draw them into the glass scene. It does not send anything over the network. The demo loads its pictures, fonts and sounds from the same site, and the React example loads React from `esm.sh`.
