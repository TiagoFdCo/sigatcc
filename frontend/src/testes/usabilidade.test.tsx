import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import type { MetricasDashboard } from "../api/dashboardService";
import { DashboardCards } from "../componentes/DashboardCards";
import { Layout } from "../componentes/Layout";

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

const METRICAS_BASE: MetricasDashboard = {
  em_desenvolvimento: 4,
  apresentados: 3,
  nao_apresentados: 1,
  aprovados_publicacao: 2,
  total_tccs: 10,
  por_semestre: [
    {
      semestre: "2026.1",
      em_desenvolvimento: 2,
      apresentados: 1,
      nao_apresentados: 0,
      aprovados_publicacao: 1,
    },
    {
      semestre: "2026.2",
      em_desenvolvimento: 4,
      apresentados: 2,
      nao_apresentados: 1,
      aprovados_publicacao: 1,
    },
  ],
  orientacoes_por_docente: [{ id: "d1", nome: "Prof. Silva", qtd_orientacoes: 4 }],
  bancas_por_docente: [{ id: "d1", nome: "Prof. Silva", qtd_bancas: 3 }],
  defesas_por_dia: [
    { data: "2026-12-01", total: 2, realizadas: 1, agendadas: 1 },
    { data: "2026-12-02", total: 1, realizadas: 0, agendadas: 1 },
  ],
  periodo: null,
  filtrado_no_servidor: true,
};

function renderizarLayout(): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={["/tccs"]}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/tccs" element={<h1>TCCs</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("D5 (10.5) · Usabilidade, acessibilidade e responsividade (RNF01 / RNF09)", () => {
  it("renderiza link de pular para o conteudo principal apontando para o <main>", () => {
    const html = renderizarLayout();

    const skipLink = html.match(/<a\b[^>]*class="pular-conteudo"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
    expect(skipLink).toContain('href="#conteudo-principal"');
    expect(skipLink).toMatch(/pular para o conteúdo principal/i);

    const main = html.match(/<main\b[^>]*>/)?.[0] ?? "";
    expect(main).toContain('id="conteudo-principal"');
    expect(main).toContain('tabindex="-1"');
  });

  it("renderiza o botao do menu compacto mobile com atributos ARIA acessiveis", () => {
    const html = renderizarLayout();

    const botaoMenu = html.match(/<button\b[^>]*class="menu-toggle"[^>]*>/)?.[0] ?? "";
    expect(botaoMenu).toContain('aria-expanded="false"');
    expect(botaoMenu).toContain('aria-controls="navegacao-principal"');
    expect(botaoMenu).toMatch(/aria-label="Abrir menu de navegação"/i);

    expect(html).toContain('id="navegacao-principal"');
    expect(html).toContain('aria-label="Principal"');
  });

  it("fornece regioes rolaveis focaveis por teclado nos graficos do dashboard", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <DashboardCards metricas={METRICAS_BASE} />
      </MemoryRouter>,
    );

    const regioes = html.match(/<div\b[^>]*class="grafico-rolavel"[^>]*>/g) ?? [];
    expect(regioes.length).toBeGreaterThanOrEqual(3);
    for (const regiao of regioes) {
      expect(regiao).toContain('role="region"');
      expect(regiao).toContain('tabindex="0"');
      expect(regiao).toMatch(/aria-label="[^"]+"/);
    }
  });
});
