import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const maxPixels = 16_384;

export function fullPageClip({ width, height, top }, viewportWidth, deviceScaleFactor) {
  const remaining = height - top;
  const cap = Math.floor(maxPixels / deviceScaleFactor);
  if (top === 0 && remaining <= cap && width <= viewportWidth) return undefined;
  return { x: 0, y: top, width: viewportWidth, height: Math.min(remaining, cap) };
}

export async function screenshot(page, file, { viewportOnly, startAt }, { viewport, deviceScaleFactor }) {
  const fullPage = !viewportOnly;
  assert.ok(fullPage || !startAt, 'An anchor requires a full-page capture');
  const size = await page.evaluate(async ({ fullPage, startAt }) => {
    const images = Array.from(document.images).filter(img => img.getClientRects().length && (img.currentSrc || img.src));
    for (const img of images) img.loading = 'eager';
    let timer;
    try {
      await Promise.race([
        Promise.all([document.fonts.ready, ...images.map(img => img.decode())]),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Assets did not finish loading')), 15_000); }),
      ]);
    } finally { clearTimeout(timer); }
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    let top = 0;
    if (startAt) {
      const anchor = document.querySelector(startAt);
      if (!anchor?.getClientRects().length) throw new Error('Capture anchor is missing or hidden');
      top = Math.max(0, Math.floor(anchor.getBoundingClientRect().top + window.scrollY));
    }
    // Scrolling puts sticky content in its expected position. The screenshot clip
    // still uses document coordinates, not coordinates relative to the viewport.
    if (fullPage) window.scrollTo({ top, behavior: 'instant' });
    const root = document.documentElement;
    return { top, width: Math.max(root.scrollWidth, document.body.scrollWidth), height: Math.max(root.scrollHeight, document.body.scrollHeight) };
  }, { fullPage, startAt });
  const clip = fullPage ? fullPageClip(size, viewport.width, deviceScaleFactor) : undefined;
  const png = await page.screenshot({ fullPage, clip, animations: 'disabled', caret: 'hide' });
  assert.equal(png.readUInt32BE(16), viewport.width * deviceScaleFactor, 'Unexpected screenshot width');
  assert.ok(png.readUInt32BE(20) <= maxPixels && png.length <= 25 * 1024 * 1024, 'Screenshot exceeds Atlas limits');
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, png);
}
