"""Bounded raster decoding and palette contour tracing."""

import base64
import io
import math
import time

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_FILE_BYTES = 24 * 1024 * 1024
MAX_PIXELS = 48_000_000
MAX_FULL_DECODE_PIXELS = 24_000_000
MAX_POLYGONS = 30_000
MAX_VERTICES = 350_000
FORMATS = ("JPEG", "PNG", "WEBP", "GIF", "BMP")


class ConversionError(ValueError):
    def __init__(self, message, status=422):
        super().__init__(message)
        self.status = status


def _decode(source, resolution):
    try:
        with Image.open(source, formats=FORMATS) as image:
            source_width, source_height = image.size
            pixel_limit = MAX_PIXELS if image.format == "JPEG" else MAX_FULL_DECODE_PIXELS
            if source_width * source_height > pixel_limit:
                raise ConversionError(f"This image exceeds the {pixel_limit // 1_000_000} MP limit for {image.format}.", 413)
            has_alpha = "A" in image.getbands() or "transparency" in image.info
            rotated = image.getexif().get(274) in (5, 6, 7, 8)
            if rotated:
                source_width, source_height = source_height, source_width
            scale = min(1, resolution / max(source_width, source_height))
            width = max(1, round(source_width * scale))
            height = max(1, round(source_height * scale))
            decode_size = (height, width) if rotated else (width, height)
            # Draft requests a native JPEG downsample before Pillow allocates decoded pixels.
            image.draft("RGB", decode_size)
            mode = "RGBA" if has_alpha else "RGB"
            if image.mode != mode:
                image = image.convert(mode)
            if image.size != decode_size:
                image = image.resize(decode_size, Image.Resampling.LANCZOS, reducing_gap=2)
            ImageOps.exif_transpose(image, in_place=True)
            image.info.clear()
            return image, (source_width, source_height)
    except Image.DecompressionBombError as error:
        raise ConversionError("This image exceeds the decoded pixel limit.", 413) from error
    except (UnidentifiedImageError, OSError, SyntaxError) as error:
        raise ConversionError("Could not decode this image. Choose a valid JPEG, PNG, WebP, GIF or BMP.", 400) from error


def _palette_labels(image, num_colors):
    exact = image.getcolors(num_colors)
    if exact:
        palette = sorted(color for _, color in exact)
        pixels = np.asarray(image)
        labels = np.zeros(pixels.shape[:2], np.uint16)
        for index, color in enumerate(palette):
            labels[np.all(pixels == color, axis=2)] = index
        return labels, palette, 1.0

    filtered = cv2.bilateralFilter(np.asarray(image), 7, 40, 36)
    pixels = filtered.reshape(-1, 3)
    rng = np.random.default_rng(17)
    if len(pixels) > 8192:
        pixels = pixels[rng.choice(len(pixels), 8192, replace=False)]
    sample = np.unique(pixels, axis=0).astype(np.float32)
    if len(sample) > num_colors:
        _, _, sample = cv2.kmeans(
            sample, num_colors, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 20, 0.2),
            1, cv2.KMEANS_PP_CENTERS,
        )
    palette = np.clip(np.rint(sample), 0, 255).astype(np.uint8)
    # Rank the palette by luminance so the following median uses an ordered tone scale.
    palette = palette[np.argsort(palette @ [0.2126, 0.7152, 0.0722], kind="stable")]
    # Pillow assigns the full raster to the sampled palette without a pixels × colors matrix.
    palette_image = Image.new("P", (1, 1))
    palette_image.putpalette(palette.flatten().tobytes())
    labels = Image.fromarray(filtered).quantize(palette=palette_image, dither=Image.Dither.NONE)
    return cv2.medianBlur(np.asarray(labels), 3), palette, 2.25


def _rectangle(x0, y0, x1, y1):
    return ((x0, y0), (x1, y0), (x1, y1), (x0, y1))


def _alpha_labels(image, num_colors):
    # Quantize RGB independently. Preserve the full alpha channel, including zero.
    pixels = np.array(image)
    alpha = pixels[:, :, 3]
    pixels[alpha == 0] = 0
    reduced = Image.fromarray(pixels).convert("RGB").quantize(colors=num_colors)
    raw = reduced.getpalette()
    palette = [tuple(raw[index:index + 3]) for index in range(0, len(raw), 3)]
    labels = (np.asarray(reduced, dtype=np.uint16) << 8) | alpha
    # Invisible pixels need no color splits.
    labels[alpha == 0] = 0
    return labels, palette


