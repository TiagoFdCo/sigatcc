import { useState, type ChangeEvent, type FormEvent } from "react";

import { ErroApi } from "../api/cliente";
import type { EnvioAvaliacao, PainelAvaliacao } from "../types/avaliacao";
import { formatarDataHora } from "../util/rotulos";
import { lerNota, mostrarNota } from "../util/nota";
import { Alerta } from "./Alerta";

type Erros = { nota?: string; parecer?: string; presente?: string };

const MSG_PARECER = "Escreva o parecer. Ele é obrigatório e vai para a ata da banca.";
const MSG_PRESENCA =
  "Só quem esteve na defesa avalia. Se você faltou, avise o Professor de TCC para registrar o suplente.";

/**
 * D12 (6.4): "Sua avaliação". Quem pode avaliar e quando vem da API
 * (painel.voce); aqui só conferimos o formato antes de enviar.
 */
export function FormularioAvaliacao({
  painel,
  enviar,
  aoEnviar,
}: {
  painel: PainelAvaliacao;
  enviar: (envio: EnvioAvaliacao) => Promise<PainelAvaliacao>;
  aoEnviar: (novo: PainelAvaliacao) => void;
}) {
  const [nota, setNota] = useState("");
  const [parecer, setParecer] = useState("");
  const [presente, setPresente] = useState(true);
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const { voce } = painel;
  const meu = painel.membros.find((m) => m.voce);
  const papel = meu?.papel ?? "";

  if (voce.avaliacao) {
    return (
      <section className="cartao pilha" aria-labelledby="titulo-minha-avaliacao">
        <div className="pilha-pequena">
          <h2 id="titulo-minha-avaliacao">Sua avaliação · {papel.toLowerCase()}</h2>
          <span className="campo-ajuda">Enviada em {formatarDataHora(voce.avaliacao.enviada_em)}</span>
        </div>
        <dl className="lista-dados">
          <div>
            <dt>Nota</dt>
            <dd>
              <strong className="numero">{mostrarNota(voce.avaliacao.nota)}</strong>
            </dd>
          </div>
          <div>
            <dt>Presença</dt>
            <dd>Esteve presente</dd>
          </div>
          <div>
            <dt>Parecer</dt>
            <dd className="texto-parecer">{voce.avaliacao.parecer}</dd>
          </div>
        </dl>
        <p className="campo-ajuda">
          A nota não pode mais ser editada por você. Para corrigir, fale com o Professor de TCC: a correção fica
          registrada no log de auditoria.
        </p>
      </section>
    );
  }

  if (!voce.participacao_id) return null; // Professor de TCC ou secretaria que não compõe a banca

  // Suplente sem substituição, titular substituído etc.: o formulário não aparece.
  const suplenteSemSubstituicao = voce.tipo_membro === "SUPLENTE" && !meu?.substituiu_titular;
  if (!voce.pode_avaliar && (painel.avaliacao_aberta || suplenteSemSubstituicao)) {
    return <Alerta tom="info">{voce.motivo}</Alerta>;
  }
  // Antes da defesa o formulário aparece desabilitado (protótipo "Avaliação antes da defesa").
  const bloqueado = !voce.pode_avaliar || enviando;

  async function aoSubmeter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const lida = lerNota(nota);
    const novos: Erros = {};
    if (lida.erro) novos.nota = lida.erro;
    if (!parecer.trim()) novos.parecer = MSG_PARECER;
    if (!presente) novos.presente = MSG_PRESENCA;
    setErros(novos);
    const quantos = Object.keys(novos).length;
    if (quantos > 0 || !lida.valor) {
      setErroGeral(`Corrija ${quantos} campo${quantos > 1 ? "s" : ""} para enviar. Nada foi salvo.`);
      return;
    }
    setErroGeral(null);
    setEnviando(true);
    try {
      aoEnviar(await enviar({ nota: lida.valor, parecer: parecer.trim(), presente }));
    } catch (falha) {
      if (falha instanceof ErroApi) {
        setErros(falha.erros.campos as Erros);
        setErroGeral(falha.erros.geral[0] ?? "Corrija os campos para enviar. Nada foi salvo.");
      } else {
        setErroGeral("Não foi possível enviar a avaliação. Tente de novo.");
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="cartao pilha" aria-labelledby="titulo-minha-avaliacao">
      <h2 id="titulo-minha-avaliacao">Sua avaliação · {papel.toLowerCase()}</h2>
      {erroGeral && <Alerta>{erroGeral}</Alerta>}
      <form className="pilha" onSubmit={aoSubmeter} noValidate>
        <div className="campo campo-medio">
          <label htmlFor="nota">
            Nota (0 a 10) <span className="obrigatorio">*</span>
          </label>
          <input
            id="nota"
            inputMode="decimal"
            value={nota}
            disabled={bloqueado}
            aria-invalid={Boolean(erros.nota)}
            aria-describedby="nota-ajuda"
            onChange={(e: ChangeEvent<HTMLInputElement>) => setNota(e.target.value)}
          />
          <span id="nota-ajuda" className={erros.nota ? "campo-erro" : "campo-ajuda"}>
            {erros.nota ?? "Até duas casas decimais."}
          </span>
        </div>
        <div className="campo">
          <label htmlFor="parecer">
            Parecer <span className="obrigatorio">*</span>
          </label>
          <textarea
            id="parecer"
            rows={5}
            value={parecer}
            disabled={bloqueado}
            aria-invalid={Boolean(erros.parecer)}
            onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setParecer(e.target.value)}
          />
          {erros.parecer && <span className="campo-erro">{erros.parecer}</span>}
        </div>
        <label className="opcao">
          <input
            type="checkbox"
            checked={presente}
            disabled={bloqueado}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setPresente(e.target.checked)}
          />
          <span className="opcao-texto">Estive presente na defesa</span>
        </label>
        {erros.presente && <span className="campo-erro">{erros.presente}</span>}
        <p className="campo-ajuda">
          {painel.avaliacao_aberta
            ? "Depois de enviada, a nota só pode ser corrigida pelo Professor de TCC, com registro no log."
            : "Enquanto isso, você pode ler o TCC e conferir os dados da banca."}
        </p>
        <div className="acoes">
          <button type="submit" className="botao" disabled={bloqueado}>
            {enviando ? "Enviando…" : "Enviar avaliação"}
          </button>
        </div>
      </form>
    </section>
  );
}
