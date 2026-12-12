import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { Logo } from "./Logo";

/** Moldura das paginas de texto abertas a todos (Ajuda e Privacidade): funcionam com ou sem login. */
export function PaginaPublica({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="app">
      <a href="#conteudo-principal" className="pular-conteudo">
        Pular para o conteúdo
      </a>
      <header className="topo">
        <div className="topo-conteudo consulta-topo">
          <Link to="/" className="marca">
            <Logo cor="#FFFFFF" tamanho={28} />
            <span>SIGATCC</span>
          </Link>
          <nav aria-label="Páginas de apoio" className="acoes">
            <Link to="/ajuda" className="link-botao">
              Ajuda
            </Link>
            <Link to="/privacidade" className="link-botao">
              Privacidade
            </Link>
            <Link to="/login" className="link-botao">
              Entrar
            </Link>
          </nav>
        </div>
      </header>
      <main id="conteudo-principal" tabIndex={-1} className="conteudo pilha">
        <h1>{titulo}</h1>
        {children}
      </main>
    </div>
  );
}
