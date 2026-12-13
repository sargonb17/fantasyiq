// End-to-end smoke test: visits every page empty and with the sample league,
// exercises key interactions and fails on any page error or console error.
// Usage: BASE_URL=http://localhost:3000 CHROME_PATH=/path/to/chrome node scripts/smoke.mjs
import { chromium } from "playwright-core";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const PAGES = ["/", "/roster", "/matchup", "/trade", "/trade-finder", "/waivers", "/players", "/league", "/advisor", "/data", "/settings"];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const problems = [];
page.on("pageerror", (e) => problems.push(`pageerror on ${page.url()}: ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") problems.push(`console error on ${page.url()}: ${m.text()}`);
});

async function visit(path, expectText) {
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  if (expectText && !(await page.getByText(expectText).first().count())) problems.push(`${path}: expected text "${expectText}"`);
}

// 1. Empty state on every page.
for (const p of PAGES) await visit(p);

// 2. Manual entry: add a player through the Data page form.
await visit("/data");
await page.getByPlaceholder("Player name").first().fill("Smoke Test Player");
const form = page.locator("form").filter({ has: page.getByPlaceholder("Player name") }).first();
await form.locator("select").first().selectOption({ index: 1 });
await form.getByRole("button", { name: "PG", exact: true }).click();
await page.getByRole("button", { name: "Add player" }).first().click();
await page.waitForTimeout(300);
await visit("/players", "Smoke Test Player");

// 3. Sample league everywhere.
await visit("/data");
await page.getByRole("button", { name: /Load sample league/ }).click();
await page.getByRole("button", { name: /Replace my data with sample/ }).click();
await page.waitForTimeout(800);
for (const p of PAGES) await visit(p);

// 4. Interactions.
await visit("/trade-finder");
await page.getByText(/Open in Trade Analyzer/).first().waitFor({ timeout: 15000 });
await page.getByText(/Open in Trade Analyzer/).first().click();
await page.waitForURL(/\/trade\?/);
await page.waitForTimeout(600);
if (!(await page.getByText(/expected categor/i).first().count())) problems.push("/trade: no evaluation after opening an idea");

await visit("/matchup");
await page.locator('input[type="checkbox"]').first().uncheck();
await page.waitForTimeout(300);
if (!(await page.getByText(/vs current lineup/).count())) problems.push("/matchup: simulation did not activate");

await visit("/players");
await page.locator('a[href^="/players/"]').first().click();
await page.waitForURL(/\/players\/.+/);
await page.waitForTimeout(600);
for (const w of ["Season", "L7"]) await page.getByRole("tab", { name: w }).first().click().catch(() => {});

await visit("/roster");
for (const w of ["L14", "Blend"]) await page.getByRole("tab", { name: w }).first().click().catch(() => {});

await browser.close();
if (problems.length) {
  console.error(`✗ ${problems.length} problem(s):\n- ` + problems.join("\n- "));
  process.exit(1);
}
console.log(`✓ Smoke test passed (${PAGES.length} pages × 2 states + interactions)`);
