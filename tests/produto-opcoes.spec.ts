import { expect, test, type Page } from "@playwright/test";

const aviso = (page: Page) => page.locator(".alert.bad");

async function entrarDono(page: Page, slug: string) {
  await page.goto(`/l/${slug}/dono`);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Produtos" })).toBeVisible();
}

/** Loja em euros (Portugal), onde os alergénios são uma lista dos 14 da UE. */
async function lojaPortuguesa(page: Page, nome: string) {
  await page.goto("/admin");
  await page.getByRole("button", { name: "Nova loja" }).first().click();
  await page.locator("#ln").fill(nome);
  await page.locator("#lm").selectOption("EUR");
  await page.getByRole("button", { name: "Criar loja" }).click();
  await page.getByRole("button", { name: "Concluir" }).click();
}

/** O "Hambúrguer da Casa" do cardápio de referência. */
async function preencherHamburguer(page: Page) {
  await page.getByRole("button", { name: "Novo produto" }).first().click();
  await page.locator("#pn").fill("Hambúrguer teste");
  await page.locator("#pp").fill("8,90");

  await page.getByRole("button", { name: "Novo grupo" }).click();
  const g1 = page.getByRole("group", { name: "Grupo 1" });
  await page.getByLabel("Nome do grupo 1", { exact: true }).fill("Ponto da carne");
  await g1.getByLabel("Obrigatório").check();
  await page.locator("#gmax0").fill("1");
  await page.getByLabel("Opção 1 do grupo 1", { exact: true }).fill("Mal passado");
  await g1.getByRole("button", { name: "+ Opção" }).click();
  await page.getByLabel("Opção 2 do grupo 1", { exact: true }).fill("Médio");
  await g1.getByRole("button", { name: "+ Opção" }).click();
  await page.getByLabel("Opção 3 do grupo 1", { exact: true }).fill("Bem passado");

  await page.getByRole("button", { name: "Novo grupo" }).click();
  const g2 = page.getByRole("group", { name: "Grupo 2" });
  await page.getByLabel("Nome do grupo 2", { exact: true }).fill("Extras");
  await page.getByLabel("Opção 1 do grupo 2", { exact: true }).fill("Bacon");
  await page.getByLabel("Preço extra da opção 1 do grupo 2", { exact: true }).fill("1,00");
  await g2.getByRole("button", { name: "+ Opção" }).click();
  await page.getByLabel("Opção 2 do grupo 2", { exact: true }).fill("Queijo extra");
  await page.getByLabel("Preço extra da opção 2 do grupo 2", { exact: true }).fill("0,80");
}

