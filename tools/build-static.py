"""Prepare an entirely on-device release. Run npm ci and npm run build first."""
import argparse
import hashlib
from pathlib import Path
from shutil import copy2, copytree
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
CDN = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/"
ASSETS = {
    "numpy-2.4.6-cp314-cp314-pyemscripten_2026_0_wasm32.whl": "a292c1f5d7d8a2208cd5e94fc467604c131cabcd2fc14fed6eefde121e7fabdf",
    "opencv_python-4.11.0.86-cp314-cp314-pyemscripten_2026_0_wasm32.whl": "469a8ba6758ec4e0bce12436da977a1db3a953e320927c3f55ca6233a5d20acf",
    "pillow-12.2.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl": "e29838b7a756e4ee0f27a9cfa9a387ee0dfa2e9dd44be2dd595130b9f9d93ac3",
    "pyodide-lock.json": "5dc2fc119108bc148c7457dc86e7675b5c87e1cafd420b9c34c1eaef7b36c010",
    "pyodide.asm.mjs": "22514b8be6980e28a02c8b1d6387ce8dfe666fc4edf8d547cff5dce29ff4d972",
    "pyodide.asm.wasm": "e14d49ceca9b4a0e274ea918f3a898de2d3880b6e5573a6cfe1a2267ecc70329",
    "pyodide.mjs": "1bb8cc14f9405aaa7cd4e00c12edd0a8539de9cc026618d6ee5a9663f367dc70",
    "python_stdlib.zip": "2bd3394a145bfbbe5bbc9d9d6ab9136abbb986c6fef6c142b3a2962227aa5c28",
}
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument("--runtime-cache", type=Path, help="Use previously downloaded, hash-verified runtime assets.")
args = parser.parse_args()
out = args.output.resolve()
out.mkdir(parents=True, exist_ok=True)
if any(out.iterdir()):
    parser.error("Choose an empty output directory.")
static = out / "static"
copytree(ROOT / "static" / "build", static / "build")
for asset in ("export.html", "trace-worker.js", "browser-trace.js", "browser-runtime-notices.txt"):
    copy2(ROOT / "static" / asset, static / asset)
copy2(ROOT / "modules" / "processor.py", static / "processor.py")
index = (ROOT / "static" / "index.html").read_text()
(out / "index.html").write_text(index.replace("<title>", '<meta name="trace-mode" content="browser">\n    <title>', 1))
(out / "_headers").write_text('''/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; worker-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
/static/pyodide/*
  Cache-Control: public, max-age=604800
''')
runtime = static / "pyodide"
runtime.mkdir()
for name, digest in ASSETS.items():
    if args.runtime_cache:
        data = (args.runtime_cache / name).read_bytes()
    else:
        with urlopen(CDN + name, timeout=90) as response:
            data = response.read(25 * 1024 * 1024 + 1)
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Unexpected runtime file: {name}")
    (runtime / name).write_bytes(data)
