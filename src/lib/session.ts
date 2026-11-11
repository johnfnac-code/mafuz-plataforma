// Identificador estável de visitante anônimo, persistido em localStorage.
//
// Usado pela auditoria de acessos para atribuir/deduplicar eventos de quem ainda
// não está logado. NÃO é PII: um UUID aleatório, sem vínculo com identidade real.
// Quando o visitante loga, o backend pode reconciliar eventos recentes desta
// sessão com o user_id (fase posterior).
const ANON_SESSION_KEY = "ws-anon-session";

export const getAnonSessionId = (): string => {
  if (typeof window === "undefined") return "";
  try {
    let id = localStorage.getItem(ANON_SESSION_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(ANON_SESSION_KEY, id);
    }
    return id;
  } catch {
    // Modo privado / storage bloqueado: cai num id efêmero por carregamento.
    return "";
  }
};
