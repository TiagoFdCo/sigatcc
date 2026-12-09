import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { TccPublico } from "../api/tipos";
import { ItemPublico, paramsDaConsulta } from "../paginas/ConsultaPublica";

const TCC: TccPublico = {
  id: "t1",
  titulo: "Visão computacional na Amazônia",
  subtitulo: null,
  autor_nome: "Ana Lima",
  orientador_nome: "Prof. Rui",
  coorientador_nome: null,
  curso_nome: "ENG_COMPUTACAO",
  area_nome: "Inteligência Artificial",
  modalidade: "DEFESA_EM_BANCA",
  ano: 2026,
  link: "https://doi.org/10.1234/abc",
  texto_completo: false,
};

describe("D3b (9.2) · Consulta pública", () => {
  it("leva da URL para a API só os filtros preenchidos", () => {
    expect(paramsDaConsulta(new URLSearchParams("busca=%20ia%20&curso=&ano=2026&pagina=2&x=1"))).toEqual({
      busca: "ia",
      ano: "2026",
      pagina: "2",
    });
  });

  it("com DOI, o título e o botão levam ao DOI em nova aba", () => {
    const html = renderToStaticMarkup(<ItemPublico tcc={TCC} />);
    expect(html).toContain('href="https://doi.org/10.1234/abc"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain("Abrir pelo DOI");
    expect(html).not.toContain("Baixar PDF");
  });

  it("texto completo mostra o download do PDF", () => {
    const html = renderToStaticMarkup(<ItemPublico tcc={{ ...TCC, link: null, texto_completo: true }} />);
    expect(html).toContain("Baixar PDF");
    expect(html).not.toContain("<a ");
  });
});
