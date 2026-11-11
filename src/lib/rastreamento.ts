/**
 * GA4 e Meta Pixel, carregados só depois do consentimento (LGPD).
 *
 * IDs em VITE_GA4_ID (G-XXXXXXX) e VITE_META_PIXEL_ID. Sem ID, nada é carregado.
 * Eventos medidos: page_view (cada rota), lead (todo formulário que avisa a
 * equipe), visita (pedidos de visita) e contato no WhatsApp (clique em wa.me).
 */
import { capturarUtm, lerUtm } from "@/lib/utm";

const GA4 = (import.meta.env.VITE_GA4_ID as string | undefined) || "";
const PIXEL = (import.meta.env.VITE_META_PIXEL_ID as string | undefined) || "";
export const CHAVE_CONSENTIMENTO = "mfz-consentimento";

type Janela = Window & {
  dataLayer?: unknown[];
  gtag?: (...a: unknown[]) => void;
  fbq?: ((...a: unknown[]) => void) & { callMethod?: unknown; queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };
  _fbq?: unknown;
};
const w = () => window as Janela;

export const rastreamentoConfigurado = () => !!(GA4 || PIXEL);
export const consentimento = (): "sim" | "nao" | null => {
  try {
    const v = localStorage.getItem(CHAVE_CONSENTIMENTO);
    return v === "sim" || v === "nao" ? v : null;
  } catch {
    return null;
  }
};

let carregado = false;
export const carregarRastreamento = () => {
  if (carregado || typeof window === "undefined" || consentimento() !== "sim") return;
  carregado = true;
  if (GA4) {
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${GA4}`;
    document.head.appendChild(s);
    w().dataLayer = w().dataLayer || [];
    w().gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      w().dataLayer!.push(arguments);
    };
    w().gtag!("js", new Date());
    w().gtag!("config", GA4, { send_page_view: false, anonymize_ip: true });
  }
  if (PIXEL) {
    /* snippet oficial do Meta Pixel, sem document.write */
    const f = w();
    if (!f.fbq) {
      const n = function (...args: unknown[]) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (n as any).callMethod ? (n as any).callMethod(...args) : (n as any).queue.push(args);
      } as Janela["fbq"];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      Object.assign(n as any, { push: n, loaded: true, version: "2.0", queue: [] });
      f.fbq = n;
      f._fbq = n;
      const s = document.createElement("script");
      s.async = true;
      s.src = "https://connect.facebook.net/en_US/fbevents.js";
      document.head.appendChild(s);
    }
    f.fbq!("init", PIXEL);
  }
  paginaVista(window.location.pathname + window.location.hash);
};

export const definirConsentimento = (v: "sim" | "nao") => {
  try {
    localStorage.setItem(CHAVE_CONSENTIMENTO, v);
  } catch {
    /* ignora */
  }
  if (v === "sim") carregarRastreamento();
};

export const paginaVista = (caminho: string) => {
  if (!carregado) return;
  w().gtag?.("event", "page_view", { page_path: caminho, page_location: window.location.href, ...lerUtm() });
  w().fbq?.("track", "PageView");
};

export type EventoMafuz = "lead" | "visita" | "whatsapp" | "anuncio" | "avaliacao";

export const evento = (tipo: EventoMafuz, dados: Record<string, unknown> = {}) => {
  if (!carregado) return;
  const utm = lerUtm();
  const ga: Record<EventoMafuz, string> = {
    lead: "generate_lead",
    visita: "schedule_visit",
    whatsapp: "contact_whatsapp",
    anuncio: "submit_listing",
    avaliacao: "property_valuation",
  };
  const meta: Record<EventoMafuz, string> = { lead: "Lead", visita: "Schedule", whatsapp: "Contact", anuncio: "SubmitApplication", avaliacao: "Lead" };
  w().gtag?.("event", ga[tipo], { ...dados, ...utm });
  w().fbq?.("track", meta[tipo], dados);
};

/** Liga a captura de UTM, o carregamento consentido e o clique no WhatsApp. */
export const iniciarRastreamento = () => {
  if (typeof window === "undefined") return;
  capturarUtm();
  carregarRastreamento();
  document.addEventListener(
    "click",
    (e) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href*='wa.me']");
      if (a) evento("whatsapp", { pagina: window.location.pathname });
    },
    { capture: true },
  );
};
