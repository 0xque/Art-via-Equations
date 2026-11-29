import { useCallback, useEffect, useRef, useState } from "react";

type Stats = {
    source_width: number;
    source_height: number;
    width: number;
    height: number;
    total_polygons: number;
    vertices: number;
    used_colors: number;
    requested_colors: number;
    conversion_ms: number;
    has_alpha: boolean;
};
type Result = {
    stats: Stats;
    size: number;
    vector: Blob;
    sourceUrl: string;
    vectorUrl: string;
};
type Equation = {
    index: number;
    color: string;
    alpha: number;
    latex: string;
    points: string;
};
export type Format = "svg" | "equations" | "desmos";
type WorkerMessage =
    | { type: "rendering" | "preparing" | "tracing" }
    | ({ type: "result"; source: Blob } & Pick<Result, "stats" | "size" | "vector">)
    | ({ type: "equation" } & Equation)
    | { type: "export"; format: Exclude<Format, "svg">; blob: Blob }
    | { type: "error"; operation: "convert" | "equation" | "export"; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function isStats(value: unknown): value is Stats {
    return isRecord(value) && typeof value.has_alpha === "boolean" &&
        ["source_width", "source_height", "width", "height", "total_polygons",
            "vertices", "used_colors", "requested_colors", "conversion_ms"]
            .every(key => typeof value[key] === "number" && Number.isFinite(value[key]));
}

function isWorkerMessage(value: unknown): value is WorkerMessage {
    if (!isRecord(value)) return false;
    switch (value.type) {
        case "preparing": case "tracing": case "rendering": return true;
        case "result":
            return value.source instanceof Blob && value.vector instanceof Blob &&
                typeof value.size === "number" && isStats(value.stats);
        case "equation":
            return typeof value.index === "number" && typeof value.alpha === "number" &&
                typeof value.color === "string" && typeof value.latex === "string" &&
                typeof value.points === "string";
        case "export":
            return (value.format === "desmos" || value.format === "equations") && value.blob instanceof Blob;
        case "error":
            return (value.operation === "convert" || value.operation === "equation" ||
                value.operation === "export") && typeof value.message === "string";
        default: return false;
    }
}

type Run =
    | { kind: "idle" | "uploading" | "rendering"; message: string }
    | { kind: "ready"; message: string; result: Result }
    | { kind: "error"; message: string; detail: string };
type Feedback = { id: string; kind: "success" | "error"; message: string };
type ExportAction = "download" | "copy";
const extensions = { svg: "svg", equations: "txt", desmos: "js" };
const maxBytes = 24 * 1024 ** 2;
export const localTrace = document.querySelector('meta[name="trace-mode"]')?.getAttribute("content") === "browser";

export function bytes(size: number) {
    if (size >= 1024 ** 2) return `${(size / 1024 ** 2).toFixed(1)} MiB`;
    if (size >= 1024) return `${(size / 1024).toFixed(1)} KiB`;
    return `${size} B`;
}

export function useTrace(onFinish: (success: boolean) => void) {
    const [selection, setSelection] = useState<File | null>(null);
    const [run, setRun] = useState<Run>({ kind: "idle", message: "Waiting for an image." });
    const [settingsChanged, setSettingsChanged] = useState(false);
    const [equation, setEquation] = useState<Equation | null>(null);
    const [exporting, setExporting] = useState(false);
    const [notices, setNotices] = useState<Feedback[]>([]);
    const nextNotice = useRef(0);
    const activeJob = useRef<string | null>(null);
    const worker = useRef<Worker | null>(null);
    const result = useRef<Result | null>(null);
    const equationIndex = useRef(0);
    const exportAction = useRef<ExportAction | null>(null);
    const file = selection && selection.size > 0 && selection.size <= maxBytes ? selection : null;
    const busy = run.kind === "uploading" || run.kind === "rendering";

    useEffect(() => {
        function release(event?: PageTransitionEvent) {
            if (event?.persisted) return;
            if (activeJob.current) {
                if (!localTrace) fetch(`/api/process/${activeJob.current}`, { method: "DELETE", keepalive: true }).catch(() => {});
                activeJob.current = null;
            }
            worker.current?.terminate();
            worker.current = null;
            if (result.current) {
                URL.revokeObjectURL(result.current.sourceUrl);
                URL.revokeObjectURL(result.current.vectorUrl);
                result.current = null;
            }
        }
        window.addEventListener("pagehide", release);
        return () => {
            window.removeEventListener("pagehide", release);
            release();
        };
    }, []);

    function reset(keepWorker = false) {
        if (!keepWorker) {
            worker.current?.terminate();
            worker.current = null;
        }
        if (result.current) {
            URL.revokeObjectURL(result.current.sourceUrl);
            URL.revokeObjectURL(result.current.vectorUrl);
            result.current = null;
        }
        equationIndex.current = 0;
        exportAction.current = null;
        setEquation(null);
        setExporting(false);
        setNotices([]);
        setSettingsChanged(false);
    }

    function endJob(outcome: "success" | "failure" | "cancel") {
        const job = activeJob.current;
        activeJob.current = null;
        if (!job) return;
        if (outcome === "cancel" && !localTrace) {
            fetch(`/api/process/${job}`, { method: "DELETE", keepalive: true }).catch(() => {});
        }
        onFinish(outcome === "success");
    }

    function cancel() {
        if (!activeJob.current) return;
        endJob("cancel");
        reset();
        setRun({ kind: "idle", message: "Trace cancelled. Ready to retry." });
    }

    function attach(next: File) {
        const keepWorker = localTrace && !activeJob.current && !exportAction.current;
        endJob("cancel");
        reset(keepWorker);
        setSelection(next);
        if (next.size === 0) {
            setRun({ kind: "error", message: "Choose another image.", detail: "This file is empty." });
        } else if (next.size > maxBytes) {
            setRun({ kind: "error", message: "Choose a smaller image.", detail: "This file exceeds 24 MiB." });
        } else {
            setRun({ kind: "idle", message: "Ready to trace." });
        }
    }

    const readEquation = useCallback((index = equationIndex.current) => {
        if (!result.current || index < 0 || index >= result.current.stats.total_polygons) return;
        equationIndex.current = index;
        worker.current?.postMessage({ type: "equation", index });
    }, []);

    function notify(kind: Feedback["kind"], message: string) {
        const id = String(++nextNotice.current);
        setNotices(previous => [{ id, kind, message }, ...previous].slice(0, 3));
    }

    function save(blob: Blob, format: Format) {
        if (!file) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        const name = file.name.replace(/\.[^.]+$/, "") || "art-via-equations";
        link.download = `${name}.${extensions[format]}`;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        notify("success", "Download started.");
    }

    function fail(message: string, workerStopped = false) {
        endJob(workerStopped ? "cancel" : "failure");
        reset();
        setRun({ kind: "error", message: "Trace failed.", detail: message });
    }

    async function finishExport(message: Extract<WorkerMessage, { type: "export" }>, current: Worker) {
        try {
            if (exportAction.current === "copy") {
                const text = await message.blob.text();
                if (worker.current !== current) return;
                await navigator.clipboard.writeText(text);
                if (worker.current === current) notify("success", "Desmos script copied.");
            } else {
                save(message.blob, message.format);
            }
        } catch {
            if (worker.current === current) {
                notify("error", "Could not copy the Desmos script. Download it from Export.");
            }
        } finally {
            if (worker.current === current) {
                exportAction.current = null;
                setExporting(false);
            }
        }
    }

    function receive(message: WorkerMessage, current: Worker) {
        switch (message.type) {
            case "preparing":
                setRun({ kind: "uploading", message: "Loading the tracing engine…" });
                break;
            case "tracing":
                setRun({ kind: "uploading", message: "Tracing on this device…" });
                break;
            case "rendering":
                setRun({ kind: "rendering", message: "Preparing previews…" });
                break;
            case "result": {
                const { source, vector, stats, size } = message;
                result.current = {
                    stats, size, vector,
                    sourceUrl: URL.createObjectURL(source),
                    vectorUrl: URL.createObjectURL(vector),
                };
                setRun({
                    kind: "ready", result: result.current,
                    message: stats.total_polygons ? "Trace ready." : "Trace ready. No visible polygons.",
                });
                endJob("success");
                break;
            }
            case "equation":
                if (result.current && equationIndex.current === message.index) setEquation(message);
                break;
            case "export":
                void finishExport(message, current);
                break;
            case "error":
                if (message.operation === "convert") {
                    fail(message.message);
                } else {
                    exportAction.current = null;
                    setExporting(false);
                    notify("error", message.message);
                }
                break;
        }
    }

    function start(query: URLSearchParams) {
        if (!file || activeJob.current) return;
        reset(localTrace && !exportAction.current);
        try {
            const job = crypto.randomUUID();
            activeJob.current = job;
            query.set("job", job);
            setRun({ kind: "uploading", message: localTrace ? "Preparing trace…" : "Uploading and tracing…" });
            const existing = worker.current;
            const current = worker.current = existing ?? new Worker(localTrace ? "/static/trace-worker.js?mode=browser" : "/static/trace-worker.js", localTrace ? { type: "module" } : undefined);
            if (!existing) {
                current.addEventListener("message", ({ data }: MessageEvent<unknown>) => {
                    if (worker.current !== current) return;
                    if (isWorkerMessage(data)) receive(data, current);
                    else fail("The trace worker returned an invalid response. Retry the trace.", true);
                });
                current.addEventListener("error", () => {
                    if (worker.current === current) fail("The trace worker stopped. Retry the trace.", true);
                });
            }
            current.postMessage({ type: "convert", file, query: query.toString() });
        } catch {
            fail("Could not start the trace worker. Retry the trace.");
        }
    }

    function startExport(format: Format, action: ExportAction = "download") {
        if (!worker.current || !result.current || exportAction.current) return;
        if (format === "svg") {
            save(result.current.vector, format);
            return;
        }
        exportAction.current = action;
        setExporting(true);
        worker.current.postMessage({ type: "export", format });
    }

    async function copyEquation(text: string) {
        const current = worker.current;
        try {
            await navigator.clipboard.writeText(text);
            if (worker.current === current) notify("success", "Equation copied.");
        } catch {
            if (worker.current === current) notify("error", "Could not copy the equation. Select the text to copy it.");
        }
    }

    return {
        selection, file, run, busy, settingsChanged, setSettingsChanged, equation, exporting, notices,
        attach, cancel, start, readEquation, startExport, copyEquation,
        dismissNotice: (id: string) => setNotices(previous => previous.filter(notice => notice.id !== id)),
    };
}
