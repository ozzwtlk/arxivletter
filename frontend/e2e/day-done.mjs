// Run against an isolated test server: node e2e/day-done.mjs http://127.0.0.1:8399
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://127.0.0.1:8399";
const date = "2026-11-18";
const otherDate = "2026-11-19";
const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});
try {
  const page = await browser.newPage();
  await page.goto(`${base}/day/${date}`);
  const checkbox = page.getByRole("checkbox", { name: "Done", exact: true });
  const marker = page.getByRole("button", { name: new RegExp(`^${date} · Done`) });

  await checkbox.check();
  await marker.waitFor();
  await page.reload();
  await marker.waitFor();
  await page.waitForSelector(".day-done input:enabled:checked");

  await page.getByRole("button", { name: new RegExp(`^${otherDate} ·`) }).click();
  await page.waitForSelector(".day-done input:enabled");
  assert.equal(await checkbox.isChecked(), false);
  await marker.click();
  await page.waitForSelector(".day-done input:enabled:checked");
  await checkbox.uncheck();
  await marker.waitFor({ state: "hidden" });
  await page.reload();
  await page.waitForSelector(".day-done input:enabled");
  assert.equal(await checkbox.isChecked(), false);
  console.log("PASS: mark a day done, persist across reload, keep other days independent, and clear the mark");
} finally {
  await browser.close();
}
