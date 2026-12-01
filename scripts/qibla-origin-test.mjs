import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const placePath = "/place/abdul-gafoor-masjid";
const delhi = { lat: 28.6139, lng: 77.209, label: "Delhi", acc: 20 };
let browser;

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});
after(() => browser?.close());

async function withPage(cache, run, options) {
  const context = await browser.newContext(options);
  try {
    const page = await context.newPage();
    await page.addInitScript((entry) => {
      if (!sessionStorage.getItem("wtp-loc")) {
        sessionStorage.setItem("wtp-loc", JSON.stringify(entry));
      }
    }, cache);
    await run(page);
  } finally {
    await context.close();
  }
}

const stale = { ...delhi, t: Date.now() - 60 * 60_000 };
const bearing = (page) => page.getByTestId("bearing");

for (const [link, options] of [
  [/^Open Qibla guide$/, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
  [/^Open Qibla guide$/, { viewport: { width: 1440, height: 900 } }],
]) {
  test(`place link ${link} keeps the Bengaluru bearing instead of cached Delhi`, async () => {
    await withPage(stale, async (page) => {
      await page.goto(base + placePath);
      await page.getByRole("link", { name: link }).click();
      const checkPlaceBearing = async () => {
        const result = await bearing(page).innerText({ timeout: 10_000 });
        assert.match(result, /Qibla is 288°/);
        assert.match(result, /From Abdul Gafoor Masjid, Bengaluru/);
      };
      await checkPlaceBearing();
      await page.reload();
      await checkPlaceBearing();
      assert.deepEqual(await page.evaluate(() => JSON.parse(sessionStorage.getItem("wtp-loc"))), stale);
    }, options);
  });
}

test("switching from a place uses the standalone compass URL", async () => {
  await withPage(stale, async (page) => {
    await page.goto(base + "/qibla?place=abdul-gafoor-masjid");
    await bearing(page).waitFor();
    const switchLocation = page.getByRole("link", { name: "Use a different location" });
    assert.equal(await switchLocation.count(), 1, "the place URL must not show a different origin");
    await switchLocation.click();
    await page.getByRole("status").filter({ hasText: /saved location is out of date/i }).waitFor();
    assert.equal(new URL(page.url()).search, "");
    assert.equal(await bearing(page).count(), 0);
    await page.goBack();
    assert.match(await bearing(page).innerText(), /From Abdul Gafoor Masjid, Bengaluru/);
  });
});

for (const [description, cache] of [
  ["expired GPS", stale],
  ["legacy GPS without a timestamp", { lat: delhi.lat, lng: delhi.lng, label: "your location" }],
  ["legacy IP location", { lat: delhi.lat, lng: delhi.lng, label: "approx. Delhi" }],
]) {
  test(`standalone Qibla asks for a new fix instead of using ${description}`, async () => {
    await withPage(cache, async (page) => {
      await page.goto(base + "/qibla");
      const warning = page.getByRole("status").filter({ hasText: /saved location is out of date/i });
      await warning.or(bearing(page)).first().waitFor();
      assert.equal(await bearing(page).count(), 0, "should not display a bearing from the old GPS fix");
      assert.equal(await warning.count(), 1);
    });
  });
}

test("standalone Qibla refreshes expired GPS when permission is granted", async () => {
  await withPage(stale, async (page) => {
    await page.goto(base + "/qibla");
    const result = await bearing(page).innerText({ timeout: 15_000 });
    assert.match(result, /Qibla is 288°/);
    assert.match(result, /From your location/);
    const saved = await page.evaluate(() => JSON.parse(sessionStorage.getItem("wtp-loc")));
    assert.equal(saved.lat, 12.985561);
    assert.ok(saved.t > stale.t);
  }, { permissions: ["geolocation"], geolocation: { latitude: 12.985561, longitude: 77.598576 } });
});

for (const [description, cache] of [
  ["fresh GPS", { ...delhi, t: Date.now() }],
  ["an explicitly selected city", { lat: delhi.lat, lng: delhi.lng, label: "Delhi" }],
]) {
  test(`standalone Qibla can start from ${description}`, async () => {
    await withPage(cache, async (page) => {
      await page.goto(base + "/qibla");
      const result = await bearing(page).innerText({ timeout: 10_000 });
      assert.match(result, /Qibla is 267°/);
      assert.match(result, /From Delhi/);
    });
  });
}
