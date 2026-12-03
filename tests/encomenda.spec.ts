import { expect, test, type Page } from "@playwright/test";

/** Loja demo em euro, aberta, com entrega, levantamento e dois produtos (um com opções). */
async function preparar(page: Page, perfil: Record<string, unknown> = {}) {
  await page.context().route("https://wa.me/**", (r) => r.fulfill({ body: "whatsapp" }));
  await page.goto("/l/demo");
  await expect(page.getByText("DEMO · modo local")).toBeVisible();
  await page.evaluate((extra) => {
    const k = "cardapio-db-demo";
    const db = JSON.parse(localStorage.getItem(k)!);
    Object.assign(db.establishment, {
      currency: "EUR", whatsapp: "351912345678", closedNow: false, hours: undefined,
      delivery: { enabled: true, minMinutes: 30, maxMinutes: 45, fee: 250, minOrder: 1000 },
      pickup: { enabled: true, minMinutes: 15, maxMinutes: 20 },
      ...extra,
    });
    db.offers = [];
    db.categories = [{ id: "c1", name: "Hambúrgueres", order: 1 }, { id: "c2", name: "Bebidas E2E", order: 2 }, { id: "c3", name: "Vazia E2E", order: 3 }];
    db.products = [
      { id: "ph", categoryId: "c1", name: "Clássico E2E", description: "Pão e carne", price: 800, emoji: "🍔", available: true,
        optionGroups: [{ id: "g1", name: "Ponto", min: 1, max: 1, options: [{ id: "o1", name: "Médio", price: 0 }, { id: "o2", name: "Bem passado", price: 50 }] }] },
      { id: "pa", categoryId: "c2", name: "Água E2E", description: "", price: 150, emoji: "💧", available: true },
      { id: "px", categoryId: "c2", name: "Sumo E2E", description: "", price: 200, emoji: "🧃", available: false },
    ];
    localStorage.setItem(k, JSON.stringify(db));
  }, perfil);
  await page.goto("/l/demo/pedir");
}

const hamburguer = async (page: Page) => {
  await page.getByRole("button", { name: "Escolher Clássico E2E" }).click();
  const janela = page.getByRole("dialog");
  await janela.getByLabel("Bem passado").check();
  await janela.getByLabel("Alguma observação?").fill("sem cebola");
  await janela.getByRole("button", { name: /^Adicionar/ }).click();
};

