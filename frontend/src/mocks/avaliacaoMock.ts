import type { DadosBancaAvaliacao, AvaliacaoMembroPayload } from '../types/avaliacao';

/**
 * Contrato de dados da API 6.4 (Pedro Miranda).
 * Dados de exemplo estruturados exatamente como o backend retornará.
 */
export const BANCA_AVALIACAO_MOCK: DadosBancaAvaliacao = {
  bancaId: 'd3b07384-d113-494d-9c32-b7d15934f828',
  tccId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  tccTitulo: 'Painel de indicadores para gestão de TCCs no NUCOMP',
  autorNome: 'Ana Beatriz Lima Souza',
  orientadorNome: 'Prof. Marcos Andrade',
  cursoNome: 'Licenciatura em Computação',
  dataHoraInicio: '2026-11-25T14:00:00.000Z',
  dataHoraFim: '2026-11-25T16:00:00.000Z',
  tipoLocal: 'PRESENCIAL',
  localInfo: 'Bloco NUCOMP · Sala 12',
  titulares: [
    {
      id: 'doc-1',
      nome: 'Helena Castro',
      papel: 'Titular',
      situacao: 'ENVIADA',
      nota: 8.5,
      enviadaEm: '2026-11-25T16:45:00.000Z',
    },
    {
      id: 'ext-1',
      nome: 'Paulo Rezende (UFAM)',
      papel: 'Membro externo · titular',
      situacao: 'ENVIADA',
      nota: 8.75,
      enviadaEm: '2026-11-25T17:10:00.000Z',
    },
    {
      id: 'doc-orientador',
      nome: 'Marcos Andrade',
      papel: 'Orientador · titular (você)',
      isUsuarioAtual: true,
      situacao: 'PENDENTE',
      nota: null,
    },
  ],
  usuarioPapel: 'ORIENTADOR',
  suplenteSubstituindo: false,
  avaliacaoUsuario: null,
};

/**
 * Busca os dados da banca para avaliação.
 * Quando a API REST estiver concluída, bastará substituir a implementação interna por `api<DadosBancaAvaliacao>(...)`.
 */
export async function buscarDadosBancaAvaliacao(bancaId: string): Promise<DadosBancaAvaliacao> {
  // Simula latência de rede sem poluir o console
  await new Promise((resolve) => setTimeout(resolve, 200));
  return { ...BANCA_AVALIACAO_MOCK, bancaId };
}

/**
 * Envia a avaliação definitiva do membro.
 */
export async function enviarAvaliacaoBanca(payload: AvaliacaoMembroPayload): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 300));

  const agoraIso = new Date().toISOString();
  BANCA_AVALIACAO_MOCK.avaliacaoUsuario = {
    nota: payload.nota,
    parecer: payload.parecer,
    presente: payload.presente,
    enviadaEm: agoraIso,
  };

  const membroAtual = BANCA_AVALIACAO_MOCK.titulares.find((m) => m.isUsuarioAtual);
  if (membroAtual) {
    membroAtual.situacao = 'ENVIADA';
    membroAtual.nota = payload.nota;
    membroAtual.enviadaEm = agoraIso;
  }
}
