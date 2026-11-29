/* Run against python app.py on loopback. See README.md. */
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { chromium } from 'playwright';

const [fixtures, output] = process.argv.slice(2);
assert(fixtures && output, 'Pass the fixture and screenshot directories.');
const origin = 'http://127.0.0.1:5556';
await mkdir(output, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const exceptions = [];
try {
    const context = await browser.newContext({
        viewport: { width: 1440, height: 980 },
        permissions: ['clipboard-read', 'clipboard-write'],
        reducedMotion: 'reduce',
    });
    await context.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    context.on('page', page => page.on('pageerror', error => exceptions.push(error.message)));
    const page = await context.newPage();
    const file = page.locator('#fileInput');
    const trace = page.getByRole('button', { name: 'Trace image' });
    const status = text => page.getByRole('status').filter({ hasText: text }).first().waitFor({ state: 'attached' });
    const exportMenu = page.getByRole('button', { name: 'Export', exact: true });
    const equation = value => page.waitForFunction(text => document.querySelector('#equationIndex')?.textContent === text, value);

    async function download(label, extension) {
        await exportMenu.click();
        const item = page.getByRole('menuitem', { name: label, exact: true });
        const pending = page.waitForEvent('download');
        await item.click();
        const downloaded = await pending;
        assert.equal(downloaded.suggestedFilename(), `illustration.${extension}`);
        return readFile(await downloaded.path(), 'utf8');
    }

    await page.goto(origin);
    await page.evaluate(() => document.fonts.ready);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Skip to comparison');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'workspace');
    await page.getByRole('button', { name: 'Help' }).click();
    await page.getByRole('heading', { name: 'Keyboard shortcuts' }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('heading', { name: 'Keyboard shortcuts' }).waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.textContent.trim() === 'Help⌄');
    await page.screenshot({ path: path.join(output, 'desktop-empty.png'), fullPage: true });

    const picker = page.waitForEvent('filechooser');
    await page.keyboard.press('Alt+Shift+O');
    await (await picker).setFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('broken') });
    await trace.click();
    await page.getByRole('alert').filter({ hasText: /Could not decode/ }).waitFor();

    await file.setInputFiles({ name: 'oversize.png', mimeType: 'image/png', buffer: Buffer.alloc(24 * 1024 ** 2 + 1) });
    await page.getByRole('alert').filter({ hasText: /exceeds 24 MiB/ }).waitFor();
    assert(await trace.isDisabled());

    await file.setInputFiles(path.join(fixtures, 'large.jpg'));
    let releaseTrace;
    const holdReply = new Promise(resolve => { releaseTrace = resolve; });
    await context.route('**/api/process?*', async route => {
        const response = await route.fetch();
        await holdReply;
        await route.fulfill({ response }).catch(() => {});
    }, { times: 1 });
    try {
        const upload = context.waitForEvent('request', {
            predicate: req => req.method() === 'POST' && req.url().includes('/api/process?'),
        });
        await trace.click();
        const job = new URL((await upload).url()).searchParams.get('job');
        assert(job);
        await page.getByRole('progressbar', { name: 'Tracing image' }).waitFor({ state: 'attached' });
        const cancelled = page.waitForResponse(res => res.request().method() === 'DELETE' && res.url().endsWith(job));
        assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Cancel');
        await page.keyboard.press('Escape');
        assert.equal((await cancelled).status(), 204);
        await status('Trace cancelled. Ready to retry.');
    } finally {
        releaseTrace();
    }
    await page.waitForFunction(() => document.activeElement.id === 'trace-button');

    const transfer = await page.evaluateHandle(content => {
        const payload = new DataTransfer();
        payload.items.add(new File([new Uint8Array(content)], 'illustration.png', { type: 'image/png' }));
        return payload;
    }, [...await readFile(path.join(fixtures, 'illustration.png'))]);
    await page.locator('.drop-target').dispatchEvent('drop', { dataTransfer: transfer });
    await transfer.dispose();
    const palette = page.getByLabel('Palette limit');
    await palette.fill('1');
    await trace.click();
    await page.getByText('Enter a value between 2 and 256.').waitFor();
    assert.equal(await palette.getAttribute('aria-invalid'), 'true');
    await page.waitForFunction(() => document.activeElement.id === 'colors');
    await palette.fill('48');

    const contour = page.getByText('Contour settings', { exact: true });
    await contour.click();
    const area = page.getByLabel('Minimum area (px²)');
    await area.fill('2.3');
    await contour.click();
    await trace.click();
    await page.getByText('Use increments of 0.25.').waitFor();
    await page.waitForFunction(() => document.activeElement.id === 'min_area');
    await area.fill('1');
    await contour.click();

    await page.getByLabel('Longest side').selectOption('256');
    for (let attempt = 0; attempt < 5; attempt++) {
        await page.keyboard.press('Alt+Shift+T');
        await page.waitForFunction(() => ['Trace ready.', 'Trace failed.'].includes(
            document.querySelector('#runMessage').textContent,
        ));
        if (await page.locator('#runMessage').textContent() === 'Trace ready.') break;
        assert.match(await page.locator('#error').textContent(), /still finishing/);
        await page.waitForTimeout(250);
    }
    await status('Trace ready.');
    const vector = page.locator('#vectorImage');
    assert.equal(await vector.evaluate(async img => { await img.decode(); return img.naturalWidth; }), 256);
    await page.getByLabel('Longest side').selectOption('768');
    await status('Settings changed.');
    await trace.click();
    await status('Trace ready.');
    const oldUrls = await Promise.all(['#sourceImage', '#vectorImage'].map(id => page.locator(id).evaluate(async img => {
        await img.decode();
        assertImageSize(img);
        return img.src;
        function assertImageSize(image) {
            if (image.naturalWidth !== 360 || image.naturalHeight !== 252) throw new Error('Unexpected image dimensions.');
        }
    })));
    const expressions = page.locator('.q-stat').filter({ hasText: 'Equations' });
    assert.equal(await expressions.locator('strong').textContent(), '12');
    await page.screenshot({ path: path.join(output, 'desktop-split.png'), fullPage: true });

    const divider = page.getByRole('separator', { name: 'Resize source' });
    await divider.focus();
    const width = Number(await divider.getAttribute('aria-valuenow'));
    await page.keyboard.press('ArrowRight');
    assert.equal(Number(await divider.getAttribute('aria-valuenow')), width + 12);
    const handle = await divider.boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + 55, handle.y + handle.height / 2);
    await page.mouse.up();
    assert(Number(await divider.getAttribute('aria-valuenow')) > width + 12);
    await page.keyboard.press('Home');
    assert.equal(await divider.getAttribute('aria-valuenow'), '0');
    await page.keyboard.press('End');
    assert(Number(await divider.getAttribute('aria-valuenow')) > width);
    await page.keyboard.press('Alt+Shift+2');
    await page.locator('#sourcePanel').waitFor();
    assert.equal(await page.locator('#vectorPanel').count(), 0);
    await page.keyboard.press('Alt+Shift+3');
    await page.locator('#vectorPanel').waitFor();
    assert.equal(await page.locator('#sourcePanel').count(), 0);
    await page.keyboard.press('Alt+Shift+4');
    await page.locator('#graph').waitFor();
    await page.getByText('Polygon equations', { exact: true }).click();
    await equation('1 / 12');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await equation('2 / 12');
    assert.match(await page.locator('#equationText').textContent(), /^\\operatorname\{polygon\}\(/);
    assert(await page.locator('#graphSelection').isVisible());
    await page.locator('#equationText').evaluate(el => {
        const range = document.createRange();
        range.setStart(el.firstChild, 0);
        range.setEnd(el.firstChild, 12);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
    });
    await page.getByRole('toolbar', { name: 'Selection actions' }).getByRole('button', { name: 'Copy selected LaTeX' }).click();
    await status('Equation copied.');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '\\operatornam');
    await page.getByRole('button', { name: 'Copy equation', exact: true }).click();
    await page.waitForFunction(async text => await navigator.clipboard.readText() === text, await page.locator('#equationText').textContent());
    await page.screenshot({ path: path.join(output, 'desktop-graph.png'), fullPage: true });

    await exportMenu.focus();
    await page.keyboard.press('ArrowDown');
    await page.getByRole('menuitem', { name: 'Download SVG' }).waitFor();
    await page.keyboard.press('End');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Desmos import guide');
    await page.keyboard.press('Escape');
    assert.equal(await exportMenu.getAttribute('aria-expanded'), 'false');
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: 'Download SVG' }).waitFor();
    await page.screenshot({ path: path.join(output, 'desktop-export.png'), fullPage: true });
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.getByRole('dialog', { name: 'Desmos import guide' }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: 'Desmos import guide' }).waitFor({ state: 'hidden' });

    const svg = await download('Download SVG', 'svg');
    assert.equal(svg.match(/<polygon /g).length, 12);
    const equations = await download('Download LaTeX', 'txt');
    assert.equal(equations.trim().split('\n').length, 12);
    const script = await download('Download Desmos script', 'js');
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
    await exportMenu.click();
    await page.getByRole('menuitem', { name: 'Copy Desmos script' }).click();
    await status('Desmos script copied.');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), script);

    await file.setInputFiles(path.join(fixtures, 'alpha.png'));
    assert.deepEqual(await page.evaluate(async urls => Promise.all(urls.map(
        url => fetch(url).then(() => true, () => false),
    )), oldUrls), [false, false]);

    const mobile = await context.newPage();
    await mobile.setViewportSize({ width: 390, height: 844 });
    await mobile.goto(origin);
    await mobile.locator('#fileInput').setInputFiles(path.join(fixtures, 'alpha.png'));
    await mobile.getByRole('button', { name: 'Trace image' }).click();
    await mobile.waitForFunction(() => document.querySelector('#runMessage')?.textContent === 'Trace ready.');
    await mobile.locator('#vectorImage').evaluate(img => img.decode());
    assert.equal(await mobile.locator('.viewport').getAttribute('data-alpha'), 'true');
    assert(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const sourceBox = await mobile.locator('#sourcePanel').boundingBox();
    const vectorBox = await mobile.locator('#vectorPanel').boundingBox();
    assert(vectorBox.y > sourceBox.y);
    await mobile.screenshot({ path: path.join(output, 'mobile-390-split.png'), fullPage: true });
    await mobile.getByRole('button', { name: 'Graph', exact: true }).click();
    await mobile.getByText('Polygon equations', { exact: true }).click();
    await mobile.locator('#equationText').waitFor();
    await mobile.screenshot({ path: path.join(output, 'mobile-390-graph.png'), fullPage: true });
    assert.deepEqual(exceptions, []);
    console.log('Browser smoke passed for upload, validation, cancel, Split, Graph, shortcuts, exports, clipboard and 390px layout.');
} finally {
    await browser.close();
}
