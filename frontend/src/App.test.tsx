import React, { type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { UsuarioLogado } from "./api/tipos";

/**
 * Fumaça das rotas: garante que o mapa de rotas continua montando e que
 * nenhuma tela entregue sumiu do App.tsx (defeito do PR #48, 30/11).
 * Renderiza no servidor, sem navegador: os efeitos (chamadas à API) não rodam.
 */

// No servidor o useLayoutEffect só gera aviso; aqui ele vira useEffect (não roda).
React.useLayoutEffect = React.useEffect;

let usuarioAtual: UsuarioLogado | null = null;

vi.mock("./auth/AuthContext", () => ({
  ProvedorAuth: ({ children }: { children: ReactNode }) => children,
  useAuth: () => ({
    usuario: usuarioAtual,
    carregando: false,
    entrar: async () => undefined,
    sair: async () => undefined,
    podeEditar: usuarioAtual?.tipo_usuario === "DOCENTE",
  }),
}));

const { Rotas } = await import("./App");

const DOCENTE: UsuarioLogado = {
  id: "00000000-0000-0000-0000-000000000001",
  nome_completo: "Docente de Teste",
  email: "docente@uea.edu.br",
  tipo_usuario: "DOCENTE",
  professor_tcc: true,
};

const NAO_ENCONTRADA = "Página não encontrada";
const MENU_PRINCIPAL = 'aria-label="Principal"';

function renderizar(caminho: string) {
  return renderToString(
    <MemoryRouter initialEntries={[caminho]}>
      <Rotas />
    </MemoryRouter>,
  );
}

afterEach(() => {
  usuarioAtual = null;
});

describe("rotas do App", () => {
  it("abre o login sem sessão", () => {
    const html = renderizar("/login");
    expect(html).toContain("<form");
  });

  it.each(["/convites/responder?t=abc", "/acesso-externo/token-de-teste", "/consulta"])(
    "rota pública %s monta sem login",
    (caminho) => {
      expect(() => renderizar(caminho)).not.toThrow();
    },
  );

  it("consulta pública abre sem login, com a busca e o link para entrar", () => {
    const html = renderizar("/consulta?busca=ia");
    expect(html).toContain("Consulta pública de TCCs");
    expect(html).toContain('role="search"');
    expect(html).not.toContain(MENU_PRINCIPAL);
  });

  it("rota protegida sem sessão não mostra a página", () => {
    expect(renderizar("/tccs")).not.toContain(MENU_PRINCIPAL);
  });

  it.each([
    "/meu-perfil",
    "/tccs",
    "/tccs/novo",
    "/tccs/abc",
    "/tccs/abc/editar",
    "/tccs/abc/banca/nova",
    "/bancas/abc/avaliacao",
    "/indicadores",
    "/orientadores",
    "/solicitacoes",
    "/convites",
    "/auditoria",
    "/perfil-docente",
    "/relatorios/defesas",
    "/pessoas",
  ])("rota %s continua registrada", (caminho) => {
    usuarioAtual = DOCENTE;
    const html = renderizar(caminho);
    expect(html).toContain(MENU_PRINCIPAL); // montou dentro do Layout protegido
    expect(html).not.toContain(NAO_ENCONTRADA);
  });

  it("endereço inexistente cai na página 404", () => {
    usuarioAtual = DOCENTE;
    expect(renderizar("/nao-existe")).toContain(NAO_ENCONTRADA);
  });
});
