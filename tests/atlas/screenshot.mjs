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

// Keep sticky elements in their normal document slots for stitched images. A
// viewport screenshot, by contrast, should show the live sticky UI.
export function keepStickiesInFlow(doc = document) {
  const original = new Map();
  for (const element of doc.querySelectorAll('*')) {
    if (doc.defaultView.getComputedStyle(element).position !== 'sticky' || !('style' in element)) continue;
    const style = /** @type {CSSStyleDeclaration} */ (element.style);
    original.set(element, element.getAttribute('style'));
    style.setProperty('position', 'relative', 'important');
    style.setProperty('inset', 'auto', 'important');
  }
  return () => {
    for (const [element, style] of original) {
      if (style === null) element.removeAttribute('style');
      else element.setAttribute('style', style);
    }
  };
}

export function assertProofInImage(image, { proof, overlays }) {
  assert.ok(proof.left >= image.left && proof.top >= image.top && proof.right <= image.right && proof.bottom <= image.bottom,
    'Required content is outside the saved image');
  assert.ok(!overlays.some(box => box.left < proof.right && box.right > proof.left && box.top < proof.bottom && box.bottom > proof.top),
    'Required content is covered by sticky or fixed UI');
}

async function measureProof(locator) {
  await locator.waitFor({ state: 'visible' });
  return locator.evaluate(element => {
    const bounds = target => {
      const { left, top, right, bottom } = target.getBoundingClientRect();
      return { left: left + scrollX, top: top + scrollY, right: right + scrollX, bottom: bottom + scrollY };
    };
    const overlays = Array.from(document.querySelectorAll('*')).filter(other => {
      if (other.contains(element) || element.contains(other)) return false;
      const style = getComputedStyle(other);
      return ['sticky', 'fixed'].includes(style.position) && style.visibility === 'visible' && other.getClientRects().length;
    });
    return { proof: bounds(element), overlays: overlays.map(bounds) };
  });
}

async function waitForAssets(page) {
  await page.evaluate(async () => {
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
  });
}

async function preparePage(page, fullPage, startAt) {
  return page.evaluate(({ fullPage, startAt }) => {
    let top = 0;
    if (startAt) {
      const anchor = document.querySelector(startAt);
      if (!anchor?.getClientRects().length) throw new Error('Capture anchor is missing or hidden');
      top = Math.max(0, Math.floor(anchor.getBoundingClientRect().top + window.scrollY));
    }
    if (fullPage) window.scrollTo({ top, behavior: 'instant' });
    const root = document.documentElement;
    return { top, width: Math.max(root.scrollWidth, document.body.scrollWidth), height: Math.max(root.scrollHeight, document.body.scrollHeight) };
  }, { fullPage, startAt });
}

export async function screenshot(page, file, { viewportOnly, startAt, requireInImage = [] }, { viewport, deviceScaleFactor }) {
  const fullPage = !viewportOnly;
  assert.ok(fullPage || (!startAt && !requireInImage.length), 'Anchor and image-proof checks require a full-page capture');
  await waitForAssets(page);
  const restore = fullPage ? await page.evaluateHandle(keepStickiesInFlow) : undefined;
  let png;
  try {
    const size = await preparePage(page, fullPage, startAt);
    const clip = fullPage ? fullPageClip(size, viewport.width, deviceScaleFactor) : undefined;
    const proofs = await Promise.all(requireInImage.map(measureProof));
    png = await page.screenshot({ fullPage, clip, animations: 'disabled', caret: 'hide' });
    const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
    assert.equal(width, viewport.width * deviceScaleFactor, 'Unexpected screenshot width');
    assert.ok(height <= maxPixels && png.length <= 25 * 1024 * 1024, 'Screenshot exceeds Atlas limits');
    const top = clip?.y ?? 0;
    const image = { left: 0, top, right: width / deviceScaleFactor, bottom: top + height / deviceScaleFactor };
    for (const proof of proofs) assertProofInImage(image, proof);
  } finally {
    if (restore) {
      try { await restore.evaluate(undo => undo()); }
      finally { await restore.dispose(); }
    }
  }
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, png);
}
