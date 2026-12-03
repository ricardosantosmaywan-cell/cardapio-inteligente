import { expect, test, type Page } from "@playwright/test";

async function criarLoja(page: Page, nome: string, planoId: string) {
  await page.goto("/admin");
  await page.getByRole("button", { name: "Nova loja" }).first().click();
  await page.locator("#ln").fill(nome);
  await page.locator("#lp").selectOption(planoId);
  await page.getByRole("button", { name: "Criar loja" }).click();
  await expect(page.getByRole("heading", { name: "Loja criada" })).toBeVisible();
  await page.getByRole("button", { name: "Concluir" }).click();
}

async function entrarComo(page: Page, rota: string, papel: "garçom" | "dono") {
  await page.goto(rota);
  await expect(page.getByRole("heading", { name: `Entrar como ${papel}` })).toBeVisible();
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

test.describe("Planos e módulos (modo local)", () => {
  test("loja do Plano 1 (WhatsApp) não tem mesa nem garçom", async ({ page }) => {
    await criarLoja(page, "Loja Zap", "whatsapp");

    // o menu do dono só mostra o que o plano inclui
    await entrarComo(page, "/l/loja-zap/dono", "dono");
    await expect(page.getByRole("navigation").getByRole("link", { name: "Produtos" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Mesas e QR" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Equipe" })).toHaveCount(0);

    // e as áreas de mesa ficam bloqueadas mesmo escrevendo o endereço à mão
    await page.goto("/l/loja-zap/dono/mesas");
    await expect(page.getByRole("heading", { name: "Fora do plano contratado" })).toBeVisible();
    await page.goto("/l/loja-zap/dono/equipe");
    await expect(page.getByRole("heading", { name: "Fora do plano contratado" })).toBeVisible();

    // (o dono já tem sessão e pode abrir a área do garçom, mas ela está fora do plano)
    await page.goto("/l/loja-zap/garcom");
    await expect(page.getByRole("heading", { name: "Fora do plano contratado" })).toBeVisible();
    await expect(page.getByText("Plano 3 · Mesa")).toBeVisible();

    // o cliente que lê um QR antigo também não entra
    await page.goto("/l/loja-zap/mesa/qualquer-token");
    await expect(page.getByRole("heading", { name: "Indisponível" })).toBeVisible();
  });

  test("a administração mostra o plano e deixa mudá-lo sem apagar a loja", async ({ page }) => {
    await criarLoja(page, "Loja Troca", "mesa");

    // com o plano Mesa, o dono vê as áreas de mesa
    await entrarComo(page, "/l/loja-troca/dono", "dono");
    await expect(page.getByRole("link", { name: "Mesas e QR" })).toBeVisible();

    // o administrador passa a loja para o Plano 2 (sem mesa)
    await page.goto("/admin");
    await page.getByRole("button", { name: "Abrir a ficha de Loja Troca" }).click();
    const linha = page.getByRole("region", { name: "Loja Troca", exact: true });
    await expect(linha.getByRole("button", { name: "Plano de Loja Troca: Plano 3 · Mesa. Alterar" })).toBeVisible();
    await page.getByRole("button", { name: /Plano de Loja Troca/ }).click();
    await page.locator("#pl").selectOption("delivery");
    await expect(page.getByText(/Este plano não inclui a Mesa/)).toBeVisible();
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByText("Plano e limites atualizados")).toBeVisible();
    await expect(linha.getByRole("button", { name: "Plano de Loja Troca: Plano 2 · Delivery completo. Alterar" })).toBeVisible();

    // agora a área de mesas está bloqueada
    await page.goto("/l/loja-troca/dono/mesas");
    await expect(page.getByRole("heading", { name: "Fora do plano contratado" })).toBeVisible();
  });

  test("a loja demo tem todos os módulos", async ({ page }) => {
    await entrarComo(page, "/l/demo/dono", "dono");
    await expect(page.getByRole("link", { name: "Mesas e QR" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Equipe" })).toBeVisible();
  });
});
