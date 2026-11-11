/**
 * Conexão com o Google Agenda, direto do navegador do corretor.
 *
 * Usa o Google Identity Services (token OAuth de curta duração, escopo só de
 * eventos) e a Calendar API REST. Não precisa de servidor nem de guardar
 * senha: o corretor autoriza na janela do Google e as visitas do painel viram
 * eventos na agenda principal dele. O mapa visita → evento fica no navegador
 * para a mesma visita não ser criada duas vezes.
 *
 * Requer VITE_GOOGLE_CLIENT_ID (ID do cliente OAuth "Aplicativo da Web" no
 * Google Cloud, com mafuz.site nas origens JavaScript autorizadas) e a
 * Google Calendar API ativada no mesmo projeto.
 */
import { storageKey } from "@/lib/brand";

export const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || "";
export const agendaConfigurada = () => GOOGLE_CLIENT_ID.length > 10;

const ESCOPO = "https://www.googleapis.com/auth/calendar.events";
const CHAVE_TOKEN = storageKey("gcal-token");
const CHAVE_MAPA = storageKey("gcal-eventos");
const FUSO = "America/Sao_Paulo";

type Token = { access_token: string; expira: number };

type GisTokenClient = { requestAccessToken: (o?: { prompt?: string }) => void };
type GisResposta = { access_token?: string; expires_in?: number; error?: string };
declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (c: { client_id: string; scope: string; callback: (r: GisResposta) => void; error_callback?: (e: unknown) => void }) => GisTokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

let scriptGis: Promise<void> | null = null;
const carregarGis = () => {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!scriptGis) {
    scriptGis = new Promise<void>((ok, falha) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.onload = () => ok();
      s.onerror = () => {
        scriptGis = null;
        falha(new Error("Não foi possível carregar o Google."));
      };
      document.head.appendChild(s);
    });
  }
  return scriptGis;
};

const lerToken = (): Token | null => {
  try {
    const t = JSON.parse(sessionStorage.getItem(CHAVE_TOKEN) || "null") as Token | null;
    return t && t.expira > Date.now() + 60_000 ? t : null;
  } catch {
    return null;
  }
};

const salvarToken = (t: Token | null) => {
  try {
    if (t) sessionStorage.setItem(CHAVE_TOKEN, JSON.stringify(t));
    else sessionStorage.removeItem(CHAVE_TOKEN);
  } catch {
    /* sem storage: vale só enquanto a aba estiver aberta */
  }
};

export const agendaConectada = () => !!lerToken() || localStorage.getItem(`${CHAVE_TOKEN}-ok`) === "1";

/** Abre a janela do Google (ou renova em silêncio) e devolve um token válido. */
export const conectarAgenda = async (silencioso = false): Promise<string> => {
  const atual = lerToken();
  if (atual) return atual.access_token;
  if (!agendaConfigurada()) throw new Error("Google Agenda ainda não configurado (VITE_GOOGLE_CLIENT_ID).");
  await carregarGis();
  return new Promise<string>((ok, falha) => {
    const cliente = window.google!.accounts!.oauth2!.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: ESCOPO,
      callback: (r) => {
        if (!r.access_token) return falha(new Error(r.error || "Autorização recusada."));
        salvarToken({ access_token: r.access_token, expira: Date.now() + (r.expires_in ?? 3600) * 1000 });
        try {
          localStorage.setItem(`${CHAVE_TOKEN}-ok`, "1");
        } catch {
          /* ignora */
        }
        ok(r.access_token);
      },
      error_callback: () => falha(new Error("A janela do Google foi fechada.")),
    });
    cliente.requestAccessToken({ prompt: silencioso ? "" : "consent" });
  });
};

export const desconectarAgenda = () => {
  const t = lerToken();
  if (t && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(t.access_token);
  salvarToken(null);
  try {
    localStorage.removeItem(`${CHAVE_TOKEN}-ok`);
  } catch {
    /* ignora */
  }
};

const lerMapa = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_MAPA) || "{}");
  } catch {
    return {};
  }
};
const salvarMapa = (m: Record<string, string>) => {
  try {
    localStorage.setItem(CHAVE_MAPA, JSON.stringify(m));
  } catch {
    /* ignora */
  }
};

