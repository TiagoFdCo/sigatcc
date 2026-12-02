import { useState, type ChangeEvent, type FormEvent } from "react";

import { corrigirNota, registrarSubstituicao } from "../api/avaliacao";
import { ErroApi } from "../api/cliente";
import type { MembroAvaliacao, PainelAvaliacao } from "../types/avaliacao";
import { lerNota, mostrarNota } from "../util/nota";
import { Alerta } from "./Alerta";

function presenca(m: MembroAvaliacao) {
  if (m.presente === false) return "Ausente";
  if (m.presente === true) return "Presente";
  return "—";
}

/**
 * D12 (6.4): visão do Professor de TCC (protótipo "Substituição e correção de
 * nota"). Registra o suplente no lugar de um titular ausente e corrige uma
 * nota enviada, com motivo obrigatório que vai para o log de auditoria.
 */
export function GestaoAvaliacoes({
  painel,
  aoAtualizar,
}: {
  painel: PainelAvaliacao;
  aoAtualizar: (novo: PainelAvaliacao) => void;
}) {
  const titularesSubstituiveis = painel.membros.filter(
    (m) => m.tipo_membro === "TITULAR" && m.presente !== false && m.situacao !== "ENVIADA",
  );
  const suplentesLivres = painel.membros.filter((m) => m.tipo_membro === "SUPLENTE" && !m.substituiu_titular);

  const [titular, setTitular] = useState("");
  const [suplente, setSuplente] = useState("");
  const [corrigindo, setCorrigindo] = useState<MembroAvaliacao | null>(null);
  const [notaNova, setNotaNova] = useState("");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function executar(acao: () => Promise<PainelAvaliacao>) {
    setOcupado(true);
    setErro(null);
    try {
      aoAtualizar(await acao());
      return true;
    } catch (falha) {
      setErro(falha instanceof ErroApi ? falha.message : "Não foi possível salvar. Tente de novo.");
      return false;
    } finally {
      setOcupado(false);
    }
  }

  async function substituir(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!titular || !suplente) {
      setErro("Escolha o titular ausente e o suplente que assume.");
      return;
    }
    if (await executar(() => registrarSubstituicao(painel.banca_id, titular, suplente))) {
      setTitular("");
      setSuplente("");
    }
  }

  async function salvarCorrecao(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!corrigindo) return;
    const lida = lerNota(notaNova);
    if (!lida.valor) {
      setErro(lida.erro);
      return;
    }
    if (!motivo.trim()) {
      setErro("Informe o motivo da correção.");
      return;
    }
    const valor = lida.valor;
    if (await executar(() => corrigirNota(painel.banca_id, corrigindo.participacao_id, valor, motivo.trim()))) {
      setCorrigindo(null);
      setNotaNova("");
      setMotivo("");
    }
  }

  return (
    <section className="cartao pilha" aria-labelledby="titulo-gestao">
      <h2 id="titulo-gestao">Avaliações da banca · visão do Professor de TCC</h2>
      {erro && <Alerta>{erro}</Alerta>}
      <div className="tabela-caixa">
        <table className="tabela">
          <thead>
            <tr>
              <th scope="col">Membro</th>
              <th scope="col">Papel</th>
              <th scope="col">Presença</th>
              <th scope="col">Nota</th>
              <th scope="col">
                <span className="visualmente-oculto">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {painel.membros.map((m) => (
              <tr key={m.participacao_id}>
                <td>{m.nome}</td>
                <td>{m.papel}</td>
                <td>{presenca(m)}</td>
                <td>{m.situacao === "ENVIADA" ? mostrarNota(m.nota) : m.em_exercicio ? "Pendente" : "—"}</td>
                <td>
                  {m.situacao === "ENVIADA" && (
                    <button
                      type="button"
                      className="botao botao-contorno"
                      onClick={() => {
                        setCorrigindo(m);
                        setNotaNova(mostrarNota(m.nota));
                        setMotivo("");
                      }}
                    >
                      Corrigir nota
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {corrigindo && (
        <form className="pilha-pequena cartao-destaque" onSubmit={salvarCorrecao} aria-label="Corrigir nota">
          <h3>Corrigir nota · {corrigindo.nome}</h3>
          <div className="grade">
            <div className="campo campo-fixo">
              <span className="texto-rotulo">Nota enviada</span>
              <strong>{mostrarNota(corrigindo.nota)}</strong>
            </div>
            <div className="campo campo-medio">
              <label htmlFor="nota-corrigida">Nota corrigida</label>
              <input
                id="nota-corrigida"
                inputMode="decimal"
                value={notaNova}
                onChange={(e: ChangeEvent<HTMLInputElement>) => setNotaNova(e.target.value)}
              />
            </div>
          </div>
          <div className="campo">
            <label htmlFor="motivo-correcao">
              Motivo da correção <span className="obrigatorio">*</span>
            </label>
            <textarea
              id="motivo-correcao"
              rows={3}
              value={motivo}
              onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setMotivo(e.target.value)}
            />
            <span className="campo-ajuda">Obrigatório. Fica no log de auditoria com seu nome, a data e os dois valores.</span>
          </div>
          <div className="acoes">
            <button type="button" className="botao botao-secundario" onClick={() => setCorrigindo(null)}>
              Cancelar
            </button>
            <button type="submit" className="botao" disabled={ocupado}>
              Salvar correção
            </button>
          </div>
        </form>
      )}

      {titularesSubstituiveis.length > 0 && suplentesLivres.length > 0 && (
        <form className="pilha-pequena" onSubmit={substituir} aria-label="Registrar substituição de titular">
          <h3>Registrar substituição de titular</h3>
          <div className="grade">
            <div className="campo">
              <label htmlFor="titular-ausente">Titular ausente</label>
              <select
                id="titular-ausente"
                value={titular}
                onChange={(e: ChangeEvent<HTMLSelectElement>) => setTitular(e.target.value)}
              >
                <option value="">Escolha</option>
                {titularesSubstituiveis.map((m) => (
                  <option key={m.participacao_id} value={m.participacao_id}>
                    {m.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="campo">
              <label htmlFor="suplente-assume">Suplente que assume</label>
              <select
                id="suplente-assume"
                value={suplente}
                onChange={(e: ChangeEvent<HTMLSelectElement>) => setSuplente(e.target.value)}
              >
                <option value="">Escolha</option>
                {suplentesLivres.map((m) => (
                  <option key={m.participacao_id} value={m.participacao_id}>
                    {m.nome}
                  </option>
                ))}
              </select>
              <span className="campo-ajuda">Só suplentes desta banca. O suplente passa a avaliar no lugar do titular.</span>
            </div>
          </div>
          <div className="acoes">
            <button type="submit" className="botao botao-contorno" disabled={ocupado}>
              Registrar substituição
            </button>
          </div>
        </form>
      )}
      <p className="campo-ajuda">
        A nota final só é calculada quando os 3 titulares em exercício tiverem enviado a avaliação.
      </p>
    </section>
  );
}
