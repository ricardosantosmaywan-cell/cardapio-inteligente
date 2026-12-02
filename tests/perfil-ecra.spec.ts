import { expect, test, type Page } from "@playwright/test";

// PNG de 1x1 pixel
const PNG_1X1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function abrirPerfil(page: Page, slug = "demo") {
  await page.goto(`/l/${slug}/dono`);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.getByRole("navigation").getByRole("link", { name: "Perfil da loja" }).click();
  await expect(page.getByRole("heading", { name: "Perfil da loja" })).toBeVisible();
}

const previa = (page: Page) => page.getByRole("region", { name: "Pré-visualização" });

test.describe("Perfil da loja (modo local)", () => {
  test("preencher, ver a pré-visualização ao vivo, guardar e recarregar", async ({ page }) => {
    await abrirPerfil(page);

    await page.locator("#perfil-whatsapp").fill("(11) 91234-5678");
    await page.locator("#perfil-morada").fill("Rua Exemplo, 10");
    await expect(previa(page)).toContainText("Rua Exemplo, 10");

    // horário: segunda das 00:00 às 23:59 copiado para todos os dias = sempre aberto (resultado que não depende da hora do teste)
    await page.getByRole("switch", { name: "Definir horário de funcionamento" }).click();
    await page.getByLabel("Segunda: abre", { exact: true }).fill("00:00");
    await page.getByLabel("Segunda: fecha", { exact: true }).fill("23:59");
    await page.getByRole("button", { name: "Copiar o horário de Segunda para todos os dias" }).click();
    await expect(previa(page)).toContainText("Aberto 24 horas");

    // "Fechar agora" manda por cima do horário
    await page.getByRole("switch", { name: "Fechar agora" }).click();
    await expect(previa(page)).toContainText("Fechada temporariamente");
    await page.getByRole("switch", { name: "Fechar agora" }).click();
    await expect(previa(page)).toContainText("Aberto 24 horas");

    // entrega e recolha
    await page.getByRole("switch", { name: "Entrega ao domicílio" }).click();
    await expect(previa(page)).toContainText("30 a 45 min");
    await expect(previa(page)).toContainText("Grátis");
    await page.getByRole("switch", { name: "Taxa de entrega grátis" }).click();
    await page.locator("#ent-taxa").fill("2,50");
    await expect(previa(page)).toContainText("2,50");
    await page.locator("#ent-minimo").fill("15,00");
    await page.getByRole("switch", { name: "Recolha no local" }).click();
    await expect(previa(page)).toContainText("20 a 30 min");

    await page.locator("#perfil-cor").fill("#0b6e8a");
    await page.getByRole("button", { name: "Salvar perfil" }).first().click();
    await expect(page.getByText("Perfil salvo")).toBeVisible();

    // a cor da loja passou a valer nos botões
    await expect(page.getByRole("button", { name: "Salvar perfil" }).first()).toHaveCSS("background-color", "rgb(11, 110, 138)");

    await page.reload();
    await expect(page.locator("#perfil-whatsapp")).toHaveValue("+55 11 91234-5678"); // guardado e mostrado já formatado
    await expect(page.locator("#perfil-morada")).toHaveValue("Rua Exemplo, 10");
    await expect(page.locator("#ent-taxa")).toHaveValue("2,50");
    await expect(page.locator("#ent-minimo")).toHaveValue("15,00");
    await expect(page.locator("#perfil-cor")).toHaveValue("#0b6e8a");
    await expect(previa(page)).toContainText("Aberto 24 horas");
  });

  test("o logótipo enviado aparece na pré-visualização e no topo", async ({ page }) => {
    await abrirPerfil(page);
    await page.locator("#perfil-logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG_1X1 });
    await expect(previa(page).locator("img")).toBeVisible();
    await page.getByRole("button", { name: "Salvar perfil" }).first().click();
    await expect(page.getByText("Perfil salvo")).toBeVisible();
    await expect(page.locator(".topbar .logo img")).toBeVisible();
    await expect(page.locator(".topbar .logo img")).toHaveAttribute("src", /^data:image\/png;base64,/); // modo local: data URL, com PNG para manter a transparência

    await page.getByRole("button", { name: "Remover logótipo" }).click();
    await page.getByRole("button", { name: "Salvar perfil" }).first().click();
    await expect(page.locator(".topbar .logo img")).toHaveCount(0);
  });

  test("recusa números e tempos inválidos, dizendo o que corrigir", async ({ page }) => {
    await abrirPerfil(page);
    await page.locator("#perfil-whatsapp").fill("123");
    await page.getByRole("button", { name: "Salvar perfil" }).first().click();
    await expect(page.locator(".alert.bad")).toContainText("Número do Brasil");

    await page.locator("#perfil-whatsapp").fill("");
    await page.getByRole("switch", { name: "Entrega ao domicílio" }).click();
    await page.locator("#ent-min").fill("60");
    await page.locator("#ent-max").fill("40");
    await page.getByRole("button", { name: "Salvar perfil" }).first().click();
    await expect(page.locator(".alert.bad")).toContainText("tempo mínimo não pode ser maior");

    await page.locator("#ent-min").fill("30");
    await page.getByRole("switch", { name: "Taxa de entrega grátis" }).click();
    await page.getByRole("button", { name: "Salvar perfil" }).first().click();
    await expect(page.locator(".alert.bad")).toContainText("informe a taxa");
  });

  test("um horário com erro não é guardado", async ({ page }) => {
    await abrirPerfil(page);
    await page.getByRole("switch", { name: "Definir horário de funcionamento" }).click();
    await page.getByLabel("Terça: abre", { exact: true }).fill("12:00");
    await page.getByLabel("Terça: fecha", { exact: true }).fill("12:00");
    await page.getByRole("button", { name: "Salvar perfil" }).first().click();
    await expect(page.locator(".alert.bad")).toContainText("Terça");
  });

  test("uma loja só com Mesa vê apenas a identidade", async ({ page }) => {
    await page.goto("/admin");
    await page.getByRole("button", { name: "Nova loja" }).first().click();
    await page.locator("#ln").fill("Loja So Mesa");
    await page.getByRole("button", { name: "Criar loja" }).click();
    await page.getByRole("button", { name: "Concluir" }).click();

    await abrirPerfil(page, "loja-so-mesa");
    await expect(page.getByRole("heading", { name: "Identidade" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Funcionamento" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Entrega e recolha" })).toHaveCount(0);
    await expect(page.locator("#perfil-whatsapp")).toHaveCount(0);
  });
});
