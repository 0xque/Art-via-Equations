"""Make deterministic QA images, optionally with synthetic inputs only."""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw


def make_fixtures(destination, photo):
    destination.mkdir(parents=True, exist_ok=True)
    size = (360, 252)
    illustration = Image.new("RGB", size, "#eddfbe")
    draw = ImageDraw.Draw(illustration)
    draw.rectangle((12, 12, 347, 239), fill="#1b2930")
    draw.ellipse((139, 34, 225, 120), fill="#eab366")
    draw.polygon([(13, 175), (109, 83), (166, 157), (244, 89), (346, 182), (346, 238), (13, 238)], fill="#4d6c69")
    draw.polygon([(13, 196), (132, 138), (202, 182), (266, 145), (346, 198), (346, 238), (13, 238)], fill="#a85639")
    draw.polygon([(13, 216), (82, 186), (162, 211), (245, 176), (346, 213), (346, 238), (13, 238)], fill="#e39459")
    draw.line((69, 220, 155, 220, 197, 207, 275, 207), fill="#f4d591", width=2)
    illustration.save(destination / "illustration.png")
    with Image.open(photo) if photo else illustration.copy() as image:
        image.save(destination / "photo.jpg", quality=93)
        image.resize((7680, 5120), Image.Resampling.BICUBIC).save(destination / "large.jpg", quality=93)
    alpha = Image.new("RGBA", (200, 120), "#00000000")
    draw = ImageDraw.Draw(alpha)
    draw.rectangle((0, 0, 199, 119), fill="#aa462980")
    draw.ellipse((50, 15, 150, 105), fill="#00000000")
    draw.rectangle((85, 45, 115, 75), fill="#587a94ff")
    alpha.save(destination / "alpha.png")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("destination", type=Path)
    parser.add_argument("--photo", type=Path, default=Path("/usr/share/doc/ImageMagick-7/www/image/mountains.jpg"))
    parser.add_argument("--synthetic", action="store_true", help="Use the generated illustration for the JPEG fixtures.")
    args = parser.parse_args()
    make_fixtures(args.destination, None if args.synthetic else args.photo)
