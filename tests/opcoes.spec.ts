import { expect, test } from "@playwright/test";
import { ALERGENOS, copiaGrupos, maximoDoGrupo, nomesAlergenos, obrigatorio, precoLinha, resumoGrupo, textoAlergenos, validaGrupos } from "../src/lib/opcoes";
import type { GrupoOpcoes } from "../src/lib/types";

/** O "Hambúrguer da Casa" do cardápio de referência: 8,90 € com ponto da carne, extras e retirar. */
const ponto: GrupoOpcoes = { id: "g1", name: "Ponto da carne", min: 1, max: 1, options: [{ id: "o1", name: "Mal passado", price: 0 }, { id: "o2", name: "Médio", price: 0 }, { id: "o3", name: "Bem passado", price: 0 }] };
const extras: GrupoOpcoes = { id: "g2", name: "Extras", min: 0, options: [{ id: "o4", name: "Bacon", price: 100 }, { id: "o5", name: "Queijo extra", price: 80 }] };
const retirar: GrupoOpcoes = { id: "g3", name: "Retirar", min: 0, options: [{ id: "o6", name: "Sem cebola", price: 0 }, { id: "o7", name: "Sem tomate", price: 0 }, { id: "o8", name: "Sem molho", price: 0 }] };
const hamburguer = { price: 890, optionGroups: [ponto, extras, retirar] };

test.describe("Resumo e validação dos grupos de opções", () => {
  test("texto de cada tipo de grupo", () => {
    expect(resumoGrupo(ponto)).toBe("Escolha 1 opção");
    expect(obrigatorio(ponto)).toBe(true);
    expect(resumoGrupo(extras)).toBe("Escolha quantas quiser");
    expect(obrigatorio(extras)).toBe(false);
    expect(resumoGrupo({ ...extras, max: 1 })).toBe("Escolha 1 opção");
    expect(resumoGrupo({ ...retirar, max: 2 })).toBe("Escolha até 2"); // 3 opções, no máximo 2
    expect(resumoGrupo({ ...extras, max: 2 })).toBe("Escolha quantas quiser"); // 2 opções, máximo 2: é o mesmo que sem limite
    expect(resumoGrupo({ ...retirar, min: 1, max: 2 })).toBe("Escolha de 1 a 2");
    expect(resumoGrupo({ ...retirar, min: 2, max: 2 })).toBe("Escolha 2");
  });

  test("sem máximo, o limite é o número de opções", () => {
    expect(maximoDoGrupo(extras)).toBe(2);
    expect(maximoDoGrupo(ponto)).toBe(1);
  });

  test("aceita o exemplo de referência e produtos sem opções", () => {
    expect(validaGrupos(hamburguer.optionGroups)).toBeNull();
    expect(validaGrupos(undefined)).toBeNull();
    expect(validaGrupos([])).toBeNull();
  });

  test("recusa os erros comuns, dizendo o grupo", () => {
    expect(validaGrupos([{ ...extras, name: "  " }])).toContain("nome a cada grupo");
    expect(validaGrupos([extras, { ...retirar, name: "extras" }])).toContain("dois grupos");
    expect(validaGrupos([{ ...extras, options: [] }])).toContain("pelo menos uma opção");
    expect(validaGrupos([{ ...extras, options: [{ id: "x", name: "", price: 0 }] }])).toContain("nome a cada opção");
    expect(validaGrupos([{ ...extras, options: [{ id: "x", name: "Bacon", price: -1 }] }])).toContain("preço inválido");
    expect(validaGrupos([{ ...extras, options: [{ id: "x", name: "Bacon", price: 1.5 }] }])).toContain("preço inválido");
    expect(validaGrupos([{ ...ponto, min: 4 }])).toContain("mínimo (4)");
    expect(validaGrupos([{ ...extras, max: 5 }])).toContain("máximo (5)");
    expect(validaGrupos([{ ...extras, max: 0 }])).toContain("1 ou mais");
    expect(validaGrupos([{ ...retirar, min: 2, max: 1 }])).toContain("menor que o mínimo");
    expect(validaGrupos([{ ...extras, options: [{ id: "x", name: "A", price: 0 }, { id: "x", name: "B", price: 0 }] }])).toContain("repetidas");
  });

  test("copiar grupos dá ids novos e mantém tudo o resto", () => {
    let n = 0;
    const copia = copiaGrupos([ponto, extras], (p) => `${p}_novo${++n}`);
    expect(copia.map((g) => g.name)).toEqual(["Ponto da carne", "Extras"]);
    expect(copia[0].id).not.toBe(ponto.id);
    expect(copia[0].options.map((o) => o.id)).not.toContain("o1");
    expect(copia[0].options.map((o) => o.name)).toEqual(["Mal passado", "Médio", "Bem passado"]);
    expect(copia[1].options[0].price).toBe(100);
    expect(copia[1].max).toBeUndefined();
    expect(ponto.id).toBe("g1"); // o original não mudou
  });
});

