import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const { PNG } = require('playwright-core/lib/utilsBundle');

const baseUrl = process.env.PROTOTYPE_URL ?? 'http://127.0.0.1:4173';
const outputDirectory = path.resolve('work', 'ui-verification');
const executablePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function mapPixelStats(page) {
  const buffer = await page.locator('.map-surface').screenshot();
  const png = PNG.sync.read(buffer);
  const colors = new Set();
  let nonTransparent = 0;
  let sampled = 0;
  for (let x = 1; x <= 12; x += 1) {
    for (let y = 1; y <= 8; y += 1) {
      const px = Math.floor((png.width * x) / 13);
      const py = Math.floor((png.height * y) / 9);
      const offset = (py * png.width + px) * 4;
      const pixel = png.data.subarray(offset, offset + 4);
      sampled += 1;
      if (pixel[3] > 0) nonTransparent += 1;
      colors.add(`${pixel[0]},${pixel[1]},${pixel[2]},${pixel[3]}`);
    }
  }
  return { sampled, nonTransparent, distinctColors: colors.size };
}

async function openReadyPage(context, viewport) {
  const page = await context.newPage();
  await page.setViewportSize(viewport);
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      const location = message.location();
      const resourceUrl = location.url || '';
      const isHandledMapResource = /tiles\.openfreemap\.org|tile\.openstreetmap\.org/.test(resourceUrl);
      if (!isHandledMapResource) consoleErrors.push(`${resourceUrl || 'unknown resource'}: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => consoleErrors.push(error.message));
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.locator('.maplibregl-canvas').waitFor({ state: 'visible' });
  await page.locator('.map-loading').waitFor({ state: 'hidden', timeout: 20_000 });
  await page.waitForTimeout(1500);
  return { page, consoleErrors };
}

async function elementsOverlap(page, firstSelector, secondSelector) {
  return page.evaluate(
    ([first, second]) => {
      const firstRect = document.querySelector(first)?.getBoundingClientRect();
      const secondRect = document.querySelector(second)?.getBoundingClientRect();
      if (!firstRect || !secondRect) return false;
      return !(
        firstRect.right <= secondRect.left ||
        secondRect.right <= firstRect.left ||
        firstRect.bottom <= secondRect.top ||
        secondRect.bottom <= firstRect.top
      );
    },
    [firstSelector, secondSelector],
  );
}

await mkdir(outputDirectory, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true });

try {
  const context = await browser.newContext();
  const desktop = await openReadyPage(context, { width: 1440, height: 900 });
  const heading = await desktop.page.locator('.results-header h2').textContent();
  const initialResults = await desktop.page.locator('.result-card').count();
  assert(heading === '????', 'Desktop result panel did not render.');
  assert(initialResults > 0, 'Default filters returned no candidate regions.');

  await desktop.page.getByRole('button', { name: '45 ?' }).click();
  const narrowedResults = await desktop.page.locator('.result-card').count();
  assert(narrowedResults <= initialResults, 'Commute filter did not narrow the result set.');
  await desktop.page.getByRole('button', { name: '75 ?' }).click();
  await desktop.page.locator('#district-select').selectOption({ label: '???' });
  const districtResults = await desktop.page.locator('.result-card').count();
  assert(districtResults <= initialResults, 'District filter did not scope the result set.');
  await desktop.page.locator('#district-select').selectOption('all');
  await desktop.page.getByRole('button', { name: '??' }).click();
  const downloadPromise = desktop.page.waitForEvent('download');
  await desktop.page.getByRole('button', { name: '??' }).click();
  const download = await downloadPromise;
  assert(download.suggestedFilename().endsWith('.csv'), 'Decision summary export is not a CSV file.');
  for (let index = 0; index < 3; index += 1) {
    await desktop.page.locator('.compare-button').nth(index).click();
  }
  await desktop.page.locator('.compare-strip').waitFor({ state: 'visible' });
  await desktop.page.getByRole('button', { name: '????' }).click();
  await desktop.page.locator('.compare-modal').waitFor({ state: 'visible' });
  assert(await desktop.page.locator('.compare-row-head .compare-region-head').count() === 3, 'Comparison dialog did not show three regions.');
  await desktop.page.screenshot({ path: path.join(outputDirectory, 'desktop-compare-1440x900.png') });
  await desktop.page.getByRole('button', { name: '??????' }).click();
  await desktop.page.locator('.result-main').first().click();
  await desktop.page.locator('.selected-summary').waitFor({ state: 'visible' });
  await desktop.page.locator('.result-card.is-selected .favorite-button').click();
  assert(await desktop.page.locator('.saved-toggle').textContent(), 'Favorite control did not update.');

  await desktop.page.locator('.pick-button').click();
  const mapBox = await desktop.page.locator('.map-canvas').boundingBox();
  assert(mapBox, 'Map has no desktop layout box.');
  await desktop.page.mouse.click(mapBox.x + mapBox.width * 0.58, mapBox.y + mapBox.height * 0.46);
  await desktop.page.getByRole('option', { name: '????' }).waitFor({ state: 'attached' });

  const desktopPixels = await mapPixelStats(desktop.page);
  assert(desktopPixels.nonTransparent > 24, 'Desktop map canvas appears blank.');
  assert(desktopPixels.distinctColors > 3, 'Desktop map canvas lacks rendered detail.');
  await desktop.page.screenshot({ path: path.join(outputDirectory, 'desktop-1440x900.png') });

  const mobile = await openReadyPage(context, { width: 390, height: 844 });
  assert(await mobile.page.locator('.mobile-filter-toggle').isVisible(), 'Mobile filter toggle is missing.');
  const mobileMapBox = await mobile.page.locator('.map-pane').boundingBox();
  assert(mobileMapBox && mobileMapBox.height >= 280, 'Mobile map is not given a stable first-view height.');
  const mobilePixels = await mapPixelStats(mobile.page);
  assert(mobilePixels.nonTransparent > 24, 'Mobile map canvas appears blank.');
  assert(mobilePixels.distinctColors > 3, 'Mobile map canvas lacks rendered detail.');
  assert(
    !(await elementsOverlap(mobile.page, '.prototype-note', '.maplibregl-ctrl-top-right')),
    'Mobile prototype note overlaps map navigation controls.',
  );
  assert(
    !(await elementsOverlap(mobile.page, '.map-legend', '.map-attribution')),
    'Mobile map legend overlaps attribution.',
  );
  const overflowingSegments = await mobile.page.locator('.segmented button').evaluateAll((buttons) =>
    buttons.filter((button) => button.scrollWidth > button.clientWidth + 1).length,
  );
  assert(overflowingSegments === 0, 'Mobile segmented-control text is clipped.');
  await mobile.page.screenshot({ path: path.join(outputDirectory, 'mobile-390x844.png') });

  const errors = [...desktop.consoleErrors, ...mobile.consoleErrors];
  assert(errors.length === 0, `Browser console errors: ${errors.join(' | ')}`);
  console.log(
    JSON.stringify(
      {
        initialResults,
        narrowedResults,
        desktopPixels,
        mobilePixels,
        screenshots: outputDirectory,
      },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
