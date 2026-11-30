# Chrome Web Store assets

Generated visuals for the store listing. They render the real popup and palette
with fictional demo data (`src/preview-stub.js`) in headless Chrome.

| File | Store slot |
| --- | --- |
| `store-icon-128.png` | Store icon (128×128, 96px artwork + 16px padding) |
| `screenshot-1-palette.png` … `screenshot-5-save.png` | Screenshots (1280×800) |
| `promo-small-440x280.png` | Small promo tile |
| `promo-marquee-1400x560.png` | Marquee promo tile |

## Regenerate

From the PromptPocket app repository (needs `sharp` and Google Chrome):

```bash
node scripts/generate-extension-assets.mjs          # icons + store visuals
node scripts/generate-extension-assets.mjs --icons-only
CHROME_PATH=/path/to/chrome node scripts/generate-extension-assets.mjs
```

Scenes are plain HTML pages in `src/scenes/`, named `<name>@<width>x<height>.html`.

## Package for upload

```bash
cd chrome-extension
zip -r ../promptpocket-extension-$(jq -r .version manifest.json).zip . -x 'store/*' '.git*' '*.DS_Store'
```
