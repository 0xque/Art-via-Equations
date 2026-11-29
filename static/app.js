const $ = (id) => document.getElementById(id);
const number = new Intl.NumberFormat();
const fileInput = $('fileInput');
const form = $('traceForm');
const dropZone = $('dropZone');
const traceButton = $('processBtn');
const cancelButton = $('cancelBtn');
const viewButtons = document.querySelectorAll('[data-view][aria-pressed]');
const sourceImage = $('sourceImage');
const vectorImage = $('vectorImage');
const graph = $('graph');
const graphImage = $('graphImage');
const downloadButton = $('downloadBtn');
const copyButton = $('copyBtn');
const inspector = $('equationInspector');

let file;
let worker;
let activeJob;
let stats;
let vectorBlob;
let sourceUrl;
let vectorUrl;
let equationIndex = 0;
let exportAction;

function bytes(size) {
    if (size >= 1024 ** 2) return `${(size / 1024 ** 2).toFixed(1)} MiB`;
    if (size >= 1024) return `${(size / 1024).toFixed(1)} KiB`;
    return `${size} B`;
}

function status(message, kind = 'info') {
    $('runStatus').dataset.kind = kind;
    $('runMessage').textContent = message;
}

function error(message = '') {
    $('error').textContent = message;
    $('error').hidden = !message;
}

function exportFeedback(message = '', failed = false) {
    const notice = $('exportStatus');
    const problem = $('exportError');
    notice.textContent = failed ? '' : message;
    problem.textContent = failed ? message : '';
    notice.hidden = !message || failed;
    problem.hidden = !message || !failed;
}

function setBusy(busy, returnTarget = traceButton) {
    const returnFocus = !busy && document.activeElement === cancelButton;
    traceButton.disabled = busy || !file;
    cancelButton.hidden = !busy;
    $('progress').hidden = !busy;
    if (returnFocus) returnTarget.focus();
}

function clearResult() {
    worker?.terminate();
    worker = null;
    exportAction = null;
    exportFeedback();
    stats = null;
    vectorBlob = null;
    for (const [element, url] of [[sourceImage, sourceUrl], [vectorImage, vectorUrl]]) {
        element.removeAttribute('src');
        element.hidden = true;
        if (url) URL.revokeObjectURL(url);
    }
    sourceUrl = vectorUrl = null;
    graph.setAttribute('hidden', '');
    graphImage.removeAttribute('href');
    $('graphSelection').setAttribute('hidden', '');
    $('viewport').removeAttribute('data-alpha');
    $('sourceSize').textContent = 'Raster';
    $('sourceFoot').textContent = 'Input raster';
    $('vectorSize').textContent = 'SVG';
    for (const id of ['metricPolygons', 'metricVertices', 'metricPalette', 'metricTime', 'metricSize']) {
        $(id).textContent = '—';
    }
    $('equationCount').textContent = 'Available after tracing';
    $('equationDetails').hidden = true;
    $('equationEmpty').textContent = 'Run a trace to inspect its equations.';
    $('equationEmpty').hidden = false;
    $('equationText').textContent = '';
    downloadButton.disabled = copyButton.disabled = true;
}

function cancelTrace() {
    if (!activeJob) return;
    const job = activeJob;
    activeJob = null;
    clearResult();
    setBusy(false);
    fetch(`/api/process/${job}`, { method: 'DELETE' }).catch(() => {});
    status('Trace cancelled. Ready to retry.');
}

function selectFile(selection) {
    if (!selection) return;
    cancelTrace();
    clearResult();
    error();
    file = null;
    $('fileName').textContent = selection.name;
    $('fileSize').textContent = bytes(selection.size);
    $('fileSize').hidden = false;
    if (selection.size === 0) {
        status('Choose another image.', 'error');
        error('This file is empty.');
    } else if (selection.size > 24 * 1024 ** 2) {
        status('Choose a smaller image.', 'error');
        error('This file exceeds 24 MiB.');
    } else {
        file = selection;
        status('Ready to trace.');
    }
    $('sourcePrompt').textContent = file ? 'Trace to preview the source.' : 'Choose an image to trace.';
    setBusy(false);
}

