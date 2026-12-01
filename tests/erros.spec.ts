import { expect, test } from "@playwright/test";

test("erros não tratados são registados com a loja e a página", async ({ page }) => {
  const registos: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") registos.push(m.text());
  });

  await page.goto("/l/demo");
  await expect(page.getByText("DEMO · modo local")).toBeVisible();

  await page.evaluate(() => {
    void Promise.reject(new Error("falha-de-teste-e2e"));
  });

  await expect.poll(() => registos.some((t) => t.includes("[erro]") && t.includes("falha-de-teste-e2e"))).toBe(true);
  expect(registos.join("\n")).toContain("demo"); // a loja vem do endereço
});
