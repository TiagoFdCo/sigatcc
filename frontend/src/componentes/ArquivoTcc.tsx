import { useRef, useState, type ChangeEvent, type FormEvent } from "react";

import { ErroApi, api, baixar, salvarArquivo } from "../api/cliente";
import type { TccDetalhe, UsuarioLogado } from "../api/tipos";

export const TAMANHO_MAXIMO_PDF = 20 * 1024 * 1024; // 20 MB, igual ao back-end

/** Mesma regra do back-end (RBN59): o orientador envia; o Professor de TCC tambem (RD29). */
export function podeEnviarArquivo(
  usuario: Pick<UsuarioLogado, "id" | "professor_tcc"> | null | undefined,
  tcc: Pick<TccDetalhe, "orientador" | "ativo">,
): boolean {
  if (!usuario || !tcc.ativo) return false;
  return usuario.id === tcc.orientador || usuario.professor_tcc;
}

/** Confere antes de enviar; o back-end confere de novo (inclusive o conteudo %PDF-). */
export function problemaNoArquivo(arquivo: Pick<File, "name" | "size"> | null | undefined): string | null {
  if (!arquivo) return "Escolha o arquivo do TCC em PDF.";
  if (!arquivo.name.toLowerCase().endsWith(".pdf")) return "Envie o TCC em PDF. Outro formato não é aceito.";
  if (arquivo.size > TAMANHO_MAXIMO_PDF) return "O arquivo passa de 20 MB.";
  return null;
}

type Props = {
  tcc: TccDetalhe;
  usuario: UsuarioLogado | null | undefined;
  aoEnviar: (atualizado: TccDetalhe) => void;
};

/** D11 (5.4): o PDF do TCC: baixar (quem ve o TCC ou a banca) e enviar (orientador). */
export function ArquivoTcc({ tcc, usuario, aoEnviar }: Props) {
  const entrada = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [baixando, setBaixando] = useState(false);
  const [erro, setErro] = useState<string>("");
  const [sucesso, setSucesso] = useState<string>("");

  const podeEnviar = podeEnviarArquivo(usuario, tcc);

  function escolher(evento: ChangeEvent<HTMLInputElement>) {
    const escolhido = evento.target.files?.[0] ?? null;
    setArquivo(escolhido);
    setSucesso("");
    setErro(escolhido ? (problemaNoArquivo(escolhido) ?? "") : "");
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const problema = problemaNoArquivo(arquivo);
    if (problema || !arquivo) {
      setErro(problema ?? "");
      return;
    }
    setEnviando(true);
    setErro("");
    try {
      const corpo = new FormData();
      corpo.append("arquivo", arquivo);
      const atualizado = await api<TccDetalhe>(`/tccs/${tcc.id}/arquivo/`, { metodo: "POST", corpo });
      aoEnviar(atualizado);
      setSucesso(tcc.tem_arquivo ? "Arquivo substituído." : "Arquivo enviado.");
      setArquivo(null);
      if (entrada.current) entrada.current.value = "";
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível enviar o arquivo.");
    } finally {
      setEnviando(false);
    }
  }

  async function baixarPdf() {
    setBaixando(true);
    setErro("");
    try {
      salvarArquivo(await baixar(`/tccs/${tcc.id}/arquivo/`, undefined, "TCC.pdf"));
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível baixar o arquivo.");
    } finally {
      setBaixando(false);
    }
  }

  return (
    <section className="cartao pilha" aria-labelledby="titulo-arquivo-tcc">
      <div className="pilha-pequena">
        <h2 id="titulo-arquivo-tcc">Arquivo do TCC</h2>
        <p className="texto-suave">
          {tcc.tem_arquivo
            ? "O PDF do trabalho está disponível para quem acompanha o TCC e para a banca."
            : "O orientador ainda não enviou o PDF do trabalho."}
        </p>
      </div>

      {erro && (
        <p className="campo-erro" role="alert">
          {erro}
        </p>
      )}
      {sucesso && (
        <p className="campo-ajuda" role="status">
          {sucesso}
        </p>
      )}

      {tcc.tem_arquivo && (
        <div className="acoes">
          <button type="button" className="botao-secundario" onClick={baixarPdf} disabled={baixando}>
            {baixando ? "Baixando…" : "Baixar PDF"}
          </button>
        </div>
      )}

      {podeEnviar && (
        <form className="pilha-pequena" onSubmit={enviar}>
          <label htmlFor="arquivo-tcc" className="rotulo">
            {tcc.tem_arquivo ? "Substituir o PDF" : "Enviar o PDF"}
          </label>
          <input
            ref={entrada}
            id="arquivo-tcc"
            type="file"
            accept=".pdf,application/pdf"
            onChange={escolher}
            aria-describedby="ajuda-arquivo-tcc"
          />
          <span id="ajuda-arquivo-tcc" className="campo-ajuda">
            Só PDF, até 20 MB. Um novo envio substitui o anterior.
          </span>
          <div className="acoes">
            <button
              type="submit"
              className="botao"
              disabled={!arquivo || Boolean(problemaNoArquivo(arquivo)) || enviando}
            >
              {enviando ? "Enviando…" : "Enviar"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