function setView(view) {
    $('viewport').dataset.view = view;
    $('sourcePanel').hidden = view !== 'split' && view !== 'source';
    $('vectorPanel').hidden = view !== 'split' && view !== 'vector';
    $('graphPanel').hidden = view !== 'graph';
    for (const button of viewButtons) {
        const selected = button.dataset.view === view;
        button.setAttribute('aria-pressed', selected);
        button.querySelector('.q-segment-indicator').hidden = !selected;
    }
    updateViewImages(view);
    if (view === 'graph' && inspector.open) showEquation(equationIndex);
}

function updateViewImages(view) {
    for (const [element, url] of [[sourceImage, sourceUrl], [vectorImage, vectorUrl]]) {
        if (url && !element.closest('figure').hidden) {
            element.src = url;
        } else {
            element.removeAttribute('src');
        }
    }
    if (vectorUrl && view === 'graph') graphImage.setAttribute('href', vectorUrl);
    else graphImage.removeAttribute('href');
}

function showEquation(index) {
    if (!stats?.total_polygons || index < 0 || index >= stats.total_polygons) return;
    equationIndex = index;
    worker.postMessage({ type: 'equation', index });
}

function showResult(result) {
    ({ stats, vector: vectorBlob } = result);
    sourceUrl = URL.createObjectURL(result.source);
    vectorUrl = URL.createObjectURL(vectorBlob);
    sourceImage.hidden = vectorImage.hidden = false;
    $('viewport').dataset.alpha = stats.has_alpha;
    $('sourceSize').textContent = `${number.format(stats.source_width)} × ${number.format(stats.source_height)}`;
    $('vectorSize').textContent = `${number.format(stats.width)} × ${number.format(stats.height)}`;
    $('sourceFoot').textContent = stats.source_width === stats.width && stats.source_height === stats.height
        ? 'Input raster' : 'Source shown at trace resolution';
    const scale = 20 / Math.max(stats.width, stats.height);
    const width = stats.width * scale;
    const height = stats.height * scale;
    for (const [name, value] of Object.entries({ x: -width / 2, y: -height / 2, width, height })) {
        graphImage.setAttribute(name, value);
    }
    graph.removeAttribute('hidden');
    updateViewImages($('viewport').dataset.view);

    $('metricPolygons').textContent = number.format(stats.total_polygons);
    $('metricVertices').textContent = number.format(stats.vertices);
    $('metricPalette').textContent = `${stats.used_colors} / ${stats.requested_colors}`;
    $('metricTime').textContent = `${number.format(stats.conversion_ms)} ms`;
    $('metricSize').textContent = bytes(result.size);
    $('equationCount').textContent = stats.total_polygons ? `${number.format(stats.total_polygons)} in drawing order` : 'No visible polygons';
    $('equationEmpty').textContent = stats.total_polygons ? 'Run a trace to inspect its equations.' : 'This trace has no visible polygons.';
    downloadButton.disabled = false;
    copyButton.disabled = !stats.total_polygons;
    if (inspector.open) showEquation(0);
    status(stats.total_polygons ? 'Trace ready.' : 'Trace ready. No visible polygons.', 'success');
}

