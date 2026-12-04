import { expect, test, type Page } from "@playwright/test";
import { formatData, hojeISO, proximoVencimento } from "../src/lib/assinatura";

/** Data daqui a `dias` dias (negativo = no passado), no formato AAAA-MM-DD. */
const em = (dias: number) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return hojeISO(d);
};

async function criarLoja(page: Page, o: { nome: string; inicio: string; vence: string; valor?: string }) {
  await page.getByRole("button", { name: "Nova loja" }).first().click();
  await page.locator("#ln").fill(o.nome);
  await page.locator("#li").fill(o.inicio);
  await page.locator("#lv").fill(o.vence);
  if (o.valor) await page.locator("#lval").fill(o.valor);
  await page.getByRole("button", { name: "Criar loja" }).click();
  await expect(page.getByRole("heading", { name: "Loja criada" })).toBeVisible();
  await page.getByRole("button", { name: "Concluir" }).click();
}

async function criarVarias(page: Page) {
  await page.goto("/admin");
  await criarLoja(page, { nome: "Loja Atrasada", inicio: em(-35), vence: em(-5), valor: "29,90" });
  await criarLoja(page, { nome: "Loja Breve", inicio: em(-27), vence: em(3) });
  await criarLoja(page, { nome: "Loja Em Dia", inicio: em(-10), vence: em(20) });
  await criarLoja(page, { nome: "Loja Sem Data", inicio: "", vence: "" });
}

const linhas = (page: Page) => page.getByRole("list", { name: "Lojas", exact: true }).getByRole("listitem");
const abrir = (page: Page, nome: string) => page.getByRole("button", { name: `Abrir a ficha de ${nome}` }).click();
const detalhe = (page: Page, nome: string) => page.getByRole("region", { name: nome, exact: true });

test.describe("Lista de lojas com a assinatura (modo local)", () => {
  test("mostra datas, situação e resumo, com a mais urgente primeiro", async ({ page }) => {
    await criarVarias(page);

    const resumo = page.getByRole("group", { name: "Resumo das assinaturas" });
    await expect(resumo.getByRole("button", { name: /Vencem em 7 dias/ })).toContainText("1");
    await expect(resumo.getByRole("button", { name: /Em atraso/ })).toContainText("1");
    await expect(resumo.getByRole("button", { name: /Sem vencimento/ })).toContainText("1");

    const item = (nome: string) => linhas(page).filter({ hasText: nome });
    await expect(item("Loja Atrasada").getByText("5 dias em atraso")).toBeVisible();
    await expect(item("Loja Breve").getByText("vence em 3 dias")).toBeVisible();
    await expect(item("Loja Em Dia").getByText("vence em 20 dias")).toBeVisible();

    // ao escolher a loja aparecem as informações dela
    await abrir(page, "Loja Atrasada");
    const atrasada = detalhe(page, "Loja Atrasada");
    await expect(atrasada).toContainText(formatData(em(-5), "EUR"));
    await expect(atrasada).toContainText(formatData(em(-35), "EUR")); // data em que assinou
    await expect(atrasada).toContainText("29,90");
    await page.goBack();
    await expect(resumo).toBeVisible();

    // ordem por vencimento: atraso, breve, em dia, e as sem data no fim
    const ordem = (await linhas(page).allInnerTexts()).map((t) => ["Loja Atrasada", "Loja Breve", "Loja Em Dia", "Loja Sem Data"].find((n) => t.includes(n)));
    expect(ordem.filter(Boolean)).toEqual(["Loja Atrasada", "Loja Breve", "Loja Em Dia", "Loja Sem Data"]);
  });

  test("filtra por situação, por plano e pelo resumo", async ({ page }) => {
    await criarVarias(page);

    await page.locator("#fs").selectOption("atraso");
    await expect(linhas(page)).toHaveCount(1);
    await expect(linhas(page).first()).toContainText("Loja Atrasada");

    await page.locator("#fs").selectOption("todas");
    await page.getByRole("group", { name: "Resumo das assinaturas" }).getByRole("button", { name: /Vencem em 7 dias/ }).click();
    await expect(linhas(page)).toHaveCount(1);
    await expect(linhas(page).first()).toContainText("Loja Breve");

    await page.locator("#fs").selectOption("todas");
    await page.locator("#fp").selectOption("whatsapp");
    await expect(page.getByText("Nenhuma loja com estes filtros.")).toBeVisible();

    await page.locator("#fp").selectOption("todos");
    await page.locator("#fb").fill("em dia");
    await expect(linhas(page)).toHaveCount(1);
  });

  test("a ficha regista pagamento, edita a assinatura e guarda notas e histórico", async ({ page }) => {
    await criarVarias(page);
    await abrir(page, "Loja Atrasada");
    const ficha = detalhe(page, "Loja Atrasada");
    await expect(ficha.locator("#fv")).toHaveValue(em(-5));

    // registar pagamento: pede confirmação e avança um mês mantendo o dia
    // o vencimento (entrada + 30 dias grátis) passa a ser o dia de cobrança
    const esperado = proximoVencimento(em(-5), "mensal", Number(em(-5).slice(8, 10)));
    await ficha.getByRole("button", { name: "Registar pagamento" }).click();
    await expect(ficha.getByText(formatData(esperado, "EUR"), { exact: false }).first()).toBeVisible();
    await ficha.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.getByText("Pagamento registado").first()).toBeVisible();
    await expect(ficha.locator("#fv")).toHaveValue(esperado);
    await expect(ficha.getByRole("region", { name: "Histórico" })).toContainText("Pagamento registado");

    // editar o valor
    await ficha.locator("#fval").fill("49,90");
    await ficha.getByRole("button", { name: "Salvar assinatura" }).click();
    await expect(ficha.getByRole("region", { name: "Histórico" })).toContainText("Valor");

    // um valor que não é número é recusado
    await ficha.locator("#fval").fill("abc");
    await ficha.getByRole("button", { name: "Salvar assinatura" }).click();
    await expect(ficha.getByRole("alert")).toContainText("Valor inválido");
    await ficha.locator("#fval").fill("49,90");

    // contacto e nota
    await ficha.locator("#cn").fill("Zé da Loja");
    await ficha.locator("#ct").fill("912345678");
    await ficha.getByRole("button", { name: "Salvar contacto" }).click();
    await ficha.locator("#nt").fill("Paga por transferência; ligar na segunda.");
    await ficha.getByRole("button", { name: "Adicionar nota" }).click();
    await expect(ficha.getByRole("region", { name: "Notas internas" })).toContainText("Paga por transferência");

    // na lista já não está em atraso e o valor mudou
    await expect(linhas(page).filter({ hasText: "Loja Atrasada" })).not.toContainText("em atraso");
    await expect(ficha).toContainText("49,90");

    // tudo continua lá depois de recarregar, com a mesma loja aberta
    await page.reload();
    const de_novo = detalhe(page, "Loja Atrasada");
    await expect(de_novo.locator("#cn")).toHaveValue("Zé da Loja");
    await expect(de_novo.getByRole("region", { name: "Notas internas" })).toContainText("Paga por transferência");
    await expect(de_novo.getByRole("region", { name: "Histórico" })).toContainText("Contacto atualizado");
  });

  test("sem vencimento não dá para registar pagamento", async ({ page }) => {
    await criarVarias(page);
    await abrir(page, "Loja Sem Data");
    const ficha = detalhe(page, "Loja Sem Data");
    await expect(ficha.getByRole("button", { name: "Registar pagamento" })).toBeDisabled();
    await expect(ficha.getByText("Defina o próximo vencimento")).toBeVisible();
  });
});
