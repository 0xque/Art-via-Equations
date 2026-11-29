"""Exercise real Flask endpoints without a listening socket."""
import base64
from concurrent.futures import ThreadPoolExecutor
import io
from pathlib import Path
import struct
from threading import Event
from unittest.mock import patch
from uuid import uuid4
import zlib

from PIL import Image

from app import app
from modules import processor


def trace(client, image, query=""):
    return client.post(f"/api/process?{query}", data=image, content_type="application/octet-stream")


def oversized_png():
    def chunk(kind, body):
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 6001, 4000, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", b"") + chunk(b"IEND", b""))


def check_alpha(data):
    assert data["stats"]["has_alpha"]
    assert data["stats"]["edge_width"] == 0
    assert data["stats"]["used_colors"] == 2
    expected = {(0, 0): ("#aa4629", 128), (70, 55): None, (100, 60): ("#587a94", 255)}
    for (x, y), color in expected.items():
        fills = []
        for rgb, alpha, points in data["polygons"]:
            coords = [tuple(map(int, point.split(","))) for point in points.split()]
            (left, top), _, (right, bottom), _ = coords
            if left <= x < right and top <= y < bottom:
                fills.append((rgb, alpha))
        assert fills == ([] if color is None else [color]), fills


def check_cancel(sample):
    entered = Event()
    finish = Event()
    decode = processor._decode
    job = str(uuid4())

    def delayed_decode(*args):
        entered.set()
        assert finish.wait(5)
        return decode(*args)

    def convert():
        with app.test_client() as client:
            return trace(client, sample, f"job={job}")

    with patch.object(processor, "_decode", delayed_decode), ThreadPoolExecutor(1) as executor:
        future = executor.submit(convert)
        try:
            assert entered.wait(5)
            with app.test_client() as client:
                assert trace(client, sample).status_code == 409
                assert client.delete(f"/api/process/{job}").status_code == 204
        finally:
            finish.set()
        response = future.result(timeout=5)
        assert response.status_code == 409
        assert response.get_json()["error"] == "Conversion cancelled."
    assert convert().status_code == 200


def main(fixtures):
    sample = (fixtures / "illustration.png").read_bytes()
    with app.test_client() as client:
        assert client.get("/").status_code == 200
        assert client.get("/static/trace-worker.js").status_code == 200
        assert trace(client, b"hello").status_code == 400
        assert trace(client, b"").status_code == 400
        assert trace(client, sample, "colors=0").status_code == 400
        assert trace(client, sample, "epsilon=NaN").status_code == 400
        assert trace(client, oversized_png()).status_code == 413
        over = client.post("/api/process", environ_overrides={"CONTENT_LENGTH": str(processor.MAX_FILE_BYTES + 1)})
        assert over.status_code == 413

        result = trace(client, sample)
        assert result.status_code == 200, result.get_json()
        data = result.get_json()["data"]
        assert {"stats", "polygons", "source_png"} == set(data)
        assert data["stats"]["source_width"] == data["stats"]["width"] == 360
        assert data["stats"]["total_polygons"] == len(data["polygons"]) == 12
        assert sum(len(polygon[2].split()) for polygon in data["polygons"]) == data["stats"]["vertices"]
        assert trace(client, sample, "resolution=256").get_json()["data"]["stats"]["width"] == 256

        alpha = trace(client, (fixtures / "alpha.png").read_bytes()).get_json()["data"]
        check_alpha(alpha)
        source = Image.open(io.BytesIO(base64.b64decode(alpha["source_png"])))
        assert source.getpixel((70, 55))[3] == 0

        rotated = io.BytesIO()
        exif = Image.Exif()
        exif[274] = 6
        Image.new("RGB", (90, 45), "blue").save(rotated, "JPEG", exif=exif)
        data = trace(client, rotated.getvalue()).get_json()["data"]
        assert (data["stats"]["width"], data["stats"]["height"]) == (45, 90)

        thin = io.BytesIO()
        image = Image.new("RGB", (1, 8), "red")
        image.putpixel((0, 7), (0, 0, 255))
        image.save(thin, "PNG")
        colors = {rgb for rgb, _, _ in trace(client, thin.getvalue()).get_json()["data"]["polygons"]}
        assert colors == {"#0000ff", "#ff0000"}

    check_cancel(sample)
    print("Flask smoke passed: tracing, settings, sizing, EXIF, alpha holes, busy guard, cancellation and retry.")


if __name__ == "__main__":
    import sys
    main(Path(sys.argv[1]))