function save(blob, format) {
    const extensions = { svg: 'svg', equations: 'txt', desmos: 'js' };
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${file.name.replace(/\.[^.]+$/, '') || 'art-via-equations'}.${extensions[format]}`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    exportFeedback('Download started.');
}

async function finishExport(blob, format) {
    const action = exportAction;
    const fromWorker = worker;
    try {
        if (action === 'copy') {
            await navigator.clipboard.writeText(await blob.text());
            if (fromWorker === worker) exportFeedback('Desmos script copied.');
        } else {
            save(blob, format);
        }
    } catch {
        if (fromWorker === worker) exportFeedback('Could not copy the script. Choose Desmos script from Export and download it.', true);
    } finally {
        if (fromWorker === worker) {
            exportAction = null;
            downloadButton.disabled = false;
            copyButton.disabled = !stats.total_polygons;
        }
    }
}

function receive(data) {
    switch (data.type) {
        case 'rendering':
            status('Preparing previews…');
            break;
        case 'result':
            activeJob = null;
            showResult(data);
            setBusy(false, $('workspaceHeading'));
            break;
        case 'equation':
            if (equationIndex !== data.index) break;
            $('equationIndex').textContent = `${number.format(data.index + 1)} / ${number.format(stats.total_polygons)}`;
            $('equationSwatch').style.background = data.color;
            $('equationSwatch').title = `${data.color} · ${Math.round(data.alpha * 100 / 255)}% opacity`;
            $('equationText').textContent = data.latex;
            $('prevEq').disabled = data.index === 0;
            $('nextEq').disabled = data.index === stats.total_polygons - 1;
            $('graphSelection').setAttribute('points', data.points);
            $('graphSelection').toggleAttribute('hidden', !inspector.open);
            $('equationEmpty').hidden = true;
            $('equationDetails').hidden = false;
            break;
        case 'export':
            finishExport(data.blob, data.format);
            break;
        case 'error':
            if (data.operation === 'export') {
                exportAction = null;
                downloadButton.disabled = false;
                copyButton.disabled = !stats.total_polygons;
                exportFeedback(data.message || 'Could not prepare the download. Try again.', true);
                break;
            } else if (data.operation === 'convert') {
                activeJob = null;
                clearResult();
                setBusy(false);
            }
            status(data.operation === 'convert' ? 'Trace failed.' : 'Could not read the equation.', 'error');
            error(data.message || 'Try again.');
            break;
    }
}

form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!file || activeJob) return;
    clearResult();
    equationIndex = 0;
    error();
    activeJob = crypto.randomUUID();
    setBusy(true);
    cancelButton.focus();
    status('Uploading and tracing…');
    const query = new URLSearchParams(new FormData(form));
    query.set('job', activeJob);
    try {
        const current = worker = new Worker('/static/trace-worker.js');
        current.addEventListener('message', ({ data }) => { if (worker === current) receive(data); });
        current.addEventListener('error', () => {
            if (worker === current) receive({ type: 'error', operation: 'convert', message: 'The trace worker stopped. Retry the trace.' });
        });
        current.postMessage({ type: 'convert', file, query: query.toString() });
    } catch {
        receive({ type: 'error', operation: 'convert', message: 'Could not start the trace worker. Retry the trace.' });
    }
});

fileInput.addEventListener('change', () => {
    selectFile(fileInput.files[0]);
    fileInput.value = '';
});
cancelButton.addEventListener('click', cancelTrace);
form.addEventListener('change', (event) => {
    if (stats && event.target !== fileInput) status('Settings changed. Trace again to apply them.');
});
for (const event of ['dragenter', 'dragover']) {
    dropZone.addEventListener(event, (drag) => {
        drag.preventDefault();
        dropZone.classList.add('drag-over');
    });
}
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', (drag) => {
    drag.preventDefault();
    dropZone.classList.remove('drag-over');
    selectFile(drag.dataTransfer.files[0]);
});
for (const button of viewButtons) button.addEventListener('click', () => setView(button.dataset.view));
inspector.addEventListener('toggle', () => {
    if (inspector.open) showEquation(equationIndex);
    else $('graphSelection').setAttribute('hidden', '');
});
$('prevEq').addEventListener('click', () => showEquation(equationIndex - 1));
$('nextEq').addEventListener('click', () => showEquation(equationIndex + 1));

function startExport(action, format) {
    if (!worker || exportAction || !stats) return;
    exportFeedback();
    if (format === 'svg') {
        save(vectorBlob, format);
        return;
    }
    exportAction = action;
    exportFeedback('Preparing export…');
    downloadButton.disabled = copyButton.disabled = true;
    worker.postMessage({ type: 'export', format });
}

downloadButton.addEventListener('click', () => startExport('download', $('exportFormat').value));
copyButton.addEventListener('click', () => startExport('copy', 'desmos'));
window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    if (activeJob) fetch(`/api/process/${activeJob}`, { method: 'DELETE', keepalive: true }).catch(() => {});
    clearResult();
});
