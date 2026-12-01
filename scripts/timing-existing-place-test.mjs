import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:3105';
const shots = process.env.SCREENSHOT_DIR;
if (shots) await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const settings = {
  geolocation: { latitude: 12.9716, longitude: 77.5946, accuracy: 20 },
  permissions: ['geolocation'],
  serviceWorkers: 'block',
};

async function screenshot(page, name) {
  if (shots) await page.screenshot({ path: join(shots, `timing-${name}.png`) });
}

async function explore(context, locationButton) {
  const page = await context.newPage();
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.locator('html.app-lock').waitFor({ state: 'attached' });
  await page.getByRole('button', { name: locationButton, exact: true }).click();
  await page.getByText('your location (±20 m)', { exact: true }).filter({ visible: true }).waitFor();
  return page;
}

async function submitTiming(page, expectedPlaceId, size) {
  await page.getByTestId('distance').waitFor({ state: 'visible' });
  const section = page.locator('#jamaat-timings');
  await section.getByLabel(/^asr$/i).fill('16:30');
  await section.getByPlaceholder('Timing details (required)').fill('Asr jamaat starts at 4:30 pm.');
  await screenshot(page, `${size}-place-form`);
  const [request] = await Promise.all([
    page.waitForRequest((req) => new URL(req.url()).pathname === '/api/submissions' && req.method() === 'POST'),
    section.getByRole('button', { name: 'Submit', exact: true }).click(),
  ]);
  const { kind, place_id, payload } = request.postDataJSON();
  assert.equal(kind, 'fix');
  assert.equal(place_id, expectedPlaceId);
  assert.equal(payload.issue, 'Timings');
  assert.equal(payload.jamaat_asr, '16:30');
  assert.equal(payload.lat, undefined);
  assert.equal(payload.lng, undefined);
  await section.getByText(/your correction is in the moderation queue/).waitFor();
  console.log(`PASS ${size}: timing submits a fix for ${place_id}, not a new place or coordinate change`);
}

async function sandbox(options) {
  const context = await browser.newContext({ ...settings, ...options });
  await context.route('**/api/submissions', (route) => route.fulfill({ json: { ok: true } }));
  return context;
}

async function checkFragmentWithoutNativeReveal(page) {
  const place = new URL(page.url());
  place.hash = '';
  await page.goto(place.href);
  const field = page.locator('#jamaat-timings').getByLabel(/^asr$/i);
  assert.equal(await field.isVisible(), false, 'An ordinary visit should keep the timing form collapsed');
  await page.evaluate(() => {
    history.replaceState(history.state, '', '#jamaat-timings');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
  await field.waitFor({ state: 'visible', timeout: 5000 });
  console.log('PASS fragment opens the timing form without native details auto-expansion');
}

try {
  const desktop = await sandbox({ viewport: { width: 1440, height: 900 } });
  const desktopPage = shots ? await explore(desktop, 'Use my location') : null;
  if (desktopPage) await screenshot(desktopPage, 'desktop-explore');

  const mobile = await sandbox({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await explore(mobile, 'Use my location');
  const location = await page.evaluate(() => sessionStorage.getItem('wtp-loc'));
  const cta = page.getByText('Add or confirm timing', { exact: true }).filter({ visible: true });
  await cta.scrollIntoViewIfNeeded();
  await screenshot(page, 'mobile-cta');
  const href = await cta.getAttribute('href');
  await cta.click();
  if (href === '/add') {
    await page.waitForURL('**/add');
    await screenshot(page, 'mobile-quick-add');
    assert.fail('Add or confirm timing opened /add instead of showing nearby existing places');
  }

  const select = page.getByLabel('Choose a nearby place', { exact: true }).filter({ visible: true });
  const nearbyQuery = new URL('/api/places?lat=12.97&lng=77.59&radius_km=10', base);
  const nearby = await (await mobile.request.get(nearbyQuery.href)).json();
  const options = await select.locator('option:not([value=""])').evaluateAll((els) => els.map((el) => el.value));
  assert(options.length > 1, 'The chooser should offer more than one nearby place');
  const picked = nearby.find((p) => p.slug === options[1]);
  assert(picked, 'Expected the chosen place to exist in the nearby results');
  await select.selectOption(picked.slug);
  await screenshot(page, 'mobile-chooser');
  await page.getByRole('link', { name: 'Open timing form' }).filter({ visible: true }).click();
  await page.waitForURL(`**/place/${picked.slug}#jamaat-timings`);
  assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), picked.name);
  assert.equal(await page.evaluate(() => sessionStorage.getItem('wtp-loc')), location);
  await submitTiming(page, picked.id, 'mobile');
  await checkFragmentWithoutNativeReveal(page);

  if (desktopPage) {
    await desktopPage.goto(new URL(page.url()).href);
    await submitTiming(desktopPage, picked.id, 'desktop');
  }
} finally {
  await browser.close();
}
