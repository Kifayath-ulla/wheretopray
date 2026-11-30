import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import { expect } from 'playwright/test';

const base = process.env.BASE || 'http://127.0.0.1:3010';
const totalText = /^[\d,]+ places$/;
const countOf = async (label) => Number((await label.innerText()).replace(/[^\d]/g, ''));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

try {
  const mobile = await browser.newPage({
    ...devices['iPhone 12'],
    viewport: { width: 390, height: 844 },
    geolocation: { latitude: 12.9716, longitude: 77.5946, accuracy: 10 },
    permissions: ['geolocation'],
  });
  await mobile.route('**/api/places?*', (route) => route.fulfill({ json: [] }));
  await mobile.goto(base);

  const listMode = mobile.locator('.sheet-scroll').filter({ has: mobile.getByRole('heading', { name: /^(Places in Bengaluru|Nearest to you)$/ }) });
  const totalLabel = listMode.getByText(totalText);
  await expect(totalLabel).toBeVisible();
  const total = await countOf(totalLabel);
  assert.ok(total > 160, 'Use the bundled Bengaluru data to exercise multiple batches');

  const cards = listMode.getByRole('listitem').filter({ has: mobile.getByRole('link', { name: 'Directions', exact: true }) });
  const loadMore = listMode.getByRole('button', { name: 'Load more places' });
  const hrefs = () => cards.evaluateAll((items) => items.map((item) => item.querySelector('a').getAttribute('href')));
  const progress = (shown) => `Showing ${shown.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} places`;
  await expect(cards).toHaveCount(80);
  await expect(loadMore).toBeVisible();
  await expect(listMode.getByText(progress(80))).toBeVisible();

  for (let shown = 80; shown < total; shown += 80) {
    const loaded = await hrefs();
    await loadMore.click();
    const nextCount = Math.min(shown + 80, total);
    await expect(cards).toHaveCount(nextCount);
    await expect(listMode.getByText(progress(nextCount))).toBeVisible();
    await expect(cards.nth(shown).getByRole('link').first()).toBeFocused();
    assert.deepEqual((await hrefs()).slice(0, shown), loaded, 'Loading more must keep the previous places in order');
  }

  await expect(loadMore).toHaveCount(0);
  assert.equal(await countOf(totalLabel), total);
  const all = await hrefs();
  assert.equal(new Set(all).size, total, 'Every counted place must have a unique card');

  await listMode.getByRole('button', { name: 'Filters', exact: true }).click();
  await listMode.getByRole('combobox', { name: 'Filter by area' }).selectOption('Shivajinagar');
  await expect.poll(() => countOf(totalLabel)).toBeLessThan(80);
  await expect(loadMore).toHaveCount(0);
  const filtered = await countOf(totalLabel);
  assert.ok(filtered > 0 && filtered < 80);
  await expect(cards).toHaveCount(filtered);
  await listMode.getByRole('button', { name: 'Clear filters' }).click();
  await expect(totalLabel).toHaveText(`${total.toLocaleString('en-IN')} places`);
  await expect(cards).toHaveCount(80);
  await expect(loadMore).toBeVisible();
  console.log(`Mobile: reached all ${total} unique places; counts and filter reset match.`);

  await listMode.getByRole('button', { name: 'Use my location' }).click();
  const radii = listMode.getByRole('group', { name: 'Search radius' });
  await radii.getByRole('button', { name: '10 km', exact: true }).click();
  await loadMore.click();
  await expect(cards).toHaveCount(160);
  await expect(cards.nth(80).getByRole('link').first()).toBeFocused();
  assert.ok(await listMode.evaluate((el) => el.scrollTop) > 1000, 'Start the next radius change deep in the list');
  await radii.getByRole('button', { name: '5 km', exact: true }).click();
  await expect(listMode.getByText(/places within 5 km$/)).toBeVisible();
  await expect(cards).toHaveCount(80);
  await expect(loadMore).toBeVisible();
  await expect.poll(() => listMode.evaluate((el) => el.scrollTop)).toBe(0);
  console.log('Mobile: changing the sticky radius control returns users to the first results.');

  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await desktop.route('**/api/places?*', (route) => route.fulfill({ json: [] }));
  await desktop.goto(base);
  await expect(desktop.getByText(totalText).filter({ visible: true })).toHaveText(`${total.toLocaleString('en-IN')} places`);
  const results = desktop.getByTestId('results');
  await results.locator('[data-slug]').first().click();
  const closePlace = desktop.getByRole('button', { name: 'Close selected place' });
  await closePlace.click();
  await results.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect(results.locator('[data-slug]').last()).toHaveAttribute('data-slug', all.at(-1).split('/').at(-1));
  await expect(desktop.getByRole('button', { name: 'Load more places' })).toHaveCount(0);
  console.log(`Desktop: its virtual list still reaches the last of ${total} places.`);
} finally {
  await browser.close();
}
