import { useState, type ChangeEvent, type FormEvent } from "react";

import { ErroApi, api } from "../api/cliente";
import type { ErrosFormulario } from "../api/erros";
import type { TccDetalhe } from "../api/tipos";
import { Alerta } from "./Alerta";

type Props = {
  tcc: TccDetalhe;
  aoConcluir: (atualizado: TccDetalhe) => void;
  aoCancelar: () => void;
};

export const TAMANHO_MAXIMO_COMPROVANTE = 20 * 1024 * 1024; // 20 MB, igual ao back-end

/** Confere antes de enviar; o back-end confere de novo (inclusive o conteudo %PDF-). */
export function problemaNoComprovante(arquivo: Pick<File, "name" | "size"> | null | undefined): string | null {
  if (!arquivo) return null; // o comprovante e opcional se houver o link
  if (!arquivo.name.toLowerCase().endsWith(".pdf")) return "Envie o comprovante em PDF.";
  if (arquivo.size > TAMANHO_MAXIMO_COMPROVANTE) return "O arquivo passa de 20 MB.";
  return null;
}

const CAMPOS = ["periodico", "issn_doi", "data_publicacao", "comprovante_arquivo_path", "link_artigo"];

/** C1: registra a publicacao e aprova o TCC por publicacao numa so operacao. */
export function FormularioPublicacao({ tcc, aoConcluir, aoCancelar }: Props) {
  const [periodico, setPeriodico] = useState("");
  const [issnDoi, setIssnDoi] = useState("");
  const [data, setData] = useState("");
  const [comprovante, setComprovante] = useState<File | null>(null);
  const [link, setLink] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<ErrosFormulario | null>(null);

  // Data local (nao UTC): a API recusa data futura
  const agora = new Date();
  const hoje = [
    agora.getFullYear(),
    String(agora.getMonth() + 1).padStart(2, "0"),
    String(agora.getDate()).padStart(2, "0"),
  ].join("-");

  // D15: basta o comprovante OU o link do artigo
  const semComprovacao = !comprovante && !link.trim();
  const problemaComprovante = problemaNoComprovante(comprovante);
  const incompleto = !periodico.trim() || !issnDoi.trim() || !data || semComprovacao || Boolean(problemaComprovante);
  const erroCampo = (campo: string) => erros?.campos[campo];
  // Erros de campos que nao estao no formulario (ex.: "tcc") vao no alerta
  const foraDoFormulario = Object.entries(erros?.campos ?? {})
    .filter(([campo]) => !CAMPOS.includes(campo))
    .map(([, mensagem]) => mensagem);

  async function confirmar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (incompleto) return;
    setEnviando(true);
    setErros(null);
    try {
      const corpo = new FormData();
      corpo.append("periodico", periodico.trim());
      corpo.append("issn_doi", issnDoi.trim());
      corpo.append("data_publicacao", data);
      if (comprovante) corpo.append("comprovante", comprovante);
      if (link.trim()) corpo.append("link_artigo", link.trim());
      const atualizado = await api<TccDetalhe>(`/tccs/${tcc.id}/publicacao/`, { metodo: "POST", corpo });
      aoConcluir(atualizado);
    } catch (e) {
      setErros(
        e instanceof ErroApi ? e.erros : { geral: ["Não foi possível registrar a publicação."], campos: {} },
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="cartao cartao-destaque" onSubmit={confirmar} aria-labelledby="titulo-publicacao-form">
      <div className="pilha-pequena">
        <h2 id="titulo-publicacao-form">Registrar publicação</h2>
        <p className="texto-suave">
          Registra a publicação e aprova o TCC por publicação, sem banca. A mudança fica no histórico e na auditoria.
        </p>
      </div>

      {erros && (erros.geral.length > 0 || foraDoFormulario.length > 0) && (
        <Alerta>
          {[...erros.geral, ...foraDoFormulario].map((m) => (
            <div key={m}>{m}</div>
          ))}
        </Alerta>
      )}

      <div className="grade">
        <div className="campo">
          <label htmlFor="pub-periodico">
            Periódico ou evento <span className="obrigatorio">*</span>
          </label>
          <input
            id="pub-periodico"
            type="text"
            maxLength={300}
            value={periodico}
            aria-invalid={Boolean(erroCampo("periodico"))}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setPeriodico(e.target.value)}
          />
          {erroCampo("periodico") && <span className="campo-erro">{erroCampo("periodico")}</span>}
        </div>
        <div className="campo">
          <label htmlFor="pub-issn-doi">
            ISSN ou DOI <span className="obrigatorio">*</span>
          </label>
          <input
            id="pub-issn-doi"
            type="text"
            maxLength={100}
            value={issnDoi}
            aria-invalid={Boolean(erroCampo("issn_doi"))}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setIssnDoi(e.target.value)}
          />
          {erroCampo("issn_doi") && <span className="campo-erro">{erroCampo("issn_doi")}</span>}
        </div>
      </div>

      <div className="grade">
        <div className="campo">
          <label htmlFor="pub-data">
            Data de publicação <span className="obrigatorio">*</span>
          </label>
          <input
            id="pub-data"
            type="date"
            max={hoje}
            value={data}
            aria-invalid={Boolean(erroCampo("data_publicacao"))}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setData(e.target.value)}
          />
          {erroCampo("data_publicacao") ? (
            <span className="campo-erro">{erroCampo("data_publicacao")}</span>
          ) : (
            <span className="campo-ajuda">Não pode ser uma data futura.</span>
          )}
        </div>
        <div className="campo">
          <label htmlFor="pub-link">Link do artigo</label>
          <input
            id="pub-link"
            type="url"
            placeholder="https://"
            value={link}
            aria-invalid={Boolean(erroCampo("link_artigo"))}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setLink(e.target.value)}
          />
          {erroCampo("link_artigo") && <span className="campo-erro">{erroCampo("link_artigo")}</span>}
        </div>
      </div>

      <div className="campo">
        <label htmlFor="pub-comprovante">Comprovante (PDF)</label>
        <input
          id="pub-comprovante"
          type="file"
          accept="application/pdf,.pdf"
          aria-invalid={Boolean(problemaComprovante || erroCampo("comprovante_arquivo_path"))}
          onChange={(e: ChangeEvent<HTMLInputElement>) => setComprovante(e.target.files?.[0] ?? null)}
        />
        {problemaComprovante || erroCampo("comprovante_arquivo_path") ? (
          <span className="campo-erro">{problemaComprovante ?? erroCampo("comprovante_arquivo_path")}</span>
        ) : (
          <span className="campo-ajuda">
            Envie o comprovante em PDF (até 20 MB), informe o link do artigo, ou os dois.
          </span>
        )}
      </div>

      <div className="acoes">
        <button type="button" className="botao-secundario" onClick={aoCancelar}>
          Cancelar
        </button>
        <button type="submit" className="botao" disabled={incompleto || enviando}>
          {enviando ? "Salvando…" : "Registrar e aprovar"}
        </button>
      </div>
    </form>
  );
}
