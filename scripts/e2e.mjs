/**
 * End-to-end smoke test for the studio, run against the preview server.
 *
 * Every observation below is an assertion: a broken UI exits non-zero instead
 * of silently "passing" with a log line. A preview server is started
 * automatically when one is not already listening (CI may start it separately).
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { chromium } from 'playwright';

const baseUrl = process.env.FLAXIA_E2E_URL ?? 'http://localhost:4173/';
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const zipPath = '/tmp/flaxia-import.zip';
const downloadPath = '/tmp/flaxia-export.zip';

let assertions = 0;
function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
  assertions += 1;
}
function ok(value, message) {
  assert.ok(value, message);
  assertions += 1;
}
function match(actual, expression, message) {
  assert.match(actual, expression, message);
  assertions += 1;
}

async function serverUp() {
  try {
    const response = await fetch(baseUrl, { signal: AbortSignal.timeout(2000) });
    return response.ok;
  } catch {
    return false;
  }
}

/** Reuses a running preview server, otherwise starts one and returns its process. */
async function ensurePreviewServer() {
  if (await serverUp()) return null;
  if (process.env.FLAXIA_E2E_URL) throw new Error(`Preview server is not reachable at ${baseUrl}.`);
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4173'], {
    cwd: repoRoot,
    stdio: 'ignore',
  });
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await sleep(250);
    if (await serverUp()) return child;
    if (child.exitCode !== null) break;
  }
  child.kill();
  throw new Error(`Preview server did not become ready at ${baseUrl}; build dist with npm run build first.`);
}

const pixelPng = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  ),
);
writeFileSync(
  zipPath,
  zipSync({
    'imported/hello.txt': strToU8('imported hello\n'),
    'notes.md': strToU8('# imported notes\n'),
    'pixel.png': pixelPng,
  }),
);
if (existsSync(downloadPath)) rmSync(downloadPath);

