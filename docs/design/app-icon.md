# Spotr app icon

Use the **existing glass earbud-and-dumbbell logo**, not a new monogram or a
redrawn interpretation. The source is copied unchanged from the landing page's
`apps/web/public/brand/app-icon.png` at commit
`7f4007ab1bbd1304952192a2f48bcbc58e06b522` on `AMe_Hackathon` into
`apps/mobile/assets/brand/landing-app-icon.png`.

The landing asset is a 350 × 350 RGB raster. There is no vector master for this
artwork. The 1024 px store export is a Lanczos resize, not newly rendered detail.
The original colours, glass, lighting, earbud and dumbbell are preserved. No new
corners, borders, lettering or shadows are added. The landing page is unchanged.

## Exports

- `apps/mobile/assets/icon.png`: opaque RGB, 1024 × 1024; used by the existing
  Expo app icon config. A new native build is needed to update an installed icon.
- `favicon.png`: 64 × 64, from the same original asset.
- `android-icon-foreground.png`: the original logo centred on a transparent
  1024 px adaptive layer, with a black background layer. Artwork is reduced to
  keep the glass edges inside Android's central 66/108-diameter safe circle.
- `android-icon-monochrome.png`: the same artwork's luminance in the alpha
  channel, with white ink, for Android system tinting. This is a tonal rendering
  of the existing logo, not a newly designed symbol.
- `splash-icon.png`: the same logo centred on black; no new splash configuration.

No identifiers, signing settings, app screens or landing-page files are changed.
The existing onboarding illustration and wordmark are outside this launcher-only
change. This does not upload a TestFlight build.

## Regenerate

From the repository root, with Python 3.10+:

```sh
python3 -m pip install -r apps/mobile/scripts/requirements-brand.txt
python3 apps/mobile/scripts/generate-brand-assets.py
```

Pillow is an authoring-only dependency, not a mobile runtime dependency. Commit
the original asset and generated exports together. Do not recreate the logo
with SVG shapes or replace it with a generic speech/fitness icon.
