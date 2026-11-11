/**
 * Parâmetros de campanha (UTM) da visita.
 * Guardados na primeira página da sessão e enviados junto com cada lead, para o
 * painel saber de onde veio cada contato (Google, Instagram, links da Gabi...).
 */
const CHAVE = "mfz-utm";
const CAMPOS = ["utm_source", "utm_medium", "utm_campaign"] as const;
type Utm = Partial<Record<(typeof CAMPOS)[number], string>>;

export const capturarUtm = (busca: string = typeof window !== "undefined" ? window.location.search || window.location.hash.split("?")[1] || "" : "") => {
  try {
    const p = new URLSearchParams(busca.startsWith("?") ? busca : `?${busca}`);
    const utm: Utm = {};
    for (const c of CAMPOS) {
      const v = p.get(c);
      if (v) utm[c] = v.slice(0, 80);
    }
    if (Object.keys(utm).length) sessionStorage.setItem(CHAVE, JSON.stringify(utm));
    else if (!sessionStorage.getItem(CHAVE) && document.referrer && !document.referrer.includes(window.location.host)) {
      const origem = new URL(document.referrer).hostname.replace(/^www\./, "");
      sessionStorage.setItem(CHAVE, JSON.stringify({ utm_source: origem, utm_medium: "referral" }));
    }
  } catch {
    /* navegação privada */
  }
};

export const lerUtm = (): Utm => {
  try {
    return JSON.parse(sessionStorage.getItem(CHAVE) || "{}") as Utm;
  } catch {
    return {};
  }
};
