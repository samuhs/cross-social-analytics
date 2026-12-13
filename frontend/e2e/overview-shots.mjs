/**
 * Playwright screenshot & layout guard script for v0.2.2 Phase 1 (Overview).
 *
 * Usage (against an ephemeral demo-only backend + Vite preview):
 *   APP_URL=http://localhost:4173 node e2e/overview-shots.mjs --prefix=after
 *
 * Security guardrail: refuses to capture if the dataset selector contains
 * anything other than the built-in "Synthetic Demo Dataset".
 */

import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.join(REPO_ROOT, "docs", "screenshots", "v0.2.2");

const APP_URL = process.env.APP_URL ?? "http://localhost:4173";
const CHROME_PATH =
  process.env.PLAYWRIGHT_CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const prefixArg = process.argv.find((a) => a.startsWith("--prefix="));
const PREFIX = prefixArg ? prefixArg.split("=")[1] : "after";
const INCLUDE_DARK = process.argv.includes("--dark");

const VIEWPORTS = [
  { width: 1440, height: 900, suffix: "1440" },
  { width: 390, height: 844, suffix: "390" },
];

async function assertDemoOnlyDataset(page, viewportWidth) {
  let selectLocator = page.locator('select[aria-label="Select dataset"]').first();
  if (viewportWidth < 768) {
    // Open drawer briefly on mobile to verify dataset selector inside the dialog
    await page.getByLabel("Open navigation menu").click();
    const dialog = page.getByRole("dialog", { name: "Navigation drawer" });
    selectLocator = dialog.locator('select[aria-label="Select dataset"]');
    await selectLocator.waitFor({ state: "visible" });
  }

  const options = await selectLocator.locator("option").allInnerTexts();

  if (options.length !== 1 || !options[0]?.includes("Synthetic Demo Dataset")) {
    throw new Error(
      `SECURITY ABORT: dataset selector must contain ONLY Synthetic Demo Dataset, got: ${JSON.stringify(options)}`,
    );
  }

  if (viewportWidth < 768) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
  }

  return options;
}

async function run() {
  await mkdir(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
  });

  try {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
      });
      const page = await context.newPage();

      const consoleErrors = [];
      const pageErrors = [];
      const httpErrors = [];

      page.on("console", (msg) => {
        if (msg.type() === "error") {
          consoleErrors.push(msg.text());
        }
      });
      page.on("pageerror", (err) => pageErrors.push(String(err)));
      page.on("response", (res) => {
        if (res.status() >= 400) {
          httpErrors.push(`${res.status()} ${res.url()}`);
        }
      });

      await page.goto(APP_URL, { waitUntil: "networkidle" });
      await page.waitForSelector("text=Total video views");
      await page.waitForTimeout(350);

      const options = await assertDemoOnlyDataset(page, vp.width);

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      if (overflow.scrollWidth > overflow.innerWidth) {
        throw new Error(
          `Horizontal overflow at ${vp.width}x${vp.height}: scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`,
        );
      }

      if (consoleErrors.length > 0 || pageErrors.length > 0 || httpErrors.length > 0) {
        throw new Error(
          `Errors at ${vp.width}x${vp.height}: console=${JSON.stringify(consoleErrors)} page=${JSON.stringify(pageErrors)} http=${JSON.stringify(httpErrors)}`,
        );
      }

      const outPath = path.join(OUT_DIR, `overview-${PREFIX}-${vp.suffix}.png`);
      await page.screenshot({ path: outPath, fullPage: true });
      console.log(
        `OK ${outPath} (${vp.width}x${vp.height}, overflow=0, consoleErrors=0, datasets=${JSON.stringify(options)})`,
      );

      if (INCLUDE_DARK && vp.width === 1440) {
        await page.getByLabel("Toggle color theme").click();
        await page.waitForTimeout(250);
        const darkPath = path.join(OUT_DIR, `overview-${PREFIX}-${vp.suffix}-dark.png`);
        await page.screenshot({ path: darkPath, fullPage: true });
        console.log(`OK ${darkPath} (dark mode)`);
      }

      await context.close();
    }
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error("overview-shots FAILED:", err);
  process.exit(1);
});
