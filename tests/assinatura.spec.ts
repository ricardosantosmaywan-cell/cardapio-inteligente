import { expect, test } from "@playwright/test";
import {
  completaDia, dataValida, diasAtraso, diasEntre, formatValor, hojeISO, parseValor, proximoVencimento, situacao, textoVencimento, validaAssinatura,
} from "../src/lib/assinatura";

test.describe("Datas e situação da assinatura (funções puras)", () => {
  test("datas válidas e inválidas", () => {
    expect(dataValida("2026-12-05")).toBe(true);
    expect(dataValida("2028-02-29")).toBe(true); // ano bissexto
    expect(dataValida("2026-02-29")).toBe(false);
    expect(dataValida("2026-02-30")).toBe(false);
    expect(dataValida("2026-13-01")).toBe(false);
    expect(dataValida("05/12/2026")).toBe(false);
    expect(dataValida(null)).toBe(false);
  });

  test("situação: sem vencimento, em dia, a vencer, em atraso", () => {
    const hoje = "2026-12-10";
    expect(situacao(null, hoje)).toBe("sem");
    expect(situacao("2026-12-30", hoje)).toBe("ok");
    expect(situacao("2026-12-17", hoje)).toBe("breve"); // 7 dias: ainda conta como a vencer
    expect(situacao("2026-12-18", hoje)).toBe("ok"); // 8 dias
    expect(situacao("2026-12-10", hoje)).toBe("breve"); // vence hoje
    expect(situacao("2026-12-09", hoje)).toBe("atraso");
  });

  test("dias de atraso e texto", () => {
    expect(diasAtraso("2026-12-05", "2026-12-10")).toBe(5);
    expect(diasAtraso("2026-12-15", "2026-12-10")).toBe(0);
    expect(textoVencimento("2026-12-05", "2026-12-10")).toBe("5 dias em atraso");
    expect(textoVencimento("2026-12-09", "2026-12-10")).toBe("1 dia em atraso");
    expect(textoVencimento("2026-12-10", "2026-12-10")).toBe("vence hoje");
    expect(textoVencimento("2026-12-11", "2026-12-10")).toBe("vence amanhã");
    expect(textoVencimento("2026-12-13", "2026-12-10")).toBe("vence em 3 dias");
    expect(textoVencimento(null, "2026-12-10")).toBe("sem vencimento");
  });

  test("diferença de dias atravessa meses e anos", () => {
    expect(diasEntre("2026-12-31", "2027-01-01")).toBe(1);
    expect(diasEntre("2027-03-01", "2027-02-01")).toBe(-28);
  });

  test("próximo vencimento mantém o dia de cobrança", () => {
    expect(proximoVencimento("2026-12-05", "mensal")).toBe("2027-01-05"); // vira o ano
    expect(proximoVencimento("2026-01-31", "mensal")).toBe("2026-02-28"); // fevereiro não tem 31
    expect(proximoVencimento("2026-02-28", "mensal", 31)).toBe("2026-03-31"); // volta ao dia 31
    expect(proximoVencimento("2028-01-31", "mensal")).toBe("2028-02-29"); // bissexto
    expect(proximoVencimento("2026-12-05", "anual")).toBe("2027-12-05");
    expect(proximoVencimento("2028-02-29", "anual")).toBe("2029-02-28");
  });

  test("valores: ler do campo e formatar", () => {
    expect(parseValor("29,90")).toBe(2990);
    expect(parseValor("29.9")).toBe(2990);
    expect(parseValor("30")).toBe(3000);
    expect(parseValor("")).toBeNull();
    expect(Number.isNaN(parseValor("abc") as number)).toBe(true);
    expect(Number.isNaN(parseValor("1,234") as number)).toBe(true);
    expect(formatValor(2990, "EUR")).toContain("29,90");
    expect(formatValor(null)).toBe("—");
  });

  test("validação recusa dados errados e aceita limpar campos", () => {
    expect(validaAssinatura({ vence: "2026-02-30" }).ok).toBe(false);
    expect(validaAssinatura({ dia: 32 }).ok).toBe(false);
    expect(validaAssinatura({ valor: -1 }).ok).toBe(false);
    expect(validaAssinatura({ valor: 12.5 }).ok).toBe(false); // centavos têm de ser inteiros
    expect(validaAssinatura({ ciclo: "semanal" }).ok).toBe(false);
    const r = validaAssinatura({ inicio: "2026-11-05", dia: 5, vence: "2026-12-05", valor: 2990, ciclo: "mensal" });
    expect(r).toEqual({ ok: true, dados: { assinatura_inicio: "2026-11-05", assinatura_dia: 5, assinatura_vence: "2026-12-05", assinatura_valor: 2990, assinatura_ciclo: "mensal" } });
    expect(validaAssinatura({ vence: null, valor: null })).toEqual({ ok: true, dados: { assinatura_vence: null, assinatura_valor: null } });
    expect(validaAssinatura({})).toEqual({ ok: true, dados: {} });
  });

  test("dia de vencimento por omissão é o dia em que assinou", () => {
    const sem = { assinatura_inicio: null, assinatura_dia: null };
    expect(completaDia({ assinatura_inicio: "2026-10-27", assinatura_dia: null }, sem)).toEqual({ assinatura_inicio: "2026-10-27", assinatura_dia: 27 });
    expect(completaDia({ assinatura_inicio: "2026-10-27" }, sem)).toEqual({ assinatura_inicio: "2026-10-27", assinatura_dia: 27 });
    // um dia escolhido à mão não é substituído
    expect(completaDia({ assinatura_inicio: "2026-10-27", assinatura_dia: 5 }, sem)).toEqual({ assinatura_inicio: "2026-10-27", assinatura_dia: 5 });
    // loja que já tem dia e só muda o valor: nada muda
    expect(completaDia({ assinatura_valor: 100 }, { assinatura_inicio: "2026-10-27", assinatura_dia: 5 })).toEqual({ assinatura_valor: 100 });
    // loja com início e sem dia: usa o início guardado
    expect(completaDia({ assinatura_valor: 100 }, { assinatura_inicio: "2026-10-27", assinatura_dia: null })).toEqual({ assinatura_valor: 100, assinatura_dia: 27 });
    // sem início não há de onde tirar o dia
    expect(completaDia({ assinatura_valor: 100 }, sem)).toEqual({ assinatura_valor: 100 });
  });

  test("hoje tem o formato certo", () => {
    expect(hojeISO(new Date(2026, 11, 1))).toBe("2026-12-01");
    expect(dataValida(hojeISO())).toBe(true);
  });
});

