import { expect, test, type Page } from "@playwright/test";

async function criarLoja(page: Page, nome: string, plano: string) {
  await page.goto("/admin");
  await page.getByRole("button", { name: "Nova loja" }).first().click();
  await page.locator("#ln").fill(nome);
  await page.locator("#lp").selectOption(plano);
  await page.getByRole("button", { name: "Criar loja" }).click();
  await page.getByRole("button", { name: "Concluir" }).click();
}

async function abrirPerfil(page: Page, slug: string) {
  await page.goto(`/l/${slug}/dono/perfil`);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.locator("#perfil-nome-legal")).toBeVisible();
}

const estabelecimento = (page: Page, slug: string) => page.evaluate((s) => JSON.parse(localStorage.getItem(`cardapio-db-${s}`)!).establishment, slug);

test.describe("Privacidade e termos (modo local)", () => {
  test("o cardápio liga às páginas, que mostram o que o dono preencheu", async ({ page }) => {
    await criarLoja(page, "Loja Legal", "whatsapp");
    await abrirPerfil(page, "loja-legal");
    await page.locator("#perfil-nome-legal").fill("Sabores Legais, Lda.");
    await page.locator("#perfil-nif").fill("509999999");
    await page.locator("#perfil-email-privacidade").fill("privacidade@exemplo.pt");
    await page.getByRole("button", { name: "Salvar perfil" }).first().click();
    await expect(page.getByText("Perfil salvo").first()).toBeVisible();

    await page.goto("/l/loja-legal");
    await expect(page.getByRole("link", { name: "Livro de Reclamações" })).toBeVisible();
    await page.getByRole("link", { name: "Privacidade", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Política de privacidade" })).toBeVisible();
    await expect(page.getByText("Sabores Legais, Lda.")).toBeVisible();
    await expect(page.getByText("NIF: 509999999")).toBeVisible();
    await expect(page.getByRole("link", { name: "privacidade@exemplo.pt" })).toBeVisible();
    await expect(page.getByText("Encomendas pelo WhatsApp:")).toBeVisible();
    await expect(page.getByText("Pedidos à mesa:")).toHaveCount(0); // a loja não tem mesa

    // apagar o que ficou no aparelho
    await page.evaluate(() => localStorage.setItem("cliente-loja-legal", '{"nome":"Ana"}'));
    await page.getByRole("button", { name: "Apagar os meus dados deste aparelho" }).click();
    await expect(page.getByRole("status")).toContainText("Dados apagados");
    expect(await page.evaluate(() => localStorage.getItem("cliente-loja-legal"))).toBeNull();

    await page.getByRole("link", { name: "Termos", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Termos de utilização" })).toBeVisible();
    await expect(page.getByText("Quem vende")).toBeVisible();
  });

  test("salvar o perfil não apaga a cozinha nem o balcão", async ({ page }) => {
    await criarLoja(page, "Loja Cozinha", "mesa");
    await page.evaluate(() => {
      const k = "cardapio-db-loja-cozinha";
      const db = JSON.parse(localStorage.getItem(k)!);
      db.establishment.kitchen = { enabled: true, alertMin: 12 };
      db.establishment.balcao = { enabled: true };
      localStorage.setItem(k, JSON.stringify(db));
    });
    await abrirPerfil(page, "loja-cozinha");
    await page.locator("#perfil-morada").fill("Rua Nova, 1");
    await page.getByRole("button", { name: "Salvar perfil" }).first().click();
    await expect(page.getByText("Perfil salvo").first()).toBeVisible();
    const est = await estabelecimento(page, "loja-cozinha");
    expect(est.address).toBe("Rua Nova, 1");
    expect(est.kitchen).toEqual({ enabled: true, alertMin: 12 });
    expect(est.balcao).toEqual({ enabled: true });
  });
});
