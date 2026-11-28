import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { scenes, sceneIds } from '../tests/atlas/scenes.mjs';
import { assertProofInImage, fullPageClip, keepStickiesInFlow } from '../tests/atlas/screenshot.mjs';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('atlas/atlas.json', root), 'utf8'));
const idPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

function idsOf(rows) {
  const ids = new Set();
  for (const { id } of rows) {
    assert.equal(typeof id, 'string');
    assert.match(id, idPattern);
    assert.ok(id.length <= 80, `${id}: ID exceeds 80 characters`);
    assert.ok(!ids.has(id), `Duplicate ID: ${id}`);
    ids.add(id);
  }
  return ids;
}

function rejectCaptureFields(value, path = 'atlas') {
  if (!value || typeof value !== 'object') return;
  assert.ok(!Object.hasOwn(value, 'capture'), `${path}.capture: capture metadata belongs to Atlas`);
  for (const [key, child] of Object.entries(value)) {
    rejectCaptureFields(child, `${path}.${key}`);
  }
}

function validateManifest(manifest) {
  rejectCaptureFields(manifest);
  assert.equal(manifest.version, 1);
  assert.deepEqual(manifest.app, { id: 'senda', name: 'Senda' });
  assert.ok(manifest.areas.length <= 100 && manifest.states.length <= 500 && manifest.flows.length <= 100);
  const areas = idsOf(manifest.areas);
  const ids = idsOf(manifest.states);
  idsOf(manifest.flows);
  for (const state of manifest.states) {
    const { id, title, viewport, area, image, phone, sources } = state;
    assert.ok(typeof title === 'string' && title.trim(), `${id}: missing title`);
    assert.ok(areas.has(area), `${id}: unknown area ${area}`);
    assert.ok(['desktop', 'phone'].includes(viewport), `${id}: unknown viewport ${viewport}`);
    assert.equal(image, `shots/${viewport}/${id}.png`);
    if (Object.hasOwn(state, 'phone')) {
      assert.equal(viewport, 'desktop', `${id}: dual states must start with desktop`);
      assert.deepEqual(phone, { image: `shots/phone/${id}.png` });
    } else {
      assert.ok(state.notes?.trim(), `${id}: explain why the other viewport is unavailable`);
    }
    assert.ok(Array.isArray(sources) && sources.length > 0 && sources.length <= 100, `${id}: sources must have 1–100 paths`);
    assert.equal(new Set(sources).size, sources.length, `${id}: duplicate source paths`);
    for (const source of sources) {
      assert.equal(typeof source, 'string');
      assert.ok(source.length <= 1024 && !/[\\:#?%]/.test(source) && source.split('/').every(part => part && part !== '.' && part !== '..'),
        `${id}: source must be repo-relative: ${source}`);
      assert.ok(existsSync(new URL(source, root)), `${id}: source does not exist: ${source}`);
    }
  }
  for (const { id, area, steps, branches } of manifest.flows) {
    assert.ok(areas.has(area), `${id}: unknown area ${area}`);
    assert.ok(steps.length && steps.length <= 200 && branches.length <= 200, `${id}: invalid number of steps or branches`);
    for (const { from, to, action } of [...steps, ...branches]) {
      assert.ok(ids.has(from) && ids.has(to) && action.trim(), `${id}: invalid edge ${from} → ${to}`);
    }
    for (const [i, step] of steps.entries()) {
      assert.ok(!Object.hasOwn(step, 'kind'), `${id}: only branches have a kind`);
      if (i) assert.equal(steps[i - 1].to, step.from, `${id}: disconnected step ${i + 1}`);
    }
    for (const { kind } of branches) assert.ok(['alt', 'empty', 'error'].includes(kind), `${id}: unknown branch kind ${kind}`);
  }
}

function validateCheckpoints(states, captureScenes) {
  const checkpoints = captureScenes.flatMap(sceneIds);
  const ids = new Set(checkpoints);
  assert.equal(ids.size, checkpoints.length, 'Duplicate Atlas checkpoints');
  const expected = idsOf(states);
  for (const id of expected) assert.ok(ids.has(id), `${id}: no browser checkpoint`);
  assert.deepEqual(ids, expected);
}

test('Atlas manifest follows the app contract', () => validateManifest(manifest));

test('Atlas rejects states with missing or blank titles', () => {
  for (const title of [undefined, '', '   ']) {
    const invalid = structuredClone(manifest);
    if (title === undefined) delete invalid.states[0].title;
    else invalid.states[0].title = title;
    assert.throws(() => validateManifest(invalid), /home: missing title/);
  }
});

test('Atlas rejects capture metadata anywhere in the manifest', () => {
  for (const select of [m => m, m => m.states[0], m => m.states[0].phone, m => m.flows[0], m => m.flows[0].steps[0]]) {
    const invalid = structuredClone(manifest);
    select(invalid).capture = {};
    assert.throws(() => validateManifest(invalid), /capture metadata belongs to Atlas/);
  }
});

test('every Atlas state has exactly one browser checkpoint and vice versa', () => {
  validateCheckpoints(manifest.states, scenes);
});

test('a checkpoint named only in a comment does not satisfy the manifest', () => {
  const shot = (id, proof) => ({ id, proof });
  async function* commented() {
    yield shot('kept', null);
    // yield shot('line-comment', null);
    /* yield shot('block-comment', null); */
  }
  for (const id of ['line-comment', 'block-comment']) {
    assert.throws(() => validateCheckpoints([{ id: 'kept' }, { id }], [commented]), { message: `${id}: no browser checkpoint` });
  }
});

test('Atlas tracks fixture inputs and the files that produce the visible state', () => {
  const sourcesFor = id => manifest.states.find(state => state.id === id).sources;
  assert.ok(sourcesFor('walkthrough').includes('src/core/review-state.js'));
  assert.ok(sourcesFor('source-passage').includes('src/core/discovery.js'));
  assert.deepEqual(sourcesFor('sign-in-pro'), sourcesFor('sign-in'), 'The Pro entry displays the same sign-in form');
  const fixtureDir = 'examples/complex-onboarding/';
  const fixtureSources = id => sourcesFor(id).filter(path => path.startsWith(fixtureDir));
  for (const id of ['project-new-filled', 'project-awaiting-draft']) {
    assert.deepEqual(fixtureSources(id), [fixtureDir + 'transcript.txt'], `${id}: only the transcript is used before the first revision`);
  }
  assert.deepEqual(fixtureSources('agent-conversation'), []);
  const expected = ['proposals.js', ...readdirSync(new URL(fixtureDir, root), { encoding: 'utf8' }).filter(file => file.endsWith('.txt'))];
  const withoutRevision = new Set(['project-loading', 'to-be-empty', 'export-unavailable']);
  for (const { id, area } of manifest.states) {
    if (area !== 'diagrams' || withoutRevision.has(id)) continue;
    const sources = fixtureSources(id);
    for (const file of expected) assert.ok(sources.includes(fixtureDir + file), `${id}: missing fixture input ${file}`);
  }
});

test('an anchor starts a full-length capture at that section on laptop and phone', () => {
  for (const [width, scale] of [[1440, 1], [390, 2]]) {
    const page = { width, height: 10_000, top: 6_000 };
    assert.deepEqual(fullPageClip(page, width, scale), { x: 0, y: 6_000, width, height: 4_000 });
    assert.deepEqual(fullPageClip({ ...page, height: 24_000 }, width, scale), { x: 0, y: 6_000, width, height: 16_384 / scale });
    assert.equal(fullPageClip({ width, height: 2_000, top: 0 }, width, scale), undefined);
  }
});

test('full-page captures keep sticky elements in flow until the capture finishes', () => {
  function mockElement(position, inline) {
    const overrides = [];
    return {
      position, inline, overrides,
      getAttribute() { return this.inline; },
      setAttribute(name, value) { this.inline = value; },
      removeAttribute() { this.inline = null; },
      style: { setProperty(...args) { overrides.push(args); } },
    };
  }
  const header = mockElement('sticky', 'top: 0; color: red;');
  const composer = mockElement('sticky', null);
  const dialog = mockElement('fixed', null);
  const doc = {
    querySelectorAll: () => [header, composer, dialog],
    defaultView: { getComputedStyle: element => ({ position: element.position }) },
  };
  const restore = keepStickiesInFlow(/** @type {Document} */ (/** @type {unknown} */ (doc)));
  const expected = [['position', 'relative', 'important'], ['inset', 'auto', 'important']];
  assert.deepEqual(header.overrides, expected);
  assert.deepEqual(composer.overrides, expected);
  assert.deepEqual(dialog.overrides, []);
  header.inline = composer.inline = 'capture override';
  restore();
  assert.equal(header.inline, 'top: 0; color: red;');
  assert.equal(composer.inline, null);
});

test('image proofs reject content outside the saved crop or covered by an overlay', () => {
  const image = { left: 0, top: 500, right: 390, bottom: 1_500 };
  const reply = { left: 20, top: 950, right: 370, bottom: 1_100 };
  assert.doesNotThrow(() => assertProofInImage(image, { proof: reply, overlays: [] }));
  assert.throws(() => assertProofInImage({ ...image, bottom: 1_000 }, { proof: reply, overlays: [] }), /outside the saved image/);
  const composer = { left: 0, top: 1_050, right: 390, bottom: 1_500 };
  assert.throws(() => assertProofInImage(image, { proof: reply, overlays: [composer] }), /covered by sticky or fixed UI/);
});

test('every web route appears in the Atlas map or supports a mapped state', () => {
  const sources = new Set(manifest.states.flatMap(state => state.sources));
  const routes = 'src/web/routes/';
  for (const file of readdirSync(new URL(routes, root), { recursive: true, encoding: 'utf8' })) {
    if (/\.[jt]sx?$/.test(file)) assert.ok(sources.has(routes + file), `${file}: no mapped state depends on this route`);
  }
});
