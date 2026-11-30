import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const base = process.env.BASE_URL || 'http://127.0.0.1:3010';
const shots = process.env.SCREENSHOT_DIR;
const location = { lat: '12.971601', lon: '77.594601', display_name: 'Cubbon Park, Bengaluru' };

if (shots) await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1024 } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Browser.setPermission', {
    permission: { name: 'geolocation' }, setting: 'denied', origin: new URL(base).origin,
  });
  await page.clock.setFixedTime(new Date('2026-11-09T12:00:00+05:30'));
  await page.route('https://ipwho.is/', (route) => route.fulfill({ json: { success: false } }));
  await page.route('https://nominatim.openstreetmap.org/search?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: params.get('postalcode') === '560001' ? [location] : [] });
  });
  await page.route('**/api/places?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: params.has('lat') ? [{
      id: 'near-me-test-masjid', slug: 'near-me-test-masjid', name: 'Example Masjid',
      type: 'mosque', lat: Number(location.lat), lng: Number(location.lon),
      city: 'Bengaluru', iqama_times: { dhuhr: '13:00' }, wudu: true,
    }] : [] });
  });

  await page.goto(base);
  const panel = page.getByRole('complementary', { name: 'Places' });
  await panel.getByRole('button', { name: 'Near me' }).click();
  const status = panel.getByRole('status').filter({ hasText: 'You declined location access' });
  await status.waitFor({ state: 'visible', timeout: 5000 });
  const pincode = panel.getByRole('textbox', { name: 'Area or pincode' });
  await pincode.waitFor({ state: 'visible' });
  if (shots) {
    await page.locator('.maplibregl-canvas').waitFor();
    await page.screenshot({ path: join(shots, 'desktop-near-me-denied.png') });
  }

  await pincode.fill('560001');
  await panel.getByRole('button', { name: 'Go', exact: true }).click();
  await panel.getByText('Cubbon Park, Bengaluru', { exact: true }).waitFor();
  const radius = panel.getByRole('group', { name: 'Search radius' });
  await radius.getByRole('button', { name: '2 km', pressed: true }).waitFor();
  await radius.getByRole('button', { name: '5 km' }).click();
  await radius.getByRole('button', { name: '5 km', pressed: true }).waitFor();
  await panel.getByText(/places within 5 km/).waitFor();
  const jamaat = panel.getByTestId('nearest-jamaat');
  await jamaat.getByRole('heading', { name: 'Example Masjid' }).waitFor();
  if (shots) {
    await jamaat.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(shots, 'desktop-near-me-pincode.png') });
  }

  await panel.getByRole('button', { name: 'Clear', exact: true }).click();
  await radius.waitFor({ state: 'hidden' });
  await jamaat.waitFor({ state: 'hidden' });
  console.log('PASS: desktop Near me denial, pincode, radius, jamaat and clear');

  await page.setViewportSize({ width: 1440, height: 600 });
  await pincode.fill('560001');
  await panel.getByRole('button', { name: 'Go', exact: true }).click();
  await jamaat.getByRole('heading', { name: 'Example Masjid' }).waitFor();
  if (shots) await page.screenshot({ path: join(shots, 'desktop-near-me-short-pincode.png') });
  const resultHeight = await panel.getByTestId('results').evaluate((el) => el.clientHeight);
  assert.ok(resultHeight >= 120, `Short desktop results scroller is only ${resultHeight}px high`);
  await jamaat.getByRole('link', { name: 'Directions' }).click({ trial: true, timeout: 4000 });
  if (shots) await page.screenshot({ path: join(shots, 'desktop-near-me-short-jamaat.png') });
  await panel.getByRole('button', { name: /Example Masjid/ }).click({ trial: true, timeout: 4000 });
  console.log('PASS: jamaat and result row reachable at 1440×600');

  const stalled = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await stalled.context().grantPermissions(['geolocation']);
  await stalled.clock.install();
  await stalled.addInitScript(() => {
    navigator.geolocation.watchPosition = () => 17;
    navigator.geolocation.clearWatch = (id) => { window.clearedWatch = id; };
  });
  await stalled.goto(base);
  const stalledPanel = stalled.getByRole('complementary', { name: 'Places' });
  await stalledPanel.getByRole('button', { name: 'Near me' }).click();
  const stalledStatus = stalledPanel.getByRole('status');
  await stalledStatus.filter({ hasText: 'Finding you...' }).waitFor({ timeout: 5000 });
  await stalled.clock.fastForward(20_000);
  assert.equal(await stalled.evaluate(() => window.clearedWatch), 17);
  await stalledStatus.filter({ hasText: 'Location timed out' }).waitFor({ timeout: 4000 });
  await stalledPanel.getByRole('textbox', { name: 'Area or pincode' }).waitFor({ state: 'visible' });
  if (shots) await stalled.screenshot({ path: join(shots, 'desktop-near-me-timeout.png') });
  console.log('PASS: stalled desktop geolocation watch times out with a pincode fallback');
} finally {
  await browser.close();
}
