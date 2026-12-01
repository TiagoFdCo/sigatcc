/**
 * D12 (6.4): tipos da avaliação da banca. Espelham a resposta de
 * GET /api/bancas/{id}/avaliacao/ (backend core/api/avaliacao.py).
 * Notas vêm como texto com 2 casas ("8.75") para não perder precisão.
 */

export type SituacaoAvaliacaoMembro = "AGUARDANDO_DEFESA" | "PENDENTE" | "ENVIADA";

export interface MembroAvaliacao {
  participacao_id: string;
  usuario_id: string;
  nome: string;
  tipo_membro: "TITULAR" | "SUPLENTE";
  membro_externo: boolean;
  papel: string;
  /** Titular presente ou suplente que substituiu um titular: é quem avalia. */
  em_exercicio: boolean;
  presente: boolean | null;
  substituiu_titular: boolean;
  situacao: SituacaoAvaliacaoMembro;
  nota: string | null;
  enviada_em: string | null;
  /** Só aparece para o próprio membro e para o Professor de TCC. */
  parecer: string | null;
  voce: boolean;
}

export interface MinhaAvaliacao {
  nota: string;
  parecer: string;
  presente: boolean;
  enviada_em: string;
}

export interface PainelAvaliacao {
  banca_id: string;
  tcc_id: string;
  tcc_titulo: string;
  tcc_status: string;
  autor_nome: string;
  orientador_nome: string;
  curso_nome: string;
  data_hora_inicio: string;
  data_hora_fim: string;
  tipo_local: "PRESENCIAL" | "REMOTO";
  local: string | null;
  avaliacao_aberta: boolean;
  membros: MembroAvaliacao[];
  voce: {
    participacao_id: string | null;
    tipo_membro: "TITULAR" | "SUPLENTE" | null;
    pode_avaliar: boolean;
    /** Por que o usuário não pode avaliar agora (null quando pode). */
    motivo: string | null;
    avaliacao: MinhaAvaliacao | null;
    pode_gerenciar: boolean;
  };
  /** Média das 3 avaliações em exercício; null enquanto faltar alguma. */
  nota_final: string | null;
  nota_final_calculada_em: string | null;
}

export interface EnvioAvaliacao {
  nota: string;
  parecer: string;
  presente: boolean;
}