export type VisitaAgenda = {
  id: string;
  scheduled_date: string; // YYYY-MM-DD
  scheduled_time: string; // HH:MM[:SS]
  duration_minutes?: number | null;
  status?: string | null;
  buyer_name?: string | null;
  buyer_phone?: string | null;
  buyer_email?: string | null;
  notes?: string | null;
  titulo?: string | null;
  bairro?: string | null;
};

const somarMinutos = (data: string, hora: string, min: number) => {
  const [h, m] = hora.split(":").map(Number);
  const base = new Date(`${data}T00:00:00`);
  base.setHours(h || 10, (m || 0) + min, 0, 0);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${base.getFullYear()}-${p(base.getMonth() + 1)}-${p(base.getDate())}T${p(base.getHours())}:${p(base.getMinutes())}:00`;
};

/** Monta o evento do Google a partir da visita do painel (exportado para teste). */
export const eventoDaVisita = (v: VisitaAgenda) => {
  const hora = (v.scheduled_time || "10:00").slice(0, 5);
  const inicio = somarMinutos(v.scheduled_date, hora, 0);
  const fim = somarMinutos(v.scheduled_date, hora, v.duration_minutes || 60);
  const linhas = [
    v.titulo ? `Imóvel: ${v.titulo}` : "",
    v.buyer_name ? `Cliente: ${v.buyer_name}` : "",
    v.buyer_phone ? `WhatsApp: ${v.buyer_phone}` : "",
    v.buyer_email ? `E-mail: ${v.buyer_email}` : "",
    v.notes ? `Obs.: ${v.notes}` : "",
    "Agendada pelo painel MAFUZ.",
  ].filter(Boolean);
  return {
    summary: `Visita MAFUZ${v.bairro ? ` · ${v.bairro}` : ""}${v.buyer_name ? ` · ${v.buyer_name}` : ""}`,
    description: linhas.join("\n"),
    location: v.bairro || undefined,
    start: { dateTime: inicio, timeZone: FUSO },
    end: { dateTime: fim, timeZone: FUSO },
    reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 60 }, { method: "popup", minutes: 1440 }] },
    extendedProperties: { private: { mafuzVisitaId: v.id } },
  };
};

const api = async (token: string, metodo: string, caminho: string, corpo?: unknown) => {
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (r.status === 401) {
    salvarToken(null);
    throw new Error("A conexão com o Google expirou. Conecte de novo.");
  }
  if (!r.ok && r.status !== 404 && r.status !== 410) throw new Error(`Google Agenda respondeu ${r.status}.`);
  return r.status === 204 || !r.ok ? null : r.json();
};

/**
 * Envia as visitas para a agenda: cria as novas, atualiza as já enviadas e
 * apaga do Google as canceladas. Devolve quantas foram criadas/atualizadas/removidas.
 */
export const sincronizarVisitas = async (visitas: VisitaAgenda[]) => {
  const token = await conectarAgenda(true);
  const mapa = lerMapa();
  const hoje = new Date().toISOString().slice(0, 10);
  let criadas = 0;
  let atualizadas = 0;
  let removidas = 0;
  for (const v of visitas) {
    const idEvento = mapa[v.id];
    if (v.status === "cancelled") {
      if (idEvento) {
        await api(token, "DELETE", `/${idEvento}`);
        delete mapa[v.id];
        removidas += 1;
      }
      continue;
    }
    if (v.scheduled_date < hoje) continue;
    const evento = eventoDaVisita(v);
    if (idEvento) {
      const r = await api(token, "PATCH", `/${idEvento}`, evento);
      if (r) atualizadas += 1;
      else {
        const novo = (await api(token, "POST", "", evento)) as { id: string } | null;
        if (novo?.id) {
          mapa[v.id] = novo.id;
          criadas += 1;
        }
      }
    } else {
      const novo = (await api(token, "POST", "", evento)) as { id: string } | null;
      if (novo?.id) {
        mapa[v.id] = novo.id;
        criadas += 1;
      }
    }
  }
  salvarMapa(mapa);
  return { criadas, atualizadas, removidas };
};
