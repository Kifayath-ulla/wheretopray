import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const baseURL = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const retryMessage = "Could not send your submission. Check your connection and try again.";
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
  },
  {
    path: "/submit",
    nameField: (page) => page.getByPlaceholder("Name *"),
    extraField: (page) => page.getByPlaceholder("City *"),
    extraValue: "Bengaluru",
    extraKey: "city",
    submit: "Submit",
    success: /is in the moderation queue/,
  },
];

for (const { width, height, isMobile } of [
  { width: 390, height: 844, isMobile: true },
  { width: 1440, height: 900, isMobile: false },
]) {
  for (const flow of flows) {
    test(`${flow.path} at ${width}px allows retry after a disconnected POST`, async () => {
      const context = await browser.newContext({
        baseURL,
        viewport: { width, height },
        isMobile,
        hasTouch: isMobile,
        geolocation: { latitude: 12.9716, longitude: 77.5946 },
        permissions: ["geolocation"],
        serviceWorkers: "block",
      });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const requests = [];
      const keys = [];
      try {
        await page.route("https://nominatim.openstreetmap.org/reverse?*", (route) =>
          route.fulfill({ json: { address: { city: "Bengaluru", state: "Karnataka" } } }),
        );
        await page.route("**/api/submissions", async (route) => {
          requests.push(route.request().postDataJSON());
          keys.push(route.request().headers()["idempotency-key"]);
          if (requests.length === 1) {
            await page.getByRole("button", { name: "Sending...", exact: true }).waitFor();
            await route.abort("internetdisconnected");
          } else {
            await route.fulfill({ json: { ok: true } });
          }
        });

        await page.goto(flow.path);
        if (flow.path === "/add") await page.getByText(/^Location found/).waitFor();
        const nameInput = flow.nameField(page);
        const extraInput = flow.extraField(page);
        await nameInput.fill(name);
        await extraInput.fill(flow.extraValue);
        const submit = page.getByRole("button", { name: flow.submit, exact: true });
        const failed = page.waitForEvent("requestfailed", {
          predicate: (request) => request.url().endsWith("/api/submissions"),
        });
        await submit.click();
        assert.match((await failed).failure().errorText, /ERR_INTERNET_DISCONNECTED/);

        const alert = page.getByRole("alert").filter({ hasText: retryMessage });
        await alert.waitFor({ timeout: 2500 });
        assert.ok(await submit.isEnabled());
        assert.equal(await nameInput.inputValue(), name);
        assert.equal(await extraInput.inputValue(), flow.extraValue);

        await submit.click();
        await page.getByText(flow.success).waitFor();
        assert.equal(await alert.count(), 0);
        assert.equal(requests.length, 2);
        assert.equal(requests[1].payload.name, name);
        assert.equal(requests[1].payload[flow.extraKey], flow.extraValue);
        assert.deepEqual(requests[1].payload, requests[0].payload);
        assert.match(keys[0], /^[a-f0-9-]{36}$/);
        assert.equal(keys[1], keys[0]);
      } finally {
        await context.close();
      }
    });
  }
}
