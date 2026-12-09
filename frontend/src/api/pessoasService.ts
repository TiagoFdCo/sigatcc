/* Pessoas (4.4, 4.5, B6, B14): o administrador cadastra, edita, desativa e reativa
 * alunos, docentes e as contas gerais (secretaria, administrador, membro externo).
 * As APIs ja existiam; esta camada so monta o que vai em cada uma. */

import type { Aluno, Docente, TipoUsuario, UsuarioGeral } from "./tipos";

export type Grupo = "alunos" | "docentes" | "usuarios";

export const GRUPOS: Record<Grupo, { rotulo: string; caminho: string; singular: string }> = {
  alunos: { rotulo: "Alunos", caminho: "/alunos/", singular: "aluno" },
  docentes: { rotulo: "Docentes", caminho: "/docentes/", singular: "docente" },
  usuarios: { rotulo: "Outros perfis", caminho: "/usuarios/", singular: "conta" },
};

export const TIPOS_GERAIS: Partial<Record<TipoUsuario, string>> = {
  SECRETARIA: "Secretaria de Curso",
  ADMINISTRADOR: "Administrador",
  MEMBRO_EXTERNO: "Membro externo de banca",
};

export type Pessoa = Aluno | Docente | UsuarioGeral;

/** Os campos do formulario, todos em texto (como vem dos inputs). */
export type FormPessoa = {
  nome_completo: string;
  email: string;
  cpf: string;
  matricula: string; // aluno: matricula; docente: matricula institucional
  curso: string;
  departamento: string;
  professor_tcc: boolean;
  aceita_orientacoes: boolean;
  tipo_usuario: string;
  instituicao_origem: string;
  senha_inicial: string;
};

export const FORM_VAZIO: FormPessoa = {
  nome_completo: "",
  email: "",
  cpf: "",
  matricula: "",
  curso: "",
  departamento: "",
  professor_tcc: false,
  aceita_orientacoes: true,
  tipo_usuario: "SECRETARIA",
  instituicao_origem: "",
  senha_inicial: "",
};

/** Preenche o formulario de edicao. O CPF vem mascarado da API, entao fica em branco
 * (em branco = nao muda) e a senha nunca volta. */
export function formDaPessoa(grupo: Grupo, pessoa: Pessoa): FormPessoa {
  const base = { ...FORM_VAZIO, nome_completo: pessoa.nome_completo, email: pessoa.email ?? "" };
  if (grupo === "alunos") {
    const a = pessoa as Aluno;
    return { ...base, matricula: a.matricula, curso: a.curso };
  }
  if (grupo === "docentes") {
    const d = pessoa as Docente;
    return {
      ...base,
      matricula: d.matricula_institucional,
      departamento: d.departamento,
      professor_tcc: d.professor_tcc,
      aceita_orientacoes: d.aceita_orientacoes ?? true,
    };
  }
  const u = pessoa as UsuarioGeral;
  return { ...base, tipo_usuario: u.tipo_usuario, instituicao_origem: u.instituicao_origem ?? "" };
}

/** Senha so e obrigatoria no cadastro, e nunca para membro externo (entra por token, RBN54)
 * nem para aluno (o login do aluno pode ser liberado depois). */
export function senhaObrigatoria(grupo: Grupo, form: Pick<FormPessoa, "tipo_usuario">, editando: boolean): boolean {
  if (editando || grupo === "alunos") return false;
  return !(grupo === "usuarios" && form.tipo_usuario === "MEMBRO_EXTERNO");
}

/** Monta o corpo do POST (cadastro) ou do PATCH (edicao). Na edicao, CPF e senha em
 * branco nao vao (nao mudam). */
export function corpoDaPessoa(grupo: Grupo, form: FormPessoa, editando: boolean): Record<string, unknown> {
  const corpo: Record<string, unknown> = {
    nome_completo: form.nome_completo.trim(),
    email: form.email.trim(),
  };
  const cpf = form.cpf.replace(/\D/g, "");
  if (grupo === "alunos") {
    corpo.matricula = form.matricula.trim();
    corpo.curso = form.curso;
    if (cpf || !editando) corpo.cpf = cpf;
  } else if (grupo === "docentes") {
    corpo.matricula_institucional = form.matricula.trim();
    corpo.departamento = form.departamento;
    corpo.professor_tcc = form.professor_tcc;
    corpo.aceita_orientacoes = form.aceita_orientacoes;
    if (cpf || !editando) corpo.cpf = cpf;
  } else {
    if (!editando) corpo.tipo_usuario = form.tipo_usuario;
    if (form.tipo_usuario === "MEMBRO_EXTERNO") corpo.instituicao_origem = form.instituicao_origem.trim();
  }
  const externo = grupo === "usuarios" && form.tipo_usuario === "MEMBRO_EXTERNO";
  if (!editando && form.senha_inicial && !externo) corpo.senha_inicial = form.senha_inicial;
  return corpo;
}

/** Conferencia antes de enviar; o back-end confere tudo de novo (CPF valido, e-mail unico...). */
export function problemasDoForm(grupo: Grupo, form: FormPessoa, editando: boolean): Record<string, string> {
  const erros: Record<string, string> = {};
  if (!form.nome_completo.trim()) erros.nome_completo = "Informe o nome.";
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) erros.email = "Informe um e-mail válido.";
  const cpf = form.cpf.replace(/\D/g, "");
  if (grupo !== "usuarios" && (!editando || cpf) && cpf.length !== 11) erros.cpf = "O CPF tem 11 dígitos.";
  if (grupo !== "usuarios" && !form.matricula.trim()) erros.matricula = "Informe a matrícula.";
  if (grupo === "alunos" && !form.curso) erros.curso = "Escolha o curso.";
  if (grupo === "docentes" && !form.departamento) erros.departamento = "Escolha o departamento.";
  if (grupo === "usuarios" && form.tipo_usuario === "MEMBRO_EXTERNO" && !form.instituicao_origem.trim()) {
    erros.instituicao_origem = "Informe a instituição de origem.";
  }
  if (senhaObrigatoria(grupo, form, editando) && !form.senha_inicial) {
    erros.senha_inicial = "Informe a senha inicial.";
  }
  if (form.senha_inicial && !senhaForte(form.senha_inicial)) {
    erros.senha_inicial = "Use 8 caracteres ou mais, com letra maiúscula, número e símbolo.";
  }
  return erros;
}

/** Mesma regra do back-end (RNF02, SenhaForteValidator). */
export function senhaForte(senha: string): boolean {
  return senha.length >= 8 && /[A-Z]/.test(senha) && /\d/.test(senha) && /[^A-Za-z0-9]/.test(senha);
}

/** Linha da tabela: o que mostrar na coluna de identificacao e na de vinculo. */
export function resumoDaPessoa(grupo: Grupo, pessoa: Pessoa): { identificacao: string; vinculo: string } {
  if (grupo === "alunos") {
    const a = pessoa as Aluno;
    return { identificacao: a.matricula, vinculo: a.curso_nome };
  }
  if (grupo === "docentes") {
    const d = pessoa as Docente;
    return {
      identificacao: d.matricula_institucional,
      vinculo: d.professor_tcc ? `${d.departamento} · Professor de TCC` : d.departamento,
    };
  }
  const u = pessoa as UsuarioGeral;
  return {
    identificacao: TIPOS_GERAIS[u.tipo_usuario] ?? u.tipo_usuario,
    vinculo: u.instituicao_origem ?? "—",
  };
}
