import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { chaveLinha, limpaEscolhas, textoOpcoes } from "../src/lib/opcoes";

const MESA_1 = "/l/demo/mesa/demo-mesa-1-4f9a2c71e08b35d6";

const BURGER = {
  id: "pe2e", categoryId: "c1", name: "Burger E2E", description: "Com opções", price: 890, emoji: "🍔", available: true,
  optionGroups: [
    { id: "g1", name: "Ponto da carne", min: 1, max: 1, options: [{ id: "a", name: "Mal passado", price: 0 }, { id: "b", name: "Médio", price: 0 }] },
    { id: "g2", name: "Extras", min: 0, options: [{ id: "c", name: "Bacon", price: 100 }, { id: "d", name: "Queijo extra", price: 80 }] },
  ],
};

/** Acrescenta o produto de teste à loja demo (modo local), na primeira categoria. */
async function prepararDemo(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto("/l/demo");
  await expect(page.getByText("DEMO · modo local")).toBeVisible();
  await page.evaluate((produto) => {
    const k = "cardapio-db-demo";
    const db = JSON.parse(localStorage.getItem(k)!);
    db.products.push(produto);
    localStorage.setItem(k, JSON.stringify(db));
  }, BURGER);
  return page;
}

async function entrar(page: Page, rota: string, papel: "garçom" | "dono") {
  await page.goto(rota);
  await expect(page.getByRole("heading", { name: `Entrar como ${papel}` })).toBeVisible();
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

test.describe("Linhas da sacola com opções (funções puras)", () => {
  test("mesmas escolhas juntam-se, escolhas diferentes ficam à parte", () => {
    expect(chaveLinha("p1")).toBe("p1");
    expect(chaveLinha("p1", {})).toBe("p1");
    expect(chaveLinha("p1", { g: [] })).toBe("p1");
    expect(chaveLinha("p1", { g1: ["a"], g2: ["c", "d"] })).toBe(chaveLinha("p1", { g2: ["d", "c"], g1: ["a"] }));
    expect(chaveLinha("p1", { g1: ["a"] })).not.toBe(chaveLinha("p1", { g1: ["b"] }));
    expect(chaveLinha("p1", { g1: ["a"] })).not.toBe(chaveLinha("p2", { g1: ["a"] }));
  });

  test("limpar escolhas vazias e texto das opções", () => {
    expect(limpaEscolhas({ g1: [], g2: ["c"] })).toEqual({ g2: ["c"] });
    expect(limpaEscolhas({ g1: [] })).toBeUndefined();
    expect(limpaEscolhas(undefined)).toBeUndefined();
    expect(textoOpcoes([{ grupo: "Ponto", opcao: "Médio", preco: 0 }, { grupo: "Extras", opcao: "Bacon", preco: 100 }])).toBe("Médio · + Bacon");
    expect(textoOpcoes(undefined)).toBe("");
    expect(textoOpcoes(null)).toBe("");
  });
});

test.describe("Escolher opções à mesa (modo local)", () => {
  test("o cliente escolhe, o preço soma os extras e o garçom vê as escolhas", async ({ context }) => {
    const base = await prepararDemo(context);
    const cliente = await context.newPage();
    const garcom = base;

    await cliente.goto(MESA_1);
    await cliente.getByLabel("O seu nome").fill("Cliente opções");
    await cliente.getByRole("button", { name: "Entrar na mesa" }).click();
    await entrar(garcom, "/l/demo/garcom", "garçom");
    await garcom.getByRole("link", { name: "Abrir Mesa 1" }).click();
    await garcom.getByRole("button", { name: "Aprovar" }).click();

    // um produto com opções abre a janela de escolha em vez de somar logo
    await cliente.getByRole("button", { name: "Escolher Burger E2E" }).click();
    const janela = cliente.getByRole("dialog", { name: "Burger E2E" });
    await expect(janela).toContainText("Obrigatório");
    const adicionar = janela.getByRole("button", { name: /^Adicionar/ });
    await expect(adicionar).toBeDisabled(); // falta o ponto da carne
    await expect(janela.getByRole("status")).toContainText("Ponto da carne: escolha uma opção.");

    await janela.getByLabel("Médio").check();
    await expect(adicionar).toContainText("8,90");
    await janela.getByLabel("Bacon").check();
    await expect(adicionar).toContainText("9,90");
    await adicionar.click();

    // a mesma escolha outra vez junta-se; uma escolha diferente fica à parte
    await cliente.getByRole("button", { name: "Escolher Burger E2E" }).click();
    await janela.getByLabel("Médio").check();
    await janela.getByLabel("Bacon").check();
    await janela.getByRole("button", { name: /^Adicionar/ }).click();
    await cliente.getByRole("button", { name: "Escolher Burger E2E" }).click();
    await janela.getByLabel("Mal passado").check();
    await janela.getByRole("button", { name: /^Adicionar/ }).click();
    await expect(cliente.getByText("3 no pedido")).toBeVisible();

    await cliente.getByRole("button", { name: /Ver pedido/ }).click();
    const opcoes = cliente.getByTestId("opcoes");
    await expect(opcoes).toHaveCount(2);
    await expect(opcoes.nth(0)).toHaveText("Médio · + Bacon");
    await expect(opcoes.nth(1)).toHaveText("Mal passado");
    // 2 x 9,90 + 1 x 8,90 = 28,70
    await expect(cliente.getByText("28,70")).toBeVisible();

    await cliente.getByRole("button", { name: "Enviar pedido ao garçom" }).click();
    await expect(cliente.getByText("Pedido enviado ao garçom")).toBeVisible();
    await expect(cliente.getByText("Médio · + Bacon")).toBeVisible();

    await expect(garcom.getByText("Médio · + Bacon")).toBeVisible();
    await expect(garcom.getByText("Mal passado")).toBeVisible();
    await expect(garcom.getByText("28,70").first()).toBeVisible();
  });

  test("o garçom lança um pedido com opções", async ({ context }) => {
    const garcom = await prepararDemo(context);
    await entrar(garcom, "/l/demo/garcom", "garçom");
    await garcom.getByRole("link", { name: "Abrir Mesa 3" }).click();
    await garcom.getByRole("button", { name: "Lançar pedido" }).first().click();
    await garcom.getByRole("button", { name: "Escolher Burger E2E" }).click();

    const janela = garcom.getByRole("dialog", { name: "Burger E2E" });
    await janela.getByLabel("Médio").check();
    await janela.getByLabel("Queijo extra").check();
    await janela.getByRole("button", { name: /^Adicionar/ }).click();

    const lancar = garcom.getByRole("dialog", { name: /Lançar pedido/ });
    await expect(lancar).toContainText("Médio · + Queijo extra");
    await lancar.getByRole("button", { name: /Lançar pedido ·/ }).click();
    await expect(garcom.getByText("Pedido lançado")).toBeVisible();
    await expect(garcom.getByText("Médio · + Queijo extra")).toBeVisible();
    await expect(garcom.getByText("9,70").first()).toBeVisible(); // 8,90 + 0,80
  });
});
