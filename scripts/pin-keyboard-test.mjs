import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { expect } from 'playwright/test';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:3105';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--enable-unsafe-swiftshader'] });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await context.route('**/api/submissions', (route) => route.fulfill({ json: { ok: true } }));
  await context.route('https://nominatim.openstreetmap.org/reverse?**', (route) => route.fulfill({ json: { address: { city: 'Bengaluru', state: 'Karnataka' } } }));
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Browser.setPermission', { permission: { name: 'geolocation' }, setting: 'denied', origin: base });
  await page.goto(`${base}/add`);
  const status = page.getByTestId('pin-status');
  const add = page.getByRole('button', { name: 'Add this place' });
  await page.getByText(/Location is blocked/).waitFor();
  await page.getByText('Pin not placed', { exact: true }).waitFor();
  assert.equal(await add.isDisabled(), true);
  await page.getByRole('button', { name: 'Zoom out', exact: true }).click();
  await page.waitForTimeout(400);
  assert.equal(await status.textContent(), 'Pin not placed');

  const canvas = page.getByTestId('pin-map').locator('canvas');
  await canvas.press('ArrowRight');
  await page.getByText('Pin set', { exact: true }).waitFor();
  await expect(add).toBeEnabled();
  await canvas.press('ArrowRight');
  await page.waitForTimeout(400);
  if (process.env.SCREENSHOT_DIR) {
    await canvas.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/after.png` });
  }
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Test Masjid');
  const [submission] = await Promise.all([
    page.waitForRequest((rq) => rq.method() === 'POST' && new URL(rq.url()).pathname === '/api/submissions'),
    add.click(),
  ]);
  const { payload } = submission.postDataJSON();
  const degreesPerPan = 100 * 360 / (512 * 2 ** 17);
  assert.ok(Math.abs(Number(payload.lng) - 77.5946 - 2 * degreesPerPan) < 0.000002,
    `Expected both pans at zoom 17; submitted longitude ${payload.lng}`);
  assert.match(payload.notes, /pin adjusted by user/);

  const gps = await browser.newContext({ geolocation: { latitude: 12.98, longitude: 77.61, accuracy: 10 }, permissions: ['geolocation'] });
  await gps.route('https://nominatim.openstreetmap.org/reverse?**', (route) => route.fulfill({ json: {} }));
  const gpsPage = await gps.newPage();
  await gpsPage.goto(`${base}/add`);
  await gpsPage.getByText('Pin set at your location', { exact: true }).waitFor();
  await gps.setGeolocation({ latitude: 12.99, longitude: 77.62, accuracy: 12 });
  await gpsPage.getByRole('button', { name: 'Use my current location' }).click();
  await gpsPage.getByText('Location found (accurate to about 12 m).', { exact: true }).waitFor();
  await gpsPage.waitForTimeout(700);
  assert.equal(await gpsPage.getByTestId('pin-status').textContent(), 'Pin set at your location');
  console.log('PASS keyboard pans commit coordinates without changing zoom; load, zoom and GPS recenter do not commit a manual pin');
} finally {
  await browser.close();
}
