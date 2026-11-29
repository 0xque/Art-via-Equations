let polygons;
let stats;
const browserTrace = new URL(self.location.href).searchParams.get("mode") === "browser";

function coordinates(points) {
    const scale = 20 / Math.max(stats.width, stats.height);
    return points.split(' ').map((pair) => {
        const [x, y] = pair.split(',').map(Number);
        return [(x - stats.width / 2) * scale, (stats.height / 2 - y) * scale];
    });
}

function latex(points) {
    const tuples = points.map(([x, y]) => `(${x.toFixed(4)},${y.toFixed(4)})`).join(',');
    return `\\operatorname{polygon}(${tuples})`;
}

function svgBlob() {
    const { width, height, edge_width: edgeWidth } = stats;
    const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n`];
    for (const [color, alpha, points] of polygons) {
        const edge = edgeWidth ? ` stroke="${color}" stroke-width="${edgeWidth}" stroke-linejoin="round"` : '';
        parts.push(`<polygon points="${points}" fill="${color}" fill-opacity="${alpha / 255}"${edge}/>\n`);
    }
    parts.push('</svg>\n');
    return new Blob(parts, { type: 'image/svg+xml' });
}

function exportFile(format) {
    if (format === 'equations') {
        const lines = polygons.map(([, , points]) => latex(coordinates(points)) + '\n');
        return new Blob(lines, { type: 'text/plain' });
    }

    const parts = ['// Art via Equations. Apply to a blank Desmos graph.\n(async () => {\n  const layers = [\n'];
    polygons.forEach(([color, alpha, points], index) => {
        parts.push('    ' + JSON.stringify({
            id: `poly_${index}`, latex: latex(coordinates(points)), color,
            fill: true, fillOpacity: alpha / 255, lineWidth: stats.edge_width || 0.6,
            lineOpacity: stats.edge_width ? 1 : 0,
        }) + ',\n');
    });
    parts.push(`  ];
  Calc.setBlank();
  Calc.setMathBounds({left: -11, right: 11, bottom: -11, top: 11});
  for (let start = 0; start < layers.length; start += 120) {
    const batch = layers.slice(start, start + 120);
    if (Calc.withHistoryReplacement) {
      Calc.withHistoryReplacement(() => Calc.setExpressions(batch));
    } else {
      Calc.setExpressions(batch);
    }
    layers.fill(null, start, start + 120);
    if (start + 120 < layers.length) await new Promise(resolve => setTimeout(resolve, 20));
  }
  return Calc.getState();
})();
`);
    return new Blob(parts, { type: 'text/javascript' });
}

async function convert({ file, query }) {
    let result, size;
    if (browserTrace) {
        const { traceHere } = await import("/static/browser-trace.js");
        const json = await traceHere(file, new URLSearchParams(query));
        size = new TextEncoder().encode(json).byteLength;
        result = JSON.parse(json);
    } else {
        const response = await fetch(`/api/process?${query}`, { method: "POST", body: file });
        const buffer = await response.arrayBuffer();
        size = buffer.byteLength;
        result = JSON.parse(new TextDecoder().decode(buffer));
    }
    if (!result.success) throw new Error(result.error || "Could not trace this image.");
    postMessage({ type: 'rendering' });

    ({ stats, polygons } = result.data);
    const bytes = Uint8Array.from(atob(result.data.source_png), (character) => character.charCodeAt(0));
    const source = new Blob([bytes], { type: 'image/png' });
    postMessage({ type: 'result', source, vector: svgBlob(), stats, size });
}

self.addEventListener('message', async ({ data }) => {
    try {
        if (data.type === 'convert') {
            await convert(data);
        } else if (data.type === 'equation') {
            const [color, alpha, points] = polygons[data.index];
            const math = coordinates(points);
            postMessage({
                type: 'equation', index: data.index, color, alpha,
                latex: latex(math), points: math.map(([x, y]) => `${x.toFixed(4)},${(-y).toFixed(4)}`).join(' '),
            });
        } else if (data.type === 'export') {
            postMessage({ type: 'export', format: data.format, blob: exportFile(data.format) });
        }
    } catch (error) {
        postMessage({ type: 'error', operation: data.type, message: error instanceof SyntaxError
            ? 'The trace server returned an unreadable response. Retry the trace.' : error.message });
    }
});
