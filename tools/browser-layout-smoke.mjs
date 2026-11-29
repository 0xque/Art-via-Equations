/* Run against the Flask or hosted workbench; pass an image fixture and its URL. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const [image, origin = "http://127.0.0.1:5556", capture] = process.argv.slice(2);
assert(image, "Pass a PNG fixture.");
const buffer = await readFile(image);
const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    proxy: process.env.VERIFY_PROXY ? { server: process.env.VERIFY_PROXY } : undefined,
});
try {
    const context = await browser.newContext({ reducedMotion: "reduce", ignoreHTTPSErrors: !!process.env.VERIFY_PROXY });
    const page = await context.newPage();
    await page.goto(origin);
    const upload = page.locator("#fileInput");
    const run = page.getByRole("button", { name: "Trace image", exact: true });
    const names = [
        "Screenshot 2026–10–28 at 19–49–10 (14) WhatsApp Image – Editorial portrait, high-resolution reference from a long export folder.png",
        "unbroken_filename_" + "a".repeat(175) + ".png",
    ];
    for (const width of [1920, 1440, 920, 741, 740, 390, 320]) {
        await page.setViewportSize({ width, height: 1000 });
        for (const name of names) {
            await upload.setInputFiles({ name, mimeType: "image/png", buffer });
            await page.getByRole("button", { name: "Replace image", exact: true }).waitFor();
            const measure = await page.evaluate(() => {
                const get = (selector) => document.querySelector(selector).getBoundingClientRect();
                const card = get(".sidebar .q-surface");
                const input = [".drop-target", ".attachment", "#colors", "#resolution", ".sidebar .fd-root", "#trace-button"];
                const contained = input.flatMap(selector => {
                    if (!document.querySelector(selector)) return [];
                    const r = get(selector);
                    return r.left >= card.left - 1 && r.right <= card.right + 1 ? [] : [{ selector, right: r.right, cardRight: card.right }];
                });
                const filename = document.querySelector(".attachment span");
                const action = get("#trace-button");
                const visibleAction = Boolean(document.elementFromPoint(action.x + action.width * 0.95, action.y + action.height / 2)?.closest("#trace-button"));
                return { contained, overflow: document.documentElement.scrollWidth > innerWidth, elided: filename.scrollWidth > filename.clientWidth, visibleAction };
            });
            assert.deepEqual(measure.contained, [], `${width}px input overflows card`);
            assert.equal(measure.overflow, false, `${width}px document overflow`);
            assert.equal(measure.elided, true, `${width}px long filename should truncate`);
            assert.equal(measure.visibleAction, true, `${width}px Trace button should not be covered`);
            assert.equal(await page.locator(".attachment span").getAttribute("title"), name);
        }
        console.log(`PASS ${width}px, both filenames fit Input and preserve the Trace action`);
    }
    await page.setViewportSize({ width: 1920, height: 1080 });
    await run.click();
    await page.getByText("Trace ready.", { exact: true }).waitFor({ timeout: 90000 });
    await page.locator("#vectorImage").evaluate(img => img.decode());
    await page.getByRole("button", { name: "Graph", exact: true }).click();
    await page.locator("#graph").waitFor();
    await page.getByRole("button", { name: "Split", exact: true }).click();
    await page.locator("#vectorImage").waitFor();
    if (capture) await page.screenshot({ path: capture, fullPage: true });
} finally {
    await browser.close();
}
