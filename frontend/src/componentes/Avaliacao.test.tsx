import React from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { MembroAvaliacao, PainelAvaliacao } from "../types/avaliacao";
import { AvaliacoesTitulares } from "./AvaliacoesTitulares";
import { FormularioAvaliacao } from "./FormularioAvaliacao";
import { GestaoAvaliacoes } from "./GestaoAvaliacoes";

React.useLayoutEffect = React.useEffect;

/** HTML do servidor sem os marcadores <!-- --> que o React põe entre textos. */
function html(elemento: React.ReactElement) {
  return renderToString(elemento).replaceAll("<!-- -->", "");
}

function membro(parcial: Partial<MembroAvaliacao>): MembroAvaliacao {
  return {
    participacao_id: "p",
    usuario_id: "u",
    nome: "Helena Castro",
    tipo_membro: "TITULAR",
    membro_externo: false,
    papel: "Titular",
    em_exercicio: true,
    presente: null,
    substituiu_titular: false,
    situacao: "PENDENTE",
    nota: null,
    enviada_em: null,
    parecer: null,
    voce: false,
    ...parcial,
  };
}

function painel(parcial: Partial<PainelAvaliacao> = {}, voce: Partial<PainelAvaliacao["voce"]> = {}): PainelAvaliacao {
  return {
    banca_id: "b",
    tcc_id: "t",
    tcc_titulo: "Painel de indicadores",
    tcc_status: "EM_DESENVOLVIMENTO",
    autor_nome: "Ana Beatriz",
    orientador_nome: "Marcos Andrade",
    curso_nome: "SISTEMAS_INFORMACAO",
    data_hora_inicio: "2026-11-25T18:00:00Z",
    data_hora_fim: "2026-11-25T20:00:00Z",
    tipo_local: "PRESENCIAL",
    local: "Bloco NUCOMP · Sala 12",
    avaliacao_aberta: true,
    membros: [
      membro({ participacao_id: "1", nome: "Helena Castro", situacao: "ENVIADA", nota: "8.50" }),
      membro({ participacao_id: "2", nome: "Paulo Rezende", papel: "Membro externo · titular", situacao: "ENVIADA", nota: "8.75" }),
      membro({ participacao_id: "3", nome: "Marcos Andrade", papel: "Orientador · titular", voce: true }),
      membro({ participacao_id: "4", nome: "Juliana Prado", tipo_membro: "SUPLENTE", papel: "Suplente", em_exercicio: false }),
    ],
    voce: {
      participacao_id: "3",
      tipo_membro: "TITULAR",
      pode_avaliar: true,
      motivo: null,
      avaliacao: null,
      pode_gerenciar: false,
      ...voce,
    },
    nota_final: null,
    nota_final_calculada_em: null,
    ...parcial,
  };
}

const enviar = async () => painel();
const nada = () => undefined;

function formulario(p: PainelAvaliacao) {
  return html(<FormularioAvaliacao painel={p} enviar={enviar} aoEnviar={nada} />);
}

describe("FormularioAvaliacao (D12)", () => {
  it("titular com a avaliação aberta vê o formulário habilitado", () => {
    const saida = formulario(painel());
    expect(saida).toContain("Enviar avaliação");
    expect(saida).not.toContain("disabled");
  });

  it("antes da defesa o formulário aparece desabilitado", () => {
    const motivo = "A avaliação abre depois da defesa.";
    const saida = formulario(painel({ avaliacao_aberta: false }, { pode_avaliar: false, motivo }));
    expect(saida).toContain("disabled");
    expect(saida).toContain("ler o TCC");
  });

  it("suplente sem substituição vê só o aviso", () => {
    const motivo = "Você é suplente nesta banca e só avalia se substituir um titular.";
    const p = painel({}, { tipo_membro: "SUPLENTE", pode_avaliar: false, motivo, participacao_id: "4" });
    p.membros = p.membros.map((m) => ({ ...m, voce: m.participacao_id === "4" }));
    const saida = formulario(p);
    expect(saida).toContain(motivo);
    expect(saida).not.toContain("Enviar avaliação");
  });

  it("depois de enviar mostra a nota com vírgula e sem edição", () => {
    const avaliacao = { nota: "9.00", parecer: "Ótimo", presente: true, enviada_em: "2026-11-25T21:40:00Z" };
    const saida = formulario(painel({}, { pode_avaliar: false, avaliacao }));
    expect(saida).toContain("9,00");
    expect(saida).toContain("não pode mais ser editada");
    expect(saida).not.toContain("Enviar avaliação");
  });
});

describe("AvaliacoesTitulares (D12)", () => {
  it("lista só quem está em exercício e explica a nota final pendente", () => {
    const saida = html(<AvaliacoesTitulares painel={painel()} />);
    expect(saida).toContain("Enviada · 8,50");
    expect(saida).not.toContain("Juliana Prado");
    expect(saida).toContain("quando todas forem enviadas");
  });

  it("mostra a nota final que vem da API", () => {
    const p = painel({ nota_final: "8.75", nota_final_calculada_em: "2026-11-25T21:40:00Z" });
    p.membros[2] = { ...p.membros[2], situacao: "ENVIADA", nota: "9.00" };
    const saida = html(<AvaliacoesTitulares painel={p} />);
    expect(saida).toContain("Nota final da banca");
    expect(saida).toContain("8,75");
    expect(saida).toContain("(8,50 + 8,75 + 9,00) ÷ 3");
  });
});

describe("GestaoAvaliacoes (D12)", () => {
  it("Professor de TCC vê correção e substituição", () => {
    const saida = html(<GestaoAvaliacoes painel={painel({}, { pode_gerenciar: true })} aoAtualizar={nada} />);
    expect(saida).toContain("Corrigir nota");
    expect(saida).toContain("Registrar substituição de titular");
    expect(saida).toContain("Juliana Prado");
  });
});