test.describe("Opções, alergénios e destaque do produto (modo local)", () => {
  test("criar o hambúrguer de referência, guardar e reabrir", async ({ page }) => {
    await lojaPortuguesa(page, "Loja Opcoes");
    await entrarDono(page, "loja-opcoes");
    await preencherHamburguer(page);

    // a descrição de cada grupo, ao vivo
    const g1 = page.getByRole("group", { name: "Grupo 1" });
    await expect(g1).toContainText("Escolha 1 opção · Obrigatório");
    await expect(page.getByRole("group", { name: "Grupo 2" })).toContainText("Escolha quantas quiser");

    // alergénios (Portugal: lista dos 14), nota e destaque
    await page.getByLabel("Glúten", { exact: true }).check();
    await page.getByLabel("Leite", { exact: true }).check();
    await page.getByLabel("Mostarda", { exact: true }).check();
    await page.locator("#pal").fill("Pode conter vestígios de frutos de casca rija");
    await page.getByLabel(/Mais pedidos/).check();
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByText("Produto salvo")).toBeVisible();

    const linha = page.getByRole("row", { name: /Hambúrguer teste/ });
    await expect(linha).toContainText("2 grupos de opções");
    await expect(linha).toContainText("Mais pedidos");
    await expect(linha).toContainText("Alergénios");

    // tudo continua lá depois de recarregar
    await page.reload();
    await page.getByRole("row", { name: /Hambúrguer teste/ }).getByRole("button", { name: "Editar" }).click();
    await expect(page.getByLabel("Nome do grupo 1", { exact: true })).toHaveValue("Ponto da carne");
    await expect(page.locator("#gmax0")).toHaveValue("1");
    await expect(page.getByLabel("Opção 3 do grupo 1", { exact: true })).toHaveValue("Bem passado");
    await expect(page.getByLabel("Nome do grupo 2", { exact: true })).toHaveValue("Extras");
    await expect(page.locator("#gmax1")).toHaveValue(""); // sem limite
    await expect(page.getByLabel("Preço extra da opção 1 do grupo 2", { exact: true })).toHaveValue("1,00");
    await expect(page.getByLabel("Preço extra da opção 2 do grupo 2", { exact: true })).toHaveValue("0,80");
    await expect(page.getByLabel("Glúten", { exact: true })).toBeChecked();
    await expect(page.getByLabel("Crustáceos", { exact: true })).not.toBeChecked();
    await expect(page.getByLabel(/Mais pedidos/)).toBeChecked();
    await expect(page.locator("#pal")).toHaveValue("Pode conter vestígios de frutos de casca rija");
  });

  test("recusa grupos com erros, dizendo o que corrigir", async ({ page }) => {
    await lojaPortuguesa(page, "Loja Erros");
    await entrarDono(page, "loja-erros");
    await page.getByRole("button", { name: "Novo produto" }).first().click();
    await page.locator("#pn").fill("Produto com erro");
    await page.locator("#pp").fill("5,00");

    // grupo sem nome
    await page.getByRole("button", { name: "Novo grupo" }).click();
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(aviso(page)).toContainText("nome a cada grupo");

    // opção sem nome
    await page.getByLabel("Nome do grupo 1", { exact: true }).fill("Extras");
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(aviso(page)).toContainText("nome a cada opção");

    // preço que não é número
    await page.getByLabel("Opção 1 do grupo 1", { exact: true }).fill("Bacon");
    await page.getByLabel("Preço extra da opção 1 do grupo 1", { exact: true }).fill("abc");
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(aviso(page)).toContainText("preço inválido");
    await page.getByLabel("Preço extra da opção 1 do grupo 1", { exact: true }).fill("1,00");

    // máximo maior que o número de opções
    await page.locator("#gmax0").fill("3");
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(aviso(page)).toContainText("máximo (3)");
    await page.locator("#gmax0").fill("");

    // dois grupos com o mesmo nome
    await page.getByRole("button", { name: "Novo grupo" }).click();
    await page.getByLabel("Nome do grupo 2", { exact: true }).fill("extras");
    await page.getByLabel("Opção 1 do grupo 2", { exact: true }).fill("Queijo");
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(aviso(page)).toContainText("dois grupos");

    // corrigido, guarda
    await page.getByLabel("Nome do grupo 2", { exact: true }).fill("Molhos");
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByText("Produto salvo")).toBeVisible();
  });

  test("copiar os grupos de outro produto, remover e reordenar", async ({ page }) => {
    await lojaPortuguesa(page, "Loja Copia");
    await entrarDono(page, "loja-copia");
    await preencherHamburguer(page);
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByText("Produto salvo")).toBeVisible();

    await page.getByRole("button", { name: "Novo produto" }).first().click();
    await page.locator("#pn").fill("Cheeseburger");
    await page.locator("#pp").fill("10,50");
    await page.getByLabel("Copiar grupos de outro produto").selectOption({ label: "Hambúrguer teste" });
    await page.getByRole("button", { name: "Copiar", exact: true }).click();
    await expect(page.getByLabel("Nome do grupo 1", { exact: true })).toHaveValue("Ponto da carne");
    await expect(page.getByLabel("Nome do grupo 2", { exact: true })).toHaveValue("Extras");

    // reordenar: Extras sobe para o primeiro lugar
    await page.getByRole("button", { name: "Subir o grupo 2" }).click();
    await expect(page.getByLabel("Nome do grupo 1", { exact: true })).toHaveValue("Extras");
    // remover uma opção e um grupo
    await page.getByRole("button", { name: "Remover a opção 2 do grupo 1" }).click();
    await expect(page.getByLabel("Opção 2 do grupo 1", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Remover o grupo 2" }).click();
    await expect(page.getByLabel("Nome do grupo 2", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByText("Produto salvo")).toBeVisible();

    // o original não mudou (a cópia é independente)
    await expect(page.getByRole("row", { name: /Hambúrguer teste/ })).toContainText("2 grupos de opções");
    await expect(page.getByRole("row", { name: /Cheeseburger/ })).toContainText("1 grupo de opções");
  });

  test("no Brasil o alerta de alérgenos é um campo de texto, sem lista", async ({ page }) => {
    await entrarDono(page, "demo"); // a loja de demonstração é em reais
    await page.getByRole("button", { name: "Novo produto" }).first().click();
    await expect(page.getByText("Alerta de alérgenos")).toBeVisible();
    await expect(page.getByLabel("Glúten", { exact: true })).toHaveCount(0);
    await expect(page.locator("#pal")).toBeVisible();
  });

  test("o cliente à mesa vê o alerta do produto", async ({ context }) => {
    const garcom = await context.newPage();
    const cliente = await context.newPage();

    await entrarDono(garcom, "demo");
    await garcom.getByRole("button", { name: "Novo produto" }).first().click();
    await garcom.locator("#pn").fill("Prato com alerta");
    await garcom.locator("#pp").fill("12,00");
    await garcom.locator("#pal").fill("Contém glúten e leite");
    await garcom.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(garcom.getByText("Produto salvo")).toBeVisible();

    await cliente.goto("/l/demo/mesa/demo-mesa-1-4f9a2c71e08b35d6");
    await cliente.getByLabel("O seu nome").fill("Cliente teste");
    await cliente.getByRole("button", { name: "Entrar na mesa" }).click();
    await garcom.goto("/l/demo/garcom");
    await garcom.getByRole("link", { name: "Abrir Mesa 1" }).click();
    await garcom.getByRole("button", { name: "Aprovar" }).click();

    // o produto novo fica na primeira categoria (Entradas), a que o cliente vê logo
    await expect(cliente.getByText("Prato com alerta")).toBeVisible();
    await expect(cliente.getByTestId("alergenos").filter({ hasText: "Contém glúten e leite" })).toBeVisible();
  });

  test("a oferta mostra quanto o cliente poupa", async ({ page }) => {
    await entrarDono(page, "demo");
    await page.goto("/l/demo/dono/ofertas");
    await page.getByRole("button", { name: "Nova oferta" }).click();
    await page.locator("#ot").fill("Combo da casa");
    await page.locator("#op").fill("12,10");
    await page.locator("#on").fill("14,20");
    await page.getByRole("button", { name: "Salvar oferta" }).click();
    await expect(page.locator(".card", { hasText: "Combo da casa" })).toContainText("Poupa");
    await expect(page.locator(".card", { hasText: "Combo da casa" })).toContainText("2,10");
  });
});
