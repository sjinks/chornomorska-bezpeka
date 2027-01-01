# Social preview image

`social-preview.svg` is the editable source of the generic lighthouse graphic used in social-link cards. The raster file `public/social-preview.png` is committed so production builds do not depend on an image renderer or its fonts.

To regenerate (Inkscape with DejaVu Sans and DejaVu Sans Bold, plus Pillow):

```sh
inkscape assets/social-preview.svg --export-type=png --export-filename=/tmp/social-preview.png
python3 -c 'from PIL import Image; Image.open("/tmp/social-preview.png").convert("RGB").save("public/social-preview.png", optimize=True)'
```

Open Graph and Twitter Card image URLs are absolute and use the same configured production base as canonical URLs. On a deployment preview, the new image might not yet exist at that production URL. Inspect the preview's HTML metadata and image asset separately; actual social-card rendering and cache refresh can only be confirmed after the production URL serves the image.
