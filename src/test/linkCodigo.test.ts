import { describe, it, expect } from "vitest";
import { isCodigoImoview, isUuid } from "@/lib/dbProperty";

describe("link da ficha pelo código do Imoview", () => {
  it("reconhece código e uuid sem confundir", () => {
    expect(isCodigoImoview("12345")).toBe(true);
    expect(isCodigoImoview("abc")).toBe(false);
    expect(isCodigoImoview("3f2a1c9e-1b2c-4d5e-8f90-123456789abc")).toBe(false);
    expect(isUuid("12345")).toBe(false);
  });
});
