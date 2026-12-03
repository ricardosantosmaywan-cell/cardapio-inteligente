import { expect, test, type Page } from "@playwright/test";

async function entrar(page: Page, rota: string, titulo: string) {
  await page.goto(rota);
  await expect(page.getByRole("heading", { name: titulo })).toBeVisible();
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

/** Loja demo com um produto de bar e um de cozinha, sem depender dos exemplos. */
async function preparar(page: Page) {
  await page.goto("/l/demo");
  await expect(page.getByText("DEMO · modo local")).toBeVisible();
  await page.evaluate(() => {
    const k = "cardapio-db-demo";
    const db = JSON.parse(localStorage.getItem(k)!);
    db.categories.push({ id: "cbar", name: "Bar E2E", order: 98 }, { id: "ccoz", name: "Forno E2E", order: 99 });
    db.products.push(
      { id: "pimp", categoryId: "cbar", name: "Imperial E2E", description: "", price: 150, emoji: "🍺", available: true },
      { id: "ppiz", categoryId: "ccoz", name: "Pizza E2E", description: "", price: 900, emoji: "🍕", available: true },
    );
    db.categories.find((c: { id: string }) => c.id === "cbar").skipKitchen = true;
    localStorage.setItem(k, JSON.stringify(db));
  });
  await entrar(page, "/l/demo/dono/equipe", "Entrar como dono");
}

const estado = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("cardapio-db-demo")!));

