"""Run guarded conversions serially and render each completed result for comparison."""
import argparse
import base64
import io
import json
import os
from pathlib import Path
import re
import resource
import subprocess
import sys
import time

FIXTURES = ("illustration.png", "photo.jpg", "large.jpg")
RSS_LIMIT = 900 * 1024  # KiB
AS_LIMIT = 1250000000  # Bytes


def measure(args):
    import cv2

    cv2.setNumThreads(2)
    cv2.setRNGSeed(17)
    from app import app

    payload = args.fixture.read_bytes()
    start = time.perf_counter()
    with app.test_client() as client:
        if args.mode == "before":
            response = client.post("/api/process", json={
                "image": base64.b64encode(payload).decode(), "num_colors": args.colors,
            })
        else:
            response = client.post(f"/api/process?colors={args.colors}&resolution={args.resolution}",
                                   data=payload, content_type="application/octet-stream")
    body = response.get_json()
    wall = time.perf_counter() - start
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    if not response.is_json or response.status_code != 200:
        sys.exit(f"{response.status_code}: {body}")
    data = body["data"]
    stats = data["stats"]
    vertices = (sum(expression.count(",") + 1 for expression in data["desmos_strings"]) // 2
                if args.mode == "before" else stats["vertices"])
    print(json.dumps({
        "status": "completed", "wall_s": round(wall, 3), "peak_rss_kib": peak,
        "equations": stats["total_polygons"], "vertices": vertices,
        "response_bytes": len(response.data), "width": stats["width"], "height": stats["height"],
    }), flush=True)
    args.output.write_bytes(response.data)


def guarded_measure(root, mode, fixture, output, colors, resolution, deadline):
    env = os.environ.copy()
    env["PYTHONPATH"] = os.pathsep.join(filter(None, (str(root), env.get("PYTHONPATH"))))
    env["OPENBLAS_NUM_THREADS"] = "1"
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    command = [
        "prlimit", f"--as={AS_LIMIT}", "--", sys.executable, str(Path(__file__).resolve()), "measure",
        mode, str(fixture), str(output), "--colors", str(colors), "--resolution", str(resolution),
    ]
    start = time.monotonic()
    child = subprocess.Popen(command, cwd=root, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    high = 0
    stopped = None
    while child.poll() is None:
        try:
            status = Path(f"/proc/{child.pid}/status").read_text()
            if found := re.search(r"^VmHWM:\s+(\d+)", status, re.M):
                high = max(high, int(found[1]))
        except FileNotFoundError:
            pass
        if high >= RSS_LIMIT or time.monotonic() - start >= deadline:
            stopped = "RSS guard" if high >= RSS_LIMIT else "time guard"
            child.kill()
            break
        time.sleep(.05)
    stdout, stderr = child.communicate()
    if stopped or child.returncode:
        return {"status": stopped or "failed", "wall_s": round(time.monotonic() - start, 3),
                "rss_lower_bound_kib": high, "returncode": child.returncode, "error": stderr.strip()[-500:]}
    return json.loads(stdout)


def fidelity(fixture, result, mode, render):
    import numpy as np
    from PIL import Image, ImageOps

    data = json.loads(result.read_bytes())["data"]
    width, height = (data["stats"][key] for key in ("width", "height"))
    if mode == "before":
        def baseline_polygons():
            scale = max(width, height) / 20
            for expression in data["desmos_expressions"]:
                pairs = re.findall(r"\((-?[\d.]+),(-?[\d.]+)\)", expression["latex"])
                points = " ".join(f"{float(x) * scale + width / 2:.3f},{height / 2 - float(y) * scale:.3f}"
                                  for x, y in pairs)
                yield expression["color"], 255, points

        polygons = baseline_polygons()
    else:
        polygons = data["polygons"]
    trace = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">']
    stroke = data["stats"].get("edge_width", .6)
    for color, alpha, points in polygons:
        trace.append(f'<polygon points="{points}" fill="{color}" fill-opacity="{alpha / 255}" stroke="{color}" stroke-width="{stroke}" stroke-linejoin="round"/>')
    trace.append("</svg>")
    raw = subprocess.check_output(["rsvg-convert"], input="\n".join(trace).encode())
    render.write_bytes(raw)

    args = (360, 360)
    actual = Image.open(io.BytesIO(raw)).convert("RGB")
    actual.thumbnail(args, Image.Resampling.LANCZOS)
    with Image.open(fixture) as original:
        original.draft("RGB", actual.size)
        expected = ImageOps.exif_transpose(original).convert("RGB").resize(actual.size, Image.Resampling.LANCZOS)
    a, b = (np.asarray(image, dtype=np.float32) for image in (actual, expected))
    err = np.abs(a - b)
    edge_a, edge_b = (np.abs(np.diff(image, axis=1)).mean(axis=2) for image in (a, b))
    # Measure color and horizontal edge contrast at the same comparison size.
    return {"rgb_mae": round(float(err.mean()), 2),
            "edge_mae": round(float(np.abs(edge_a - edge_b).mean()), 2)}


if __name__ == "__main__":
    if sys.argv[1:2] == ["measure"]:
        parser = argparse.ArgumentParser()
        parser.add_argument("mode")
        parser.add_argument("fixture", type=Path)
        parser.add_argument("output", type=Path)
        parser.add_argument("--colors", type=int, required=True)
        parser.add_argument("--resolution", type=int, default=768)
        measure(parser.parse_args(sys.argv[2:]))
        sys.exit()

    if sys.argv[1:2] == ["fidelity"]:
        fixture, result, mode, render = sys.argv[2:]
        print(json.dumps(fidelity(Path(fixture), Path(result), mode, Path(render))))
        sys.exit()

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=lambda value: Path(value).resolve())
    parser.add_argument("fixtures", type=lambda value: Path(value).resolve())
    parser.add_argument("destination", type=lambda value: Path(value).resolve())
    parser.add_argument("--seconds", type=int, choices=range(5, 101), default=55, metavar="5–100")
    parser.add_argument("--baseline-colors", type=int, default=256)
    parser.add_argument("--colors", type=int, default=48)
    parser.add_argument("--resolution", type=int, default=768)
    parser.add_argument("--fixture", choices=FIXTURES)
    options = parser.parse_args()
    options.destination.mkdir(parents=True, exist_ok=True)
    for name in ([options.fixture] if options.fixture else FIXTURES):
        for mode, root, colors in (("before", options.baseline, options.baseline_colors),
                                   ("after", Path(__file__).resolve().parents[1], options.colors)):
            prefix = f"{mode}-{name}"
            result = options.destination / f"{prefix}.json"
            metrics = guarded_measure(root, mode, options.fixtures / name, result, colors,
                                      options.resolution, options.seconds)
            if metrics["status"] == "completed":
                comparison = subprocess.check_output([
                    "prlimit", f"--as={AS_LIMIT}", "--", sys.executable, str(Path(__file__).resolve()), "fidelity",
                    str(options.fixtures / name), str(result), mode, str(options.destination / f"{prefix}.png"),
                ], timeout=20)
                metrics.update(json.loads(comparison))
            print(json.dumps({"fixture": name, "mode": mode, "colors": colors, **metrics}), flush=True)
