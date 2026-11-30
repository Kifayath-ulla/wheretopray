import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:3105';
const slug = process.env.TIMED_PLACE_SLUG ?? 'masjid-e-rahimia';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('**/api/submissions', (route) => route.fulfill({ json: { ok: true } }));
  const page = await context.newPage();
  await page.goto(`${base}/place/${slug}`);
  const section = page.getByTestId('jamaat-confirm');
  await section.getByRole('button', { name: 'Changed' }).click();
  const fajr = section.locator('[name="jamaat_fajr"]');
  const asr = section.locator('[name="jamaat_asr"]');
  const jumuah = section.locator('[name="jumuah_time"]');
  assert(await fajr.inputValue(), 'Seed Fajr for the timed place before running this test');
  assert(await jumuah.inputValue(), 'Seed Jumu’ah for the timed place before running this test');
  const changedAsr = (await asr.inputValue()) === '16:45' ? '16:50' : '16:45';
  await asr.fill(changedAsr);
  const [request] = await Promise.all([
    page.waitForRequest((req) => new URL(req.url()).pathname === '/api/submissions' && req.method() === 'POST'),
    section.getByRole('button', { name: 'Submit', exact: true }).click(),
  ]);
  const { payload } = request.postDataJSON();
  assert.equal(payload.jamaat_asr, changedAsr);
  assert.equal(payload.jamaat_fajr, undefined, 'Unchanged Fajr must not be submitted');
  assert.equal(payload.jumuah_time, undefined, 'Unchanged Jumu’ah must not be submitted');
  console.log('PASS editing Asr does not resubmit unchanged Fajr or Jumu’ah');
} finally {
  await browser.close();
}
