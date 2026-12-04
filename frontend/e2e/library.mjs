// Workspace walkthrough (library, projects, notes, connections). Mutates the target's library: use a test copy.
//   node e2e/library.mjs http://127.0.0.1:8399 /tmp/axl-shots
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const BASE = process.argv[2] ?? "http://127.0.0.1:8010";
const SHOTS = process.argv[3] ?? "/tmp/arxivletter-shots";
mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const check = (name, ok) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}`); };

const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 1360, height: 1400 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errors.push(m.text()));
page.on("dialog", (d) => d.accept(d.message().startsWith("Note title") ? "Scaling argument" : d.message().startsWith("Name") ? "Test project" : undefined));

await page.goto(BASE + "/bookmarks", { waitUntil: "networkidle" });
check("/bookmarks redirects to /library", page.url().endsWith("/library"));
await page.waitForSelector(".si");
check("items grouped by type", (await page.locator(".ws-group-head").count()) >= 1);
await page.screenshot({ path: `${SHOTS}/library.png`, fullPage: true });

// select two items and start a project with them
const boxes = page.locator(".si-check");
await boxes.nth(0).check(); await boxes.nth(1).check();
await page.getByRole("button", { name: "Start a project with these" }).click();
await page.getByPlaceholder("e.g. Axion").fill("Minihalo survival");
await page.getByRole("button", { name: "Create project" }).click();
await page.waitForURL(/\/projects\/\d+/);
await page.waitForSelector(".si");
check("project created with 2 items", (await page.locator(".si").count()) === 2);

await page.getByRole("button", { name: /Start the notebook/ }).click();
await page.locator(".proj-notebook textarea").fill("First idea: tidal heating $\\propto r^{-3}$.");
await page.locator(".proj-notebook").getByRole("button", { name: "Save" }).click();
await page.waitForSelector(".proj-notebook .katex");
check("notebook saved with math", true);

await page.getByPlaceholder("＋ Add a step (Enter)").fill("Read the disk model");
await page.keyboard.press("Enter");
await page.waitForSelector(".tasks li");
await page.locator(".tasks input[type=checkbox]").first().click();
await page.waitForSelector(".tasks li.done");
check("next step added and done", true);

await page.getByRole("button", { name: "New note" }).click();
await page.waitForSelector(".si.kind-note");
check("own note created in project", (await page.locator(".si").count()) === 3);

// connect the note to the first paper item
await page.locator(".si.kind-note").getByRole("button", { name: "Connect" }).click();
await page.locator(".modal .pick").first().click();
await page.waitForSelector(".si.kind-note .si-links li");
check("connection shown on item", true);
check("connection in sidebar", (await page.locator(".conn-list li").count()) === 1);

await page.locator(".si").nth(1).getByRole("button", { name: "Note" }).click();
await page.locator(".si-note textarea").fill("Check eq. (3) numerically");
await page.locator(".si-note").getByRole("button", { name: "Save" }).click();
await page.waitForSelector(".si-note .md");
check("item note saved", true);
await page.screenshot({ path: `${SHOTS}/project.png`, fullPage: true });

await page.goto(BASE + "/library", { waitUntil: "networkidle" });
check("project tile on library", (await page.locator(".proj-tile").count()) >= 1);
await page.getByRole("button", { name: "By paper" }).click();
await page.screenshot({ path: `${SHOTS}/library-by-paper.png`, fullPage: true });
await page.getByRole("button", { name: "By type" }).click();

// save menu on a paper page
const pid = (await (await fetch(BASE + "/api/library")).json()).items.find((i) => i.kind === "paper").paper_id;
await page.goto(`${BASE}/paper/${pid}`, { waitUntil: "networkidle" });
await page.locator(".save-btn.on").first().click();
await page.waitForSelector(".save-menu");
await page.screenshot({ path: `${SHOTS}/save-menu.png` });
check("save menu lists projects", (await page.locator(".save-menu .check").count()) >= 1);

check("no page errors", errors.length === 0);
if (errors.length) console.log(errors.join("\n"));
await browser.close();
process.exit(fails ? 1 : 0);
