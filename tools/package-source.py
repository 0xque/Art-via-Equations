"""Package the workbench source and its notices alongside the browser build."""
from pathlib import Path
from shutil import copyfile
from zipfile import ZIP_DEFLATED, ZipFile


root = Path(__file__).resolve().parents[1]
build = root / "static/build"
vendor = root / "frontend/querencia"
font_licenses = {
    "@fontsource-variable/plus-jakarta-sans": "OFL-Plus-Jakarta-Sans.txt",
    "@fontsource/geist-mono": "OFL-Geist-Mono.txt",
}
notices = {
    "LICENSE": vendor / "LICENSE",
    "UPSTREAM-NOTICE.md": vendor / "UPSTREAM-NOTICE.md",
    **{name: root / "node_modules" / package / "LICENSE" for package, name in font_licenses.items()},
}
for name, file in notices.items():
    copyfile(file, build / name)

with ZipFile(build / "workbench-source.zip", "w", ZIP_DEFLATED) as archive:
    paths = [
        root / name for name in (
            "README.md", "package.json", "package-lock.json", "tsconfig.json",
            "app.py", "requirements.txt", "modules/processor.py",
            "static/index.html", "static/export.html", "static/trace-worker.js", "static/browser-trace.js", "static/browser-runtime-notices.txt",
        )
    ]
    for directory in ("frontend", "tools"):
        paths.extend(p for p in (root / directory).rglob("*") if p.is_file() and "__pycache__" not in p.parts)
    for file in sorted(paths):
        archive.write(file, file.relative_to(root))
    for name in font_licenses.values():
        archive.write(build / name, "licenses/" + name)