test("loja nova: 30 dias grátis e preço sugerido em euros e em reais", async ({ page }) => {
  await page.goto("/admin");
  await page.getByRole("button", { name: "Nova loja" }).first().click();
  await page.locator("#li").fill("2026-12-04");
  await expect(page.locator("#lv")).toHaveValue("2027-01-03");
  await expect(page.locator("#lval")).toHaveValue("49,90"); // plano Mesa
  await page.locator("#lp").selectOption("whatsapp");
  await expect(page.locator("#lval")).toHaveValue("29,90");
  await page.locator("#lp").selectOption("delivery");
  await expect(page.locator("#lval")).toHaveValue("39,90");
  await page.locator("#lp").selectOption("completo");
  await expect(page.locator("#lval")).toHaveValue("");
  await page.locator("#lp").selectOption("whatsapp");
  await page.locator("#lm").selectOption("BRL");
  await expect(page.locator("#lval")).toHaveValue("97,00");
  await page.locator("#lp").selectOption("delivery");
  await expect(page.locator("#lval")).toHaveValue("149,00");
  await page.locator("#lp").selectOption("mesa");
  await expect(page.locator("#lval")).toHaveValue("199,00");
  await page.locator("#lp").selectOption("completo");
  await expect(page.locator("#lval")).toHaveValue("");
  await page.locator("#lp").selectOption("whatsapp");
  await page.locator("#lm").selectOption("EUR");

  await page.locator("#ln").fill("Loja Gratis");
  await page.getByRole("button", { name: "Criar loja" }).click();
  await page.getByRole("button", { name: "Concluir" }).click();
  await page.getByRole("button", { name: "Abrir a ficha de Loja Gratis" }).click();
  await expect(page.locator("#fv")).toHaveValue("2027-01-03");
  await expect(page.locator("#fd")).toHaveValue("3");
  await expect(page.locator("#fval")).toHaveValue("29,90");
});
