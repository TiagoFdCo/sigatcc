import { describe, expect, it } from "vitest";

import { TAMANHO_MAXIMO_COMPROVANTE, problemaNoComprovante } from "../componentes/FormularioPublicacao";

describe("A8: comprovante da publicação", () => {
  it("sem arquivo não há problema (o link pode bastar)", () => {
    expect(problemaNoComprovante(null)).toBeNull();
  });

  it("só aceita PDF", () => {
    expect(problemaNoComprovante({ name: "artigo.docx", size: 10 })).toBe("Envie o comprovante em PDF.");
    expect(problemaNoComprovante({ name: "ARTIGO.PDF", size: 10 })).toBeNull();
  });

  it("recusa arquivo acima de 20 MB", () => {
    expect(problemaNoComprovante({ name: "a.pdf", size: TAMANHO_MAXIMO_COMPROVANTE + 1 })).toBe(
      "O arquivo passa de 20 MB.",
    );
    expect(problemaNoComprovante({ name: "a.pdf", size: TAMANHO_MAXIMO_COMPROVANTE })).toBeNull();
  });
});
