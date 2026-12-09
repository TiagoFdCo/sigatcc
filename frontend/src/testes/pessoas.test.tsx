import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  corpoDaPessoa,
  FORM_VAZIO,
  formDaPessoa,
  problemasDoForm,
  resumoDaPessoa,
  senhaForte,
  senhaObrigatoria,
  type FormPessoa,
} from "../api/pessoasService";
import type { Aluno, Docente, UsuarioGeral } from "../api/tipos";
import { FormularioPessoa } from "../paginas/Pessoas";

const ALUNO: Aluno = {
  id: "a1",
  nome_completo: "Ana Lima",
  email: "ana@uea.edu.br",
  matricula: "2021001",
  cpf: "***.456.789-**",
  curso: "c1",
  curso_nome: "ENG_COMPUTACAO",
  ativo: true,
};
const DOCENTE: Docente = {
  id: "d1",
  nome_completo: "Rui Souza",
  email: "rui@uea.edu.br",
  matricula_institucional: "D-77",
  departamento: "ECP",
  professor_tcc: true,
  aceita_orientacoes: false,
  ativo: true,
  qtd_orientacoes: 0,
  qtd_bancas: 0,
};
const EXTERNO: UsuarioGeral = {
  id: "u1",
  nome_completo: "Maria Externa",
  email: "maria@ufam.edu.br",
  tipo_usuario: "MEMBRO_EXTERNO",
  ativo: true,
  instituicao_origem: "UFAM",
};

const FORM_ALUNO: FormPessoa = {
  ...FORM_VAZIO,
  nome_completo: " Ana Lima ",
  email: "ana@uea.edu.br",
  cpf: "529.982.247-25",
  matricula: "2021001",
  curso: "c1",
};

describe("4.4 e 4.5 · Pessoas: o que vai para a API", () => {
  it("cadastro de aluno: CPF só com números, senha opcional fica de fora", () => {
    expect(corpoDaPessoa("alunos", FORM_ALUNO, false)).toEqual({
      nome_completo: "Ana Lima",
      email: "ana@uea.edu.br",
      matricula: "2021001",
      curso: "c1",
      cpf: "52998224725",
    });
  });

  it("edição: CPF em branco e senha não vão (não mudam)", () => {
    const form = { ...formDaPessoa("alunos", ALUNO), senha_inicial: "Nova#2026" };
    const corpo = corpoDaPessoa("alunos", form, true);
    expect(corpo).not.toHaveProperty("cpf");
    expect(corpo).not.toHaveProperty("senha_inicial");
    expect(form.cpf).toBe(""); // o CPF mascarado nunca volta para o formulário
  });

  it("docente: matrícula institucional, departamento e Professor de TCC", () => {
    const corpo = corpoDaPessoa(
      "docentes",
      { ...formDaPessoa("docentes", DOCENTE), cpf: "52998224725", senha_inicial: "Senha#2026" },
      false,
    );
    expect(corpo).toMatchObject({
      matricula_institucional: "D-77",
      departamento: "ECP",
      professor_tcc: true,
      aceita_orientacoes: false,
      senha_inicial: "Senha#2026",
    });
  });

  it("membro externo: sem senha, com instituição; o perfil não muda na edição", () => {
    const form = { ...formDaPessoa("usuarios", EXTERNO), senha_inicial: "Ignorada#1" };
    expect(senhaObrigatoria("usuarios", form, false)).toBe(false);
    expect(corpoDaPessoa("usuarios", form, false)).toEqual({
      nome_completo: "Maria Externa",
      email: "maria@ufam.edu.br",
      tipo_usuario: "MEMBRO_EXTERNO",
      instituicao_origem: "UFAM",
    });
    expect(corpoDaPessoa("usuarios", form, true)).not.toHaveProperty("tipo_usuario");
  });

  it("confere o formulário antes de enviar", () => {
    expect(problemasDoForm("alunos", FORM_ALUNO, false)).toEqual({});
    expect(problemasDoForm("alunos", { ...FORM_ALUNO, cpf: "123", curso: "" }, false)).toMatchObject({
      cpf: expect.any(String),
      curso: expect.any(String),
    });
    expect(problemasDoForm("docentes", { ...formDaPessoa("docentes", DOCENTE), cpf: "52998224725" }, false)).toEqual({
      senha_inicial: "Informe a senha inicial.",
    });
    expect(problemasDoForm("docentes", formDaPessoa("docentes", DOCENTE), true)).toEqual({});
    expect(
      problemasDoForm("usuarios", { ...FORM_VAZIO, nome_completo: "X", email: "x@y.br", tipo_usuario: "MEMBRO_EXTERNO" }, false),
    ).toEqual({ instituicao_origem: expect.any(String) });
  });

  it("senha forte igual à do back-end (RNF02)", () => {
    expect(senhaForte("Senha#2026")).toBe(true);
    expect(senhaForte("senha2026")).toBe(false);
    expect(senhaForte("Sh#1")).toBe(false);
  });

  it("resumo da linha da tabela", () => {
    expect(resumoDaPessoa("docentes", DOCENTE)).toEqual({ identificacao: "D-77", vinculo: "ECP · Professor de TCC" });
    expect(resumoDaPessoa("usuarios", EXTERNO)).toEqual({ identificacao: "Membro externo de banca", vinculo: "UFAM" });
  });
});

describe("4.4 e 4.5 · Pessoas: formulário", () => {
  const nada = () => {};

  it("cadastro de docente pede senha e mostra Professor de TCC", () => {
    const html = renderToStaticMarkup(
      <FormularioPessoa grupo="docentes" pessoa={null} cursos={[]} aoSalvar={nada} aoCancelar={nada} />,
    );
    expect(html).toContain("Cadastrar docente");
    expect(html).toContain('type="password"');
    expect(html).toContain("Professor de TCC");
  });

  it("edição de aluno não pede senha e explica o CPF em branco", () => {
    const html = renderToStaticMarkup(
      <FormularioPessoa
        grupo="alunos"
        pessoa={ALUNO}
        cursos={[{ id: "c1", nome: "ENG_COMPUTACAO", rotulo: "Engenharia de Computação" }]}
        aoSalvar={nada}
        aoCancelar={nada}
      />,
    );
    expect(html).toContain("Editar aluno: Ana Lima");
    expect(html).not.toContain('type="password"');
    expect(html).toContain("Deixe em branco para manter o CPF");
    expect(html).toContain("Engenharia de Computação");
  });
});
