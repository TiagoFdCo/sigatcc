/* Cadastros de aluno (C2a, RBN61): o Professor de TCC confirma ou recusa, e o
 * administrador define a senha. As APIs ja existiam; esta camada so decide o que
 * mostrar e confere os campos antes de enviar. */

import type { Aluno, UsuarioLogado } from "./tipos";
import { senhaForte } from "./pessoasService";

/** Fila do Professor de TCC: alunos ativos que ainda esperam confirmacao. */
export const FILA_PENDENTES = { cadastro: "pendente", ativo: "true" } as const;

/** So o docente marcado como Professor de TCC confirma ou recusa cadastros (RBN61). */
export function ehProfessorTcc(usuario: Pick<UsuarioLogado, "tipo_usuario" | "professor_tcc"> | null | undefined): boolean {
  return usuario?.tipo_usuario === "DOCENTE" && usuario.professor_tcc === true;
}

/** Os avisos da coluna Situacao do aluno: sem senha ou aguardando confirmacao. */
export function avisosDoAluno(aluno: Pick<Aluno, "cadastro_confirmado" | "tem_senha">): string[] {
  const avisos: string[] = [];
  if (aluno.cadastro_confirmado === false) avisos.push("Aguardando confirmação");
  if (aluno.tem_senha === false) avisos.push("Sem senha");
  return avisos;
}

/** O motivo da recusa e obrigatorio e fica na auditoria. */
export function problemaDoMotivo(motivo: string): string {
  return motivo.trim() ? "" : "Informe o motivo da recusa.";
}

/** Mesma regra do back-end (RNF02); a confirmacao evita erro de digitacao. */
export function problemaDaSenha(senha: string, repeticao: string): string {
  if (!senha) return "Informe a senha.";
  if (!senhaForte(senha)) return "Use 8 caracteres ou mais, com letra maiúscula, número e símbolo.";
  if (senha !== repeticao) return "As senhas não são iguais.";
  return "";
}

export function problemaDaArea(nome: string): string {
  return nome.trim() ? "" : "Informe o nome da área.";
}
