import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";

import { ehProfessorTcc } from "../api/cadastrosService";
import { useAuth } from "../auth/AuthContext";
import { Logo } from "./Logo";

const PERFIS: Record<string, string> = {
  ADMINISTRADOR: "Administrador",
  DOCENTE: "Docente",
  SECRETARIA: "Secretária de Curso",
  ALUNO: "Aluno",
  MEMBRO_EXTERNO: "Membro externo",
};

// Mesma regra do backend (PainelDeGestao): aluno e membro externo nao veem os indicadores nem o relatorio.
const PERFIS_DO_PAINEL: string[] = ["DOCENTE", "SECRETARIA", "ADMINISTRADOR"];

export function Layout() {
  const { usuario, sair } = useAuth();
  const navegar = useNavigate();
  const localizacao = useLocation();
  const [menuAberto, setMenuAberto] = useState(false);

  const perfil = usuario?.professor_tcc
    ? "Professor de TCC"
    : (PERFIS[usuario?.tipo_usuario ?? ""] ?? "");

  // D5 (10.5): fecha o menu compacto ao trocar de rota (usabilidade em 360 px)
  useEffect(() => {
    setMenuAberto(false);
  }, [localizacao.pathname, localizacao.search]);

  // D5 (10.5): permite fechar o menu compacto pela tecla Escape (acessibilidade teclado)
  useEffect(() => {
    if (!menuAberto) return;
    function aoPressionarTecla(evento: KeyboardEvent) {
      if (evento.key === "Escape") {
        setMenuAberto(false);
      }
    }
    window.addEventListener("keydown", aoPressionarTecla);
    return () => window.removeEventListener("keydown", aoPressionarTecla);
  }, [menuAberto]);

  async function aoSair() {
    setMenuAberto(false);
    await sair();
    navegar("/login", { replace: true });
  }

  return (
    <div className="app">
      <a href="#conteudo-principal" className="pular-conteudo">
        Pular para o conteúdo principal
      </a>

      <header className="topo">
        <div className="topo-conteudo">
          <div className="topo-barra-marca">
            <NavLink to="/" className="marca">
              <Logo />
              SIGATCC
            </NavLink>
            <button
              type="button"
              className="menu-toggle"
              aria-expanded={menuAberto}
              aria-controls="navegacao-principal"
              aria-label={menuAberto ? "Fechar menu de navegação" : "Abrir menu de navegação"}
              onClick={() => setMenuAberto((aberto) => !aberto)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                {menuAberto ? (
                  <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                )}
              </svg>
              <span>{menuAberto ? "Fechar" : "Menu"}</span>
            </button>
          </div>

          <div id="navegacao-principal" className={`topo-navegacao${menuAberto ? " aberta" : ""}`}>
            <nav aria-label="Principal" className="menu">
              {usuario?.tipo_usuario === "ALUNO" ? (
                <NavLink to="/meu-perfil" className="menu-item">
                  Meu perfil
                </NavLink>
              ) : (
                <NavLink to="/tccs" className="menu-item">
                  TCCs
                </NavLink>
              )}
              {usuario && PERFIS_DO_PAINEL.includes(usuario.tipo_usuario) && (
                <>
                  <NavLink to="/indicadores" className="menu-item">
                    Indicadores
                  </NavLink>
                  <NavLink to="/relatorios/defesas" className="menu-item">
                    Relatórios
                  </NavLink>
                </>
              )}
              {usuario?.tipo_usuario === "DOCENTE" && (
                <NavLink to="/perfil-docente" className="menu-item">
                  Meu perfil
                </NavLink>
              )}
              {usuario?.tipo_usuario === "ALUNO" && (
                <NavLink to="/orientadores" className="menu-item">
                  Buscar orientador
                </NavLink>
              )}
              {(usuario?.tipo_usuario === "ALUNO" || usuario?.tipo_usuario === "DOCENTE") && (
                <>
                  <NavLink to="/solicitacoes" className="menu-item">
                    Solicitações
                  </NavLink>
                  <NavLink to="/convites" className="menu-item">
                    Convites
                  </NavLink>
                </>
              )}
              {ehProfessorTcc(usuario) && (
                <NavLink to="/cadastros-pendentes" className="menu-item">
                  Cadastros pendentes
                </NavLink>
              )}
              {usuario?.tipo_usuario === "ADMINISTRADOR" && (
                <>
                  <NavLink to="/pessoas" className="menu-item">
                    Pessoas
                  </NavLink>
                  <NavLink to="/areas" className="menu-item">
                    Áreas
                  </NavLink>
                  <NavLink to="/auditoria" className="menu-item">
                    Auditoria
                  </NavLink>
                </>
              )}
              <NavLink to="/ajuda" className="menu-item">
                Ajuda
              </NavLink>
            </nav>

            <div className="usuario">
              <span className="usuario-identidade">
                {usuario?.nome_completo} · {perfil}
              </span>
              <button type="button" className="link-botao" onClick={aoSair}>
                Sair
              </button>
            </div>
          </div>
        </div>
      </header>

      <main id="conteudo-principal" tabIndex={-1} className="conteudo">
        <Outlet />
      </main>
      <footer className="conteudo campo-ajuda">
        <NavLink to="/ajuda">Ajuda</NavLink> · <NavLink to="/privacidade">Aviso de privacidade</NavLink>
      </footer>
    </div>
  );
}
