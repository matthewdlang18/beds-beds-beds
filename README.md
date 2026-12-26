# Beds Beds Beds website

Static site for Beds Beds Beds, 8074 W McNab Rd, North Lauderdale, FL. No dependencies beyond Node 18+.

- `site.config.json`: all business facts (domain, hours, prices, brands). Edit this first.
- `build.mjs`: generates every page, `sitemap.xml`, `robots.txt` and `llms.txt` into `public/`.
- `src/styles.css`: the design.

## Build

```bash
node build.mjs
```

## Preview

```bash
python3 -m http.server 4173 --directory public
```

## Deploy

Upload the `public/` folder to any static host (Cloudflare Pages, Netlify, GitHub Pages). Set `domain` in `site.config.json` to the live address and rebuild first, because canonical URLs, the sitemap and structured data all use it.
