import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { DragEvent, FormEvent, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import { ContextualToolbar } from "./querencia/AdvancedInteractions";
import { Popover } from "./querencia/Collections";
import { FileDisclosure } from "./querencia/FileDisclosure";
import { Icon } from "./querencia/Icon";
import { ActivityIsland, LiquidMenu, NotificationStack } from "./querencia/MotionPatterns";
import { Button, Empty, Modal, Segmented, Select, Stat, Status, Surface, TextField } from "./querencia/Primitives";
import { ConstraintSplitPanes } from "./querencia/ProductInteractions";
import { bytes, localTrace, useTrace } from "./trace";
import "./querencia/tokens.css";
import "./workbench.css";

const number = new Intl.NumberFormat();
const dimension = (width: number, height: number) => `${number.format(width)} × ${number.format(height)}`;
const views = [
    { value: "split", label: "Split" },
    { value: "source", label: "Source" },
    { value: "vector", label: "Vector" },
    { value: "graph", label: "Graph" },
] as const;
type View = typeof views[number]["value"];

const resolutions = [256, 512, 768, 1024].map(size => ({ value: String(size), label: `${number.format(size)} px` }));
const settings = {
    colors: { id: "colors", label: "Palette limit", defaultValue: 48, min: 2, max: 256, step: 1 },
    epsilon: { id: "epsilon", label: "Simplification", defaultValue: 0.0005, min: 0, max: 0.01, step: 0.00001 },
    min_area: { id: "min_area", label: "Minimum area (px²)", defaultValue: 1, min: 0, max: 100, step: 0.25 },
} as const;
type Setting = keyof typeof settings;
const settingNames: Setting[] = ["colors", "epsilon", "min_area"];
const narrow = matchMedia("(max-width: 740px)");
const isNarrow = () => narrow.matches;
function subscribeToWidth(change: () => void) {
    narrow.addEventListener("change", change);
    return () => narrow.removeEventListener("change", change);
}

function Preview({ id, title, meta, children }: { id: string; title: string; meta?: string; children: ReactNode }) {
    return <figure id={id} className="preview">
        <figcaption><span>{title}</span>{meta && <small>{meta}</small>}</figcaption>
        <div className="art">{children}</div>
    </figure>;
}

function Comparison({ source, vector, stacked }: { source: ReactNode; vector: ReactNode; stacked: boolean }) {
    const host = useRef<HTMLDivElement>(null);
    const [available, setAvailable] = useState(0);
    const [fraction, setFraction] = useState(0.5);
    const [collapsed, setCollapsed] = useState(false);

    useLayoutEffect(() => {
        const element = host.current;
        if (!element || stacked) return;
        const measure = () => setAvailable(element.clientWidth - 10);
        const observer = new ResizeObserver(measure);
        measure();
        observer.observe(element);
        return () => observer.disconnect();
    }, [stacked]);

    return <div ref={host} className="compare-host">
        {stacked
            ? <div className="stacked-comparison">{source}{vector}</div>
            : <ConstraintSplitPanes
                label="Source and vector"
                sidebarLabel="source"
                width={available * fraction}
                onWidthChange={width => setFraction(width / Math.max(1, available))}
                collapsed={collapsed}
                onCollapsedChange={setCollapsed}
                minSidebar={155}
                minMain={155}
                snapWidths={[Math.round(available / 2)]}
                sidebar={source}
                main={vector}
            />}
    </div>;
}

function Workbench() {
    const fileInput = useRef<HTMLInputElement>(null);
    const form = useRef<HTMLFormElement>(null);
    const cancelSlot = useRef<HTMLDivElement>(null);
    const workspace = useRef<HTMLHeadingElement>(null);
    const workspaceActions = useRef<HTMLDivElement>(null);
    const stacked = useSyncExternalStore(subscribeToWidth, isNarrow);
    const trace = useTrace(success => {
        const cancelButton = cancelSlot.current?.querySelector("button");
        if (cancelButton && document.activeElement === cancelButton) {
            requestAnimationFrame(() => {
                const target = success ? workspace.current
                    : form.current?.querySelector<HTMLButtonElement>("#trace-button:not(:disabled)") ??
                        form.current?.querySelector<HTMLButtonElement>("#choose-image");
                target?.focus({ preventScroll: true });
            });
        }
    });
    const [view, setView] = useState<View>("split");
    const [dragging, setDragging] = useState(false);
    const [advanced, setAdvanced] = useState(false);
    const [inspecting, setInspecting] = useState(false);
    const [guide, setGuide] = useState(false);
    const [errors, setErrors] = useState<Partial<Record<Setting, string>>>({});
    const { busy, run, readEquation, equation } = trace;
    const result = run.kind === "ready" ? run.result : null;
    const stats = result?.stats;

    useLayoutEffect(() => {
        if (busy) cancelSlot.current?.querySelector("button")?.focus({ preventScroll: true });
    }, [busy]);

    useEffect(() => {
        if (inspecting && result) readEquation();
    }, [inspecting, result, readEquation]);

    useEffect(() => {
        function shortcut(event: KeyboardEvent) {
            if (event.defaultPrevented || !event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || event.repeat) return;
            if (document.querySelector("dialog[open]")) return;
            if (event.code === "KeyO") {
                event.preventDefault();
                fileInput.current?.click();
            } else if (event.code === "KeyT") {
                event.preventDefault();
                form.current?.requestSubmit();
            } else {
                const selected = views.find((_, index) => event.code === `Digit${index + 1}`);
                if (selected) {
                    event.preventDefault();
                    setView(selected.value);
                }
            }
        }
        window.addEventListener("keydown", shortcut);
        return () => window.removeEventListener("keydown", shortcut);
    }, []);

    function validate(name: Setting, input: HTMLInputElement) {
        const { min, max, step } = settings[name];
        if (input.validity.valid) return undefined;
        if (input.validity.valueMissing || input.validity.badInput) return "Enter a number.";
        if (input.validity.stepMismatch && !input.validity.rangeUnderflow && !input.validity.rangeOverflow) {
            return step === 1 ? "Enter a whole number." : `Use increments of ${step}.`;
        }
        return `Enter a value between ${min} and ${max}.`;
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!trace.file || busy) return;
        const current = event.currentTarget;
        const invalid: Partial<Record<Setting, string>> = {};
        for (const name of settingNames) {
            const input = current.elements.namedItem(name);
            if (input instanceof HTMLInputElement) invalid[name] = validate(name, input);
        }
        setErrors(invalid);
        const first = settingNames.find(name => invalid[name]);
        if (first) {
            if (first !== "colors") setAdvanced(true);
            requestAnimationFrame(() => document.getElementById(first)?.focus());
            return;
        }
        const query = new URLSearchParams();
        new FormData(current).forEach((value, key) => query.set(key, String(value)));
        trace.start(query);
    }

    function field(name: Setting) {
        return <TextField
            {...settings[name]} name={name} type="number" required disabled={busy} error={errors[name]}
            onChange={event => {
                if (errors[name]) setErrors({ ...errors, [name]: validate(name, event.currentTarget) });
            }}
        />;
    }

    function drop(event: DragEvent) {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) trace.attach(file);
    }

    const source = <Preview id="sourcePanel" title="Source"
        meta={stats ? dimension(stats.source_width, stats.source_height) : undefined}>
        {result
            ? <img id="sourceImage" src={result.sourceUrl} alt="Source image at trace resolution" />
            : <Empty title="Source preview" description="Trace an image to compare it here." />}
    </Preview>;
    const vector = <Preview id="vectorPanel" title="Vector" meta={stats ? dimension(stats.width, stats.height) : "SVG"}>
        {result
            ? <img id="vectorImage" src={result.vectorUrl} alt="Vector preview made from the traced polygons" />
            : <Empty title="Vector preview" description="The trace will appear here." />}
    </Preview>;
    const scale = stats ? 20 / Math.max(stats.width, stats.height) : 0;
    const graphWidth = (stats?.width ?? 0) * scale;
    const graphHeight = (stats?.height ?? 0) * scale;
    const graph = <Preview id="graphPanel" title="Graph" meta="Cartesian plane">
        {result ? <svg id="graph" viewBox="-12 -12 24 24" role="img" aria-label="Polygons plotted around the origin on a Cartesian plane">
            <image href={result.vectorUrl} x={-graphWidth / 2} y={-graphHeight / 2} width={graphWidth} height={graphHeight} />
            <path className="axes" d="M-11.5 0h23M0-11.5v23M-10-.18v.36m5-.36v.36m10-.36v.36m5-.36v.36M-.18-10h.36m-.36 5h.36m-.36 10h.36m-.36 5h.36" />
            <g className="axis-labels">
                <text x="-11" y="1">−10</text><text x="-5.6" y="1">−5</text><text x="4.8" y="1">5</text><text x="9.6" y="1">10</text>
                <text x=".4" y="-9.8">10</text><text x=".4" y="-4.8">5</text><text x=".4" y="5.2">−5</text><text x=".4" y="10.2">−10</text>
            </g>
            {inspecting && equation && <polygon id="graphSelection" points={equation.points} />}
        </svg> : <Empty title="Graph preview" description="Trace an image to plot its equations." />}
    </Preview>;
    const resultMeta = stats && dimension(stats.width, stats.height);
    const latest = trace.notices[0];
    const notifications = trace.notices.length > 0 && <NotificationStack label="Recent actions" className="action-notices"
        items={trace.notices.map(notice => ({ id: notice.id, title: notice.message, tone: notice.kind }))}
        onDismiss={id => {
            if (document.activeElement?.closest(".action-notices")) {
                const focus = trace.notices.length > 1
                    ? document.querySelector<HTMLButtonElement>(".action-notices .mp-stack-toggle")
                    : workspaceActions.current?.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]');
                focus?.focus({ preventScroll: true });
            }
            trace.dismissNotice(id);
        }} />;

    return <>
        <a className="skip-link" href="#workspace">Skip to comparison</a>
        <div className="page">
            <header className="page-header">
                <div>
                    <h1>Art via Equations</h1>
                    <p>Trace an image into polygon equations.</p>
                </div>
                <Popover label="Help">
                    <h2>Keyboard shortcuts</h2>
                    <dl className="shortcuts">
                        <div><dt>Choose image</dt><dd><kbd>Alt+Shift+O</kbd></dd></div>
                        <div><dt>Trace image</dt><dd><kbd>Alt+Shift+T</kbd></dd></div>
                        <div><dt>Split, Source, Vector, Graph</dt><dd><kbd>Alt+Shift+1–4</kbd></dd></div>
                        <div><dt>Resize Split divider</dt><dd><kbd>←</kbd> <kbd>→</kbd></dd></div>
                        <div><dt>Cancel while tracing</dt><dd><kbd>Esc</kbd> on Cancel</dd></div>
                    </dl>
                    <a href="/static/export.html">Desmos import guide</a>
                </Popover>
            </header>

            <main className="workbench">
                <aside className="sidebar" aria-labelledby="setup-heading">
                    <h2 id="setup-heading">Input</h2>
                    <Surface title="Trace setup">
                        <form ref={form} noValidate onSubmit={submit}
                            onChange={() => { if (result) trace.setSettingsChanged(true); }}>
                            <div className="drop-target" data-dragging={dragging}
                                onDragOver={event => { event.preventDefault(); setDragging(true); }}
                                onDragLeave={event => {
                                    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
                                }} onDrop={drop}>
                                <input ref={fileInput} id="fileInput" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/bmp" hidden
                                    onChange={event => {
                                        event.stopPropagation();
                                        const selection = event.currentTarget.files?.[0];
                                        if (selection) trace.attach(selection);
                                        event.currentTarget.value = "";
                                    }} />
                                <Button id="choose-image" size="lg" variant={trace.file ? "secondary" : "primary"} aria-describedby="file-hint" aria-keyshortcuts="Alt+Shift+O"
                                    onClick={() => fileInput.current?.click()}>
                                    <Icon name="projects" />{trace.selection ? "Replace image" : "Choose image"}
                                </Button>
                                {trace.selection && <div className="attachment">
                                    <span title={trace.selection.name}>{trace.selection.name}</span>
                                    <small>{bytes(trace.selection.size)}</small>
                                </div>}
                                <p id="file-hint">Drop a JPEG, PNG, WebP, GIF or BMP up to 24 MiB.{localTrace && " Images stay on this device."}</p>
                            </div>
                            <div className="settings">
                                {field("colors")}
                                <Select id="resolution" name="resolution" label="Longest side" options={resolutions} defaultValue="768" disabled={busy} />
                            </div>
                            <FileDisclosure filename="Contour settings" open={advanced} onOpenChange={setAdvanced}>
                                <p>These controls apply to opaque images.</p>
                                <div className="contour-fields">{field("epsilon")}{field("min_area")}</div>
                            </FileDisclosure>
                            <div className="run-actions" ref={cancelSlot}>
                                {busy
                                    ? <Button size="lg" onClick={trace.cancel} aria-keyshortcuts="Escape" onKeyDown={event => {
                                        if (event.key === "Escape") { event.preventDefault(); trace.cancel(); }
                                    }}>Cancel</Button>
                                    : <Button id="trace-button" type="submit" variant="primary" size="lg" disabled={!trace.file}
                                        aria-keyshortcuts="Alt+Shift+T">Trace image</Button>}
                            </div>
                            {busy && <ActivityIsland label="Trace activity" activities={[{
                                id: "trace", title: run.message, detail: "Image conversion",
                            }]} />}
                            <div role="status" className={busy ? "sr-only" : undefined} id="runStatus">
                                <Status kind={run.kind === "ready" ? "success" : run.kind === "error" ? "error" : "info"}>
                                    <span id="runMessage">{trace.settingsChanged ? "Settings changed. Trace again to apply them." : run.message}</span>
                                </Status>
                            </div>
                            {busy && <div className="sr-only" role="progressbar" aria-label="Tracing image" aria-valuetext={run.message} />}
                            {run.kind === "error" && <p id="error" role="alert">{run.detail}</p>}
                        </form>
                    </Surface>
                    {!stacked && notifications}
                </aside>

                <section className="workspace" aria-labelledby="workspace">
                    <header className="workspace-header">
                        <h2 id="workspace" ref={workspace} tabIndex={-1}>Compare</h2>
                        <div className="workspace-actions" ref={workspaceActions}>
                            <Segmented label="Comparison view" value={view} options={views} onChange={setView} />
                            <LiquidMenu label="Export" className="export-menu" icon={<Icon name="down" />} items={[
                                { id: "svg", label: "Download SVG", disabled: !result },
                                { id: "equations", label: "Download LaTeX", disabled: !result },
                                { id: "desmos", label: "Download Desmos script", disabled: !result },
                                { id: "copy", label: "Copy Desmos script", disabled: !stats?.total_polygons },
                                { id: "guide", label: "Desmos import guide" },
                            ]} onSelect={action => {
                                if (action === "guide") setGuide(true);
                                if (action === "copy") trace.startExport("desmos", "copy");
                                if (action === "svg" || action === "equations" || action === "desmos") trace.startExport(action);
                            }} />
                        </div>
                    </header>

                    {stacked && notifications}
                    <span className="sr-only" role="status">{trace.exporting ? "Preparing export…" : latest?.message}</span>

                    <div className="viewport" aria-busy={busy} data-alpha={stats?.has_alpha}>
                        {view === "split" ? <Comparison source={source} vector={vector} stacked={stacked} />
                            : view === "source" ? source : view === "vector" ? vector : graph}
                    </div>
                    {stats && (view === "split" || view === "source") && (stats.source_width !== stats.width || stats.source_height !== stats.height) &&
                        <p className="view-note">Source preview shown at the trace resolution of {resultMeta}.</p>}
                    {result && view === "graph" && <p className="view-note">Centered at (0, 0). The longest side spans 20 units.</p>}

                    <section className="inspector" aria-labelledby="inspector-heading">
                        <h2 id="inspector-heading">Trace inspector</h2>
                        {result && <div className="stats">
                            <Stat label="Equations" value={number.format(result.stats.total_polygons)} />
                            <Stat label="Vertices" value={number.format(result.stats.vertices)} />
                            <Stat label="Colors used" value={`${result.stats.used_colors} / ${result.stats.requested_colors}`} />
                            <Stat label="Trace time" value={`${number.format(result.stats.conversion_ms)} ms`} />
                            <Stat label={localTrace ? "Trace data" : "Response size"} value={bytes(result.size)} />
                        </div>}
                        <FileDisclosure filename="Polygon equations" open={inspecting} onOpenChange={setInspecting}
                            subtitle={stats ? `${number.format(stats.total_polygons)} in drawing order` : "Available after tracing"}>
                            {stats && equation
                                ? <>
                                    <div className="equation-navigation">
                                        <span className="equation-location" aria-live="polite">
                                            <span className="swatch" style={{ background: equation.color }}
                                                title={`${equation.color} · ${Math.round(equation.alpha * 100 / 255)}% opacity`} />
                                            <span id="equationIndex">{number.format(equation.index + 1)} / {number.format(stats.total_polygons)}</span>
                                        </span>
                                        <div className="equation-actions">
                                            <Button size="sm" disabled={equation.index === 0} onClick={() => readEquation(equation.index - 1)}>Previous</Button>
                                            <Button size="sm" disabled={equation.index === stats.total_polygons - 1} onClick={() => readEquation(equation.index + 1)}>Next</Button>
                                            <Button size="sm" onClick={() => void trace.copyEquation(equation.latex)}>Copy equation</Button>
                                        </div>
                                    </div>
                                    <ContextualToolbar
                                        key={equation.index}
                                        actions={[{ id: "copy", label: "Copy selected LaTeX", icon: <Icon name="docs" /> }]}
                                        onAction={(_, selection) => void trace.copyEquation(selection.text)}>
                                        <pre><code id="equationText">{equation.latex}</code></pre>
                                    </ContextualToolbar>
                                </>
                                : <p>{!stats ? "Run a trace to inspect its equations."
                                    : !stats.total_polygons ? "This trace has no visible polygons." : "Reading equation…"}</p>}
                        </FileDisclosure>
                    </section>
                </section>
            </main>

            <footer className="page-footer">
                <span>Uses Querencia Design (Parallax, derived from Kairos). Provided without warranty.</span>
                <nav aria-label="Source and license">
                    <a href="/static/build/workbench-source.zip">Workbench source</a>
                    <a href="/static/build/LICENSE">AGPL-3.0</a>
                    <a href="/static/build/UPSTREAM-NOTICE.md">Upstream notice</a>
                </nav>
            </footer>
        </div>
        <Modal title="Desmos import guide" open={guide} onClose={() => setGuide(false)}>
            <p>The script replaces the current graph in a Desmos calculator instance named <code>Calc</code>.</p>
            <ol>
                <li>Open a blank graph in a Desmos API embedding or a calculator that exposes <code>Calc</code>.</li>
                <li>Review the downloaded script and run it in the calculator’s developer console.</li>
                <li>Save the graph in Desmos or call <code>Calc.getState()</code> to obtain the calculator state.</li>
            </ol>
            <p>Use the Desmos script to retain colors, opacity and drawing order.</p>
        </Modal>
    </>;
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing workbench root.");
createRoot(root).render(<MotionConfig reducedMotion="user"><Workbench /></MotionConfig>);
