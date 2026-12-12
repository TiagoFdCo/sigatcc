import { useState, type ChangeEvent, type FormEvent } from "react";

import { problemaDoTexto } from "../api/cicloDeVida";
import { ErroApi, api } from "../api/cliente";
import type { ErrosFormulario } from "../api/erros";
import type { TccDetalhe } from "../api/tipos";
import { Alerta } from "./Alerta";

type Props = {
  tcc: TccDetalhe;
  aoConcluir: (atualizado: TccDetalhe) => void;
  aoCancelar: () => void;
};

/** RBN08 e RD13: o Professor de TCC inativa o TCC com motivo. Nada se apaga. */
export function InativarTcc({ tcc, aoConcluir, aoCancelar }: Props) {
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<ErrosFormulario | null>(null);

  const incompleto = Boolean(problemaDoTexto(motivo, "o motivo"));

  async function confirmar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (incompleto) return;
    setEnviando(true);
    setErros(null);
    try {
      const atualizado = await api<TccDetalhe>(`/tccs/${tcc.id}/inativar/`, {
        metodo: "POST",
        corpo: { motivo: motivo.trim() },
      });
      aoConcluir(atualizado);
    } catch (e) {
      setErros(e instanceof ErroApi ? e.erros : { geral: ["Não foi possível inativar o TCC."], campos: {} });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="cartao cartao-destaque" onSubmit={confirmar} aria-labelledby="titulo-inativar">
      <div className="pilha-pequena">
        <h2 id="titulo-inativar">Inativar TCC</h2>
        <p className="texto-suave">
          O TCC deixa de aparecer como ativo e o aluno fica livre para um novo TCC no curso. Nada é apagado: o histórico
          e a auditoria continuam. Não é possível inativar um TCC cuja defesa já aconteceu.
        </p>
      </div>

      {erros && (
        <Alerta>
          {[...erros.geral, ...Object.values(erros.campos)].map((m) => (
            <div key={m}>{m}</div>
          ))}
        </Alerta>
      )}

      <div className="campo">
        <label htmlFor="motivo-inativacao">
          Motivo <span className="obrigatorio">*</span>
        </label>
        <textarea
          id="motivo-inativacao"
          rows={3}
          value={motivo}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setMotivo(e.target.value)}
        />
      </div>

      <div className="acoes">
        <button type="button" className="botao-secundario" onClick={aoCancelar}>
          Cancelar
        </button>
        <button type="submit" className="botao" disabled={incompleto || enviando}>
          {enviando ? "Salvando…" : "Inativar TCC"}
        </button>
      </div>
    </form>
  );
}
