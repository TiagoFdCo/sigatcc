/**
 * D12 (6.4): formato da nota na tela. A API valida de novo (0 a 10, 2 casas);
 * aqui só evitamos a ida ao servidor com um valor que ela vai recusar.
 */

export const MSG_NOTA = "A nota vai de 0 a 10.";
export const MSG_CASAS = "Use até duas casas decimais, como 8,75.";

/** "8,75" ou "8.75" → "8.75"; devolve a mensagem de erro quando inválida. */
export function lerNota(texto: string): { valor: string | null; erro: string | null } {
  const limpo = texto.trim().replace(",", ".");
  if (/^\d+\.\d{3,}$/.test(limpo)) return { valor: null, erro: MSG_CASAS };
  if (!/^\d+(\.\d{1,2})?$/.test(limpo)) return { valor: null, erro: MSG_NOTA };
  const numero = Number(limpo);
  if (numero < 0 || numero > 10) return { valor: null, erro: MSG_NOTA };
  return { valor: limpo, erro: null };
}

/** "8.75" → "8,75" (nota vinda da API, sempre com 2 casas). */
export function mostrarNota(nota: string | null | undefined): string {
  return nota ? nota.replace(".", ",") : "—";
}
