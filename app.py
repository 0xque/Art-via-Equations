"""Local Flask workbench for converting raster images to equations."""

import io
from threading import Event, Lock
from uuid import UUID

import cv2
from flask import Flask, jsonify, request
from werkzeug.exceptions import RequestEntityTooLarge

from modules.processor import MAX_FILE_BYTES, ConversionError, process_image

app = Flask(__name__, static_folder="static")
app.config["MAX_CONTENT_LENGTH"] = MAX_FILE_BYTES
cv2.setNumThreads(2)

# The local workbench has one conversion in flight. Cancellation uses a separate request.
job_lock = Lock()
active_jobs = {}


def failure(message, status):
    return jsonify(success=False, error=message), status


@app.errorhandler(RequestEntityTooLarge)
def too_large(_):
    return failure("Choose a file up to 24 MiB.", 413)


@app.get("/")
def index():
    return app.send_static_file("index.html")


@app.post("/api/process")
def process():
    try:
        job_id = str(UUID(request.args["job"])) if "job" in request.args else None
        resolution = int(request.args.get("resolution", "768"))
        num_colors = int(request.args.get("colors", "48"))
        epsilon = float(request.args.get("epsilon", "0.0005"))
        min_area = float(request.args.get("min_area", "1"))
    except ValueError:
        return failure("The conversion settings are invalid.", 400)
    if not request.content_length:
        return failure("Choose an image before tracing.", 400)
    if request.content_length > MAX_FILE_BYTES:
        return too_large(None)

    with job_lock:
        if active_jobs:
            return failure("A trace is still finishing. Retry in a moment.", 409)
        cancelled = active_jobs[job_id] = Event()

    def check_cancel():
        if cancelled.is_set():
            raise ConversionError("Conversion cancelled.", 409)

    try:
        # OpenCV uses a per-thread random generator. Make identical runs reproducible.
        cv2.setRNGSeed(17)
        # Pillow needs a seekable stream. Werkzeug bounds the bytes before buffering.
        result = process_image(
            io.BytesIO(request.stream.read()), resolution=resolution, num_colors=num_colors,
            epsilon=epsilon, min_area=min_area, check_cancel=check_cancel,
        )
        return jsonify(success=True, data=result)
    except ConversionError as error:
        return failure(str(error), error.status)
    finally:
        with job_lock:
            del active_jobs[job_id]


@app.delete("/api/process/<uuid:job_id>")
def cancel(job_id):
    with job_lock:
        event = active_jobs.get(str(job_id))
        if event is not None:
            event.set()
    return "", 204


@app.get("/api/health")
def health():
    return jsonify(status="ok", service="desmos-v2")


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5556, threaded=True)
