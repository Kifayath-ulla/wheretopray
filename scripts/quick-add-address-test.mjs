import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:3105';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--enable-unsafe-swiftshader'] });
async function checkAddress({ latitude, longitude, town, movedAddress, editStreet = true }) {
  const position = { latitude, longitude, accuracy: 20 };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, geolocation: position, permissions: ['geolocation'] });
  let movedLookups = 0;
  let releaseLookup;
  const lookupReady = new Promise((resolve) => { releaseLookup = resolve; });
  await context.route('https://nominatim.openstreetmap.org/reverse?**', async (route) => {
    const coords = new URL(route.request().url()).searchParams;
    if (Number(coords.get('lat')) === latitude && Number(coords.get('lon')) === longitude) {
      return route.fulfill({ json: { address: { road: 'GPS Road', suburb: 'GPS Area', town, state: 'Karnataka' } } });
    }
    movedLookups++;
    await lookupReady;
    return movedAddress ? route.fulfill({ json: { address: movedAddress } }) : route.fulfill({ status: 503 });
  });
  let posts = 0;
  await context.route('**/api/submissions', (route) => { posts++; return route.fulfill({ json: { ok: true } }); });
  const page = await context.newPage();
  await page.goto(`${base}/add`);
  await page.getByText(`Address (GPS Area, ${town})`, { exact: true }).click();
  const street = page.getByRole('textbox', { name: 'Street / landmark' });
  const area = page.getByRole('textbox', { name: 'Area', exact: true });
  const city = page.getByRole('textbox', { name: 'City', exact: true });
  assert.equal(await street.inputValue(), 'GPS Road');
  if (editStreet) await street.fill('Gate 2');
  await page.getByRole('button', { name: 'Move pin east' }).click();
  await page.getByRole('button', { name: 'Move pin east' }).click();
  await page.getByText(`Address (${town})`, { exact: true }).waitFor();
  assert.equal(await street.inputValue(), editStreet ? 'Gate 2' : '');
  assert.equal(await area.inputValue(), '');
  const submit = page.getByRole('button', { name: 'Add this place' });
  assert.equal(await submit.isDisabled(), true);
  if (process.env.SCREENSHOT_DIR && movedAddress) {
    await area.focus();
    await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/after.png` });
  }
  releaseLookup();
  const areaAfter = movedAddress?.suburb ?? '';
  const cityAfter = movedAddress?.town ?? town;
  await page.getByText(areaAfter ? `Address (${areaAfter}, ${cityAfter})` : `Address (${cityAfter})`, { exact: true }).waitFor();
  await page.getByText("Looking up the pin's address...", { exact: true }).waitFor({ state: 'hidden' });
  assert.equal(movedLookups, 1);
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
  assert.equal(payload.address, editStreet ? 'Gate 2' : movedAddress?.road);
  assert.equal(payload.area, areaAfter);
  assert.equal(payload.city, cityAfter);
  assert.equal(payload.state, movedAddress?.state ?? 'Karnataka');
  const result = !movedAddress ? 'failed lookup kept coarse address only; blank city was not submitted'
    : editStreet ? 'refreshed city, state and area while preserving the street edit'
    : 'partial lookup refreshed the street without replacing the town or state';
  console.log(`PASS ${town}: ${result}`);
  await context.close();
}
try {
  await checkAddress({
    latitude: 12.74, longitude: 77.75, town: 'Attibele',
    movedAddress: { road: 'Market Road', suburb: 'New Area', town: 'Hosur', state: 'Tamil Nadu' },
  });
  await checkAddress({ latitude: 12.296, longitude: 76.639, town: 'Mysuru' });
  await checkAddress({
    latitude: 13.247, longitude: 77.713, town: 'Devanahalli',
    movedAddress: { road: 'New Road' }, editStreet: false,
  });
} finally {
  await browser.close();
}
