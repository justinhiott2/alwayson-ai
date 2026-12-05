import { chromium } from "playwright";
import fs from "node:fs";

const baseURL = process.env.APP_BASE_URL || "http://127.0.0.1:4173/money-hunter/";
const results = [];
const errors = [];
const check = (name, pass, detail = "") => results.push({ name, status: pass ? "passed" : "failed", detail });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
page.on("pageerror", error => errors.push(error.message));
page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });

// Keep this isolated browser test deterministic: never send synthetic test traffic to the live analytics service.
await page.route("https://unjulxbkxnscwkxlmtbd.supabase.co/functions/v1/money-hunter-analytics", async route => {
  const request = route.request();
  if (request.method() === "OPTIONS") {
    await route.fulfill({ status: 204, headers: {
      "access-control-allow-origin": "http://127.0.0.1:4173",
      "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-max-age": "86400"
    }});
    return;
  }
  await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ accepted: true, test_only: true }) });
});

try {
  const response = await page.goto(baseURL, { waitUntil: "domcontentloaded", timeout: 45000 });
  check("App homepage loads", Boolean(response && response.ok()), response ? "HTTP " + response.status() : "No response");
  check("App title is present", (await page.title()).includes("Money Hunter"));

  const navButtons = page.locator("nav.nav button[data-tab]:not(.hidden)");
  const tabNames = await navButtons.evaluateAll(nodes => nodes.map(node => node.dataset.tab));
  check("Main navigation has expected tabs",
    ["home", "search", "bot", "profile", "matches", "claims", "pricing", "account", "analytics", "revenue", "settings"]
      .every(name => tabNames.includes(name)), tabNames.join(", "));

  for (const tab of tabNames) {
    await page.locator('nav.nav button[data-tab="' + tab + '"]:not(.hidden)').click();
    const section = page.locator("#" + tab);
    check("Navigation opens " + tab, await section.evaluate(node => node.classList.contains("active")));
  }

  await page.locator('nav.nav button[data-tab="profile"]:not(.hidden)').click();
  await page.locator("#pName").fill("Browser Test User");
  await page.locator("#saveProfile").click();
  check("Profile save gives confirmation", (await page.locator("#profileStatus").innerText()).toLowerCase().includes("saved"));
  await page.reload({ waitUntil: "domcontentloaded" });
  check("Profile persists after reload", (await page.locator("#pName").inputValue()) === "Browser Test User");

  await page.locator('nav.nav button[data-tab="search"]:not(.hidden)').click();
  await page.locator("#manualAgency").fill("Automated browser test");
  await page.locator("#manualState").selectOption({ label: "South Carolina" }).catch(async () => {
    await page.locator("#manualState").selectOption("SC").catch(() => {});
  });
  await page.locator("#manualName").fill("Browser Test User");
  await page.locator("#manualAddress").fill("Moncks Corner, SC");
  await page.locator("#manualRef").fill("Synthetic test record — not a real claim");
  await page.locator("#manualAmount").fill("12.34");
  await page.locator("#manualUrl").fill("https://example.com/test-record");
  await page.locator("#saveManual").click();
  await page.locator('nav.nav button[data-tab="matches"]:not(.hidden)').click();
  check("Synthetic record can be saved and displayed", await page.locator("#matchResults").getByText("Browser Test User").count() > 0);
  check("Synthetic record is clearly marked as test data", await page.locator("#matchResults").getByText(/Synthetic test record/).count() > 0);

  await page.locator('nav.nav button[data-tab="pricing"]:not(.hidden)').click();
  check("Premium checkout stays disabled in test mode", await page.locator("#premiumCheckout").isDisabled());

  const manifestResponse = await page.request.get(new URL("manifest.webmanifest", baseURL).toString());
  check("PWA manifest is reachable", manifestResponse.ok(), "HTTP " + manifestResponse.status());
  const manifest = await manifestResponse.json().catch(() => ({}));
  check("PWA manifest has app identity", Boolean(manifest.name && manifest.start_url));

  const reportResponse = await page.request.get(new URL("reports/latest.json", baseURL).toString());
  check("Latest research report endpoint responds", reportResponse.ok(), "HTTP " + reportResponse.status());
  if (reportResponse.ok()) {
    const report = await reportResponse.json().catch(() => null);
    check("Latest research report is valid JSON", Boolean(report && typeof report === "object"));
  }
  const familyPage = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  familyPage.on("pageerror", error => errors.push(error.message));
  const familyResponse = await familyPage.goto(new URL("family-search.html", baseURL).toString(), { waitUntil: "domcontentloaded" });
  check("Family search workspace loads", Boolean(familyResponse && familyResponse.ok()), familyResponse ? "HTTP " + familyResponse.status() : "No response");
  check("Family workspace has privacy warning", await familyPage.getByText(/Do not enter Social Security numbers/i).count() > 0);
  await familyPage.locator("#personName").fill("Family Browser Test");
  await familyPage.locator("#aliases").fill("Former Test Name");
  await familyPage.locator("#states").fill("South Carolina\nNorth Carolina");
  await familyPage.locator("#savePerson").click();
  check("Family profile saves locally", await familyPage.locator("#people").getByText("Family Browser Test").count() > 0);
  await familyPage.reload({ waitUntil: "domcontentloaded" });
  check("Family profile persists after reload", await familyPage.locator("#people").getByText("Family Browser Test").count() > 0);
  const familyData = await familyPage.evaluate(() => JSON.parse(localStorage.getItem("moneyHunterFamilyProfilesV1") || "[]"));
  check("Family names and multi-line states remain intact",
    familyData[0]?.aliases?.[0] === "Former Test Name" &&
    JSON.stringify(familyData[0]?.states) === JSON.stringify(["South Carolina", "North Carolina"]));
  await familyPage.locator("[data-plan='0']").click();
  check("Family checklist includes every complete state name",
    await familyPage.locator("#plan-0").getByText("South Carolina", { exact: false }).count() > 0 &&
    await familyPage.locator("#plan-0").getByText("North Carolina", { exact: false }).count() > 0);
  await familyPage.close();
  const directoryPage = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  directoryPage.on("pageerror", error => errors.push(error.message));
  const directoryResponse = await directoryPage.goto(new URL("nationwide-directory.html", baseURL).toString(), { waitUntil: "domcontentloaded" });
  check("Nationwide directory loads", Boolean(directoryResponse && directoryResponse.ok()), directoryResponse ? "HTTP " + directoryResponse.status() : "No response");
  check("Nationwide directory lists 50 states plus DC and territories", await directoryPage.locator("#stateCards .card").count() === 54);
  check("South Carolina is the first state listing", (await directoryPage.locator("#stateCards .card h3").first().innerText()) === "South Carolina");
  await directoryPage.locator("#stateSearch").fill("Texas");
  check("State directory search filters correctly", await directoryPage.locator("#stateCards .card h3").allInnerTexts().then(names => names.length === 1 && names[0] === "Texas"));
  await directoryPage.locator("#stateSearch").fill("");
  check("Federal money-search categories render", await directoryPage.locator("#federalCards .card").count() >= 10);
  await directoryPage.close();
  check("No uncaught browser JavaScript errors", errors.length === 0, errors.slice(0, 5).join(" | "));
} catch (error) {
  check("Browser test run completed without a fatal exception", false, error.stack || error.message);
} finally {
  await page.screenshot({ path: "money-hunter-browser-test.png", fullPage: true }).catch(() => {});
  await browser.close();
}

const failed = results.filter(result => result.status === "failed").length;
const report = {
  bot: "Money Hunter Browser Test Bot",
  tested_at: new Date().toISOString(),
  app_url: baseURL,
  mode: "isolated browser test; synthetic data only",
  summary: { checks_run: results.length, passed: results.length - failed, failed },
  results,
  browser_errors: errors,
  safety: "No real claims submitted, no payments initiated, no customer accounts accessed, and no production data changed."
};
fs.mkdirSync("money-hunter/reports", { recursive: true });
fs.writeFileSync("money-hunter/reports/browser-test.json", JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
if (failed) process.exitCode = 1;
