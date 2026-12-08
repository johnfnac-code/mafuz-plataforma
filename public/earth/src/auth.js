// Login: navegar é livre; agendar visita e salvar imóvel exigem conta.
// No site real, a página que embute o Windoor Earth expõe window.WindoorAuth
// ({ isLogged(), user(), signupUrl(voltar) }). Aqui há um modo autônomo
// (conta.html grava uma sessão de demonstração neste navegador).
import { ctx, store } from './core.js';

const KEY = 'windoor_sessao';
export const auth = {
  user() { return window.WindoorAuth?.user?.() || store(KEY); },
  logged() { return !!(window.WindoorAuth?.isLogged?.() ?? store(KEY)); },
  /** Garante login. Sem login, leva à criação de conta e volta exatamente para este imóvel e ação. */
  require(acao, imovelId) {
    if (this.logged()) return true;
    const voltar = location.pathname.replace(/[^/]*$/, '') + 'index.html#imovel=' + encodeURIComponent(imovelId) + '&acao=' + acao;
    const base = window.WindoorAuth?.signupUrl?.(voltar) || (ctx.config.signupUrl || 'conta.html') + '?voltar=' + encodeURIComponent(voltar);
    location.href = base;
    return false;
  },
  saved() { const u = this.user(); return new Set(store('windoor_salvos:' + (u?.email || 'anon')) || []); },
  toggleSave(id) {
    const u = this.user(), k = 'windoor_salvos:' + (u?.email || 'anon'), s = this.saved();
    s.has(id) ? s.delete(id) : s.add(id); store(k, [...s]); return s.has(id);
  }
};

/** Lê #imovel=ID&acao=agendar|salvar (retorno da criação de conta ou link compartilhado). */
export function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  return { imovel: h.get('imovel'), acao: h.get('acao') };
}
export function clearHashAction(id) { history.replaceState(null, '', '#imovel=' + encodeURIComponent(id)); }
