import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { Rotas } from "../App";

function abrir(caminho: string): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[caminho]}>
      <Rotas />
    </MemoryRouter>,
  );
}

describe("FSM-08 e SLA §7: Ajuda e aviso de privacidade", () => {
  it("a Ajuda abre sem login e explica entrada, perfis e problemas comuns", () => {
    const html = abrir("/ajuda");
    expect(html).toContain("<h1>Ajuda</h1>");
    expect(html).toContain("Como entrar");
    expect(html).toContain("O que cada perfil faz");
    expect(html).toContain("5 tentativas");
    expect(html).toContain("30 minutos");
    expect(html).toContain("48 horas");
  });

  it("o aviso de privacidade abre sem login e cita a transferência internacional", () => {
    const html = abrir("/privacidade");
    expect(html).toContain("Aviso de privacidade");
    expect(html).toContain("Resend");
    expect(html).toContain("fora do Brasil");
    expect(html).toContain("mascarado");
  });

  it("as duas páginas se ligam entre si e ao login", () => {
    const ajuda = abrir("/ajuda");
    expect(ajuda).toContain('href="/privacidade"');
    expect(ajuda).toContain('href="/login"');
    expect(abrir("/privacidade")).toContain('href="/ajuda"');
  });
});
