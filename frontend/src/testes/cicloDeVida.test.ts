import { describe, expect, it } from "vitest";

import { candidatosANovoAutor, podeGerirCicloDeVida, problemaDoTexto } from "../api/cicloDeVida";

describe("ciclo de vida do TCC (RD10, RBN07, RBN08)", () => {
  it("só Professor de TCC e administrador gerem", () => {
    expect(podeGerirCicloDeVida({ tipo_usuario: "DOCENTE", professor_tcc: true })).toBe(true);
    expect(podeGerirCicloDeVida({ tipo_usuario: "ADMINISTRADOR", professor_tcc: false })).toBe(true);
    expect(podeGerirCicloDeVida({ tipo_usuario: "DOCENTE", professor_tcc: false })).toBe(false);
    expect(podeGerirCicloDeVida({ tipo_usuario: "SECRETARIA", professor_tcc: false })).toBe(false);
    expect(podeGerirCicloDeVida(null)).toBe(false);
  });

  it("justificativa e motivo em branco não valem", () => {
    expect(problemaDoTexto("   ", "o motivo")).toBe("Informe o motivo.");
    expect(problemaDoTexto("Duplicado", "o motivo")).toBe("");
  });

  it("novo autor: ativo, do mesmo curso e diferente do atual", () => {
    const alunos = [
      { id: "a1", curso: "c1", ativo: true },
      { id: "a2", curso: "c1", ativo: true },
      { id: "a3", curso: "c2", ativo: true },
      { id: "a4", curso: "c1", ativo: false },
    ];
    expect(candidatosANovoAutor(alunos, { autor: "a1", curso: "c1" }).map((a) => a.id)).toEqual(["a2"]);
  });
});
