# Spotr app mark

The app mark is a custom **S that ends in a speech tail**: Spotr's name and its
voice-first interaction in one continuous silhouette. It uses the landing page's
lime (`#B4F22E`), true-black background, soft terminals and heavy, rounded type
language. The open upper stroke and pointed lower return make the mark asymmetric
and recognisable without an enclosing badge. It is a drawn path, not a font glyph.

The first exploration paired an earbud with a dumbbell, as on the landing page.
That was rejected because two separate pictograms did not give Spotr a strong
identity. The final direction removes both objects, gradients, glass rims and tiny
details. Name and speech are communicated by the silhouette, not colour alone.

The landing page and its wordmark are unchanged. Its design reference is
[`AMe_Hackathon/docs/design/README.md`](https://github.com/GreatUniHack26/spotr/blob/AMe_Hackathon/docs/design/README.md).

## Assets

- `apps/mobile/assets/brand/spotr-mark.svg` is the editable, transparent vector master.
- `spotr-app-icon.svg` is the square black-background vector export.
- `spotr-mark-monochrome.svg` is a single-white-ink transparent export.
- `spotr-mark.png` is the transparent 1024 px raster export.
- `apps/mobile/assets/icon.png` is the opaque RGB 1024 px iOS/store source.
- Android foreground and monochrome layers have identical geometry and transparent
  margins; all artwork fits inside the central 66/108-diameter safe circle. The
  background layer is solid black. System masks supply the final icon shape.
- The existing favicon and splash asset are regenerated from the same master.

The current Expo config already references these launcher paths; no native config,
bundle identifier or signing changes are needed. A new native build is required
to see the new installed launcher icon. This change does not upload a store build.

## Usage

Use the lime mark on black. Use the monochrome silhouette for themed icons,
single-colour printing and system tinting. Do not add pictograms, a glass enclosure
or shadow, distort the mark, or bake rounded corners into
the square store asset. Leave the provided margins intact. At sizes below 24 px,
use the generated favicon rather than adding detail to the mark.

## Rebuild

From the repository root, with Python 3.10+:

```sh
python3 -m pip install -r apps/mobile/scripts/requirements-brand.txt
python3 apps/mobile/scripts/generate-brand-assets.py
```

These are authoring-only Python dependencies, not mobile runtime dependencies.
Commit the regenerated images with any vector-master change. Platform references:
[Android adaptive icons](https://developer.android.com/develop/ui/views/launch/icon_design_adaptive)
and [Apple app icons](https://developer.apple.com/design/human-interface-guidelines/app-icons).
