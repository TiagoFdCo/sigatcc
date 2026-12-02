import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { Layout } from "../componentes/Layout";
import { DashboardCards } from "../componentes/DashboardCards";
import type { MetricasDashboard } from "../api/dashboardService";

const mockSair = vi.fn().mockResolvedValue(undefined);

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({
    usuario: {
      id: "u1",
      nome_completo: "Profa. Diana",
      tipo_usuario: "DOCENTE",
      professor_tcc: true,
    },
    sair: mockSair,
  }),
}));

const METRICAS_BASE: MetricasDashboard = {
  em_desenvolvimento: 4,
  apresentados: 3,
  nao_apresentados: 1,
  aprovados_publicacao: 2,
  total_tccs: 10,
  por_semestre: [
    { semestre: "2026.1", em_desenvolvimento: 2, apresentados: 1, nao_apresentados: 0 },
    { semestre: "2026.2", em_desenvolvimento: 4, apresentados: 2, nao_apresentados: 1 },
  ],
  orientacoes_por_docente: [{ id: "d1", nome: "Prof. Silva", qtd_orientacoes: 4 }],
  bancas_por_docente: [{ id: "d1", nome: "Prof. Silva", qtd_bancas: 3 }],
  defesas_por_dia: [
    { data: "2026-12-01", total: 2, realizadas: 1, agendadas: 1 },
    { data: "2026-12-02", total: 1, realizadas: 0, agendadas: 1 },
  ],
};

describe("D5 (10.5) · Usabilidade, acessibilidade e responsividade (RNF01 / RNF09)", () => {
  it("renderiza link de pular para o conteudo principal apontando para o <main>", () => {
    render(
      <MemoryRouter initialEntries={["/tccs"]}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/tccs" element={<h1>TCCs</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const skipLink = screen.getByRole("link", { name: /pular para o conteúdo principal/i });
    expect(skipLink).toHaveAttribute("href", "#conteudo-principal");

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "conteudo-principal");
    expect(main).toHaveAttribute("tabindex", "-1");
  });

  it("abre e fecha o menu compacto mobile pelo botao e pela tecla Escape", () => {
    render(
      <MemoryRouter initialEntries={["/tccs"]}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/tccs" element={<h1>TCCs</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const botaoMenu = screen.getByRole("button", { name: /abrir menu de navegação/i });
    expect(botaoMenu).toHaveAttribute("aria-expanded", "false");
    expect(botaoMenu).toHaveAttribute("aria-controls", "navegacao-principal");

    fireEvent.click(botaoMenu);
    expect(botaoMenu).toHaveAttribute("aria-expanded", "true");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(botaoMenu).toHaveAttribute("aria-expanded", "false");
  });

  it("fornece regioes rolaveis focaveis por teclado nos graficos do dashboard", () => {
    render(
      <MemoryRouter>
        <DashboardCards metricas={METRICAS_BASE} />
      </MemoryRouter>,
    );

    const regioes = screen.getAllByRole("region");
    expect(regioes.length).toBeGreaterThanOrEqual(3);
    for (const regiao of regioes) {
      expect(regiao).toHaveAttribute("tabindex", "0");
    }
  });
});
