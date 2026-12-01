import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import { expect } from 'playwright/test';

const base = process.env.BASE || process.env.BASE_URL || 'http://127.0.0.1:3010';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({
      ...(width === 390 ? devices['iPhone 12'] : {}), viewport: { width, height: 844 },
      geolocation: { latitude: 12.9716, longitude: 77.5946, accuracy: 10 }, permissions: ['geolocation'],
    });
    await page.route('**/api/places?*', (route) => new URL(route.request().url()).searchParams.has('lat') ? route.continue() : route.fulfill({ json: [] }));
    await page.goto(base);
    const totalLabel = page.getByTestId('result-count');
    const countOf = async () => Number((await totalLabel.innerText()).split(' places')[0].replaceAll(',', ''));
    const total = await countOf();
    assert.ok(total > 160);
    const cards = page.getByTestId('results').getByRole('listitem');
    const more = page.getByRole('button', { name: 'Load more places', exact: true });
    const hrefs = () => cards.evaluateAll((items) => items.map((item) => item.querySelector('a').getAttribute('href')));
    await expect(cards).toHaveCount(80);
    for (let shown = 80; shown < total; shown += 80) {
      const loaded = await hrefs();
      await more.click();
      await expect(cards).toHaveCount(Math.min(shown + 80, total));
      await expect(cards.nth(shown).getByRole('link').first()).toBeFocused();
      assert.deepEqual((await hrefs()).slice(0, shown), loaded);
    }
    assert.equal(new Set(await hrefs()).size, total);
    await expect(more).toHaveCount(0);
    await page.getByRole('button', { name: /^Filters/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    await sheet.getByRole('combobox', { name: 'Filter by area' }).selectOption('Shivajinagar');
    await sheet.getByRole('button', { name: 'Done', exact: true }).click();
    assert.ok(await countOf() < total);
    await expect(more).toHaveCount(0);
    await page.getByRole('button', { name: /^Filters/ }).click();
    await sheet.getByRole('button', { name: 'Clear filters', exact: true }).click();
    await sheet.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(cards).toHaveCount(80);
    await expect(totalLabel).toHaveText(total.toLocaleString('en-IN') + ' places');
    await page.getByRole('button', { name: 'Use my location', exact: true }).click();
    await expect(totalLabel).toHaveText(/places within 2 km$/);
    await page.getByRole('button', { name: 'Show more - within 5 km', exact: true }).click();
    await expect(totalLabel).toHaveText(/places within 5 km$/);
    await page.getByRole('button', { name: 'Show more - within 10 km', exact: true }).click();
    await expect(totalLabel).toHaveText(/places within 10 km$/);
    await expect(cards).toHaveCount(80);
    await page.getByRole('button', { name: 'Clear search', exact: true }).click();
    await expect(totalLabel).toHaveText(total.toLocaleString('en-IN') + ' places');
    await expect(cards).toHaveCount(80);
    assert.ok(await page.getByTestId('results').evaluate((el) => el.scrollTop) < 5);
    console.log('PASS ' + width + 'px: all ' + total + ' unique results reachable; filters, distance expansion and reset agree.');
    await page.close();
  }
} finally { await browser.close(); }
