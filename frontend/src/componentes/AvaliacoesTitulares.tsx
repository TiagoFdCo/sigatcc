import type { PainelAvaliacao, SituacaoAvaliacaoMembro } from "../types/avaliacao";
import { formatarDataHora } from "../util/rotulos";
import { mostrarNota } from "../util/nota";

const SITUACAO: Record<SituacaoAvaliacaoMembro, string> = {
  AGUARDANDO_DEFESA: "Aguardando defesa",
  PENDENTE: "Pendente",
  ENVIADA: "Enviada",
};

/**
 * D12 (6.4): os 3 membros em exercício e a nota final. A média vem pronta da
 * API (RD28) e só existe quando as 3 avaliações chegaram.
 */
export function AvaliacoesTitulares({ painel }: { painel: PainelAvaliacao }) {
  const emExercicio = painel.membros.filter((m) => m.em_exercicio);
  const notas = emExercicio.map((m) => mostrarNota(m.nota));

  return (
    <aside className="cartao pilha coluna-lateral" aria-labelledby="titulo-titulares">
      <h2 id="titulo-titulares">Avaliações dos titulares</h2>
      <ul className="membros">
        {emExercicio.map((m) => (
          <li key={m.participacao_id} className="membro-linha">
            <div className="pilha-pequena">
              <strong>{m.nome}</strong>
              <span className="campo-ajuda">
                {m.papel}
                {m.voce ? " (você)" : ""}
              </span>
            </div>
            <span className={m.situacao === "ENVIADA" ? "selo selo-apresentado" : "selo selo-em"}>
              {SITUACAO[m.situacao]}
              {m.situacao === "ENVIADA" && m.nota ? ` · ${mostrarNota(m.nota)}` : ""}
            </span>
          </li>
        ))}
      </ul>
      <div className="cartao-destaque pilha-pequena">
        {painel.nota_final ? (
          <>
            <span className="texto-rotulo">Nota final da banca</span>
            <strong className="numero">{mostrarNota(painel.nota_final)}</strong>
            <span className="campo-ajuda">
              ({notas.join(" + ")}) ÷ 3 · calculada em {formatarDataHora(painel.nota_final_calculada_em)}
            </span>
          </>
        ) : (
          <>
            <strong>Nota final</strong>
            <span className="campo-ajuda">
              Calculada pela média das 3 avaliações quando todas forem enviadas. O suplente só avalia se substituir
              um titular ausente.
            </span>
          </>
        )}
      </div>
    </aside>
  );
}
