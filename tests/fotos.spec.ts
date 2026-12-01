import { expect, test } from "@playwright/test";
import { caminhoDeUrl, caminhoFoto, ehDataUrl, ehFotoDoArmazenamento, extensaoDeMime, lerDataUrl } from "../src/lib/foto-url";

// PNG de 1x1 pixel
const PNG_1X1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test.describe("Endereços das fotos (funções puras)", () => {
  const URL = "https://abc.supabase.co/storage/v1/object/public/fotos/maltafood/1234-abcd.jpg";

  test("caminho no armazenamento a partir do endereço público", () => {
    expect(caminhoDeUrl(URL)).toBe("maltafood/1234-abcd.jpg");
    expect(caminhoDeUrl(`${URL}?t=123`)).toBe("maltafood/1234-abcd.jpg");
    expect(caminhoDeUrl("https://abc.supabase.co/storage/v1/object/public/fotos/loja/com%20espaco.jpg")).toBe("loja/com espaco.jpg");
  });

  test("o que não é do nosso armazenamento não tem caminho", () => {
    expect(caminhoDeUrl(undefined)).toBeNull();
    expect(caminhoDeUrl("")).toBeNull();
    expect(caminhoDeUrl("data:image/jpeg;base64,AAAA")).toBeNull();
    expect(caminhoDeUrl("https://exemplo.com/foto.jpg")).toBeNull();
    expect(caminhoDeUrl("https://abc.supabase.co/storage/v1/object/public/outro-bucket/x.jpg")).toBeNull();
    expect(ehFotoDoArmazenamento(URL)).toBe(true);
    expect(ehFotoDoArmazenamento("data:image/jpeg;base64,AAAA")).toBe(false);
  });

  test("caminho de uma foto nova fica na pasta da loja", () => {
    expect(caminhoFoto("maltafood", "abc")).toBe("maltafood/abc.jpg");
  });

  test("data URL: reconhece, lê e recusa o que não é imagem aceite", () => {
    const ok = `data:image/png;base64,${PNG_1X1.toString("base64")}`;
    expect(ehDataUrl(ok)).toBe(true);
    expect(ehDataUrl("data:text/html;base64,PGgxPg==")).toBe(false);
    expect(ehDataUrl("data:image/svg+xml;base64,PHN2Zz4=")).toBe(false); // SVG pode levar scripts: não aceitamos
    expect(ehDataUrl(undefined)).toBe(false);
    const lida = lerDataUrl(ok);
    expect(lida?.mime).toBe("image/png");
    expect(Buffer.from(lida!.bytes).equals(PNG_1X1)).toBe(true);
    expect(lerDataUrl("data:image/gif;base64,R0lGOD")).toBeNull();
    expect(lerDataUrl("não é uma data url")).toBeNull();
    expect(extensaoDeMime("image/png")).toBe("png");
    expect(extensaoDeMime("image/webp")).toBe("webp");
    expect(extensaoDeMime("image/jpeg")).toBe("jpg");
  });
});

test.describe("Foto do produto e da oferta (modo local)", () => {
  async function entrarDono(page: import("@playwright/test").Page) {
    await page.goto("/l/demo/dono");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
  }

  test("enviar, guardar, recarregar e remover a foto de um produto", async ({ page }) => {
    await entrarDono(page);
    await page.getByRole("button", { name: "Novo produto" }).click();
    await page.locator("#pn").fill("Produto com foto");
    await page.locator("#pp").fill("9,90");
    await page.locator("input[type=file]").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG_1X1 });

    const modal = page.getByRole("dialog", { name: "Novo produto" });
    await expect(modal.locator("img")).toBeVisible();
    await expect(modal.getByRole("button", { name: "Remover foto" })).toBeVisible();
    await modal.getByRole("button", { name: "Salvar", exact: true }).click();

    const linha = page.getByRole("row", { name: /Produto com foto/ });
    await expect(linha.locator("img")).toHaveAttribute("src", /^data:image\/jpeg;base64,/); // modo local: continua a ser data URL

    await page.reload();
    await expect(page.getByRole("row", { name: /Produto com foto/ }).locator("img")).toBeVisible();

    // tirar a foto
    await page.getByRole("row", { name: /Produto com foto/ }).getByRole("button", { name: "Editar" }).click();
    await page.getByRole("button", { name: "Remover foto" }).click();
    await expect(page.getByRole("button", { name: "Remover foto" })).toHaveCount(0);
    await page.getByRole("dialog").getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByRole("row", { name: /Produto com foto/ }).locator("img")).toHaveCount(0);
  });

  test("a foto escolhida e depois descartada não fica guardada", async ({ page }) => {
    await entrarDono(page);
    await page.getByRole("button", { name: "Novo produto" }).click();
    await page.locator("#pn").fill("Produto descartado");
    await page.locator("input[type=file]").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: PNG_1X1 });
    await expect(page.getByRole("dialog").locator("img")).toBeVisible();
    await page.getByRole("button", { name: "Fechar" }).click();
    await expect(page.getByText("Produto descartado")).toHaveCount(0);
  });

  test("enviar a imagem de uma oferta", async ({ page }) => {
    await entrarDono(page);
    await page.goto("/l/demo/dono/ofertas");
    await page.getByRole("button", { name: "Nova oferta" }).click();
    await page.locator("#ot").fill("Oferta com imagem");
    await page.locator("#op").fill("5,00");
    await page.locator("#on").fill("8,00");
    await page.locator("input[type=file]").setInputFiles({ name: "oferta.png", mimeType: "image/png", buffer: PNG_1X1 });
    await expect(page.getByLabel("Pré-visualização").locator("img")).toBeVisible();
    await page.getByRole("button", { name: "Salvar oferta" }).click();
    await expect(page.locator(".card", { hasText: "Oferta com imagem" }).locator("img")).toBeVisible();
  });
});