test.describe("Venda ao balcão (modo local)", () => {
  test("vende em dois toques, sem mesa nem cozinha, e dá para anular", async ({ page }) => {
    await preparar(page);
    await page.getByRole("switch", { name: "Vender ao balcão" }).click();
    await page.getByRole("switch", { name: "Usar nesta loja" }).click();
    const antes = await estado(page);
    // ao ligar o balcão fica criada a categoria "Balcão", fora da cozinha
    expect(antes.categories.filter((c: { name: string }) => c.name === "Balcão")).toMatchObject([{ skipKitchen: true }]);

    await page.goto("/l/demo/garcom");
    await page.getByRole("link", { name: "Venda ao balcão" }).click();
    // com a cozinha ligada, a pizza não se vende ao balcão
    await expect(page.getByRole("button", { name: "Vender Imperial E2E" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Vender Pizza E2E" })).toHaveCount(0);
    await expect(page.getByText("abra uma mesa")).toBeVisible();

    // a loja demo usa Real: as formas são as do Brasil
    const finalizar = page.getByRole("button", { name: "Dinheiro", exact: true });
    await expect(finalizar).toBeDisabled();
    await page.getByRole("button", { name: "Vender Imperial E2E" }).click();
    await page.getByRole("button", { name: "Vender Imperial E2E" }).click();
    await expect(page.getByText(/Receber .*3,00.* e finalizar/)).toBeVisible();
    await finalizar.click();
    await expect(page.getByText(/Venda registada/)).toBeVisible();
    await expect(finalizar).toBeDisabled();
    const hoje = page.getByRole("region", { name: "Vendas de hoje" });
    await expect(hoje).toContainText("2× Imperial E2E");
    await expect(hoje).toContainText("Dinheiro");

    const depois = await estado(page);
    expect(depois.vendas).toHaveLength(1);
    expect(depois.vendas[0].pagamento).toBe("numerario");
    expect(depois.orders.length).toBe(antes.orders.length); // nada vai para a cozinha
    expect(depois.sessions.length).toBe(antes.sessions.length); // nenhuma mesa aberta

    await page.goto("/l/demo/dono/relatorio");
    await expect(page.getByRole("heading", { name: "Balcão por dia" })).toBeVisible();

    await page.goto("/l/demo/garcom/balcao");
    page.on("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: /^Anular venda/ }).click();
    await expect(page.getByRole("region", { name: "Vendas de hoje" })).toHaveCount(0);
    expect((await estado(page)).vendas[0].anuladaEm).toBeTruthy();
  });

  test("um produto já pronto numa categoria da cozinha vende-se ao balcão", async ({ page }) => {
    await preparar(page);
    await page.getByRole("switch", { name: "Vender ao balcão" }).click();
    await page.getByRole("switch", { name: "Usar nesta loja" }).click();

    await page.goto("/l/demo/dono");
    // os menus de categorias dizem o que vai para a cozinha e o que é do balcão
    const filtro = page.getByLabel("Filtrar por categoria");
    await expect(filtro.locator('optgroup[label="Vão para a cozinha"] option', { hasText: "Forno E2E" })).toHaveCount(1);
    await expect(filtro.locator('optgroup[label="Balcão (não vão para a cozinha)"] option', { hasText: "Bar E2E" })).toHaveCount(1);
    const linha = page.getByRole("row", { name: /Pizza E2E/ });
    await linha.getByRole("button", { name: "Editar" }).click();
    await page.getByLabel("Cozinha", { exact: true }).selectOption({ label: "Não passa: já está pronto" });
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(linha).toContainText("Não passa pela cozinha");

    await page.goto("/l/demo/garcom/balcao");
    await expect(page.getByRole("button", { name: "Vender Pizza E2E" })).toBeVisible();

    // e o contrário: um produto feito na cozinha dentro de uma categoria que não passa
    await page.goto("/l/demo/dono");
    await page.getByRole("row", { name: /Imperial E2E/ }).getByRole("button", { name: "Editar" }).click();
    await page.getByLabel("Cozinha", { exact: true }).selectOption({ label: "Passa: é feito na cozinha" });
    await page.getByRole("button", { name: "Salvar" }).click();
    await page.goto("/l/demo/garcom/balcao");
    await expect(page.getByRole("button", { name: "Vender Pizza E2E" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Vender Imperial E2E" })).toHaveCount(0);
  });

  test("fechar a mesa pede a forma de pagamento e entra na caixa do dia", async ({ page }) => {
    await preparar(page);
    const mesa = await page.evaluate(() => {
      const k = "cardapio-db-demo";
      const db = JSON.parse(localStorage.getItem(k)!);
      db.establishment.currency = "EUR";
      const t = db.tables[0];
      const agora = Date.now();
      db.sessions = [{ id: "se2e", tableId: t.id, openedAt: agora }];
      db.guests = [];
      db.vendas = [];
      db.orders = [{ id: "oe2e", sessionId: "se2e", guestId: null, author: "Garçom", createdAt: agora, status: "entregue", note: "",
        items: [{ id: "ie2e", productId: "ppiz", name: "Pizza E2E", price: 900, qty: 2, cancelled: false }] }];
      localStorage.setItem(k, JSON.stringify(db));
      return t.id as string;
    });

    await page.goto(`/l/demo/garcom/mesa/${mesa}`);
    await page.getByRole("button", { name: "Fechar mesa" }).click();
    const janela = page.getByRole("dialog");
    const confirmar = janela.getByRole("button", { name: "Fechar mesa" });
    await expect(confirmar).toBeDisabled(); // sem dizer como pagou não fecha
    for (const nome of ["MB Way", "Multibanco", "Numerário", "Transferência"]) await expect(janela.getByRole("button", { name: nome })).toBeVisible();
    await janela.getByRole("button", { name: "MB Way" }).click();
    await confirmar.click();
    await expect(page.getByText("A mesa está livre")).toBeVisible();
    expect((await estado(page)).sessions[0].pagamentos).toEqual([{ forma: "mbway", valor: 1800 }]);

    await page.goto("/l/demo/dono/relatorio");
    const caixa = page.getByRole("region", { name: "Caixa do dia" });
    await expect(caixa.getByRole("row", { name: /MB Way/ })).toContainText("18,00");
    await expect(caixa.getByRole("row", { name: /Total do dia/ })).toContainText("18,00");
  });

  test("divide a conta e só fecha quando as partes somam o total", async ({ page }) => {
    await preparar(page);
    const mesa = await page.evaluate(() => {
      const k = "cardapio-db-demo";
      const db = JSON.parse(localStorage.getItem(k)!);
      db.establishment.currency = "EUR";
      const t = db.tables[0];
      const agora = Date.now();
      db.sessions = [{ id: "se2e", tableId: t.id, openedAt: agora }];
      db.guests = [];
      db.vendas = [];
      db.orders = [{ id: "oe2e", sessionId: "se2e", guestId: null, author: "Garçom", createdAt: agora, status: "entregue", note: "",
        items: [{ id: "ie2e", productId: "ppiz", name: "Pizza E2E", price: 900, qty: 2, cancelled: false }] }];
      localStorage.setItem(k, JSON.stringify(db));
      return t.id as string;
    });

    await page.goto(`/l/demo/garcom/mesa/${mesa}`);
    await page.getByRole("button", { name: "Fechar mesa" }).click();
    const janela = page.getByRole("dialog");
    const confirmar = janela.getByRole("button", { name: "Fechar mesa" });
    await janela.getByRole("button", { name: "Dividir a conta" }).click();
    await janela.getByLabel("Numerário", { exact: true }).fill("10");
    await expect(janela.getByRole("status")).toContainText("Falta");
    await expect(confirmar).toBeDisabled();
    await janela.getByLabel("MB Way", { exact: true }).fill("20");
    await expect(janela.getByRole("status")).toContainText("Passa");
    await expect(confirmar).toBeDisabled();
    await janela.getByLabel("MB Way", { exact: true }).fill("abc");
    await expect(janela.getByRole("status")).toContainText("12,50");
    await janela.getByLabel("MB Way", { exact: true }).fill("");
    await janela.getByRole("button", { name: "Pôr o que falta em MB Way" }).click();
    await expect(janela.getByLabel("MB Way", { exact: true })).toHaveValue("8,00");
    await confirmar.click();
    await expect(page.getByText("A mesa está livre")).toBeVisible();
    expect((await estado(page)).sessions[0].pagamentos).toEqual([{ forma: "mbway", valor: 800 }, { forma: "numerario", valor: 1000 }]);

    await page.goto("/l/demo/dono/relatorio");
    const caixa = page.getByRole("region", { name: "Caixa do dia" });
    await expect(caixa.getByRole("row", { name: /MB Way/ })).toContainText("8,00");
    await expect(caixa.getByRole("row", { name: /Numerário/ })).toContainText("10,00");
    await expect(caixa.getByRole("row", { name: /Total do dia/ })).toContainText("18,00");
  });

  test("desligada não aparece; sem tela da cozinha vende tudo", async ({ page }) => {
    await preparar(page);
    await page.goto("/l/demo/garcom");
    await expect(page.getByRole("link", { name: "Venda ao balcão" })).toHaveCount(0);
    await page.goto("/l/demo/garcom/balcao");
    await expect(page.getByText("A venda ao balcão está desligada")).toBeVisible();

    await page.goto("/l/demo/dono/equipe");
    await page.getByRole("switch", { name: "Vender ao balcão" }).click();
    await page.goto("/l/demo/garcom/balcao");
    await expect(page.getByRole("button", { name: "Vender Pizza E2E" })).toBeVisible();
  });
});
