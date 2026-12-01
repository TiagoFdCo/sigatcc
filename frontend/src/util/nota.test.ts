import { describe, expect, it } from "vitest";

import { MSG_CASAS, MSG_NOTA, lerNota, mostrarNota } from "./nota";

describe("lerNota (D12, valores-limite do protótipo)", () => {
  it.each([
    ["0", "0"],
    ["10", "10"],
    ["8,75", "8.75"],
    [" 9.5 ", "9.5"],
  ])("aceita %s", (texto, valor) => {
    expect(lerNota(texto)).toEqual({ valor, erro: null });
  });

  it.each([
    ["", MSG_NOTA],
    ["-1", MSG_NOTA],
    ["10,01", MSG_NOTA],
    ["abc", MSG_NOTA],
    ["8,755", MSG_CASAS],
  ])("recusa %s", (texto, erro) => {
    expect(lerNota(texto)).toEqual({ valor: null, erro });
  });
});

describe("mostrarNota", () => {
  it("usa vírgula e traço quando não há nota", () => {
    expect(mostrarNota("8.75")).toBe("8,75");
    expect(mostrarNota(null)).toBe("—");
  });
});
