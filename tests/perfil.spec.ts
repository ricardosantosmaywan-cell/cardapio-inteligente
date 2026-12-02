import { expect, test } from "@playwright/test";
import { agoraNoFuso, estadoLoja, horariosPadrao, resumoDia, validaHorarios } from "../src/lib/horario";
import { contraste, corValida, formataTelefone, linkWhatsapp, normalizaTelefone, temaDaCor, textoTempo, validaPerfil } from "../src/lib/perfil";
import type { DiaHorario } from "../src/lib/types";

const fechado: DiaHorario = { open: false, slots: [] };
const aberto = (...faixas: [string, string][]): DiaHorario => ({ open: true, slots: faixas.map(([start, end]) => ({ start, end })) });

/** Almoço e jantar todos os dias, menos segunda-feira. Índice = dia da semana (0 = domingo). */
const almocoJantar = (): DiaHorario[] => Array.from({ length: 7 }, (_, i) => (i === 1 ? fechado : aberto(["12:00", "15:00"], ["19:00", "23:00"])));
/** Dezembro de 2026: dia 2 é quarta-feira e dia 6 é domingo. Em Lisboa (inverno) a hora é a mesma que em UTC. */
const em = (iso: string) => new Date(`${iso}Z`);

test.describe("Estado da loja: aberta ou fechada agora", () => {
  const est = { currency: "EUR" as const, hours: almocoJantar() };

  test("aberta dentro de uma faixa e fechada no intervalo", () => {
    expect(estadoLoja(est, em("2026-12-02T13:00:00"))).toEqual({ definido: true, aberta: true, texto: "Aberto até 15:00" });
    expect(estadoLoja(est, em("2026-12-02T16:00:00"))).toEqual({ definido: true, aberta: false, texto: "Fechado · abre às 19:00" });
    expect(estadoLoja(est, em("2026-12-02T20:30:00")).texto).toBe("Aberto até 23:00");
  });

  test("a hora de abrir conta como aberta e a de fechar como fechada", () => {
    expect(estadoLoja(est, em("2026-12-02T12:00:00")).aberta).toBe(true);
    expect(estadoLoja(est, em("2026-12-02T14:59:00")).aberta).toBe(true);
    expect(estadoLoja(est, em("2026-12-02T15:00:00")).aberta).toBe(false);
  });

  test("depois de fechar diz quando abre: amanhã, ou outro dia da semana", () => {
    expect(estadoLoja(est, em("2026-12-02T23:30:00")).texto).toBe("Fechado · abre amanhã às 12:00");
    // domingo à noite: segunda está fechada, abre na terça
    expect(estadoLoja(est, em("2026-12-06T23:30:00")).texto).toBe("Fechado · abre terça às 12:00");
    // segunda-feira inteira fechada: abre amanhã (terça)
    expect(estadoLoja(est, em("2026-12-07T13:00:00")).texto).toBe("Fechado · abre amanhã às 12:00");
  });

  test("fechar agora e horário não definido", () => {
    expect(estadoLoja({ ...est, closedNow: true }, em("2026-12-02T13:00:00"))).toEqual({ definido: true, aberta: false, texto: "Fechada temporariamente" });
    expect(estadoLoja({ currency: "EUR" }, em("2026-12-02T13:00:00"))).toEqual({ definido: false, aberta: true, texto: "Horário não definido" });
  });

  test("faixa que atravessa a meia-noite", () => {
    const noite = Array.from({ length: 7 }, (_, i) => (i === 5 ? aberto(["18:00", "02:00"]) : fechado)); // só sexta, das 18:00 às 02:00
    const e = { currency: "EUR" as const, hours: noite };
    expect(estadoLoja(e, em("2026-12-04T23:00:00"))).toEqual({ definido: true, aberta: true, texto: "Aberto até 02:00" }); // sexta 23:00
    expect(estadoLoja(e, em("2026-12-05T01:00:00")).texto).toBe("Aberto até 02:00"); // sábado 01:00, ainda a faixa de sexta
    expect(estadoLoja(e, em("2026-12-05T03:00:00")).texto).toBe("Fechado · abre sexta às 18:00");
  });

  test("24 horas e loja sem nenhum dia aberto", () => {
    expect(estadoLoja({ currency: "EUR", hours: Array.from({ length: 7 }, () => aberto(["00:00", "23:59"])) }, em("2026-12-02T03:00:00")).texto).toBe("Aberto 24 horas");
    expect(estadoLoja({ currency: "EUR", hours: Array.from({ length: 7 }, () => fechado) }, em("2026-12-02T13:00:00")).texto).toBe("Fechado");
  });

  test("a hora é a da loja, não a do computador: euro em Lisboa, real em São Paulo", () => {
    const instante = em("2026-12-02T17:00:00"); // 17:00 em Lisboa, 14:00 em São Paulo
    expect(estadoLoja({ currency: "EUR", hours: almocoJantar() }, instante).texto).toBe("Fechado · abre às 19:00");
    expect(estadoLoja({ currency: "BRL", hours: almocoJantar() }, instante).texto).toBe("Aberto até 15:00");
    expect(agoraNoFuso(instante, "America/Sao_Paulo")).toEqual({ dia: 3, minutos: 14 * 60 });
  });

  test("a hora de verão de Lisboa é respeitada", () => {
    const h = { currency: "EUR" as const, hours: almocoJantar() };
    expect(estadoLoja(h, em("2026-07-01T10:59:00")).texto).toBe("Fechado · abre às 12:00"); // 11:59 em Lisboa
    expect(estadoLoja(h, em("2026-07-01T11:00:00")).texto).toBe("Aberto até 15:00"); // 12:00 em Lisboa
  });
});

