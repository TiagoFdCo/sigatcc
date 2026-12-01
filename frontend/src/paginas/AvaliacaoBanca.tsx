import { Link, useParams } from "react-router-dom";

import { buscarPainelAvaliacao, enviarAvaliacao } from "../api/avaliacao";
import { Alerta } from "../componentes/Alerta";
import { AvaliacoesTitulares } from "../componentes/AvaliacoesTitulares";
import { FormularioAvaliacao } from "../componentes/FormularioAvaliacao";
import { GestaoAvaliacoes } from "../componentes/GestaoAvaliacoes";
import { useCarregar } from "../hooks/useCarregar";
import type { PainelAvaliacao } from "../types/avaliacao";
import { formatarDataHora } from "../util/rotulos";

/** "25/11/2026, das 14:00 às 16:00" */
export function descreverHorario(inicio: string, fim: string) {
  const hora = (iso: string) =>
    new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const dia = new Date(inicio).toLocaleDateString("pt-BR");
  return `${dia}, das ${hora(inicio)} às ${hora(fim)}`;
}

export function CabecalhoAvaliacao({ painel }: { painel: PainelAvaliacao }) {
  return (
    <div className="pilha-pequena">
      <h1>Avaliação da banca</h1>
      <p className="texto-suave">
        {painel.autor_nome} · defesa em {descreverHorario(painel.data_hora_inicio, painel.data_hora_fim)}
        {painel.local ? ` · ${painel.local}` : ""}
      </p>
    </div>
  );
}

export function AvisoDoPainel({ painel }: { painel: PainelAvaliacao }) {
  if (!painel.avaliacao_aberta) {
    return (
      <Alerta tom="info">
        <strong>A avaliação abre depois da defesa.</strong> Você poderá lançar sua nota a partir de{" "}
        {formatarDataHora(painel.data_hora_fim)}, quando termina o horário da banca.
      </Alerta>
    );
  }
  if (painel.nota_final) {
    return (
      <Alerta tom="sucesso">
        <strong>Avaliação enviada.</strong> As 3 avaliações foram lançadas e a nota final já aparece no TCC. A
        situação passou para “Apresentado”.
      </Alerta>
    );
  }
  return null;
}

/**
 * D12 (6.4, RBN60, RD28): tela de avaliação da banca. Tudo o que é regra
 * (quem avalia, quando abre, média, situação do TCC) vem da API.
 */
export function AvaliacaoBanca() {
  const { id = "" } = useParams<{ id: string }>();
  const { dados: painel, setDados, erro, carregando } = useCarregar(() => buscarPainelAvaliacao(id), [id]);

  if (carregando) return <p className="carregando">Carregando a avaliação da banca…</p>;
  if (erro || !painel) {
    return (
      <div className="pilha conteudo-estreito">
        <Alerta>{erro?.status === 404 ? "Banca não encontrada." : (erro?.message ?? "Não foi possível abrir.")}</Alerta>
        <Link to="/tccs" className="botao botao-secundario">
          Voltar para os TCCs
        </Link>
      </div>
    );
  }

  return (
    <div className="pilha">
      <nav aria-label="Trilha" className="trilha">
        <Link to={`/tccs/${painel.tcc_id}`}>‹ {painel.tcc_titulo}</Link>
      </nav>
      <CabecalhoAvaliacao painel={painel} />
      <AvisoDoPainel painel={painel} />
      <div className="duas-colunas">
        <div className="pilha coluna-principal">
          <FormularioAvaliacao painel={painel} enviar={(envio) => enviarAvaliacao(id, envio)} aoEnviar={setDados} />
          {painel.voce.pode_gerenciar && <GestaoAvaliacoes painel={painel} aoAtualizar={setDados} />}
        </div>
        <AvaliacoesTitulares painel={painel} />
      </div>
    </div>
  );
}
