import { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Building2, RefreshCw, CheckCircle2, AlertCircle, Download, Database, Zap, Clock, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { BRAND_NAME } from "@/lib/brand";

type Status = "idle" | "testing" | "connected" | "error" | "syncing";

interface SyncResult {
  ok?: boolean;
  endpoint?: string;
  received?: number;
  inserted?: number;
  updated?: number;
  imageRows?: number;
  duration_ms?: number;
  errors?: string[];
  error?: string;
}

interface SyncLog {
  id: string;
  triggered_by: string;
  received: number;
  inserted: number;
  updated: number;
  image_rows: number;
  duration_ms: number | null;
  endpoint: string | null;
  errors: unknown;
  created_at: string;
}

const formatRelative = (iso: string) => {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "agora mesmo";
  if (m < 60) return `${m} min atrás`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h atrás`;
  const d = Math.floor(h / 24);
  return `${d}d atrás`;
};

const ImoviewConnector = () => {
  const { toast } = useToast();
  const [status, setStatus] = useState<Status>("idle");
  const [lastResult, setLastResult] = useState<SyncResult | null>(null);
  const [limit, setLimit] = useState(50);
  const [logs, setLogs] = useState<SyncLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    const { data } = await supabase
      .from("imoview_sync_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(8);
    setLogs((data as SyncLog[]) || []);
    setLoadingLogs(false);
  }, []);

  useEffect(() => { loadLogs(); }, [loadLogs]);

  const callEdge = async (action: "test" | "sync") => {
    setStatus(action === "test" ? "testing" : "syncing");
    try {
      const { data, error } = await supabase.functions.invoke("imoview-sync", {
        body: { action, limit, triggered_by: "manual" },
      });
      if (error) throw error;
      setLastResult(data as SyncResult);
      if ((data as SyncResult)?.ok) {
        setStatus("connected");
        toast({
          title: action === "test" ? "Imoview conectado" : "Sincronização concluída",
          description: action === "test"
            ? `Endpoint detectado: ${(data as SyncResult).endpoint}`
            : `${(data as SyncResult).inserted ?? 0} novo(s), ${(data as SyncResult).updated ?? 0} atualizado(s) e ${(data as SyncResult).imageRows ?? 0} foto(s).`,
        });
        if (action === "sync") loadLogs();
      } else {
        setStatus("error");
        toast({
          title: "Erro na integração",
          description: (data as SyncResult)?.error || "Verifique a chave da API.",
          variant: "destructive",
        });
      }
    } catch (e) {
      setStatus("error");
      toast({
        title: "Falha de comunicação",
        description: (e as Error).message,
        variant: "destructive",
      });
    }
  };

  const statusBadge = {
    idle: { label: "Aguardando", color: "bg-secondary text-muted-foreground" },
    testing: { label: "Testando…", color: "bg-amber-500/10 text-amber-600" },
    syncing: { label: "Sincronizando…", color: "bg-amber-500/10 text-amber-600" },
    connected: { label: "Conectado", color: "bg-emerald-500/10 text-emerald-600" },
    error: { label: "Erro", color: "bg-destructive/10 text-destructive" },
  }[status];

  const lastLog = logs[0];
  const totalSynced = logs.reduce((s, l) => s + l.inserted + l.updated, 0);
  const totalImages = logs.reduce((s, l) => s + l.image_rows, 0);

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-display text-2xl font-semibold text-foreground">Central de Integrações</h2>
        <p className="text-sm text-muted-foreground mt-1">Conecte a {BRAND_NAME} a sistemas externos e mantenha tudo sincronizado.</p>
      </div>

      {/* Imoview - principal */}
      <motion.div
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
        className="rounded-3xl border border-border/60 bg-gradient-to-br from-card via-card to-secondary/30 p-7 shadow-sm"
      >
        <div className="flex items-start justify-between gap-4 mb-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-primary/5 border border-border/40 flex items-center justify-center">
              <Building2 className="w-5 h-5 text-foreground" strokeWidth={1.5} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display text-lg font-semibold text-foreground">Imoview</h3>
                <Badge className={`${statusBadge.color} border-0 text-[10px] uppercase tracking-wider`}>{statusBadge.label}</Badge>
                <Badge className="bg-primary/5 text-foreground border border-border/40 text-[10px] uppercase tracking-wider">
                  <Clock className="w-2.5 h-2.5 mr-1" strokeWidth={1.8} /> Auto a cada 6h
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-1 max-w-md">
                Sincronização real com seu CRM Imoview. Imóveis, fotos, valores e características chegam direto ao catálogo {BRAND_NAME}.
              </p>
            </div>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          <div className="p-4 rounded-2xl bg-secondary/40 border border-border/30">
            <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground/80 mb-1">Última sync</p>
            <p className="text-sm font-medium text-foreground">{lastLog ? formatRelative(lastLog.created_at) : "—"}</p>
          </div>
          <div className="p-4 rounded-2xl bg-secondary/40 border border-border/30">
            <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground/80 mb-1">Imóveis (total)</p>
            <p className="font-display text-xl font-semibold text-foreground tabular-nums">{totalSynced}</p>
          </div>
          <div className="p-4 rounded-2xl bg-secondary/40 border border-border/30">
            <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground/80 mb-1">Fotos (total)</p>
            <p className="font-display text-xl font-semibold text-foreground tabular-nums">{totalImages}</p>
          </div>
          <div className="p-4 rounded-2xl bg-secondary/40 border border-border/30">
            <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground/80 mb-1">Execuções (8 últ.)</p>
            <p className="font-display text-xl font-semibold text-foreground tabular-nums">{logs.length}</p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-2">
            <label className="text-[11px] uppercase tracking-wider text-muted-foreground">Importar até</label>
            <input
              type="number"
              min={1}
              max={500}
              value={limit}
              onChange={(e) => setLimit(Math.max(1, Math.min(500, Number(e.target.value) || 1)))}
              className="w-20 h-9 rounded-lg border border-border/60 bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring/30"
            />
            <span className="text-[11px] text-muted-foreground">imóveis</span>
          </div>
          <div className="flex gap-2 sm:ml-auto">
            <Button
              variant="outline"
              size="sm"
              onClick={() => callEdge("test")}
              disabled={status === "testing" || status === "syncing"}
              className="rounded-xl gap-2"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${status === "testing" ? "animate-spin" : ""}`} strokeWidth={1.6} />
              Testar conexão
            </Button>
            <Button
              size="sm"
              onClick={() => callEdge("sync")}
              disabled={status === "syncing" || status === "testing"}
              className="btn-premium rounded-xl gap-2"
            >
              <Download className={`w-3.5 h-3.5 ${status === "syncing" ? "animate-pulse" : ""}`} strokeWidth={1.6} />
              {status === "syncing" ? "Sincronizando…" : "Sincronizar agora"}
            </Button>
          </div>
        </div>

        {/* Last result */}
        {lastResult && (
          <motion.div
            initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
            className="mt-5 p-4 rounded-2xl bg-secondary/40 border border-border/30 space-y-2"
          >
            {lastResult.ok ? (
              <div className="flex items-center gap-2 text-emerald-600 text-sm font-medium">
                <CheckCircle2 className="w-4 h-4" strokeWidth={1.6} /> Operação concluída
                {typeof lastResult.duration_ms === "number" && (
                  <span className="text-[11px] text-muted-foreground ml-auto">{(lastResult.duration_ms / 1000).toFixed(1)}s</span>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-destructive text-sm font-medium">
                <AlertCircle className="w-4 h-4" strokeWidth={1.6} /> {lastResult.error || "Erro desconhecido"}
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-[11px]">
              <div><p className="text-muted-foreground uppercase tracking-wider text-[9px]">Endpoint</p><p className="text-foreground font-mono truncate">{lastResult.endpoint || "—"}</p></div>
              <div><p className="text-muted-foreground uppercase tracking-wider text-[9px]">Recebidos</p><p className="text-foreground tabular-nums">{lastResult.received ?? 0}</p></div>
              <div><p className="text-muted-foreground uppercase tracking-wider text-[9px]">Novos</p><p className="text-foreground tabular-nums">{lastResult.inserted ?? 0}</p></div>
              <div><p className="text-muted-foreground uppercase tracking-wider text-[9px]">Atualizados</p><p className="text-foreground tabular-nums">{lastResult.updated ?? 0}</p></div>
              <div><p className="text-muted-foreground uppercase tracking-wider text-[9px]">Fotos</p><p className="text-foreground tabular-nums">{lastResult.imageRows ?? 0}</p></div>
            </div>
            {lastResult.errors && lastResult.errors.length > 0 && (
              <details className="text-[11px] text-muted-foreground">
                <summary className="cursor-pointer">Avisos ({lastResult.errors.length})</summary>
                <ul className="mt-2 space-y-1 font-mono">
                  {lastResult.errors.map((e, i) => <li key={i}>• {e}</li>)}
                </ul>
              </details>
            )}
          </motion.div>
        )}

        {/* History — auditoria */}
        <div className="mt-7 pt-6 border-t border-border/40">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-muted-foreground" strokeWidth={1.5} />
              <h4 className="font-display text-sm font-semibold text-foreground">Histórico de execuções</h4>
            </div>
            <button onClick={loadLogs} className="text-[11px] text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1">
              <RefreshCw className={`w-3 h-3 ${loadingLogs ? "animate-spin" : ""}`} strokeWidth={1.6} />
              Atualizar
            </button>
          </div>
          {logs.length === 0 ? (
            <p className="text-xs text-muted-foreground italic">Nenhuma sincronização registrada ainda.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border/40">
              <table className="w-full min-w-[640px] text-[11px]">
                <thead className="bg-secondary/40">
                  <tr className="text-left text-muted-foreground">
                    <th className="px-3 py-2 font-medium uppercase tracking-wider text-[9px]">Quando</th>
                    <th className="px-3 py-2 font-medium uppercase tracking-wider text-[9px]">Origem</th>
                    <th className="px-3 py-2 font-medium uppercase tracking-wider text-[9px] text-right">Recebidos</th>
                    <th className="px-3 py-2 font-medium uppercase tracking-wider text-[9px] text-right">Novos</th>
                    <th className="px-3 py-2 font-medium uppercase tracking-wider text-[9px] text-right">Atualizados</th>
                    <th className="px-3 py-2 font-medium uppercase tracking-wider text-[9px] text-right">Fotos</th>
                    <th className="px-3 py-2 font-medium uppercase tracking-wider text-[9px] text-right">Duração</th>
                    <th className="px-3 py-2 font-medium uppercase tracking-wider text-[9px] text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => {
                    const errs = Array.isArray(log.errors) ? log.errors.length : 0;
                    return (
                      <tr key={log.id} className="border-t border-border/30 hover:bg-secondary/30 transition-colors">
                        <td className="px-3 py-2 text-foreground whitespace-nowrap">{formatRelative(log.created_at)}</td>
                        <td className="px-3 py-2">
                          <Badge variant="outline" className="text-[9px] uppercase tracking-wider font-medium">
                            {log.triggered_by === "cron" ? "Auto" : log.triggered_by}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-foreground">{log.received}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-emerald-600 font-medium">+{log.inserted}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-foreground">{log.updated}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-foreground">{log.image_rows}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">{log.duration_ms ? `${(log.duration_ms / 1000).toFixed(1)}s` : "—"}</td>
                        <td className="px-3 py-2 text-right">
                          {errs > 0 ? (
                            <span className="inline-flex items-center gap-1 text-amber-600">
                              <AlertCircle className="w-3 h-3" strokeWidth={1.8} /> {errs}
                            </span>
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 ml-auto" strokeWidth={1.8} />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </motion.div>

      {/* Outras integrações - placeholder */}
      <div>
        <h3 className="text-xs uppercase tracking-widest text-muted-foreground font-semibold mb-3">Em breve</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { name: "Vista CRM", desc: "Sincronização Vista Software" },
            { name: "Jetimob", desc: "Catálogo Jetimob" },
            { name: "Google Drive", desc: "Documentos automáticos" },
          ].map((p) => (
            <div key={p.name} className="p-4 rounded-2xl border border-dashed border-border/50 bg-card/40">
              <div className="flex items-center gap-2 mb-1">
                <Database className="w-3.5 h-3.5 text-muted-foreground" strokeWidth={1.5} />
                <p className="text-sm font-medium text-foreground">{p.name}</p>
              </div>
              <p className="text-[11px] text-muted-foreground">{p.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ImoviewConnector;