test.describe("Validação do horário", () => {
  test("aceita um horário correto", () => {
    expect(validaHorarios(almocoJantar())).toBeNull();
    expect(validaHorarios(horariosPadrao())).toBeNull();
  });

  test("recusa os erros comuns, dizendo o dia", () => {
    const h = almocoJantar();
    h[2] = { open: true, slots: [] };
    expect(validaHorarios(h)).toContain("Terça");
    const h3 = almocoJantar();
    h3[3] = aberto(["10:00", "11:00"], ["12:00", "13:00"]);
    h3[3].slots.push({ start: "14:00", end: "15:00" });
    expect(validaHorarios(h3)).toContain("no máximo 2 faixas");
    const h4 = almocoJantar();
    h4[4] = aberto(["12:00", "12:00"]);
    expect(validaHorarios(h4)).toContain("Quinta");
    const h5 = almocoJantar();
    h5[5] = aberto(["12:00", "16:00"], ["15:00", "23:00"]);
    expect(validaHorarios(h5)).toContain("sobrepor");
    const h6 = almocoJantar();
    h6[6] = aberto(["25:00", "23:00"]);
    expect(validaHorarios(h6)).toContain("11:00");
    expect(validaHorarios(almocoJantar().slice(0, 6))).toContain("7 dias");
  });

  test("resumo do dia", () => {
    expect(resumoDia(aberto(["12:00", "15:00"], ["19:00", "23:00"]))).toBe("12:00–15:00 · 19:00–23:00");
    expect(resumoDia(fechado)).toBe("Fechado");
  });
});

test.describe("Telefone do WhatsApp", () => {
  test("Portugal: 9 dígitos de telemóvel, com ou sem indicativo", () => {
    for (const entrada of ["912 345 678", "912345678", "+351 912 345 678", "00351 912345678", "351912345678"]) {
      expect(normalizaTelefone(entrada, "PT")).toEqual({ ok: true, digitos: "351912345678" });
    }
    expect(normalizaTelefone("212345678", "PT")).toMatchObject({ ok: false });
    expect(normalizaTelefone("91234", "PT")).toMatchObject({ ok: false });
    expect(normalizaTelefone("", "PT")).toMatchObject({ ok: false });
  });

  test("Brasil: DDD e número, com ou sem indicativo", () => {
    for (const entrada of ["(11) 91234-5678", "11912345678", "+55 11 91234-5678", "5511912345678"]) {
      expect(normalizaTelefone(entrada, "BR")).toEqual({ ok: true, digitos: "5511912345678" });
    }
    expect(normalizaTelefone("11 3234-5678", "BR")).toEqual({ ok: true, digitos: "551132345678" });
    expect(normalizaTelefone("912345678", "BR")).toMatchObject({ ok: false }); // faltou o DDD
    expect(normalizaTelefone("011912345678", "BR")).toMatchObject({ ok: false });
  });

  test("formatar e ligação do WhatsApp", () => {
    expect(formataTelefone("351912345678")).toBe("+351 912 345 678");
    expect(formataTelefone("5511912345678")).toBe("+55 11 91234-5678");
    expect(formataTelefone("551132345678")).toBe("+55 11 3234-5678");
    expect(formataTelefone(undefined)).toBe("");
    expect(linkWhatsapp("351912345678")).toBe("https://wa.me/351912345678");
    expect(linkWhatsapp("351912345678", "Olá, é a loja?")).toBe("https://wa.me/351912345678?text=Ol%C3%A1%2C%20%C3%A9%20a%20loja%3F");
  });
});

