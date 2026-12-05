"""Regenerate launcher assets from the single vector master; no app runtime deps.

python3 -m pip install -r apps/mobile/scripts/requirements-brand.txt
python3 apps/mobile/scripts/generate-brand-assets.py
"""

from io import BytesIO
from pathlib import Path
import xml.etree.ElementTree as ET

import cairosvg
from PIL import Image


ASSETS = Path(__file__).resolve().parents[1] / "assets"
BRAND = ASSETS / "brand"
SVG_NS = "http://www.w3.org/2000/svg"
ET.register_namespace("", SVG_NS)
SOURCE = ET.fromstring((BRAND / "spotr-mark.svg").read_text())


def vector(*, monochrome=False, background=False, scale=1):
    root = ET.fromstring(ET.tostring(SOURCE))
    if monochrome:
        for element in root.iter():
            if "fill" in element.attrib:
                element.set("fill", "#FFFFFF")
    if scale != 1:
        group = ET.Element(f"{{{SVG_NS}}}g", {
            "transform": f"translate(50 50) scale({scale}) translate(-50 -50)"
        })
        for child in list(root):
            if child.tag != f"{{{SVG_NS}}}title":
                root.remove(child)
                group.append(child)
        root.append(group)
    if background:
        root.insert(1, ET.Element(f"{{{SVG_NS}}}rect", {
            "width": "100", "height": "100", "fill": "#000000"
        }))
    return ET.tostring(root, encoding="unicode") + "\n"


def png(svg, destination, size=1024, opaque=False):
    data = cairosvg.svg2png(bytestring=svg.encode(), output_width=size, output_height=size)
    with Image.open(BytesIO(data)) as image:
        image.convert("RGB" if opaque else "RGBA").save(destination, optimize=True)


def main():
    app = vector(background=True)
    mono = vector(monochrome=True)
    (BRAND / "spotr-app-icon.svg").write_text(app)
    (BRAND / "spotr-mark-monochrome.svg").write_text(mono)
    png(app, ASSETS / "icon.png", opaque=True)
    png(app, ASSETS / "favicon.png", size=64, opaque=True)
    png(vector(), BRAND / "spotr-mark.png")
    # Android's always-visible circle is 66/108 of the layer diameter.
    # Scaling the mark (not the canvas) keeps all painted pixels in that circle.
    png(vector(scale=0.60), ASSETS / "android-icon-foreground.png")
    png(vector(monochrome=True, scale=0.60), ASSETS / "android-icon-monochrome.png")
    Image.new("RGB", (1024, 1024), "#000000").save(ASSETS / "android-icon-background.png")
    png(vector(scale=0.60), ASSETS / "splash-icon.png")
    print("Generated Spotr icon, favicon, adaptive layers, splash and vector exports.")


if __name__ == "__main__":
    main()