const previewServer = await ensurePreviewServer();
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[console] ${msg.text()}`);
  });
  await page.goto(baseUrl, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(400);

  // Default layout: Timeline panel, inspector and the preview tab
  equal(
    await page.locator('[data-panel-tab="timeline"]').getAttribute('aria-selected'),
    'true',
    'the timeline panel tab is selected by default',
  );
  equal(
    await page.locator('.panel-view[data-view="timeline"].is-active').count(),
    1,
    'the timeline view is active by default',
  );
  equal(await page.locator('.inspector:not(.hidden)').count(), 1, 'the inspector is visible');
  match(
    await page.locator('.inspector-empty-title').innerText(),
    /No selection/,
    'the inspector starts with no selection',
  );
  equal(await page.locator('.tab-preview').count(), 1, 'the preview tab exists');
  await page.locator('.tab-preview').click();
  await page.waitForTimeout(300);
  equal(await page.locator('.preview-pane:not(.hidden)').count(), 1, 'the preview pane opens');
  equal(await page.locator('.preview-empty:not(.hidden)').count(), 1, 'the empty preview state is shown');
  await page.locator('.brand').click();
  await page.waitForTimeout(200);

  // New file
  await page.locator('button[aria-label="New file"]').first().click();
  await page.locator('.dialog .input').fill('e2e.ts');
  await page.locator('.dialog .btn-primary').click();
  await page.waitForTimeout(500);
  equal(
    await page.locator('.tab[aria-selected="true"] .tab-label').innerText(),
    'e2e.ts',
    'the new file tab is active',
  );
  await page.locator('.monaco-editor .view-lines').click();
  await page.keyboard.type('export const answer = 42;\n');
  await page.waitForTimeout(1000);

  // New folder + rename
  await page.locator('button[aria-label="New folder"]').click();
  await page.locator('.dialog .input').fill('demo');
  await page.locator('.dialog .btn-primary').click();
  await page.waitForTimeout(300);
  ok(
    (await page.locator('.tree-row').allInnerTexts()).includes('demo'),
    'the new folder appears in the tree',
  );
  await page.keyboard.press('Control+KeyK');
  await page.locator('.cmd-input').fill('rename');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  if (await page.locator('.dialog .input').count()) {
    await page.locator('.dialog .input').fill('renamed-demo');
    await page.locator('.dialog .btn-primary').click();
    await page.waitForTimeout(300);
  }
  ok(
    (await page.locator('.tree-row').allInnerTexts()).includes('renamed-demo'),
    'the renamed folder appears in the tree',
  );

  // Import ZIP
  await page.locator('input[data-import="zip"]').setInputFiles(zipPath);
  await page.waitForTimeout(800);
  const treeAfterImport = await page.locator('.tree-row').allInnerTexts();
  ok(treeAfterImport.includes('imported'), 'the imported folder appears in the tree');
  ok(treeAfterImport.includes('notes.md'), 'the imported file appears in the tree');

  // Media + inspector: open the PNG, move the brightness slider, check persistence
  await page.locator('.tree-row', { hasText: 'pixel.png' }).click();
  await page.waitForTimeout(800);
  equal(await page.locator('.media-pane:not(.hidden)').count(), 1, 'the media pane opens for the PNG');
  equal(
    await page.locator('.inspector-content:not(.hidden)').count(),
    1,
    'the inspector shows the media controls',
  );
  equal(await page.locator('.inspector-range').count(), 3, 'the inspector has three adjustment sliders');
  await page
    .locator('.inspector-range')
    .first()
    .evaluate((input) => {
      input.value = '120';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  await page.waitForTimeout(700);
  equal(
    await page.locator('.inspector-number').first().inputValue(),
    '120',
    'the number field mirrors the slider',
  );
  const timelineText = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('flaxia-studio');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readonly');
      const req = tx.objectStore('files').getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return rows.find((row) => row.path === '.flaxia/timeline.json')?.content ?? null;
  });
  match(String(timelineText), /"brightness": 120/, 'the adjustment is persisted to the timeline document');

  // Add the image to the timeline and review it in the Preview monitor
  await page.locator('.media-add').click();
  await page.waitForTimeout(500);
  await page.locator('.tab-preview').click();
  await page.waitForTimeout(600);
  equal(await page.locator('.preview-canvas').count(), 1, 'the preview canvas is present');
  equal(
    await page.locator('.preview-empty.hidden').count(),
    1,
    'the empty preview state is hidden for a clip',
  );
  await page.locator('.preview-transport button[aria-label="Play"]').click();
  await page.waitForTimeout(600);
  const previewTimecode = await page.locator('.preview-timecode').innerText();
  await page.locator('.preview-transport button[aria-label="Pause"]').click();
  ok(previewTimecode !== '00:00:00:00', `the preview timecode advanced while playing (${previewTimecode})`);

  // Drag a media file from the explorer onto the timeline
  const clipsBeforeDrag = await page.locator('.timeline-clip').count();
  await page
    .locator('.tree-row', { hasText: 'pixel.png' })
    .dragTo(page.locator('.timeline-lane').first(), { targetPosition: { x: 240, y: 12 } });
  await page.waitForTimeout(700);
  ok(
    (await page.locator('.timeline-clip').count()) > clipsBeforeDrag,
    'dragging a file from the explorer adds a clip',
  );

  // Add File… context menu opens the workspace media picker
  await page.locator('.timeline-lane').first().click({ button: 'right' });
  await page.waitForTimeout(200);
  equal(
    await page.locator('.context-item', { hasText: 'Add File' }).count(),
    1,
    'the timeline context menu offers Add File',
  );
  await page.locator('.context-item', { hasText: 'Add File' }).click();
  await page.waitForTimeout(200);
  await page.locator('.cmd-input').fill('pixel.png');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  ok(
    (await page.locator('.timeline-clip').count()) > clipsBeforeDrag,
    'the media picker adds a timeline clip',
  );

  // Export ZIP
  const downloadPromise = page.waitForEvent('download');
  await page.keyboard.press('Control+KeyK');
  await page.locator('.cmd-input').fill('export');
  await page.keyboard.press('Enter');
  const download = await downloadPromise;
  await download.saveAs(downloadPath);
  ok(readFileSync(downloadPath).byteLength > 0, 'the exported ZIP is not empty');

  // Test Play
  await page.locator('.run-pill').click();
  await page.waitForTimeout(2000);
  equal(await page.locator('.play-frame').count(), 1, 'the Test Play frame is mounted');
  equal(
    await page.frameLocator('.play-frame').frameLocator('.game-frame').locator('h1').innerText(),
    'Hello from Flaxia Studio',
    'the sandboxed game document rendered its heading',
  );
  equal(await page.locator('.play-pane:not(.hidden)').count(), 1, 'the Test Play pane is visible');

  // Settings: dark + font size + manifest
  await page.locator('.topbar button[aria-label="Settings"]').click();
  await page.locator('.dialog select').first().selectOption('dark');
  await page.locator('.dialog input[type=number]').fill('15');
  await page.locator('.dialog .btn-primary').click();
  await page.waitForTimeout(500);
  equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'dark theme is applied');
  const settings = JSON.parse(
    (await page.evaluate(() => localStorage.getItem('flaxia_studio_settings'))) ?? '{}',
  );
  equal(settings.theme, 'dark', 'the theme is persisted');
  equal(settings.fontSize, 15, 'the font size is persisted');

  // Reload and verify persisted file content via IndexedDB
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.keyboard.press('Control+KeyP');
  await page.locator('.cmd-input').fill('e2e.ts');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  const content = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('flaxia-studio');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readonly');
      const req = tx.objectStore('files').getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return rows.find((row) => row.path === 'e2e.ts')?.content ?? null;
  });
  equal(content, 'export const answer = 42;\n', 'file content survives a reload');
  equal(
    await page.evaluate(() => document.documentElement.dataset.theme),
    'dark',
    'the theme survives a reload',
  );
  await page.screenshot({ path: '/tmp/studio-e2e.png' });

  // Delete file
  await page.keyboard.press('Control+KeyK');
  await page.locator('.cmd-input').fill('delete');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  if (await page.locator('.dialog .btn-danger').count()) {
    await page.locator('.dialog .btn-danger').click();
    await page.waitForTimeout(400);
  }
  ok(!(await page.locator('.tree-row').allInnerTexts()).includes('e2e.ts'), 'the file is deleted');

  equal(errors.length, 0, `no page errors were logged:\n${errors.join('\n')}`);
  console.log(
    `e2e passed: ${assertions} assertions across layout, media, timeline, preview, play and settings.`,
  );
} finally {
  await browser?.close();
  previewServer?.kill();
}
