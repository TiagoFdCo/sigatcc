import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { ErroApi, api, baixar, salvarArquivo } from "../api/cliente";
import type { FiltrosPublicos, PaginaConsultaPublica, TccPublico } from "../api/tipos";
import { Alerta } from "../componentes/Alerta";
import { Logo } from "../componentes/Logo";
import { useCarregar } from "../hooks/useCarregar";
import { MODALIDADES, nomeDoCurso } from "../util/rotulos";

const CHAVES = ["busca", "curso", "area", "ano"] as const;

/** Monta os parametros da API a partir da URL (busca, curso, area, ano e pagina). */
export function paramsDaConsulta(busca: URLSearchParams): Record<string, string> {
  const params: Record<string, string> = {};
  for (const chave of [...CHAVES, "pagina"]) {
    const valor = busca.get(chave)?.trim();
    if (valor) params[chave] = valor;
  }
  return params;
}

export function ItemPublico({ tcc }: { tcc: TccPublico }) {
  const [baixando, setBaixando] = useState(false);
  const [erro, setErro] = useState("");

  async function baixarPdf() {
    setBaixando(true);
    setErro("");
    try {
      salvarArquivo(await baixar(`/publico/tccs/${tcc.id}/arquivo/`, undefined, "TCC.pdf"));
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível baixar o PDF.");
    } finally {
      setBaixando(false);
    }
  }

  return (
    <li className="cartao pilha-pequena consulta-item">
      <h2 className="consulta-titulo">
        {tcc.link ? (
          <a href={tcc.link} target="_blank" rel="noopener noreferrer">
            {tcc.titulo}
            <span className="visualmente-oculto"> (abre em nova aba)</span>
          </a>
        ) : (
          tcc.titulo
        )}
      </h2>
      {tcc.subtitulo && <p className="texto-suave">{tcc.subtitulo}</p>}
      <p className="campo-ajuda">
        {tcc.autor_nome} · Orientação: {tcc.orientador_nome}
        {tcc.coorientador_nome ? ` e ${tcc.coorientador_nome}` : ""}
      </p>
      <p className="campo-ajuda">
        {nomeDoCurso(tcc.curso_nome)} · {tcc.area_nome} · {tcc.ano} · {MODALIDADES[tcc.modalidade]}
      </p>
      <div className="acoes">
        {tcc.link && (
          <a href={tcc.link} target="_blank" rel="noopener noreferrer" className="botao-secundario">
            {tcc.link.includes("doi.org/") ? "Abrir pelo DOI" : "Abrir o trabalho"}
          </a>
        )}
        {tcc.texto_completo && (
          <button type="button" className="botao" onClick={baixarPdf} disabled={baixando}>
            {baixando ? "Baixando…" : "Baixar PDF"}
          </button>
        )}
      </div>
      {erro && (
        <p className="campo-erro" role="alert">
          {erro}
        </p>
      )}
    </li>
  );
}

