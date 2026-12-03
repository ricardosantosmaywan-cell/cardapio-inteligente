import { expect, test } from "@playwright/test";

test("o administrador muda a moeda de uma loja sem converter os preços", async ({ page }) => {
  await page.goto("/admin");
  await page.getByRole("button", { name: "Nova loja" }).first().click();
  await page.locator("#ln").fill("Loja Moeda");
  await page.locator("#lp").selectOption("whatsapp");
  await page.locator("#lm").selectOption("BRL");
  await page.getByRole("button", { name: "Criar loja" }).click();
  await page.getByRole("button", { name: "Concluir" }).click();

  const estado = () => page.evaluate(() => JSON.parse(localStorage.getItem("cardapio-db-loja-moeda")!));
  const antes = await estado();
  expect(antes.establishment.currency).toBe("BRL");

  await page.getByRole("button", { name: "Abrir a ficha de Loja Moeda" }).click();
  const ficha = page.getByRole("region", { name: "Loja Moeda", exact: true });
  await expect(ficha.locator('label[for="fval"]')).toHaveText("Valor (R$)");

  await ficha.getByRole("button", { name: "Moeda de Loja Moeda: Real (R$). Alterar" }).click();
  await expect(page.getByText("Os valores não são convertidos.")).toBeVisible();
  await page.getByRole("button", { name: "Mudar moeda" }).click();

  await expect(ficha.getByRole("button", { name: "Moeda de Loja Moeda: Euro (€). Alterar" })).toBeVisible();
  await expect(ficha.locator('label[for="fval"]')).toHaveText("Valor (€)");
  await expect(ficha.getByRole("region", { name: "Histórico" })).toContainText("Moeda: Real (R$) → Euro (€)");

  const depois = await estado();
  expect(depois.establishment.currency).toBe("EUR");
  expect(depois.products).toEqual(antes.products);

  // o perfil da loja passa a pedir os dados de Portugal
  await page.goto("/l/loja-moeda/dono/perfil");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByLabel("NIF")).toBeVisible();
});
