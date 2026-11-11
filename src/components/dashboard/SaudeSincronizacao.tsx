import { useQuery } from "@tanstack/react-query";
import { chamarPainel, GABI_BASE } from "@/lib/gabiApi";

/**
 * Aviso de sincronização no topo do Painel: só aparece quando o monitor da Gabi
 * encontrou um problema (carteira, índice do site, leads, WhatsApp). O mesmo
 * aviso vai para o WhatsApp do suporte técnico.
 */
type Monitor = { monitor: { ativo: boolean; ultima_verificacao: string | null; problemas: string[] } };

const SaudeSincronizacao = () => {
  const q = useQuery({
    queryKey: ["gabi-monitor"],
    queryFn: () => chamarPainel<Monitor>("/painel/monitor"),
    enabled: !!GABI_BASE,
    refetchInterval: 5 * 60000,
    retry: 0,
  });
  const problemas = q.data?.monitor?.problemas || [];
  if (!problemas.length) return null;
  return (
    <div role="status" className="border border-amber-600/40 bg-amber-500/[0.06] px-5 py-3.5 text-sm">
      <p className="font-display text-[10px] uppercase tracking-[0.24em] text-amber-800 dark:text-amber-300">Sincronização</p>
      <ul className="mt-1.5 space-y-1">
        {problemas.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </div>
  );
};

export default SaudeSincronizacao;
