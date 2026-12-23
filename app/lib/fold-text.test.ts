import { expect, test } from "vitest";

import { foldAccents, foldText } from "./fold-text";

test("ignores case, accents, punctuation and spacing", () => {
  expect(foldText("  São Paulo,  BRAZIL ")).toBe("sao paulo brazil");
  expect(foldText("Côte-d’Or (21)")).toBe("cote d or 21");
  expect(foldText("—")).toBe("");
});

test("foldAccents ignores only case and accents, whatever the script", () => {
  expect(foldAccents("Chloé D’Arcy")).toBe("chloe d’arcy");
  expect(foldAccents("山田")).toBe("山田");
});
