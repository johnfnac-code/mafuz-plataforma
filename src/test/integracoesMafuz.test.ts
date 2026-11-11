import { describe, expect, it } from "vitest";
import { eventoDaVisita } from "@/lib/googleAgenda";

describe("Google Agenda", () => {
  it("monta o evento da visita no fuso de São Paulo, com duração e cliente", () => {
    const e = eventoDaVisita({
      id: "v1",
      scheduled_date: "2026-10-02",
      scheduled_time: "15:30:00",
      duration_minutes: 90,
      buyer_name: "Paula",
      buyer_phone: "31999990000",
      titulo: "Casa no Alphaville",
      bairro: "Alphaville",
    });
    expect(e.start).toEqual({ dateTime: "2026-10-02T15:30:00", timeZone: "America/Sao_Paulo" });
    expect(e.end.dateTime).toBe("2026-10-02T17:00:00");
    expect(e.summary).toContain("Paula");
    expect(e.description).toContain("31999990000");
    expect(e.extendedProperties.private.mafuzVisitaId).toBe("v1");
  });

  it("visita que passa da meia-noite termina no dia seguinte", () => {
    const e = eventoDaVisita({ id: "v2", scheduled_date: "2026-10-02", scheduled_time: "23:30", duration_minutes: 60 });
    expect(e.end.dateTime).toBe("2026-10-03T00:30:00");
  });
});
