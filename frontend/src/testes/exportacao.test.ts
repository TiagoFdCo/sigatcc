import { afterEach, describe, expect, it, vi } from "vitest";

import { ErroApi, guardarTokens, nomeDoArquivo } from "../api/cliente";
import {
  buscaDoRelatorioPeloDashboard,
  exportarRelatorioDefesas,
} from "../api/relatorioDefesasService";

describe("D2 (8.4) · Exportação do relatório de defesas", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    guardarTokens(null);
  });

  describe("nomeDoArquivo", () => {
    it("lê o filename do Content-Disposition", () => {
      expect(
        nomeDoArquivo('attachment; filename="relatorio-defesas_2026-11-01_a_2026-11-30.pdf"', "x.pdf"),
      ).toBe("relatorio-defesas_2026-11-01_a_2026-11-30.pdf");
    });

    it("prefere o filename* codificado em UTF-8", () => {
      expect(nomeDoArquivo("attachment; filename=\"a.pdf\"; filename*=UTF-8''rel%C3%A1torio.pdf", "x")).toBe(
        "relátorio.pdf",
      );
    });

    it("usa o nome padrão sem cabeçalho", () => {
      expect(nomeDoArquivo(null, "relatorio-defesas.xlsx")).toBe("relatorio-defesas.xlsx");
    });
  });

  describe("exportarRelatorioDefesas", () => {
    it("chama o endpoint com os filtros ativos e o formato, com o token", async () => {
      guardarTokens({ access: "tok", refresh: "ref" });
      const fetchFalso = vi.fn().mockResolvedValue(
        new Response(new Blob(["%PDF-1.4"]), {
          status: 200,
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": 'attachment; filename="relatorio-defesas_2026-11-01_a_2026-11-30.pdf"',
          },
        }),
      );
      vi.stubGlobal("fetch", fetchFalso);

      const arquivo = await exportarRelatorioDefesas(
        { tipoPeriodo: "MES", mes: "2026-11", curso: "c1", situacao: "REALIZADA" },
        "pdf",
      );

      const [url, opcoes] = fetchFalso.mock.calls[0] as [string, RequestInit];
      const consulta = new URL(url).searchParams;
      expect(new URL(url).pathname).toMatch(/\/relatorios\/defesas\/exportar\/$/);
      expect(Object.fromEntries(consulta)).toEqual({
        mes: "2026-11",
        curso: "c1",
        situacao: "REALIZADA",
        formato: "pdf",
      });
      expect((opcoes.headers as Record<string, string>).Authorization).toBe("Bearer tok");
      expect(arquivo.nome).toBe("relatorio-defesas_2026-11-01_a_2026-11-30.pdf");
      expect(await arquivo.blob.text()).toBe("%PDF-1.4");
    });

    it("transforma o 400 da API em ErroApi com a mensagem do campo", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ formato: ["Use xlsx ou pdf."] }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          }),
        ),
      );
      await expect(exportarRelatorioDefesas({ tipoPeriodo: "ANO", ano: "2026" }, "xlsx")).rejects.toBeInstanceOf(
        ErroApi,
      );
    });
  });

  describe("buscaDoRelatorioPeloDashboard", () => {
    it("leva semestre e curso", () => {
      expect(buscaDoRelatorioPeloDashboard({ periodo: "2026.2", curso: "c1" })).toBe("?semestre=2026.2&curso=c1");
    });

    it("leva o intervalo personalizado", () => {
      expect(
        buscaDoRelatorioPeloDashboard({ periodo: "PERSONALIZADO", data_inicio: "2026-11-01", data_fim: "2026-11-30" }),
      ).toBe("?de=2026-11-01&ate=2026-11-30");
    });

    it("sem período reconhecido, deixa o relatório no semestre atual", () => {
      expect(buscaDoRelatorioPeloDashboard({ periodo: "ULTIMOS_5_SEMESTRES" })).toBe("");
    });
  });
});
