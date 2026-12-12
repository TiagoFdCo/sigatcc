/* Ciclo de vida do TCC (RD10, RBN07, RBN08): voltar a situacao, trocar o autor e
 * inativar sao do Professor de TCC; o administrador faz o mesmo em contingencia.
 * Aqui so se decide o que mostrar e se confere o texto antes de enviar; quem
 * decide de verdade e a API. */

import type { Aluno, UsuarioLogado } from "./tipos";

export function podeGerirCicloDeVida(
  usuario: Pick<UsuarioLogado, "tipo_usuario" | "professor_tcc"> | null | undefined,
): boolean {
  if (!usuario) return false;
  return usuario.tipo_usuario === "ADMINISTRADOR" || (usuario.tipo_usuario === "DOCENTE" && usuario.professor_tcc === true);
}

/** Texto obrigatorio (justificativa ou motivo): vazio ou so espacos nao vale. */
export function problemaDoTexto(texto: string, rotulo: string): string {
  return texto.trim() ? "" : `Informe ${rotulo}.`;
}

/** Candidatos a novo autor: alunos ativos do mesmo curso, menos o autor atual. */
export function candidatosANovoAutor<A extends Pick<Aluno, "id" | "curso" | "ativo">>(
  alunos: A[],
  tcc: { autor: string; curso: string },
): A[] {
  return alunos.filter((a) => a.ativo && a.curso === tcc.curso && a.id !== tcc.autor);
}
