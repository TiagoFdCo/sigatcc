import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  avisosDoAluno,
  ehProfessorTcc,
  FILA_PENDENTES,
  problemaDaArea,
  problemaDaSenha,
  problemaDoMotivo,
} from "../api/cadastrosService";
import type { Aluno } from "../api/tipos";
import { FormularioSenhaAluno } from "../componentes/FormularioSenhaAluno";

const ALUNO: Aluno = {
  id: "a1",
  nome_completo: "Ana Lima",
  email: "ana@uea.edu.br",
  matricula: "2021001",
  curso: "c1",
  curso_nome: "ENG_COMPUTACAO",
  ativo: true,
  cadastro_confirmado: false,
  tem_senha: false,
};

describe("C2a · cadastros de aluno: confirmar, recusar e definir senha", () => {
  it("a fila pede só os pendentes ativos (recusado sai da fila)", () => {
    expect(FILA_PENDENTES).toEqual({ cadastro: "pendente", ativo: "true" });
  });

  it("só o docente marcado como Professor de TCC confirma", () => {
    expect(ehProfessorTcc({ tipo_usuario: "DOCENTE", professor_tcc: true })).toBe(true);
    expect(ehProfessorTcc({ tipo_usuario: "DOCENTE", professor_tcc: false })).toBe(false);
    expect(ehProfessorTcc({ tipo_usuario: "ADMINISTRADOR", professor_tcc: true })).toBe(false);
    expect(ehProfessorTcc(null)).toBe(false);
  });

  it("avisos: aguardando confirmação e sem senha; nada quando a API não manda o campo", () => {
    expect(avisosDoAluno(ALUNO)).toEqual(["Aguardando confirmação", "Sem senha"]);
    expect(avisosDoAluno({ cadastro_confirmado: true, tem_senha: true })).toEqual([]);
    expect(avisosDoAluno({})).toEqual([]);
  });

  it("recusa exige motivo (espaços não valem)", () => {
    expect(problemaDoMotivo("   ")).not.toBe("");
    expect(problemaDoMotivo(" Matrícula não consta ")).toBe("");
  });

  it("senha: forte e repetida igual", () => {
    expect(problemaDaSenha("", "")).not.toBe("");
    expect(problemaDaSenha("fraca", "fraca")).toMatch(/8 caracteres/);
    expect(problemaDaSenha("Forte#2026", "Forte#2027")).toMatch(/não são iguais/);
    expect(problemaDaSenha("Forte#2026", "Forte#2026")).toBe("");
  });

  it("área exige nome", () => {
    expect(problemaDaArea("  ")).not.toBe("");
    expect(problemaDaArea("Redes")).toBe("");
  });

  it("formulário de senha: 'Definir' sem senha, 'Redefinir' com senha", () => {
    const definir = renderToStaticMarkup(
      <FormularioSenhaAluno aluno={ALUNO} aoSalvar={() => undefined} aoCancelar={() => undefined} />,
    );
    expect(definir).toContain("Definir senha: Ana Lima");
    const redefinir = renderToStaticMarkup(
      <FormularioSenhaAluno aluno={{ ...ALUNO, tem_senha: true }} aoSalvar={() => undefined} aoCancelar={() => undefined} />,
    );
    expect(redefinir).toContain("Redefinir senha: Ana Lima");
    expect(redefinir).toContain('type="password"');
  });
});
