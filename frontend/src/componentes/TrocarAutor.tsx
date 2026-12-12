import { useState, type ChangeEvent, type FormEvent } from "react";

import { candidatosANovoAutor, problemaDoTexto } from "../api/cicloDeVida";
import { ErroApi, api } from "../api/cliente";
import type { ErrosFormulario } from "../api/erros";
import type { Aluno, TccDetalhe } from "../api/tipos";
import { useCarregar } from "../hooks/useCarregar";
import { Alerta } from "./Alerta";

type Props = {
  tcc: TccDetalhe;
  aoConcluir: (atualizado: TccDetalhe) => void;
  aoCancelar: () => void;
};

/** RBN07: o Professor de TCC troca o autor, com justificativa (fica no log). */
export function TrocarAutor({ tcc, aoConcluir, aoCancelar }: Props) {
  const { dados: alunos, erro: erroAlunos } = useCarregar(
    () => api<Aluno[]>("/alunos/", { params: { ativo: "true" } }),
    [],
  );
  const [autor, setAutor] = useState("");
  const [justificativa, setJustificativa] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<ErrosFormulario | null>(null);

  const candidatos = candidatosANovoAutor(alunos ?? [], tcc);
  const incompleto = !autor || Boolean(problemaDoTexto(justificativa, "a justificativa"));

  async function confirmar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (incompleto) return;
    setEnviando(true);
    setErros(null);
    try {
      const atualizado = await api<TccDetalhe>(`/tccs/${tcc.id}/autor/`, {
        metodo: "POST",
        corpo: { autor, justificativa: justificativa.trim() },
      });
      aoConcluir(atualizado);
    } catch (e) {
      setErros(e instanceof ErroApi ? e.erros : { geral: ["Não foi possível trocar o autor."], campos: {} });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="cartao cartao-destaque" onSubmit={confirmar} aria-labelledby="titulo-trocar-autor">
      <div className="pilha-pequena">
        <h2 id="titulo-trocar-autor">Trocar autor</h2>
        <p className="texto-suave">
          Autor atual: {tcc.autor_nome}. O novo autor precisa ser do mesmo curso e não pode ter outro TCC ativo. A
          troca e a justificativa ficam na auditoria.
        </p>
      </div>

      {(erros || erroAlunos) && (
        <Alerta>
          {[
            ...(erros ? [...erros.geral, ...Object.values(erros.campos)] : []),
            ...(erroAlunos ? ["Não foi possível carregar os alunos."] : []),
          ].map((m) => (
            <div key={m}>{m}</div>
          ))}
        </Alerta>
      )}

      <div className="campo">
        <label htmlFor="novo-autor">
          Novo autor <span className="obrigatorio">*</span>
        </label>
        <select id="novo-autor" value={autor} onChange={(e: ChangeEvent<HTMLSelectElement>) => setAutor(e.target.value)}>
          <option value="">Selecione</option>
          {candidatos.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nome_completo} · {a.matricula}
            </option>
          ))}
        </select>
      </div>

      <div className="campo">
        <label htmlFor="justificativa-autor">
          Justificativa <span className="obrigatorio">*</span>
        </label>
        <textarea
          id="justificativa-autor"
          rows={3}
          value={justificativa}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setJustificativa(e.target.value)}
        />
      </div>

      <div className="acoes">
        <button type="button" className="botao-secundario" onClick={aoCancelar}>
          Cancelar
        </button>
        <button type="submit" className="botao" disabled={incompleto || enviando}>
          {enviando ? "Salvando…" : "Trocar autor"}
        </button>
      </div>
    </form>
  );
}
