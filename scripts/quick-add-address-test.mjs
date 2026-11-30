import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:3105';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--enable-unsafe-swiftshader'] });
async function checkAddress({ latitude, longitude, town }) {
  const position = { latitude, longitude, accuracy: 20 };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, geolocation: position, permissions: ['geolocation'] });
  await context.route('https://nominatim.openstreetmap.org/reverse?**', (route) => route.fulfill({ json: { address: { road: 'GPS Road', suburb: 'GPS Area', town, state: 'Karnataka' } } }));
  let posts = 0;
  await context.route('**/api/submissions', (route) => { posts++; return route.fulfill({ json: { ok: true } }); });
  const page = await context.newPage();
  await page.goto(`${base}/add`);
  await page.getByText(`Address (GPS Area, ${town})`, { exact: true }).click();
  const street = page.getByRole('textbox', { name: 'Street / landmark' });
  const area = page.getByRole('textbox', { name: 'Area', exact: true });
  const city = page.getByRole('textbox', { name: 'City', exact: true });
  assert.equal(await street.inputValue(), 'GPS Road');
  await street.fill('Gate 2');
  await page.getByRole('button', { name: 'Move pin east' }).click();
  await page.getByText(`Address (${town})`, { exact: true }).waitFor();
  assert.equal(await street.inputValue(), 'Gate 2');
  assert.equal(await area.inputValue(), '');
  if (process.env.SCREENSHOT_DIR && town === 'Devanahalli') {
    await area.focus();
    await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/after.png` });
  }
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Test Masjid');
  if (town === 'Mysuru') {
    await city.fill('');
    await page.getByRole('button', { name: 'Add this place' }).click();
    await page.getByRole('alert').getByText('Please enter the city.').waitFor();
    assert.equal(posts, 0);
    await city.fill(town);
  }
  const [submission] = await Promise.all([
    page.waitForRequest((req) => req.method() === 'POST' && new URL(req.url()).pathname === '/api/submissions'),
    page.getByRole('button', { name: 'Add this place' }).click(),
  ]);
  const { payload } = submission.postDataJSON();
  assert.notEqual(Number(payload.lng), position.longitude);
  assert.equal(payload.address, 'Gate 2');
  assert.equal(payload.area, '');
  assert.equal(payload.city, town);
  assert.equal(payload.state, 'Karnataka');
  console.log(`PASS ${town}: moved pin preserves edited street and GPS town, drops stale GPS area`);
  await context.close();
}
try {
  await checkAddress({ latitude: 13.247, longitude: 77.713, town: 'Devanahalli' });
  await checkAddress({ latitude: 12.296, longitude: 76.639, town: 'Mysuru' });
} finally {
  await browser.close();
}
