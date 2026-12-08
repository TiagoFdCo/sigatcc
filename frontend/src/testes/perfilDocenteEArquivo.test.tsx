import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { api, guardarTokens } from "../api/cliente";
import type { TccDetalhe, UsuarioLogado } from "../api/tipos";
import { ArquivoTcc, podeEnviarArquivo, problemaNoArquivo, TAMANHO_MAXIMO_PDF } from "../componentes/ArquivoTcc";
import { mudancasDoPerfil } from "../paginas/PerfilDocente";

const ORIENTADOR: UsuarioLogado = {
  id: "doc-1",
  nome_completo: "Prof. Rui",
  email: "rui@uea.edu.br",
  tipo_usuario: "DOCENTE",
  professor_tcc: false,
};
const OUTRO_DOCENTE: UsuarioLogado = { ...ORIENTADOR, id: "doc-2" };
const PROFESSOR_TCC: UsuarioLogado = { ...ORIENTADOR, id: "doc-3", professor_tcc: true };

function tcc(extra: Partial<TccDetalhe> = {}): TccDetalhe {
  return {
    id: "tcc-1",
    orientador: "doc-1",
    ativo: true,
    tem_arquivo: false,
    titulo: "Um TCC",
    ...extra,
  } as unknown as TccDetalhe;
}

describe("D11 (5.4) · Arquivo do TCC", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    guardarTokens(null);
  });

  it("só o orientador ou o Professor de TCC enviam, e só com o TCC ativo", () => {
    expect(podeEnviarArquivo(ORIENTADOR, tcc())).toBe(true);
    expect(podeEnviarArquivo(PROFESSOR_TCC, tcc())).toBe(true);
    expect(podeEnviarArquivo(OUTRO_DOCENTE, tcc())).toBe(false);
    expect(podeEnviarArquivo(ORIENTADOR, { ...tcc(), ativo: false })).toBe(false);
    expect(podeEnviarArquivo(null, tcc())).toBe(false);
  });

  it("recusa outro formato e arquivo acima de 20 MB antes de enviar", () => {
    expect(problemaNoArquivo(null)).toMatch(/Escolha/);
    expect(problemaNoArquivo({ name: "tcc.docx", size: 10 })).toMatch(/PDF/);
    expect(problemaNoArquivo({ name: "TCC.PDF", size: TAMANHO_MAXIMO_PDF })).toBeNull();
    expect(problemaNoArquivo({ name: "tcc.pdf", size: TAMANHO_MAXIMO_PDF + 1 })).toMatch(/20 MB/);
  });

  it("o orientador vê o campo de envio; outro docente só vê o download", () => {
    const comArquivo = { ...tcc(), tem_arquivo: true };
    const doOrientador = renderToStaticMarkup(<ArquivoTcc tcc={comArquivo} usuario={ORIENTADOR} aoEnviar={() => {}} />);
    expect(doOrientador).toContain('type="file"');
    expect(doOrientador).toContain("Substituir o PDF");
    expect(doOrientador).toContain("Baixar PDF");

    const deOutro = renderToStaticMarkup(<ArquivoTcc tcc={comArquivo} usuario={OUTRO_DOCENTE} aoEnviar={() => {}} />);
    expect(deOutro).not.toContain('type="file"');
    expect(deOutro).toContain("Baixar PDF");
  });

  it("sem arquivo, não mostra o download", () => {
    const html = renderToStaticMarkup(<ArquivoTcc tcc={tcc()} usuario={OUTRO_DOCENTE} aoEnviar={() => {}} />);
    expect(html).not.toContain("Baixar PDF");
    expect(html).toContain("ainda não enviou");
  });

  it("api() manda FormData sem Content-Type de JSON (o navegador põe o boundary)", async () => {
    guardarTokens({ access: "tok", refresh: "ref" });
    const fetchFalso = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "tcc-1", tem_arquivo: true }), { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchFalso);
    const corpo = new FormData();
    corpo.append("arquivo", new Blob(["%PDF-1.4"], { type: "application/pdf" }), "tcc.pdf");

    const resposta = await api<{ tem_arquivo: boolean }>("/tccs/tcc-1/arquivo/", { metodo: "POST", corpo });

    const [, opcoes] = fetchFalso.mock.calls[0] as [string, RequestInit];
    expect(opcoes.body).toBe(corpo);
    expect((opcoes.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
    expect(resposta.tem_arquivo).toBe(true);
  });
});

describe("C2b (4.3) · Perfil de interesse do docente", () => {
  const perfil = { areas_interesse: [{ id: "a1", nome: "IA" }], aceita_orientacoes: true };

  it("sem mudança, não manda nada", () => {
    expect(mudancasDoPerfil(perfil, ["a1"], true)).toEqual({});
  });

  it("manda só o que mudou", () => {
    expect(mudancasDoPerfil(perfil, ["a1", "a2"], true)).toEqual({ areas_interesse: ["a1", "a2"] });
    expect(mudancasDoPerfil(perfil, ["a1"], false)).toEqual({ aceita_orientacoes: false });
  });
});
