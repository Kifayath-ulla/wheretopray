import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const baseURL = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const retryMessage = "Could not send your submission. Check your connection and try again.";
const validationMessage = "Please enter the city.";
const name = "Offline retry test mosque";
let browser;

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});
after(async () => browser?.close());

const flows = [
  {
    path: "/add",
    nameField: (page) => page.getByLabel("Name", { exact: true }),
    extraField: (page) => page.getByPlaceholder("e.g. 1:30 PM"),
    extraValue: "1:45 PM",
    extraKey: "jumuah_time",
    submit: "Add this place",
    success: /was sent for review/,
    autofilled: (page) => page.getByText("Address (Central area, Bengaluru)"),
  },
  {
    path: "/submit",
    nameField: (page) => page.getByPlaceholder("Name *"),
    extraField: (page) => page.getByPlaceholder("City *"),
    extraValue: "Bengaluru",
    extraKey: "city",
    submit: "Submit",
    success: /is in the moderation queue/,
    autofilled: (page) => page.getByPlaceholder("Area / locality"),
  },
];

for (const { width, height, isMobile, status, error } of [
  { width: 390, height: 844, isMobile: true },
  { width: 1440, height: 900, isMobile: false },
  { width: 1440, height: 900, isMobile: false, status: 400, error: validationMessage },
  { width: 1440, height: 900, isMobile: false, status: 429, error: "Too many submissions." },
  { width: 1440, height: 900, isMobile: false, status: 502, error: "Server unavailable." },
]) {
  const rejected = status >= 400 && status < 500;
  const invalidCity = status === 400;
  for (const flow of flows) {
    test(`${flow.path} at ${width}px allows retry after ${status ? `HTTP ${status}` : "a disconnected POST"}`, async () => {
      const context = await browser.newContext({
        baseURL,
        viewport: { width, height },
        isMobile,
        hasTouch: isMobile,
        geolocation: { latitude: invalidCity ? 13.6 : 12.9716, longitude: 77.5946 },
        permissions: ["geolocation"],
        serviceWorkers: "block",
      });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const requests = [];
      const keys = [];
      let finishAutofill;
      const autofillReady = new Promise((resolve) => { finishAutofill = resolve; });
      try {
        await page.route("https://nominatim.openstreetmap.org/reverse?*", async (route) => {
          await autofillReady;
          await route.fulfill({ json: { address: { city: "Bengaluru", state: "Karnataka", suburb: "Central area" } } });
        });
        await page.route("**/api/submissions", async (route) => {
          requests.push(route.request().postDataJSON());
          keys.push(route.request().headers()["idempotency-key"]);
          if (status && requests.length <= (rejected ? 1 : 2)) {
            await route.fulfill({ status, json: { error } });
          } else if (!status && requests.length <= 2) {
            await page.getByRole("button", { name: "Sending...", exact: true }).waitFor();
            await route.abort("internetdisconnected");
          } else {
            await route.fulfill({ json: { ok: true } });
          }
        });

        await page.goto(flow.path);
        if (flow.path === "/add") await page.getByText(/^Location found/).waitFor();
        else {
          await page.getByPlaceholder("Latitude", { exact: true }).fill("12.9716");
          await page.getByPlaceholder("Longitude", { exact: true }).fill("77.5946");
        }
        const nameInput = flow.nameField(page);
        const extraInput = flow.extraField(page);
        const extraValue = invalidCity && flow.path === "/submit" ? "B" : flow.extraValue;
        await nameInput.fill(name);
        await extraInput.fill(extraValue);
        const submit = page.getByRole("button", { name: flow.submit, exact: true });
        if (status) {
          await submit.click();
        } else {
          const [failed] = await Promise.all([
            page.waitForEvent("requestfailed", {
              predicate: (request) => request.url().endsWith("/api/submissions"),
            }),
            submit.click(),
          ]);
          assert.match(failed.failure().errorText, /ERR_INTERNET_DISCONNECTED/);
        }

        const alert = page.getByText(error ?? retryMessage, { exact: true });
        await alert.waitFor({ timeout: 2500 });
        assert.ok(await submit.isEnabled());
        assert.equal(await nameInput.inputValue(), name);
        assert.equal(await extraInput.inputValue(), extraValue);

        const clientRejected = invalidCity && flow.path === "/add";
        if (clientRejected) assert.equal(requests.length, 0, "client validation prevents an invalid POST");

        finishAutofill();
        const autofilled = flow.autofilled(page);
        if (flow.path === "/add") await autofilled.waitFor();
        else await page.waitForFunction((field) => field.value === "Central area", await autofilled.elementHandle());

        if (rejected) {
          if (clientRejected) {
            const serverRejection = page.waitForResponse((response) => response.url().endsWith("/api/submissions") && response.status() === 400);
            await Promise.all([serverRejection, submit.click()]);
            await alert.waitFor();
          }
          await submit.click();
          await page.getByText(flow.success).waitFor();
          assert.equal(requests.length, 2);
          assert.equal(requests[0].payload.city, invalidCity && flow.path === "/submit" ? "B" : "Bengaluru");
          assert.equal(requests[1].payload.city, "Bengaluru");
          assert.equal(requests[0].payload.area, clientRejected ? "Central area" : "");
          assert.equal(requests[1].payload.area, "Central area");
          assert.notEqual(keys[1], keys[0]);
          return;
        }

        const response = status
          ? page.waitForResponse((response) => response.url().endsWith("/api/submissions") && response.status() === status)
          : page.waitForEvent("requestfailed", {
            predicate: (request) => request.url().endsWith("/api/submissions"),
          });
        await Promise.all([response, submit.click()]);
        await alert.waitFor();
        assert.equal(requests.length, 2);
        assert.equal(requests[1].payload.name, name);
        assert.equal(requests[1].payload[flow.extraKey], flow.extraValue);
        assert.deepEqual(requests[1].payload, requests[0].payload);
        assert.match(keys[0], /^[a-f0-9-]{36}$/);
        assert.equal(keys[1], keys[0]);

        await nameInput.fill(`${name} edited`);
        await submit.click();
        await page.getByText(flow.success).waitFor();
        assert.equal(await alert.count(), 0);
        assert.equal(requests.length, 3);
        assert.equal(requests[2].payload.name, `${name} edited`);
        assert.equal(requests[2].payload.area, "Central area");
        assert.notEqual(keys[2], keys[0]);
      } finally {
        finishAutofill();
        await context.close();
      }
    });
  }
}
