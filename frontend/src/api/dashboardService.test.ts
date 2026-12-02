import { beforeEach, describe, expect, it, vi } from "vitest";

const chamadas: Array<{ caminho: string; opcoes: unknown }> = [];

vi.mock("./cliente", () => ({
  api: async (caminho: string, opcoes: unknown) => {
    chamadas.push({ caminho, opcoes });
    return { filtrado_no_servidor: true };
  },
}));

const { getMetricasDashboard, listarUltimosSemestres } = await import("./dashboardService");

describe("getMetricasDashboard (D1, 8.2)", () => {
  beforeEach(() => {
    chamadas.length = 0;
  });

  it("manda os filtros para a API e não busca a lista de TCCs", async () => {
    await getMetricasDashboard({ curso: "c1", area: "a1", periodo: "2026.2" });
    expect(chamadas).toEqual([
      { caminho: "/dashboard/metricas/", opcoes: { params: { curso: "c1", area: "a1", periodo: "2026.2" } } },
    ]);
  });

  it("só manda as datas no período personalizado", async () => {
    await getMetricasDashboard({ periodo: "2026.1", data_inicio: "2026-01-01", data_fim: "2026-02-01" });
    await getMetricasDashboard({ periodo: "PERSONALIZADO", data_inicio: "2026-03-01", data_fim: "2026-11-30" });
    expect(chamadas[0].opcoes).toEqual({ params: { periodo: "2026.1" } });
    expect(chamadas[1].opcoes).toEqual({
      params: { periodo: "PERSONALIZADO", data_inicio: "2026-03-01", data_fim: "2026-11-30" },
    });
  });
});

describe("listarUltimosSemestres", () => {
  it("termina no semestre atual e atravessa o ano", () => {
    expect(listarUltimosSemestres(3, new Date(2026, 2, 1))).toEqual(["2025.1", "2025.2", "2026.1"]);
  });
});
