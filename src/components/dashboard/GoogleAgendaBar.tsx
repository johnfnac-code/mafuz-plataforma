import { useEffect, useRef, useState } from "react";
import { CalendarCheck2, Loader2, RefreshCw, Unplug } from "lucide-react";
import { toast } from "sonner";
import {
  agendaConectada,
  agendaConfigurada,
  conectarAgenda,
  desconectarAgenda,
  sincronizarVisitas,
  type VisitaAgenda,
} from "@/lib/googleAgenda";

/**
 * Faixa do Google Agenda no topo da agenda do painel.
 * Conectado, cada visita nova ou alterada vai sozinha para o Google Agenda do
 * corretor; o botão Sincronizar força o envio de todas.
 */
const GoogleAgendaBar = ({ visitas }: { visitas: VisitaAgenda[] }) => {
  const [conectado, setConectado] = useState(agendaConectada);
  const [ocupado, setOcupado] = useState(false);
  const assinaturaAnterior = useRef("");

  const sincronizar = async (avisar = true) => {
    setOcupado(true);
    try {
      const r = await sincronizarVisitas(visitas);
      setConectado(true);
      if (avisar) toast.success(`Google Agenda em dia: ${r.criadas} nova(s), ${r.atualizadas} atualizada(s), ${r.removidas} removida(s).`);
    } catch (e) {
      if (avisar) toast.error((e as Error).message);
      setConectado(agendaConectada());
    } finally {
      setOcupado(false);
    }
  };

  // Envio automático quando a lista de visitas muda (nova visita, remarcação, cancelamento).
  useEffect(() => {
    if (!conectado || !visitas.length) return;
    const assinatura = JSON.stringify(visitas.map((v) => [v.id, v.scheduled_date, v.scheduled_time, v.status]));
    if (assinatura === assinaturaAnterior.current) return;
    assinaturaAnterior.current = assinatura;
    void sincronizar(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conectado, visitas]);

  const conectar = async () => {
    setOcupado(true);
    try {
      await conectarAgenda(false);
      setConectado(true);
      await sincronizar(true);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        <span className={`flex h-10 w-10 items-center justify-center ${conectado ? "bg-foreground text-background" : "bg-stone text-muted-foreground"}`}>
          <CalendarCheck2 className="h-4 w-4" strokeWidth={1.5} />
        </span>
        <div>
          <p className="text-sm font-medium">Google Agenda</p>
          <p className="text-xs text-muted-foreground">
            {!agendaConfigurada()
              ? "Aguardando o ID do cliente Google (VITE_GOOGLE_CLIENT_ID)."
              : conectado
                ? "Conectado. As visitas entram na sua agenda automaticamente."
                : "Conecte para receber cada visita na sua agenda, com lembrete."}
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        {conectado ? (
          <>
            <button
              type="button"
              onClick={() => sincronizar(true)}
              disabled={ocupado}
              className="inline-flex h-10 items-center gap-2 border border-border px-4 text-xs uppercase tracking-[0.16em] hover:border-foreground/60 disabled:opacity-50"
            >
              {ocupado ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Sincronizar
            </button>
            <button
              type="button"
              onClick={() => {
                desconectarAgenda();
                setConectado(false);
              }}
              className="inline-flex h-10 items-center gap-2 px-3 text-xs text-muted-foreground hover:text-foreground"
              aria-label="Desconectar Google Agenda"
            >
              <Unplug className="h-3.5 w-3.5" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={conectar}
            disabled={ocupado || !agendaConfigurada()}
            className="inline-flex h-10 items-center gap-2 bg-foreground px-5 text-xs uppercase tracking-[0.16em] text-background hover:bg-graphite disabled:opacity-40"
          >
            {ocupado && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Conectar Google Agenda
          </button>
        )}
      </div>
    </div>
  );
};

export default GoogleAgendaBar;