def _alpha_regions(labels, check_cancel):
    # Disjoint rectangles preserve holes and avoid compositing a translucent color twice.
    # Consecutive scanlines with the same run share one rectangle.
    active = {}
    for y, row in enumerate(labels):
        check_cancel()
        ends = np.flatnonzero(row[1:] != row[:-1]) + 1
        runs = {}
        for x0, x1 in zip(np.r_[0, ends], np.r_[ends, len(row)]):
            color = int(row[x0])
            if color & 255:
                key = (int(x0), int(x1), color)
                runs[key] = active.pop(key, y)
        for (x0, x1, color), y0 in active.items():
            yield 0, color, _rectangle(x0, y0, x1, y)
        active = runs
    for (x0, x1, color), y0 in active.items():
        yield 0, color, _rectangle(x0, y0, x1, len(labels))


def _opaque_regions(labels, palette, epsilon, min_area, check_cancel):
    height, width = labels.shape
    if min(width, height) == 1:
        for area, key, points in _alpha_regions((labels.astype(np.uint16) << 8) | 255, check_cancel):
            yield area, key >> 8, points
        return
    background = int(np.bincount(labels.ravel(), minlength=len(palette)).argmax())
    yield width * height + 1, background, _rectangle(0, 0, width, height)
    mask = np.empty_like(labels, dtype=np.uint8)
    for color in np.unique(labels):
        check_cancel()
        np.equal(labels, color, out=mask)
        contours, _ = cv2.findContours(mask, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        for contour in contours:
            area = cv2.contourArea(contour)
            if area < min_area:
                continue
            perimeter = cv2.arcLength(contour, True)
            points = cv2.approxPolyDP(contour, min(1.0, epsilon * perimeter), True).reshape(-1, 2)
            if len(points) >= 3:
                # OpenCV reports pixel centers. Extend edge pixels to the outer border.
                last = (width - 1, height - 1)
                points = np.where((points == last) & (points != 0), points + 1, points)
                yield area, int(color), points


def _geometry(image, num_colors, epsilon, min_area, check_cancel):
    if image.mode == "RGBA" and image.getextrema()[3] == (255, 255):
        image = image.convert("RGB")
    has_alpha = image.mode == "RGBA"
    if has_alpha:
        labels, palette = _alpha_labels(image, num_colors)
        edge_width = 0
        regions = _alpha_regions(labels, check_cancel)
    else:
        labels, palette, edge_width = _palette_labels(image, num_colors)
        regions = _opaque_regions(labels, palette, epsilon, min_area, check_cancel)
    check_cancel()
    vertices = 0
    shapes = []
    colors = set()
    for area, index, points in regions:
        vertices += len(points)
        if len(shapes) >= MAX_POLYGONS or vertices > MAX_VERTICES:
            raise ConversionError("This image produced too many vertices or equations. Lower the trace size or palette and retry.")
        color_index, alpha = (index >> 8, index & 255) if has_alpha else (index, 255)
        rgb = "#{:02x}{:02x}{:02x}".format(*palette[color_index])
        colors.add(rgb)
        shapes.append((area, rgb, alpha, " ".join(f"{x},{y}" for x, y in points)))
    shapes.sort(key=lambda shape: shape[0], reverse=True)
    check_cancel()
    return [shape[1:] for shape in shapes], vertices, len(colors), has_alpha, edge_width


def process_image(source, *, resolution=768, num_colors=48, epsilon=0.0005, min_area=1.0,
                  check_cancel=lambda: None):
    """Return one ordered list of colored polygons in trace-pixel coordinates."""
    if not (128 <= resolution <= 1024 and 2 <= num_colors <= 256
            and math.isfinite(epsilon) and 0 <= epsilon <= 0.01
            and math.isfinite(min_area) and 0 <= min_area <= 100):
        raise ConversionError("Use a trace size of 128–1024, 2–256 colors, simplification of 0–0.01 and minimum area of 0–100.", 400)
    started = time.perf_counter()
    image, (source_width, source_height) = _decode(source, resolution)
    check_cancel()
    shapes, vertices, used_colors, has_alpha, edge_width = _geometry(image, num_colors, epsilon, min_area, check_cancel)
    width, height = image.size
    preview = io.BytesIO()
    image.save(preview, format="PNG", compress_level=1)
    check_cancel()
    return {
        "stats": {
            "width": width, "height": height,
            "source_width": source_width, "source_height": source_height,
            "requested_colors": num_colors, "used_colors": used_colors,
            "total_polygons": len(shapes), "vertices": vertices,
            "conversion_ms": round((time.perf_counter() - started) * 1000),
            "has_alpha": has_alpha, "edge_width": edge_width,
        },
        "polygons": shapes,
        "source_png": base64.b64encode(preview.getbuffer()).decode("ascii"),
    }
