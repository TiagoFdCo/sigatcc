/**
 * Tipagens da funcionalidade de Avaliação de Banca (D12 / Tarefa 6.4)
 * Decisão D4: nota única alinhada ao model Avaliacao do Django backend.
 */

export type SituacaoAvaliacaoMembro = 'AGUARDANDO_DEFESA' | 'PENDENTE' | 'ENVIADA';

export type PapelUsuarioBanca = 'ORIENTADOR' | 'TITULAR' | 'EXTERNO' | 'SUPLENTE';

export interface MembroTitularAvaliacao {
  id: string;
  nome: string;
  papel: string; // Ex: 'Orientador · titular (você)', 'Titular', 'Membro externo · titular'
  isUsuarioAtual?: boolean;
  situacao: SituacaoAvaliacaoMembro;
  nota?: number | null;
  enviadaEm?: string;
}

export interface AvaliacaoUsuarioSalva {
  nota: number;
  parecer: string;
  presente: boolean;
  enviadaEm: string;
}

export interface DadosBancaAvaliacao {
  bancaId: string; // UUID
  tccId: string;
  tccTitulo: string;
  autorNome: string;
  orientadorNome: string;
  cursoNome?: string;
  dataHoraInicio: string; // ISO
  dataHoraFim: string; // ISO (início + 2h)
  tipoLocal: 'PRESENCIAL' | 'REMOTO';
  localInfo: string;
  titulares: MembroTitularAvaliacao[];
  usuarioPapel: PapelUsuarioBanca;
  suplenteSubstituindo?: boolean;
  avaliacaoUsuario?: AvaliacaoUsuarioSalva | null;
}

export interface AvaliacaoMembroPayload {
  bancaId: string; // UUID
  nota: number;
  parecer: string;
  presente: boolean;
}