test.describe("Encomendas pelo WhatsApp (modo local)", () => {
  test("do cardápio à mensagem pronta no WhatsApp", async ({ page }) => {
    await preparar(page);
    await expect(page.getByRole("heading", { name: "Menu", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Vazia E2E" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Escolher Sumo E2E" })).toBeDisabled();
    await expect(page.getByText("Pedido mínimo para entrega: 10,00")).toBeVisible();

    await page.getByRole("button", { name: "Bebidas E2E" }).click(); // a categoria filtra
    await expect(page.getByRole("heading", { name: "Bebidas E2E" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Escolher Clássico E2E" })).toHaveCount(0);
    await page.getByRole("button", { name: "Todos" }).click();

    await page.getByLabel("Pesquisar no menu").fill("água");
    await expect(page.getByRole("button", { name: "Escolher Clássico E2E" })).toHaveCount(0);
    await page.getByLabel("Pesquisar no menu").fill("");

    await page.getByRole("button", { name: "Adicionar Água E2E" }).click(); // sem opções: entra logo
    await page.getByRole("button", { name: "Tirar Água E2E" }).click();
    await expect(page.getByRole("button", { name: /Ver saco/ })).toHaveCount(0);

    await hamburguer(page);
    await page.reload(); // o saco fica guardado
    await page.getByRole("button", { name: /Ver saco.*1 item/ }).click();
    const saco = page.getByRole("dialog", { name: "O teu saco" });
    await expect(saco.getByText("Obs.: sem cebola")).toBeVisible();

    // 8,50 não chega ao mínimo de entrega
    await expect(saco.getByRole("status")).toContainText("pedido mínimo");
    await saco.getByRole("button", { name: "Mais um Clássico E2E" }).click();

    await saco.getByLabel("O teu nome").fill("Marta *Silva*");
    await saco.getByLabel(/^Telemóvel/).fill("912 000 111");
    await expect(saco.getByRole("status")).toContainText("morada");
    await saco.getByLabel(/^Morada/).fill("Rua das Flores 10, 2.º");
    await saco.getByRole("button", { name: "Numerário" }).click();
    await saco.getByLabel(/^Troco/).fill("10");
    await expect(saco.getByRole("status")).toContainText("troco é menor");
    await saco.getByLabel(/^Troco/).fill("50");

    const enviar = saco.getByRole("link", { name: "Enviar pedido no WhatsApp" });
    const url = new URL((await enviar.getAttribute("href"))!);
    expect(url.origin + url.pathname).toBe("https://wa.me/351912345678");
    const msg = url.searchParams.get("text")!.replace(/\s/g, (c) => (c === "\n" ? c : " "));
    for (const parte of ["2× Clássico E2E", "Bem passado", "Obs.: sem cebola", "Subtotal: 17,00 €", "Taxa de entrega: 2,50 €", "*Total: 19,50 €*", "Rua das Flores 10", "Nome: Marta Silva", "Numerário (troco para 50,00 €)"]) expect(msg).toContain(parte);

    // recolha: sem taxa, sem morada
    await saco.getByRole("button", { name: "Recolher no local" }).click();
    const outra = new URL((await enviar.getAttribute("href"))!).searchParams.get("text")!;
    expect(outra).toContain("*Recolha*");
    expect(outra).not.toContain("Taxa de entrega");
    expect(outra).not.toContain("Rua das Flores");

    const aba = page.waitForEvent("popup");
    await enviar.click();
    await (await aba).close();
    await expect(page.getByRole("heading", { name: "Falta carregar em enviar" })).toBeVisible();
    await page.getByRole("button", { name: "Já enviei" }).click();
    await expect(page.getByRole("button", { name: /Ver saco/ })).toHaveCount(0);
  });

  test("loja fechada deixa ver e montar o saco, mas não enviar", async ({ page }) => {
    await preparar(page, { closedNow: true });
    await expect(page.getByText("Fechada temporariamente")).toBeVisible();
    await hamburguer(page);
    await page.getByRole("button", { name: /Ver saco/ }).click();
    await expect(page.getByRole("dialog").getByRole("status")).toContainText("fechada");
    await expect(page.getByRole("button", { name: "Enviar pedido no WhatsApp" })).toBeDisabled();
  });

  test("produto que esgota depois de estar no saco tem de ser retirado", async ({ page }) => {
    await preparar(page);
    await hamburguer(page);
    await page.evaluate(() => {
      const k = "cardapio-db-demo";
      const db = JSON.parse(localStorage.getItem(k)!);
      db.products[0].available = false;
      localStorage.setItem(k, JSON.stringify(db));
    });
    await page.reload();
    await page.getByRole("button", { name: /Ver saco/ }).click();
    await expect(page.getByText("Já não disponível")).toBeVisible();
    await expect(page.getByRole("button", { name: "Enviar pedido no WhatsApp" })).toBeDisabled();
    await page.getByRole("button", { name: "Retirar", exact: true }).click();
    await expect(page.getByText("O teu saco está vazio.")).toBeVisible();
  });

  test("numa loja do Plano 1 o endereço da loja é o cardápio; sem o plano, não há encomendas", async ({ page }) => {
    const criar = async (nome: string, plano: string) => {
      await page.goto("/admin");
      await page.getByRole("button", { name: "Nova loja" }).first().click();
      await page.locator("#ln").fill(nome);
      await page.locator("#lp").selectOption(plano);
      await page.getByRole("button", { name: "Criar loja" }).click();
      await expect(page.getByRole("heading", { name: "Loja criada" })).toBeVisible();
    };
    await criar("Zap Pedidos", "whatsapp");
    await page.goto("/l/zap-pedidos");
    await expect(page.getByRole("heading", { name: "Zap Pedidos", level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "dono" })).toBeVisible();
    await expect(page.getByRole("link", { name: "garçom" })).toHaveCount(0);
    // loja acabada de criar: nada que o dono não tenha preenchido
    await expect(page.getByText("O cardápio ainda está vazio.")).toBeVisible();
    await expect(page.getByText("Aberto")).toHaveCount(0);
    await expect(page.getByRole("searchbox")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Categorias" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Falar com a loja" })).toHaveCount(0);

    await criar("So Mesa", "mesa");
    await page.goto("/l/so-mesa/pedir");
    await expect(page.getByText("As encomendas não estão ativas")).toBeVisible();
  });

  test("o dono encontra o link do cardápio no perfil, com QR e cartaz", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await preparar(page);
    await page.goto("/l/demo/dono/perfil");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    const caixa = page.getByRole("region", { name: "Link do cardápio" });
    const url = await caixa.getByLabel("Endereço do cardápio").inputValue();
    expect(url).toMatch(/^http.*\/l\/demo\/pedir$/);
    await caixa.getByRole("button", { name: "Copiar link" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
    await expect(caixa.getByRole("link", { name: "Partilhar no WhatsApp" })).toHaveAttribute("href", new RegExp(encodeURIComponent(url)));
    await caixa.getByRole("link", { name: "QR code e cartaz" }).click();
    await expect(page.getByRole("img", { name: "QR code do cardápio" })).toBeVisible();
    const baixa = page.waitForEvent("download");
    await page.getByRole("button", { name: "Baixar imagem" }).click();
    expect((await baixa).suggestedFilename()).toBe("qr-cardapio-demo.png");
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("img", { name: "QR code do cartaz" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Imprimir cartaz" })).toBeHidden();
  });
});
