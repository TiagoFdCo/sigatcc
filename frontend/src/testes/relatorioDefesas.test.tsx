import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { construirParams, siglaDoCurso } from "../api/relatorioDefesasService";
import { RelatorioDefesas } from "../paginas/RelatorioDefesas";

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({
    usuario: {
      id: "u1",
      nome_completo: "Profa. Diana",
      email: "diana@uea.edu.br",
      tipo_usuario: "DOCENTE",
      professor_tcc: true,
    },
    sair: vi.fn().mockResolvedValue(undefined),
  }),
}));

describe("D1 (8.5) · Relatório de defesas por dia", () => {
  describe("construirParams", () => {
    it("monta parâmetros para o período por mês", () => {
      expect(
        construirParams({
          tipoPeriodo: "MES",
          mes: "2026-11",
          curso: "curso-1",
          situacao: "REALIZADA",
        }),
      ).toEqual({
        mes: "2026-11",
        curso: "curso-1",
        situacao: "REALIZADA",
      });
    });

    it("monta parâmetros para o período por semestre", () => {
      expect(
        construirParams({
          tipoPeriodo: "SEMESTRE",
          semestre: "2026.2",
        }),
      ).toEqual({
        semestre: "2026.2",
      });
    });

    it("monta parâmetros para o período por ano", () => {
      expect(
        construirParams({
          tipoPeriodo: "ANO",
          ano: "2026",
          situacao: "AGENDADA",
        }),
      ).toEqual({
        ano: "2026",
        situacao: "AGENDADA",
      });
    });

    it("monta parâmetros para o intervalo personalizado (de / ate)", () => {
      expect(
        construirParams({
          tipoPeriodo: "INTERVALO",
          de: "2026-11-01",
          ate: "2026-11-30",
          curso: "curso-2",
        }),
      ).toEqual({
        de: "2026-11-01",
        ate: "2026-11-30",
        curso: "curso-2",
      });
    });
  });

  describe("siglaDoCurso", () => {
    it("mapeia nomes completos e códigos para a sigla curta do curso", () => {
      expect(siglaDoCurso("Engenharia de Computação")).toBe("ECP");
      expect(siglaDoCurso("Sistemas de Informação")).toBe("SI");
      expect(siglaDoCurso("Licenciatura em Computação")).toBe("LIC");
      expect(siglaDoCurso("ENG_COMPUTACAO")).toBe("ECP");
      expect(siglaDoCurso("SISTEMAS_INFORMACAO")).toBe("SI");
      expect(siglaDoCurso("LICENCIATURA_COMPUTACAO")).toBe("LIC");
      expect(siglaDoCurso("")).toBe("—");
    });
  });

  describe("bloqueio de intervalo inválido na tela", () => {
    it("exibe alerta de erro e desabilita a exportação quando 'Até' é anterior a 'De'", () => {
      const html = renderToStaticMarkup(
        <MemoryRouter initialEntries={["/relatorios/defesas?modo=INTERVALO&de=2026-12-10&ate=2026-12-01"]}>
          <Routes>
            <Route path="/relatorios/defesas" element={<RelatorioDefesas />} />
          </Routes>
        </MemoryRouter>,
      );

      expect(html).toContain('id="erro-intervalo-defesas"');
      expect(html).toContain('role="alert"');
      expect(html).toContain("A data final é anterior à inicial.");
      expect(html).toContain('aria-invalid="true"');

      const botoes = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
      const botaoPlanilha = botoes.find((b) => b.includes("Planilha (.xlsx)")) ?? "";
      const botaoPdf = botoes.find((b) => b.includes("PDF")) ?? "";
      expect(botaoPlanilha).toContain("disabled");
      expect(botaoPdf).toContain("disabled");
    });
  });
});
