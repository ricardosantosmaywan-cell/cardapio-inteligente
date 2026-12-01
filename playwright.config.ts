import { defineConfig } from "@playwright/test";

/**
 * Testes de fumaça (modo local, sem Supabase): garantem que a mesa continua a funcionar.
 * As variáveis do Supabase ficam vazias de propósito, para os testes nunca tocarem num banco real.
 * Local: usa o Chrome instalado. No CI (GitHub Actions): usa o Chromium do Playwright.
 */
const PORT = 3100;

export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.CI ? undefined : "chrome",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { NEXT_PUBLIC_SUPABASE_URL: "", NEXT_PUBLIC_SUPABASE_ANON_KEY: "", SUPABASE_SERVICE_ROLE_KEY: "", NEXT_DIST_DIR: ".next-test" },
  },
});
