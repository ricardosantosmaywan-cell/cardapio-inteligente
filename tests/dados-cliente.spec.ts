import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { dadosDoCliente } from "../src/lib/dados-cliente";

test("a lista de dados acompanha o plano e o país", () => {
  expect(dadosDoCliente("whatsapp", "EUR")).toContain("NIF");
  expect(dadosDoCliente("whatsapp", "EUR")).not.toContain("Número de mesas");
  expect(dadosDoCliente("mesa", "BRL")).toContain("CNPJ ou CPF");
  expect(dadosDoCliente("mesa", "BRL")).not.toContain("Taxa de entrega");
});

test("a documentação do cliente tem a mesma lista que o botão", () => {
  expect(readFileSync("docs/DOCUMENTACAO-CLIENTE.md", "utf8")).toContain(dadosDoCliente("completo", "EUR"));
});

test("o botão mostra a lista em Nova loja, Loja criada e na ficha", async ({ page }) => {
  await page.goto("/admin");
  await page.getByRole("button", { name: "Nova loja" }).first().click();
  const botao = page.getByRole("button", { name: "Dados a pedir ao cliente" });
  const lista = page.getByRole("region", { name: "Dados a pedir ao cliente" });
  await botao.click();
  await expect(lista).toContainText("Número de mesas");
  await page.locator("#lp").selectOption("whatsapp");
  await expect(lista).toContainText("Taxa de entrega");
  await expect(lista).not.toContainText("Número de mesas");

  await page.locator("#ln").fill("Loja Lista");
  await page.getByRole("button", { name: "Criar loja" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Dados a pedir ao cliente" }).click();
  await expect(lista).toContainText("Taxa de entrega");
  await page.getByRole("button", { name: "Concluir" }).click();

  await page.getByRole("button", { name: "Abrir a ficha de Loja Lista" }).click();
  await botao.click();
  await expect(lista).toContainText("NIF");
});
