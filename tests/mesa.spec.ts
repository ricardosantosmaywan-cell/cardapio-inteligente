import { expect, test, type Page } from "@playwright/test";

const MESA_1 = "/l/demo/mesa/demo-mesa-1-4f9a2c71e08b35d6";

/** Entra na área indicada com o login simulado do modo local. */
async function entrar(page: Page, rota: string, papel: "garçom" | "dono") {
  await page.goto(rota);
  await expect(page.getByRole("heading", { name: `Entrar como ${papel}` })).toBeVisible();
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

test.describe("Pedido à mesa (modo local)", () => {
  test("cliente entra, garçom aprova, cliente pede e o garçom entrega", async ({ context }) => {
    const cliente = await context.newPage();
    const garcom = await context.newPage();

    // 1. O cliente lê o QR da Mesa 1 e pede para entrar
    await cliente.goto(MESA_1);
    await cliente.getByLabel("O seu nome").fill("Teste E2E");
    await cliente.getByRole("button", { name: "Entrar na mesa" }).click();
    await expect(cliente.getByRole("heading", { name: "Aguardando o garçom" })).toBeVisible();

    // 2. O garçom vê a mesa e aprova
    await entrar(garcom, "/l/demo/garcom", "garçom");
    await garcom.getByRole("link", { name: "Abrir Mesa 1" }).click();
    await expect(garcom.getByText("Teste E2E quer entrar na mesa")).toBeVisible();
    await garcom.getByRole("button", { name: "Aprovar" }).click();

    // 3. O cliente aprovado vê o cardápio e envia um pedido
    await cliente.getByRole("button", { name: "Adicionar Pastéis de bacalhau" }).click();
    await cliente.getByRole("button", { name: /Ver pedido/ }).click();
    await cliente.getByRole("button", { name: "Enviar pedido ao garçom" }).click();
    await expect(cliente.getByText("Pedido enviado ao garçom")).toBeVisible();
    await expect(cliente.getByText("Enviado", { exact: true })).toBeVisible();

    // 4. O pedido chega ao garçom, que o marca como visto e depois como entregue
    await garcom.getByRole("button", { name: "Marcar visto" }).click();
    await expect(cliente.getByText("Visto pelo garçom")).toBeVisible();
    await garcom.getByRole("button", { name: "Entregar tudo" }).click();
    await expect(cliente.getByText("Entregue", { exact: true })).toBeVisible();
  });

  test("QR inválido não dá acesso à mesa", async ({ page }) => {
    await page.goto("/l/demo/mesa/token-que-nao-existe");
    await expect(page.getByRole("heading", { name: "QR não reconhecido" })).toBeVisible();
  });
});
