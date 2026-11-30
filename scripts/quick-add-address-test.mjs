import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:3105';
const position = { latitude: 12.9716, longitude: 77.5946, accuracy: 20 };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--enable-unsafe-swiftshader'] });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, geolocation: position, permissions: ['geolocation'] });
  await context.route('https://nominatim.openstreetmap.org/reverse?**', (route) => route.fulfill({ json: { address: { road: 'Vittal Mallya Road', suburb: 'Sampangirama Nagar', city: 'Bengaluru', state: 'Karnataka' } } }));
  await context.route('**/api/submissions', (route) => route.fulfill({ json: { ok: true } }));
  const page = await context.newPage();
  await page.goto(`${base}/add`);
  await page.getByText('Address (Sampangirama Nagar, Bengaluru)', { exact: true }).click();
  const street = page.getByRole('textbox', { name: 'Street / landmark' });
  const area = page.getByRole('textbox', { name: 'Area', exact: true });
  assert.equal(await street.inputValue(), 'Vittal Mallya Road');
  await street.fill('Gate 2');
  await page.getByRole('button', { name: 'Move pin east' }).click();
  await page.getByText('Address (enter if not filled in)', { exact: true }).waitFor();
  assert.equal(await street.inputValue(), 'Gate 2');
  assert.equal(await area.inputValue(), '');
  if (process.env.SCREENSHOT_DIR) {
    await area.focus();
    await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/after.png` });
  }
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Test Masjid');
  const [submission] = await Promise.all([
    page.waitForRequest((req) => req.method() === 'POST' && new URL(req.url()).pathname === '/api/submissions'),
    page.getByRole('button', { name: 'Add this place' }).click(),
  ]);
  const { payload } = submission.postDataJSON();
  assert.notEqual(Number(payload.lng), position.longitude);
  assert.equal(payload.address, 'Gate 2');
  assert.equal(payload.area, '');
  console.log('PASS moved pin submits the edited street and drops the stale GPS area');
} finally {
  await browser.close();
}