test.describe("Preço de uma linha com opções", () => {
  test("soma o preço do produto e dos extras escolhidos", () => {
    expect(precoLinha(hamburguer, { g1: ["o2"] })).toMatchObject({ ok: true, total: 890, extras: 0 });
    const r = precoLinha(hamburguer, { g1: ["o2"], g2: ["o4", "o5"], g3: ["o6"] });
    expect(r).toMatchObject({ ok: true, total: 890 + 100 + 80, extras: 180 });
    expect(r.ok && r.escolhidas.map((e) => e.opcao)).toEqual(["Médio", "Bacon", "Queijo extra", "Sem cebola"]);
  });

  test("grupo obrigatório sem escolha é recusado", () => {
    expect(precoLinha(hamburguer, {})).toEqual({ ok: false, erro: "Ponto da carne: escolha uma opção." });
    expect(precoLinha(hamburguer, { g1: [] })).toMatchObject({ ok: false });
  });

  test("mais escolhas do que o máximo são recusadas", () => {
    expect(precoLinha(hamburguer, { g1: ["o1", "o2"] })).toEqual({ ok: false, erro: "Ponto da carne: escolha só uma opção." });
    const limitado = { price: 500, optionGroups: [{ ...retirar, max: 2 }] };
    expect(precoLinha(limitado, { g3: ["o6", "o7", "o8"] })).toEqual({ ok: false, erro: "Retirar: escolha no máximo 2." });
    expect(precoLinha(limitado, { g3: ["o6", "o7"] })).toMatchObject({ ok: true, total: 500 });
  });

  test("mínimo maior que 1", () => {
    const dois = { price: 0, optionGroups: [{ ...retirar, min: 2, max: 3 }] };
    expect(precoLinha(dois, { g3: ["o6"] })).toEqual({ ok: false, erro: "Retirar: escolha pelo menos 2." });
    expect(precoLinha(dois, { g3: ["o6", "o7"] })).toMatchObject({ ok: true });
  });

  test("grupos e opções que não existem, ou repetidas, são recusados", () => {
    expect(precoLinha(hamburguer, { g1: ["o2"], gX: ["o9"] })).toEqual({ ok: false, erro: "Opção que não existe neste produto." });
    expect(precoLinha(hamburguer, { g1: ["oX"] })).toEqual({ ok: false, erro: "Ponto da carne: opção que não existe." });
    expect(precoLinha(hamburguer, { g1: ["o2"], g2: ["o4", "o4"] })).toMatchObject({ ok: false });
    // opção de outro grupo no grupo errado
    expect(precoLinha(hamburguer, { g1: ["o4"] })).toMatchObject({ ok: false });
  });

  test("produto sem opções: só o preço", () => {
    expect(precoLinha({ price: 350 })).toMatchObject({ ok: true, total: 350, extras: 0 });
    expect(precoLinha({ price: 350, optionGroups: [] }, {})).toMatchObject({ ok: true, total: 350 });
  });
});

test.describe("Alergénios", () => {
  test("a lista tem os 14 de declaração obrigatória na UE", () => {
    expect(ALERGENOS).toHaveLength(14);
    expect(new Set(ALERGENOS.map((a) => a.id)).size).toBe(14);
  });

  test("nomes pela ordem oficial, ignorando códigos desconhecidos", () => {
    expect(nomesAlergenos(["leite", "gluten", "inventado", "mostarda"])).toEqual(["Glúten", "Leite", "Mostarda"]);
    expect(nomesAlergenos(undefined)).toEqual([]);
  });

  test("texto para o cliente", () => {
    expect(textoAlergenos({ allergens: ["leite", "gluten"] })).toBe("Alergénios: Glúten, Leite");
    expect(textoAlergenos({ allergens: ["leite"], allergenNote: "Pode conter vestígios de frutos de casca rija" })).toBe("Alergénios: Leite. Pode conter vestígios de frutos de casca rija");
    expect(textoAlergenos({ allergenNote: "Contém glúten e leite" })).toBe("Alerta: Contém glúten e leite");
    expect(textoAlergenos({})).toBe("");
    expect(textoAlergenos({ allergens: [], allergenNote: "  " })).toBe("");
  });
});