test.describe("Cor principal da loja", () => {
  test("formato da cor", () => {
    expect(corValida("#c8472b")).toBe(true);
    expect(corValida("#C8472B")).toBe(true);
    expect(corValida("c8472b")).toBe(false);
    expect(corValida("#fff")).toBe(false);
    expect(corValida(undefined)).toBe(false);
  });

  test("o tema escolhe o texto com mais contraste e mantém o texto legível", () => {
    const vermelho = temaDaCor("#e01c2b");
    expect(vermelho.ink).toBe("#ffffff");
    expect(vermelho.aviso).toBeNull();
    const amarelo = temaDaCor("#ffd43b");
    expect(amarelo.ink).not.toBe("#ffffff"); // texto escuro sobre amarelo
    expect(amarelo.aviso).toBeNull();
    for (const cor of ["#e01c2b", "#ffd43b", "#0b6e8a", "#13795b", "#ffffff", "#000000", "#c8472b", "#7a7a7a"]) {
      const t = temaDaCor(cor);
      expect(contraste(t.strong, t.soft)).toBeGreaterThanOrEqual(4.5); // texto "strong" sobre o fundo suave
      expect(t.contraste).toBeGreaterThanOrEqual(contraste(cor, t.ink) - 0.1);
    }
  });

  test("cor de tom médio avisa que o texto fica difícil de ler", () => {
    expect(temaDaCor("#7a7a7a").aviso).toContain("difícil de ler");
    expect(temaDaCor("#7a7a7a").contraste).toBeLessThan(4.5);
  });
});

test.describe("Validação do perfil", () => {
  test("normaliza o telefone e limpa campos vazios", () => {
    const r = validaPerfil({ whatsapp: "912 345 678", address: "  Rua Exemplo, 10  ", color: "#C8472B" }, "PT");
    expect(r).toEqual({ ok: true, perfil: { whatsapp: "351912345678", address: "Rua Exemplo, 10", color: "#c8472b" } });
    const vazio = validaPerfil({ whatsapp: "  ", address: "  ", color: "" }, "PT");
    expect(vazio).toEqual({ ok: true, perfil: {} });
  });

  test("recusa dados errados", () => {
    expect(validaPerfil({ color: "azul" }, "PT")).toMatchObject({ ok: false });
    expect(validaPerfil({ whatsapp: "123" }, "PT")).toMatchObject({ ok: false });
    expect(validaPerfil({ address: "x".repeat(161) }, "PT")).toMatchObject({ ok: false });
    const entrega = (d: Partial<NonNullable<import("../src/lib/types").Perfil["delivery"]>>) => ({ delivery: { enabled: true, minMinutes: 30, maxMinutes: 45, fee: 0, minOrder: 0, ...d } });
    expect(validaPerfil(entrega({}), "PT")).toMatchObject({ ok: true });
    expect(validaPerfil(entrega({ minMinutes: 50 }), "PT")).toMatchObject({ ok: false }); // mínimo maior que o máximo
    expect(validaPerfil(entrega({ minMinutes: 0 }), "PT")).toMatchObject({ ok: false });
    expect(validaPerfil(entrega({ maxMinutes: 500 }), "PT")).toMatchObject({ ok: false });
    expect(validaPerfil(entrega({ fee: -1 }), "PT")).toMatchObject({ ok: false });
    expect(validaPerfil(entrega({ minOrder: 1.5 }), "PT")).toMatchObject({ ok: false });
    expect(validaPerfil({ pickup: { enabled: true, minMinutes: 30, maxMinutes: 20 } }, "PT")).toMatchObject({ ok: false });
    const h = almocoJantar();
    h[2] = { open: true, slots: [] };
    expect(validaPerfil({ hours: h }, "PT")).toMatchObject({ ok: false });
  });

  test("texto do tempo estimado", () => {
    expect(textoTempo(30, 45)).toBe("30 a 45 min");
    expect(textoTempo(20, 20)).toBe("20 min");
  });
});
