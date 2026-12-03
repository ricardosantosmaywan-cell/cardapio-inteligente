import { expect, test, type Page } from "@playwright/test";

const MESA_1 = "/l/demo/mesa/demo-mesa-1-4f9a2c71e08b35d6";

const BURGER = {
  id: "pe2e", categoryId: "c1", name: "Burger E2E", description: "Com opções", price: 890, emoji: "🍔", available: true,
  optionGroups: [
    { id: "g1", name: "Ponto da carne", min: 1, max: 1, options: [{ id: "b", name: "Médio", price: 0 }] },
    { id: "g2", name: "Retirar", min: 0, options: [{ id: "c", name: "Cebola", price: 0 }] },
  ],
};

async function entrar(page: Page, rota: string, titulo: string) {
  await page.goto(rota);
  await expect(page.getByRole("heading", { name: titulo })).toBeVisible();
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

test.describe("Tela da cozinha (modo local)", () => {
  test("o pedido chega à cozinha com as escolhas e sem preços; o garçom sabe quando está pronto", async ({ context }) => {
    const dono = await context.newPage();
    await dono.goto("/l/demo");
    await expect(dono.getByText("DEMO · modo local")).toBeVisible();
    await dono.evaluate((produto) => {
      const k = "cardapio-db-demo";
      const db = JSON.parse(localStorage.getItem(k)!);
      db.products.push(produto);
      localStorage.setItem(k, JSON.stringify(db));
    }, BURGER);

    // o dono liga a tela da cozinha em Equipe
    await entrar(dono, "/l/demo/dono/equipe", "Entrar como dono");
    const interruptor = dono.getByRole("switch", { name: "Usar nesta loja" });
    await interruptor.click();
    await expect(interruptor).toHaveAttribute("aria-checked", "true");

    const cliente = await context.newPage();
    await cliente.goto(MESA_1);
    await cliente.getByLabel("O seu nome").fill("Cliente cozinha");
    await cliente.getByRole("button", { name: "Entrar na mesa" }).click();

    const garcom = await context.newPage();
    await garcom.goto("/l/demo/garcom");
    await garcom.getByRole("link", { name: "Abrir Mesa 1" }).click();
    await garcom.getByRole("button", { name: "Aprovar" }).click();

    await cliente.getByRole("button", { name: "Escolher Burger E2E" }).click();
    const janela = cliente.getByRole("dialog", { name: "Burger E2E" });
    await janela.getByLabel("Médio").check();
    await janela.getByLabel("Cebola").check();
    await janela.getByRole("button", { name: /^Adicionar/ }).click();
    await cliente.getByRole("button", { name: /Ver pedido/ }).click();
    await cliente.getByRole("button", { name: "Enviar pedido ao garçom" }).click();

    const cozinha = await context.newPage();
    await cozinha.goto("/l/demo/cozinha");
    const cartao = cozinha.getByRole("article", { name: /Mesa 1/ }).filter({ hasText: "Burger E2E" });
    await expect(cartao).toContainText("Ponto da carne: Médio · Retirar: Cebola");
    await expect(cartao).not.toContainText("8,90");
    await cartao.getByRole("button", { name: "Começar preparo" }).click();
    await cartao.getByRole("button", { name: "Marcar pronto" }).click();
    await expect(cartao).toContainText("pronto há");

    await garcom.goto("/l/demo/garcom");
    await expect(garcom.getByText(/pronto/i).first()).toBeVisible();
  });

  test("uma loja sem o módulo Mesa não tem cozinha", async ({ page }) => {
    await page.goto("/admin");
    await page.getByRole("button", { name: "Nova loja" }).first().click();
    await page.locator("#ln").fill("Loja Sem Cozinha");
    await page.locator("#lp").selectOption("whatsapp");
    await page.getByRole("button", { name: "Criar loja" }).click();
    await expect(page.getByRole("heading", { name: "Loja criada" })).toBeVisible();
    await page.getByRole("button", { name: "Concluir" }).click();
    await entrar(page, "/l/loja-sem-cozinha/dono", "Entrar como dono");
    await page.goto("/l/loja-sem-cozinha/cozinha");
    await expect(page.getByRole("heading", { name: "Fora do plano contratado" })).toBeVisible();
  });
});

test.describe("Cozinha com código por pessoa (modo local)", () => {
  async function prepararCozinha(page: Page) {
    await page.goto("/l/demo");
    await expect(page.getByText("DEMO · modo local")).toBeVisible();
    await entrar(page, "/l/demo/dono/equipe", "Entrar como dono");
    await page.getByRole("switch", { name: "Usar nesta loja" }).click();
  }

  async function criarPessoa(page: Page, nome: string, codigo: string) {
    await page.getByLabel("Nome", { exact: true }).fill(nome);
    await page.getByLabel("Código (4 números)").fill(codigo);
    await page.getByRole("button", { name: "Criar pessoa" }).click();
  }

  async function autorizar(page: Page) {
    await page.getByRole("button", { name: "Usar este aparelho na cozinha" }).click();
    await page.getByRole("button", { name: "Autorizar e sair" }).click();
    await expect(page.getByRole("heading", { name: "Quem está na cozinha?" })).toBeVisible();
  }

  test("a Maria entra com o código, marca pronto, e o Paulo troca com ela", async ({ page }) => {
    await prepararCozinha(page);
    await criarPessoa(page, "Maria", "2345");
    await expect(page.getByRole("table", { name: "Pessoas da cozinha" })).toContainText("Maria");
    // o mesmo código não serve para duas pessoas
    await criarPessoa(page, "Paulo", "2345");
    await expect(page.getByText("Esse código já é de outra pessoa")).toBeVisible();
    await criarPessoa(page, "Paulo", "2212");
    await expect(page.getByRole("table", { name: "Pessoas da cozinha" })).toContainText("Paulo");
    await autorizar(page);

    await page.getByLabel("Código", { exact: true }).fill("2345");
    await expect(page.getByRole("status").filter({ hasText: "Maria" })).toContainText("na cozinha desde");

    // a demo traz uma mesa com pedido em curso
    const novo = page.getByRole("article").filter({ has: page.getByRole("button", { name: "Começar preparo" }) }).first();
    const mesa = (await novo.getAttribute("aria-label"))!;
    await novo.getByRole("button", { name: "Começar preparo" }).click();
    const cartao = page.getByRole("article", { name: mesa, exact: true });
    await expect(cartao).toContainText("com Maria");
    await cartao.getByRole("button", { name: "Marcar pronto" }).click();
    await expect(cartao).toContainText("· Maria");

    // troca de turno
    await page.getByRole("button", { name: "Trocar de pessoa" }).click();
    for (const n of ["2", "2", "1", "2"]) await page.getByRole("button", { name: n, exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Paulo" })).toContainText("na cozinha desde");
    // o que a Maria marcou continua em nome dela
    await expect(cartao).toContainText("· Maria");

    // o aparelho não dá acesso à gestão; o dono, noutro login, vê os turnos
    await entrar(page, "/l/demo/dono/equipe", "Entrar como dono");
    const turnos = page.getByRole("table", { name: "Turnos recentes" });
    await expect(turnos.getByRole("row", { name: /Maria/ })).toContainText("1");
    await expect(turnos.getByRole("row", { name: /Paulo/ })).toContainText("Na cozinha");
  });

  test("5 códigos errados fazem esperar; pessoa desativada não entra; aparelho retirado deixa de servir", async ({ context }) => {
    const dono = await context.newPage();
    await prepararCozinha(dono);
    await criarPessoa(dono, "Maria", "2345");
    await criarPessoa(dono, "Rita", "7777");
    await dono.getByRole("button", { name: "Desativar Rita" }).click();
    await expect(dono.getByRole("row", { name: /Rita/ })).toContainText("Desativada");
    await autorizar(dono);
    const cozinha = dono;
    const campo = cozinha.getByLabel("Código", { exact: true });

    await campo.fill("7777");
    await expect(cozinha.getByRole("alert").filter({ hasText: "Código errado" })).toContainText("Faltam 4 tentativas");
    for (let i = 0; i < 4; i++) {
      await expect(campo).toHaveValue("");
      await campo.fill("0000");
      if (i < 3) await expect(cozinha.getByText(i === 2 ? "Falta 1 tentativa" : `Faltam ${3 - i} tentativas`)).toBeVisible();
    }
    await expect(cozinha.getByText("Muitos códigos errados")).toBeVisible();
    // nem o código certo passa durante a espera
    await campo.fill("2345");
    await expect(cozinha.getByText("Muitos códigos errados")).toBeVisible();
    await expect(cozinha.getByRole("heading", { name: "Quem está na cozinha?" })).toBeVisible();

    const gestao = await context.newPage();
    await entrar(gestao, "/l/demo/dono/equipe", "Entrar como dono");
    gestao.on("dialog", (d) => void d.accept());
    await gestao.getByRole("button", { name: "Retirar Tablet da cozinha" }).click();
    await expect(cozinha.getByText("O dono retirou a autorização deste aparelho.")).toBeVisible({ timeout: 12_000 });
  });
});
