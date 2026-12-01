import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { expect } from 'playwright/test';

const base = process.env.BASE_URL || 'http://127.0.0.1:3010';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--enable-unsafe-swiftshader'] });
const searchName = 'Search name, area, pincode or landmark';
const hit = { lat: '19.07', lon: '72.88', display_name: 'Test landmark, Mumbai' };
const record = { id: 'phase2-place', slug: 'phase2-place', name: 'Fixture Masjid', city: 'Mumbai', type: 'mosque', lat: 19.07, lng: 72.88, women_section: true, wudu: true, iqama_times: { dhuhr: '13:00' } };

try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    await page.clock.setFixedTime(new Date('2026-11-09T12:00:00+05:30'));
    const scripts = [];
    const requests = [];
    page.on('request', (request) => requests.push(request.url()));
    page.on('response', (response) => {
      if (response.url().includes('/_next/static/chunks/') && response.url().endsWith('.js')) scripts.push(response.text().catch(() => ''));
    });
    let data = [record], error = false, lookupError = false;
    await page.route('https://nominatim.openstreetmap.org/search?*', (route) => route.fulfill(lookupError ? { status: 503, body: 'offline' } : { json: [hit] }));
    await page.route('**/api/places?*', (route) => {
      const params = new URL(route.request().url()).searchParams;
      return route.fulfill(error ? { status: 503, body: 'offline' } : { json: params.has('lat') ? data : [] });
    });
    await page.addInitScript(() => {
      navigator.geolocation.watchPosition = (_success, fail) => { setTimeout(() => fail({ code: 1 }), 0); return 1; };
      navigator.geolocation.clearWatch = () => {};
    });
    await page.goto(base, { waitUntil: 'networkidle' });
    const search = page.getByRole('textbox', { name: searchName });
    const count = page.getByTestId('result-count');
    await expect(search).toHaveCount(1);
    await expect(page.getByRole('complementary', { name: 'Places' })).toHaveCount(1);
    if (width === 390) {
      assert.equal((await Promise.all(scripts)).some((s) => s.includes('maplibregl-canvas')), false, 'List loaded MapLibre code');
      assert.equal(requests.some((url) => /maplibre-gl-worker|tiles.openfreemap/.test(url)), false);
      await expect(page.locator('.maplibregl-map')).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Use my location', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Location is off.' })).toBeVisible();
    assert.equal(requests.some((url) => url.includes('ipwho.is')), false, 'Denied location used IP guessing');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('wtp-loc')), null);

    await search.fill('Abdul Gafoor');
    await expect(count).toHaveText('1 places');
    if (width === 390) await page.getByRole('button', { name: 'Map', exact: true }).click();
    await expect(page.getByLabel('1 prayer places on map', { exact: true })).toBeVisible();
    if (width === 390) await page.getByRole('button', { name: 'List', exact: true }).click();
    await expect(search).toHaveValue('Abdul Gafoor');
    await expect(page.getByTestId('results').getByRole('listitem')).toHaveCount(1);
    const filtersTrigger = page.getByRole('button', { name: /^Filters/ });
    await filtersTrigger.click();
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    const area = sheet.getByRole('combobox', { name: 'Filter by area' });
    const chosenArea = await area.locator('option').nth(1).textContent();
    await area.selectOption({ label: chosenArea });
    await sheet.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(filtersTrigger).toBeFocused();
    await page.getByRole('button', { name: 'Clear search', exact: true }).click();
    await filtersTrigger.click();
    await expect(area).toHaveValue(chosenArea);
    await sheet.getByRole('button', { name: 'Done', exact: true }).click();
    await search.fill('560099');
    await search.press('Enter');
    await expect(page.getByText('Test landmark, Mumbai', { exact: true })).toBeVisible();
    await expect(count).toHaveText('1 places within 2 km');
    await expect(page.getByTestId('nearest-jamaat')).toBeVisible();

    await page.getByRole('button', { name: /^Filters/ }).click();
    await expect(area).toHaveValue('');
    await sheet.getByRole('button', { name: 'Has jamaat times', exact: true }).click();
    await sheet.getByRole('button', { name: "Women's area", exact: true }).click();
    await sheet.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(filtersTrigger).toBeFocused();
    await expect(count).toHaveText('1 places within 2 km');
    await page.getByRole('button', { name: /^Filters/ }).click();
    await sheet.getByRole('button', { name: 'Parking', exact: true }).click();
    await sheet.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByTestId('empty-results')).toContainText('No places match');
    if (width === 1440) await expect(page.getByLabel('0 prayer places on map', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /^Filters/ }).click();
    await sheet.getByRole('button', { name: 'Clear filters', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(filtersTrigger).toBeFocused();

    lookupError = true;
    await search.fill('failed lookup area'); await search.press('Enter');
    await expect(page.getByRole('button', { name: 'Retry lookup', exact: true })).toBeVisible();
    lookupError = false;
    await page.getByRole('button', { name: 'Retry lookup', exact: true }).click();
    await expect(count).toHaveText('1 places within 2 km');

    error = true;
    await search.fill('next landmark'); await search.press('Enter');
    await expect(page.getByRole('alert').filter({ hasText: "Couldn't load places" })).toBeVisible();
    await expect(page.getByTestId('empty-results')).toHaveCount(0);
    error = false; data = [];
    await page.getByRole('button', { name: 'Retry places', exact: true }).click();
    await expect(page.getByTestId('empty-results')).toContainText('No data here yet');
    // Use a new scope outside the city fixture and initial bundled data.
    hit.lat = '20.07';
    data = [{ ...record, lat: 20.105 }];
    await search.fill('farther landmark'); await search.press('Enter');
    await expect(page.getByTestId('empty-results')).toContainText('No listed places within 2 km');
    if (width === 390) await page.getByRole('button', { name: 'Map', exact: true }).click();
    await page.getByRole('button', { name: 'Show more - within 5 km', exact: true }).click();
    await expect(count).toHaveText('1 places within 5 km');
    await expect(page.getByLabel('1 prayer places on map', { exact: true })).toBeVisible();
    if (width === 390) await page.getByRole('button', { name: 'List', exact: true }).click();
    hit.lat = '19.07';
    // Explicit browser failure, separate from denied permission and the stalled-watch regression.
    const failing = await browser.newPage({ viewport: { width, height: 844 } });
    await failing.addInitScript(() => {
      navigator.geolocation.watchPosition = (_success, fail) => { setTimeout(() => fail({ code: 2 }), 0); return 2; };
      navigator.geolocation.clearWatch = () => {};
    });
    await failing.goto(base);
    await failing.getByRole('button', { name: 'Use my location', exact: true }).click();
    await expect(failing.getByRole('status').filter({ hasText: "Couldn't get your location" })).toBeVisible();
    assert.equal(await failing.evaluate(() => sessionStorage.getItem('wtp-loc')), null);
    await failing.close();
    console.log('PASS ' + width + 'px: unified name/area/landmark/pincode search; denied location without IP; shared filters/map; lookup and data errors; no data vs radius zero; lazy map.');
    await page.close();
  }
} finally { await browser.close(); }
