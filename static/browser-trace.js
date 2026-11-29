/* Runs the same bounded Python/OpenCV processor in this dedicated Web Worker. */
let engine;
const maxBytes = 24 * 1024 ** 2;
const root = "/static/pyodide/";
async function getEngine() {
    if (engine) return engine;
    self.postMessage({ type: "preparing" });
    const { loadPyodide } = await import(root + "pyodide.mjs");
    const runtime = await loadPyodide({ indexURL: new URL(root, self.location.href).href });
    const processor = fetch("/static/processor.py").then(response => {
        if (!response.ok) throw new Error("The tracing engine could not load. Retry in a moment.");
        return response.text();
    });
    await runtime.loadPackage(["opencv-python", "numpy", "pillow"]);
    runtime.FS.writeFile("/home/pyodide/processor.py", await processor);
    runtime.runPython(`
import io, json
import cv2
from processor import ConversionError, process_image
cv2.setNumThreads(1)
def convert_art(data, resolution, colors, epsilon, min_area):
    cv2.setRNGSeed(17)
    try:
        output = process_image(io.BytesIO(data.to_py()), resolution=resolution, num_colors=colors,
                               epsilon=epsilon, min_area=min_area)
        return json.dumps(dict(success=True, data=output), separators=(",", ":"))
    except ConversionError as err:
        return json.dumps(dict(success=False, error=str(err)))
`);
    engine = runtime;
    return runtime;
}
export async function traceHere(file, settings) {
    if (!file?.size || file.size > maxBytes) throw new Error("Choose an image up to 24 MiB.");
    let runtime;
    try {
        runtime = await getEngine();
    } catch (error) {
        console.error("Failed to start local tracing", error);
        throw new Error("The tracing engine could not start. Check your connection and retry.");
    }
    self.postMessage({ type: "tracing" });
    const convert = runtime.globals.get("convert_art");
    try {
        return convert(new Uint8Array(await file.arrayBuffer()),
            Number(settings.get("resolution") ?? "768"), Number(settings.get("colors") ?? "48"),
            Number(settings.get("epsilon") ?? "0.0005"), Number(settings.get("min_area") ?? "1"));
    } finally {
        convert.destroy();
    }
}
