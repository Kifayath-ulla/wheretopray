import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, devices } from "playwright";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const mobile = { ...devices["iPhone 13"], colorScheme: "light" };
const missingCity = "/city/this-city-does-not-exist";
let browser;

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});
after(async () => browser?.close());

async function withSavedDark(run) {
  const page = await browser.newPage(mobile);
  try {
    await page.addInitScript(() => localStorage.setItem("wtp-theme", "dark"));
    await run(page);
  } finally {
    await page.context().close();
  }
}

test("an unknown city boots saved Dark in the 404 response before React loads", async () => {
  await withSavedDark(async (page) => {
    await page.route("**/_next/static/**/*.js", (route) => route.abort());
    const response = await page.goto(base + missingCity);
    assert.equal(response?.status(), 404);
    const scripts = await page.locator("head script").allTextContents();
    assert.equal(scripts.filter((script) => script.includes("window.__wtpApplyTheme=")).length, 1);
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  });
});

for (const [path, heading] of [
  ["/about", "About"],
  ["/bengaluru/gaps", "Coverage gaps"],
  [missingCity, "Page not found"],
]) {
  test(`${path} opens in saved Dark and the mobile theme toggle works without hydration errors`, async () => {
    await withSavedDark(async (page) => {
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await page.route("https://tiles.openfreemap.org/**", (route) => route.abort());
      const response = await page.goto(base + path);
      assert.equal(response?.status(), path === missingCity ? 404 : 200);
      await page.getByRole("heading", { name: heading, exact: true }).waitFor();
      assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
      assert.equal(await page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor), "rgb(0, 0, 0)");
      await page.getByRole("button", { name: "Switch to light mode" }).click();
      await page.getByRole("button", { name: "Switch to dark mode" }).waitFor();
      assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
      assert.deepEqual(errors.filter((error) => /\bhydrat|React error #418/i.test(error)), []);
    });
  });
}
