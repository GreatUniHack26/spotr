"""Package the existing landing-page logo without redesigning it.

python3 -m pip install -r apps/mobile/scripts/requirements-brand.txt
python3 apps/mobile/scripts/generate-brand-assets.py
"""

from pathlib import Path

from PIL import Image


ASSETS = Path(__file__).resolve().parents[1] / "assets"
SOURCE = ASSETS / "brand" / "landing-app-icon.png"
RESAMPLE = Image.Resampling.LANCZOS


def main():
    with Image.open(SOURCE) as original:
        source = original.convert("RGB")
    source.resize((1024, 1024), RESAMPLE).save(ASSETS / "icon.png", optimize=True)
    source.resize((64, 64), RESAMPLE).save(ASSETS / "favicon.png", optimize=True)

    # The launcher displays the central 72/108 of each adaptive layer. Keep the
    # original glass silhouette within the smaller 66/108 always-visible circle.
    tile = source.resize((440, 440), RESAMPLE)
    offset = (1024 - tile.width) // 2
    foreground = Image.new("RGBA", (1024, 1024))
    foreground.paste(tile, (offset, offset))
    foreground.save(ASSETS / "android-icon-foreground.png", optimize=True)
    Image.new("RGB", (1024, 1024), "#000000").save(ASSETS / "android-icon-background.png")

    monochrome = Image.new("RGBA", (1024, 1024), (255, 255, 255, 0))
    alpha = Image.new("L", (1024, 1024), 0)
    alpha.paste(tile.convert("L"), (offset, offset))
    monochrome.putalpha(alpha)
    monochrome.save(ASSETS / "android-icon-monochrome.png", optimize=True)

    splash = Image.new("RGB", (1024, 1024), "#000000")
    splash.paste(source.resize((600, 600), RESAMPLE), (212, 212))
    splash.save(ASSETS / "splash-icon.png", optimize=True)
    print("Packaged the unchanged landing-page logo as mobile launcher assets.")


if __name__ == "__main__":
    main()
