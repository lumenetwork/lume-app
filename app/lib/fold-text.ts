/** Text without case or accents, so a search finds "Chloé" by "chloe". */
export const foldAccents = (text: string): string => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Text reduced to plain lowercase words, so a search also ignores punctuation and spacing. */
export function foldText(text: string): string {
  return foldAccents(text)
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}
