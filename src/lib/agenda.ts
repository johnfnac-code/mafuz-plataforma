// Agenda integrada dos corretores — camada de dados + regras da grade fixa.
//
// Marketplace aberto: qualquer corretor aprovado recebe visita de qualquer
// comprador. O agendamento é gravado por uma RPC SECURITY DEFINER
// (create_appointment) que resolve o corretor no servidor — pelo TOKEN do link
// (à prova de forja) ou pelo corretor escolhido. Anônimo consegue agendar.
import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BrokerVitrineCard } from "@/lib/dbCredits";

// RPCs/views ainda fora do types.ts gerado — cast destipado (padrão de dbCredits).
const db = supabase as unknown as SupabaseClient;

// -----------------------------------------------------------------------------
// Grade fixa — ESPELHA public.create_appointment (SQL). Manter em sync.
// Seg–Sex, visitas de 1h30, das 09:00 às 18:00.
// -----------------------------------------------------------------------------
export const SLOT_MINUTES = 90;
export const SLOT_TIMES = ["09:00", "10:30", "12:00", "13:30", "15:00", "16:30"] as const;
export type SlotTime = (typeof SLOT_TIMES)[number];
// getDay(): 0=Dom .. 6=Sáb. Dias úteis = Seg..Sex.
const WORKDAYS = new Set([1, 2, 3, 4, 5]);

export const isWorkday = (d: Date) => WORKDAYS.has(d.getDay());

/** YYYY-MM-DD no fuso local (sem o shift de toISOString para UTC). */
export const localISODate = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/** Fim do slot (HH:MM) — só para exibição. */
export const slotEnd = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  const total = h * 60 + m + SLOT_MINUTES;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

// -----------------------------------------------------------------------------
// Disponibilidade
// -----------------------------------------------------------------------------
export interface BookedSlot {
  scheduled_date: string; // YYYY-MM-DD
  scheduled_time: string; // HH:MM
}

/** Horários já ocupados de um corretor num intervalo (para calcular os livres). */
export const fetchBrokerBookedSlots = async (
  brokerUserId: string,
  from: string,
  to: string,
): Promise<BookedSlot[]> => {
  const { data, error } = await db.rpc("broker_booked_slots", {
    p_broker_user_id: brokerUserId,
    p_from: from,
    p_to: to,
  });
  if (error) return [];
  return ((data as BookedSlot[]) || []).map((b) => ({
    scheduled_date: b.scheduled_date,
    scheduled_time: b.scheduled_time.slice(0, 5),
  }));
};

/** Slots livres de um dia: grade fixa menos ocupados menos passados (se hoje). */
export const freeSlotsForDay = (date: Date, booked: BookedSlot[]): SlotTime[] => {
  if (!isWorkday(date)) return [];
  const iso = localISODate(date);
  const taken = new Set(booked.filter((b) => b.scheduled_date === iso).map((b) => b.scheduled_time));
  const now = new Date();
  const isToday = localISODate(now) === iso;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  return SLOT_TIMES.filter((t) => {
    if (taken.has(t)) return false;
    if (isToday) {
      const [h, m] = t.split(":").map(Number);
      if (h * 60 + m <= nowMinutes) return false;
    }
    return true;
  });
};

// -----------------------------------------------------------------------------
// Agendamento
// -----------------------------------------------------------------------------
export interface CreateAppointmentParams {
  brokerUserId?: string | null;
  referralToken?: string | null;
  propertyId?: string | null;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  name: string;
  phone: string;
  email?: string;
  notes?: string;
}

const APPT_ERRORS: Record<string, string> = {
  dados_incompletos: "Preencha nome e telefone.",
  slot_invalido: "Horário inválido. Escolha um slot disponível.",
  slot_passado: "Esse horário já passou. Escolha outro.",
  slot_ocupado: "Esse horário acabou de ser reservado. Escolha outro.",
  corretor_obrigatorio: "Selecione um corretor.",
  corretor_invalido: "Corretor indisponível no momento.",
};

export const createAppointment = async (
  p: CreateAppointmentParams,
): Promise<{ ok: boolean; brokerName?: string; error?: string }> => {
  const { data, error } = await db.rpc("create_appointment", {
    p_broker_user_id: p.brokerUserId ?? null,
    p_referral_token: p.referralToken ?? null,
    p_property_id: p.propertyId ?? null,
    p_date: p.date,
    p_time: p.time,
    p_name: p.name,
    p_phone: p.phone,
    p_email: p.email ?? null,
    p_notes: p.notes ?? null,
  });
  if (error) {
    const key = Object.keys(APPT_ERRORS).find((k) => error.message?.includes(k));
    return { ok: false, error: key ? APPT_ERRORS[key] : "Não foi possível agendar. Tente novamente." };
  }
  const row = Array.isArray(data) ? data[0] : data;
  return { ok: true, brokerName: (row as { broker_name?: string } | null)?.broker_name };
};

// -----------------------------------------------------------------------------
// Corretores — "ver todos" + pesquisa (view pública broker_vitrine_cards)
// -----------------------------------------------------------------------------
export const fetchAllBrokers = async (search?: string): Promise<BrokerVitrineCard[]> => {
  const { data } = await db
    .from("broker_vitrine_cards")
    .select("*")
    .order("review_count", { ascending: false });
  let rows = (data as BrokerVitrineCard[]) || [];
  const s = search?.trim().toLowerCase();
  if (s) {
    rows = rows.filter(
      (b) =>
        b.full_name.toLowerCase().includes(s) ||
        b.creci.toLowerCase().includes(s) ||
        (b.specialty ?? "").toLowerCase().includes(s) ||
        (b.areas_of_operation ?? []).some((a) => a.toLowerCase().includes(s)),
    );
  }
  return rows;
};
