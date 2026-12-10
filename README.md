# Play On website

Static site, published on Netlify from the `main` branch. No build step.

- `index.html`: the page
- `site.js`: applies published edits from `content.json`
- `admin.js`: the editor, loaded only at `/#admin`
- `content.json`: published text, links, images and hidden sections
- `assets/`: runtime and images
- `_headers`: caching and security headers

Netlify settings: build command empty, publish directory `.` (repo root).
