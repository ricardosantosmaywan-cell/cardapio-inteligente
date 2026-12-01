import { expect, test } from "@playwright/test";

test.describe("Painel do dono e permissões (modo local)", () => {
  test("o dono cria um produto e ele continua lá depois de recarregar", async ({ page }) => {
    await page.goto("/l/demo/dono");
    await expect(page.getByRole("heading", { name: "Entrar como dono" })).toBeVisible();
    await page.getByRole("button", { name: "Entrar", exact: true }).click();

    await page.getByRole("button", { name: "Novo produto" }).click();
    await page.locator("#pn").fill("Produto de teste E2E");
    await page.locator("#pd").fill("Criado pelo teste automático");
    await page.locator("#pp").fill("12,50");
    await page.getByRole("button", { name: "Salvar", exact: true }).click();

    await expect(page.getByText("Produto salvo")).toBeVisible();
    await expect(page.getByText("Produto de teste E2E")).toBeVisible();

    await page.reload();
    await expect(page.getByText("Produto de teste E2E")).toBeVisible();
  });

  test("o garçom não entra na área do dono", async ({ page }) => {
    await page.goto("/l/demo/garcom");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Mesas" })).toBeVisible();

    await page.goto("/l/demo/dono");
    await expect(page.getByRole("heading", { name: "Sem acesso" })).toBeVisible();
  });

  test("as telas principais abrem", async ({ page }) => {
    await page.goto("/l/demo");
    await expect(page.getByText("DEMO · modo local")).toBeVisible();
    await page.goto("/admin");
    await expect(page.locator("body")).not.toContainText("Application error");
    await expect(page.getByRole("heading").first()).toBeVisible();
  });
});
