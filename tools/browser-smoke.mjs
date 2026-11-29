/* Run against python app.py on loopback. See README.md. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const [fixtures, output] = process.argv.slice(2);
const origin = 'http://127.0.0.1:5556';
await mkdir(output, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const context = await browser.newContext({
    viewport: { width: 1440, height: 980 },
    permissions: ['clipboard-read', 'clipboard-write'],
    reducedMotion: 'reduce',
});
await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
const page = await context.newPage();
const exceptions = [];
page.on('pageerror', error => exceptions.push(error.message));
const file = () => page.locator('#fileInput');
const status = (text) => page.getByRole('status').filter({ hasText: text }).waitFor();
const trace = () => page.getByRole('button', { name: 'Trace image' }).click();

async function download(format) {
    await page.getByLabel('Export format').selectOption(format);
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    return readFile(await (await pending).path(), 'utf8');
}

try {
    await page.goto(origin);
    await file().setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('broken') });
    await trace();
    await page.getByRole('alert').getByText(/Could not decode/).waitFor();

    await file().setInputFiles({ name: 'oversize.png', mimeType: 'image/png', buffer: Buffer.alloc(24 * 1024 ** 2 + 1) });
    await page.getByRole('alert').getByText(/exceeds 24 MiB/).waitFor();

    await file().setInputFiles(path.join(fixtures, 'large.jpg'));
    await trace();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await status('Trace cancelled. Ready to retry.');

    await file().setInputFiles(path.join(fixtures, 'illustration.png'));
    for (let attempt = 0; attempt < 5; attempt++) {
        await trace();
        await page.waitForFunction(() => ['Trace ready.', 'Trace failed.'].includes(
            document.querySelector('#runMessage').textContent,
        ));
        if (await page.locator('#runMessage').textContent() === 'Trace ready.') break;
        assert.match(await page.locator('#error').textContent(), /still finishing/);
        await page.waitForTimeout(250);
    }
    await status('Trace ready.');
    assert.equal(await page.locator('#metricPolygons').textContent(), '12');
    await page.locator('#vectorImage').evaluate(img => img.decode());
    await page.screenshot({ path: path.join(output, 'desktop.png'), fullPage: true });

    await page.getByRole('button', { name: 'Graph', exact: true }).click();
    assert.equal(await page.locator('#graph').isVisible(), true);
    await page.getByText('Polygon equations', { exact: true }).click();
    const equation = (text) => page.waitForFunction(value => document.querySelector('#equationIndex').textContent === value, text);
    await equation('1 / 12');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await equation('2 / 12');
    assert.match(await page.locator('#equationText').textContent(), /^\\operatorname\{polygon\}\(/);
    await page.screenshot({ path: path.join(output, 'graph.png'), fullPage: true });

    const svg = await download('svg');
    assert.equal(svg.match(/<polygon /g).length, 12);
    const equations = await download('equations');
    assert.equal(equations.trim().split('\n').length, 12);
    const script = await download('desmos');
    const layers = [];
    const Calc = {
        setBlank() {},
        setMathBounds() {},
        withHistoryReplacement(callback) { callback(); },
        setExpressions(batch) { layers.push(...batch); },
        getState() { return layers; },
    };
    await vm.runInNewContext(script, { Calc, setTimeout });
    assert.deepEqual(layers.map(layer => layer.latex), equations.trim().split('\n'));
    assert(layers.every(layer => layer.fill && /^#[\da-f]{6}$/.test(layer.color)));
    await page.getByRole('button', { name: 'Copy Desmos script' }).click();
    await status('Desmos script copied.');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), script);

    const mobile = await context.newPage();
    await mobile.setViewportSize({ width: 390, height: 844 });
    await mobile.goto(origin);
    await mobile.locator('#fileInput').setInputFiles(path.join(fixtures, 'alpha.png'));
    await mobile.getByRole('button', { name: 'Trace image' }).click();
    await mobile.getByText('Trace ready.', { exact: true }).waitFor();
    assert.equal(await mobile.locator('body').evaluate(el => el.scrollWidth <= innerWidth), true);
    assert(await mobile.locator('#sourcePanel').boundingBox().then(source =>
        mobile.locator('#vectorPanel').boundingBox().then(vector => vector.y > source.y)));
    await mobile.screenshot({ path: path.join(output, 'mobile.png'), fullPage: true });
    assert.deepEqual(exceptions, []);
    console.log('Browser smoke passed: upload, invalid/oversize, cancel, comparison, equations, clipboard, downloads and mobile.');
} finally {
    await browser.close();
}