/** D3b (9.2): consulta publica dos TCCs concluidos, sem login. */
export function ConsultaPublica() {
  const [busca, setBusca] = useSearchParams();
  const chave = busca.toString();
  const [texto, setTexto] = useState(busca.get("busca") ?? "");

  useEffect(() => {
    setTexto(busca.get("busca") ?? "");
  }, [busca]);

  const { dados: filtros } = useCarregar(() => api<FiltrosPublicos>("/publico/filtros/"), []);
  const { dados, erro, carregando } = useCarregar(
    () => api<PaginaConsultaPublica>("/publico/tccs/", { params: paramsDaConsulta(new URLSearchParams(chave)) }),
    [chave],
  );

  function mudar(campo: string, valor: string) {
    const novos = new URLSearchParams(busca);
    if (valor) novos.set(campo, valor);
    else novos.delete(campo);
    novos.delete("pagina");
    setBusca(novos, { replace: true });
  }

  function pesquisar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    mudar("busca", texto.trim());
  }

  function irParaPagina(pagina: number) {
    const novos = new URLSearchParams(busca);
    if (pagina > 1) novos.set("pagina", String(pagina));
    else novos.delete("pagina");
    setBusca(novos);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const totalPaginas = dados ? Math.max(1, Math.ceil(dados.total / dados.por_pagina)) : 1;
  const temFiltro = CHAVES.some((c) => busca.get(c));

  return (
    <div className="app">
      <a href="#conteudo-principal" className="pular-conteudo">
        Pular para o conteúdo principal
      </a>
      <header className="topo">
        <div className="topo-conteudo consulta-topo">
          <Link to="/consulta" className="marca">
            <Logo />
            SIGATCC
          </Link>
          <Link to="/login" className="link-botao">
            Entrar
          </Link>
        </div>
      </header>

      <main id="conteudo-principal" tabIndex={-1} className="conteudo pilha">
        <div className="pilha-pequena">
          <h1>Consulta pública de TCCs</h1>
          <p className="texto-suave">
            Trabalhos concluídos no NUCOMP/UEA que os autores e orientadores tornaram públicos.
          </p>
        </div>

        <form className="cartao filtros" role="search" aria-label="Buscar TCCs" onSubmit={pesquisar}>
          <div className="campo filtro-busca">
            <label htmlFor="consulta-busca">Título, autor ou orientador</label>
            <div className="consulta-busca">
              <input
                id="consulta-busca"
                type="search"
                value={texto}
                onChange={(e: ChangeEvent<HTMLInputElement>) => setTexto(e.target.value)}
              />
              <button type="submit" className="botao">
                Buscar
              </button>
            </div>
          </div>
          <div className="campo">
            <label htmlFor="consulta-curso">Curso</label>
            <select
              id="consulta-curso"
              value={busca.get("curso") ?? ""}
              onChange={(e) => mudar("curso", e.target.value)}
            >
              <option value="">Todos</option>
              {filtros?.cursos.map((c) => (
                <option key={c.id} value={c.id}>
                  {nomeDoCurso(c.nome)}
                </option>
              ))}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="consulta-area">Área</label>
            <select id="consulta-area" value={busca.get("area") ?? ""} onChange={(e) => mudar("area", e.target.value)}>
              <option value="">Todas</option>
              {filtros?.areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nome}
                </option>
              ))}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="consulta-ano">Ano</label>
            <select id="consulta-ano" value={busca.get("ano") ?? ""} onChange={(e) => mudar("ano", e.target.value)}>
              <option value="">Todos</option>
              {filtros?.anos.map((a) => (
                <option key={a} value={String(a)}>
                  {a}
                </option>
              ))}
            </select>
          </div>
        </form>

        {erro && <Alerta>{erro.message}</Alerta>}
        {carregando && (
          <p className="carregando" role="status">
            Buscando…
          </p>
        )}

        {dados && !carregando && (
          <>
            <p className="texto-suave" aria-live="polite">
              {dados.total === 0
                ? temFiltro
                  ? "Nenhum TCC público com esses filtros."
                  : "Ainda não há TCCs públicos."
                : `${dados.total} ${dados.total === 1 ? "trabalho encontrado" : "trabalhos encontrados"}`}
            </p>
            <ul className="pilha consulta-lista">
              {dados.resultados.map((tcc) => (
                <ItemPublico key={tcc.id} tcc={tcc} />
              ))}
            </ul>
            {totalPaginas > 1 && (
              <nav className="acoes" aria-label="Páginas">
                <button
                  type="button"
                  className="botao-secundario"
                  disabled={dados.pagina <= 1}
                  onClick={() => irParaPagina(dados.pagina - 1)}
                >
                  Anterior
                </button>
                <span className="texto-suave">
                  Página {dados.pagina} de {totalPaginas}
                </span>
                <button
                  type="button"
                  className="botao-secundario"
                  disabled={dados.pagina >= totalPaginas}
                  onClick={() => irParaPagina(dados.pagina + 1)}
                >
                  Próxima
                </button>
              </nav>
            )}
          </>
        )}
      </main>
    </div>
  );
}
