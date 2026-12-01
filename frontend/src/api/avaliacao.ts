/**
 * D12 (6.4): chamadas da avaliação da banca. As regras (quem avalia, quando
 * abre, média) ficam na API; a tela só mostra o que ela devolve.
 */
import type { EnvioAvaliacao, PainelAvaliacao } from "../types/avaliacao";
import { api } from "./cliente";

export function buscarPainelAvaliacao(bancaId: string) {
  return api<PainelAvaliacao>(`/bancas/${bancaId}/avaliacao/`);
}

export function enviarAvaliacao(bancaId: string, envio: EnvioAvaliacao) {
  return api<PainelAvaliacao>(`/bancas/${bancaId}/avaliacao/`, { metodo: "POST", corpo: envio });
}

/** Professor de TCC: o suplente passa a avaliar no lugar do titular ausente. */
export function registrarSubstituicao(bancaId: string, titular: string, suplente: string) {
  return api<PainelAvaliacao>(`/bancas/${bancaId}/substituicao/`, {
    metodo: "POST",
    corpo: { titular, suplente },
  });
}

/** Professor de TCC: corrige uma nota enviada; o motivo vai para o log. */
export function corrigirNota(bancaId: string, participacao: string, nota: string, motivo: string) {
  return api<PainelAvaliacao>(`/bancas/${bancaId}/correcao-nota/`, {
    metodo: "POST",
    corpo: { participacao, nota, motivo },
  });
}

/** Membro externo, pelo token do convite (sem login, RD32). */
export function buscarPainelExterno(token: string) {
  return api<PainelAvaliacao>(`/acesso-externo/${token}/avaliacao/`);
}

export function enviarAvaliacaoExterno(token: string, envio: EnvioAvaliacao) {
  return api<PainelAvaliacao>(`/acesso-externo/${token}/avaliacao/`, { metodo: "POST", corpo: envio });
}
