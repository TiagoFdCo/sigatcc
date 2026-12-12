import { useState } from "react";

import { ErroApi, baixar, salvarArquivo } from "../api/cliente";

/** A8: baixa o PDF do comprovante da publicacao (mesmo acesso do PDF do TCC). */
export function BaixarComprovante({ tccId }: { tccId: string }) {
  const [baixando, setBaixando] = useState(false);
  const [erro, setErro] = useState("");

  async function baixarPdf() {
    setBaixando(true);
    setErro("");
    try {
      salvarArquivo(await baixar(`/tccs/${tccId}/comprovante/`, undefined, "comprovante.pdf"));
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : "Não foi possível baixar o comprovante.");
    } finally {
      setBaixando(false);
    }
  }

  return (
    <>
      <button type="button" className="botao-secundario" onClick={baixarPdf} disabled={baixando}>
        {baixando ? "Baixando…" : "Baixar comprovante (PDF)"}
      </button>
      {erro && (
        <span className="campo-erro" role="alert">
          {erro}
        </span>
      )}
    </>
  );
}
