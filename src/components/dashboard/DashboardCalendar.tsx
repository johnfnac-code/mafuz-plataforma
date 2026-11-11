import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { motion } from "framer-motion";
import { Calendar, Clock, User, ChevronLeft, ChevronRight, ExternalLink, Phone, CheckCircle2, XCircle, Home, ScanFace, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, isSameMonth, addMonths, subMonths, getDay, isToday } from "date-fns";
import { ptBR } from "date-fns/locale";
import { BRAND_NAME, BRAND_LEGAL_NAME } from "@/lib/brand";
import GoogleAgendaBar from "@/components/dashboard/GoogleAgendaBar";

interface Appointment {
  id: string;
  property_id: string | null;
  broker_id: string | null;
  buyer_name: string | null;
  buyer_email: string | null;
  buyer_phone: string | null;
  scheduled_date: string;
  scheduled_time: string;
  duration_minutes: number;
  status: string;
  notes: string | null;
  property?: { title: string | null; neighborhood: string | null } | null;
}

// scheduled_date vem como "YYYY-MM-DD". `new Date("2026-07-21")` é meia-noite UTC
// e, em fuso negativo (Brasília −3), volta para o dia anterior no horário local —
// jogava a visita para o dia errado no grid. Fixar meia-noite LOCAL resolve.
const parseLocalDate = (s: string) => new Date(`${s}T00:00:00`);

// Ordena por data e, dentro do dia, por horário. scheduled_date "YYYY-MM-DD" e
// scheduled_time "HH:MM:SS" comparam corretamente como string.
const byDateTime = (a: Appointment, b: Appointment) =>
  a.scheduled_date === b.scheduled_date
    ? (a.scheduled_time || "").localeCompare(b.scheduled_time || "")
    : a.scheduled_date.localeCompare(b.scheduled_date);

const propertyLabel = (a: Appointment) =>
  a.property?.title || (a.property_id ? "Imóvel" : "Sem imóvel específico");

// Busca tolerante a acento/caixa — "belvedere" acha "Belvédère".
const normalize = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// broker  → todas as visitas atribuídas ao corretor (qualquer imóvel/comprador)
// buyer   → todas as visitas do comprador
// linked  → tudo que se liga ao usuário: imóveis dele (captador), visitas em que
//           ele é o corretor e visitas que ele mesmo agendou. Substituiu o escopo
//           "property", que só enxergava os imóveis captados e escondia as visitas
//           atribuídas a ele em imóveis de terceiros.
type CalendarScope = "broker" | "buyer" | "linked";

interface DashboardCalendarProps {
  scope?: CalendarScope;
}

const statusColors: Record<string, string> = {
  pending: "bg-amber-500/10 text-amber-700 border-amber-200",
  confirmed: "bg-emerald-500/10 text-emerald-700 border-emerald-200",
  cancelled: "bg-red-500/10 text-red-700 border-red-200",
  completed: "bg-blue-500/10 text-blue-700 border-blue-200",
};

const statusLabels: Record<string, string> = {
  pending: "Aguardando confirmação",
  confirmed: "Confirmada",
  cancelled: "Cancelada",
  completed: "Realizada",
};

const buildGoogleCalendarUrl = (a: Appointment) => {
  const date = a.scheduled_date.replace(/-/g, "");
  const [h, m] = (a.scheduled_time || "10:00").split(":");
  const startTime = `${date}T${h}${m}00`;
  const endH = String(Number(h) + Math.floor((Number(m) + (a.duration_minutes || 60)) / 60)).padStart(2, "0");
  const endM = String((Number(m) + (a.duration_minutes || 60)) % 60).padStart(2, "0");
  const endTime = `${date}T${endH}${endM}00`;
  const title = encodeURIComponent(`Visita - ${BRAND_LEGAL_NAME}`);
  const details = encodeURIComponent(
    `Visita agendada via ${BRAND_NAME}.${a.buyer_name ? `\nVisitante: ${a.buyer_name}` : ""}${a.notes ? `\nObs: ${a.notes}` : ""}`
  );
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${startTime}/${endTime}&details=${details}`;
};

const DashboardCalendar = ({ scope = "linked" }: DashboardCalendarProps) => {
  const { user } = useAuth();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  // Filtro opcional por imóvel, montado a partir das próprias visitas. "all" = todos.
  const [propertyFilter, setPropertyFilter] = useState<string>("all");
  // Busca livre (imóvel/bairro/visitante) — o Select por imóvel só aparece com 2+
  // imóveis, então sozinho ele deixava a agenda sem nenhuma forma de garimpar.
  const [search, setSearch] = useState("");
  // Visita aguardando a verificação facial do corretor.
  const [confirming, setConfirming] = useState<Appointment | null>(null);

  const isBrokerView = scope === "broker";
  // Quem é o corretor da visita confirma/conclui/cancela — independe do escopo em
  // que a agenda foi aberta. O administrador que também atende como corretor
  // precisa do botão dentro da própria agenda consolidada.
  const canManage = (a: Appointment) => Boolean(user && a.broker_id === user.id);
  // Escopos que misturam imóveis diferentes ganham o rótulo do imóvel e o filtro.
  const showsManyProperties = scope !== "buyer";

  useEffect(() => {
    if (!user) return;
    const fetchData = async () => {
      setLoading(true);
      let query = supabase.from("appointments").select("*, property:properties(title, neighborhood)");

      if (scope === "broker") {
        query = query.eq("broker_id", user.id);
      } else if (scope === "buyer") {
        query = query.eq("buyer_id", user.id);
      } else {
        // As três pontas de uma visita. O RLS já limita a estas mesmas colunas
        // (buyer_id / seller_id / broker_id = auth.uid()), então o `or` só
        // explicita o que o banco liberaria de qualquer forma.
        query = query.or(`buyer_id.eq.${user.id},seller_id.eq.${user.id},broker_id.eq.${user.id}`);
      }

      const { data } = await query
        .order("scheduled_date", { ascending: true })
        .order("scheduled_time", { ascending: true });
      setAppointments((data as Appointment[]) || []);
      setLoading(false);
    };
    fetchData();

    const channel = supabase
      .channel("appointments-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "appointments" }, () => {
        fetchData();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user, scope]);

  // Corretor da visita gerencia o status direto na agenda (RLS: UPDATE por broker_id).
  // Na MAFUZ a confirmação é direta, sem biometria (migração
  // 20260927120000_mafuz_confirmacao_direta libera pending → confirmed).
  const updateStatus = async (id: string, status: "confirmed" | "completed" | "cancelled") => {
    const { error } = await supabase.from("appointments").update({ status }).eq("id", id);
    if (error) {
      toast({
        title: "Não foi possível atualizar a visita",
        description: /biometria|transicao/i.test(error.message)
          ? "O banco ainda exige a regra antiga de confirmação. Aplique a migração da MAFUZ (supabase/mafuz-proprio)."
          : error.message,
        variant: "destructive",
      });
      return;
    }
    // Realtime refaz o fetch; atualiza local na hora para resposta imediata.
    setAppointments((prev) => prev.map((a) => (a.id === id ? { ...a, status } : a)));
  };

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const daysInMonth = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const startDayOfWeek = getDay(monthStart);

  // Opções do filtro por imóvel — os imóveis que de fato geraram visita a ele
  // (próprios ou da vitrine). Deduplicadas, em ordem alfabética.
  const propertyOptions = Array.from(
    appointments.reduce((map, a) => {
      if (a.property_id) map.set(a.property_id, propertyLabel(a));
      return map;
    }, new Map<string, string>()),
    ([id, title]) => ({ id, title }),
  ).sort((a, b) => a.title.localeCompare(b.title));

  const showPropertyFilter = showsManyProperties && propertyOptions.length > 1;
  // A busca acompanha os escopos que misturam imóveis; some se não há o que buscar.
  const showSearch = showsManyProperties && appointments.length > 0;
  const term = normalize(search.trim());
  const matchesSearch = (a: Appointment) =>
    !term ||
    [propertyLabel(a), a.property?.neighborhood, a.buyer_name].some(
      (field) => field && normalize(field).includes(term),
    );
  // Busca primeiro, Select depois: as contagens do dropdown refletem o que a
  // busca deixou em pé, então o número ao lado do imóvel bate com o calendário.
  const searched = appointments.filter(matchesSearch);
  // Se o imóvel filtrado deixou de ter visitas, cai de volta para "todos".
  const effectiveFilter = propertyOptions.some((p) => p.id === propertyFilter) ? propertyFilter : "all";
  const countFor = (id: string) => searched.filter((a) => a.property_id === id).length;
  const selectedFilterLabel =
    effectiveFilter === "all"
      ? "Todos os imóveis"
      : propertyOptions.find((p) => p.id === effectiveFilter)?.title ?? "Todos os imóveis";
  const selectedFilterCount = effectiveFilter === "all" ? searched.length : countFor(effectiveFilter);
  const visibleAppointments =
    showPropertyFilter && effectiveFilter !== "all"
      ? searched.filter((a) => a.property_id === effectiveFilter)
      : searched;

  const getAppointmentsForDay = (date: Date) =>
    visibleAppointments.filter((a) => isSameDay(parseLocalDate(a.scheduled_date), date)).sort(byDateTime);

  const selectedAppointments = selectedDate ? getAppointmentsForDay(selectedDate) : [];
  const upcomingAppointments = visibleAppointments
    .filter((a) => new Date(`${a.scheduled_date}T23:59:59`) >= new Date() && a.status !== "cancelled")
    .sort(byDateTime);
  const weekDays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

  if (loading) return <div className="py-12 text-center text-muted-foreground">Carregando...</div>;

  const headerCount =
    scope === "buyer"
      ? `${visibleAppointments.length} visita(s) no total`
      : `${visibleAppointments.length} visita(s) ${isBrokerView ? "atribuída(s) a você" : "vinculada(s) a você"}`;

  return (
    <div className="space-y-6">
      {scope !== "buyer" && (
        <GoogleAgendaBar
          visitas={appointments.map((a) => ({
            id: a.id,
            scheduled_date: a.scheduled_date,
            scheduled_time: a.scheduled_time,
            duration_minutes: a.duration_minutes,
            status: a.status,
            buyer_name: a.buyer_name,
            buyer_phone: a.buyer_phone,
            buyer_email: a.buyer_email,
            notes: a.notes,
            titulo: a.property?.title,
            bairro: a.property?.neighborhood,
          }))}
        />
      )}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-foreground">
            {isBrokerView ? "Minha Agenda" : "Visitas Agendadas"}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">{headerCount}</p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
        {/* Busca padrão da plataforma — mesma anatomia das outras abas
            (ícone à esquerda, limpar à direita). */}
        {showSearch && (
          <div className="relative w-full sm:w-[280px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/70 pointer-events-none" />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por imóvel, bairro ou visitante..."
              aria-label="Buscar visitas"
              className="pl-10 pr-10 h-10 rounded-xl bg-background border-border/60 focus-visible:ring-1 focus-visible:ring-primary/20"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Limpar busca"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground/70 hover:text-foreground transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Filtro opcional por imóvel — nas agendas que misturam imóveis, quando há mais de um.
            Select do Radix em vez do nativo: título de imóvel é longo e o dropdown
            do sistema esticava a lista até atravessar a tela. Aqui a largura é a do
            gatilho, com o título truncado e a contagem fixa à direita. */}
        {showPropertyFilter && (
          <Select value={effectiveFilter} onValueChange={setPropertyFilter}>
            {/* [&>span]:!flex desfaz o line-clamp-1 padrão do SelectTrigger, que
                troca o display do filho por -webkit-box e desmontaria a linha
                ícone / título / contagem. */}
            <SelectTrigger
              aria-label="Filtrar visitas por imóvel"
              className="h-10 w-full sm:w-[280px] rounded-xl border-border/50 bg-background text-sm text-foreground focus:ring-1 focus:ring-primary/20 focus:ring-offset-0 focus:border-primary/30 transition-all [&>span]:!flex"
            >
              <span className="flex-1 min-w-0 flex items-center gap-2 text-left">
                <Home className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span className="truncate">{selectedFilterLabel}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
                  {selectedFilterCount}
                </span>
              </span>
            </SelectTrigger>
            {/* Largura colada na do gatilho: a lista nunca cresce com o título. */}
            <SelectContent align="end" className="w-[var(--radix-select-trigger-width)]">
              <SelectItem value="all" className="pr-2 [&>span:last-of-type]:flex-1 [&>span:last-of-type]:min-w-0">
                <span className="flex w-full items-center gap-3">
                  <span className="truncate">Todos os imóveis</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
                    {searched.length}
                  </span>
                </span>
              </SelectItem>
              {propertyOptions.map((p) => (
                <SelectItem key={p.id} value={p.id} className="pr-2 [&>span:last-of-type]:flex-1 [&>span:last-of-type]:min-w-0">
                  <span className="flex w-full items-center gap-3">
                    <span className="truncate" title={p.title}>{p.title}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
                      {countFor(p.id)}
                    </span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        </div>
      </div>

      {term && visibleAppointments.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nenhuma visita encontrada para “{search.trim()}”.
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Calendar Grid */}
        <div className="lg:col-span-2 p-3 sm:p-6 rounded-2xl border border-border/50 bg-card">
          <div className="flex items-center justify-between mb-6">
            <Button variant="ghost" size="icon" onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <h3 className="font-display text-lg font-semibold text-foreground capitalize">
              {format(currentMonth, "MMMM yyyy", { locale: ptBR })}
            </h3>
            <Button variant="ghost" size="icon" onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}>
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-2">
            {weekDays.map((d) => (
              <div key={d} className="text-center text-xs font-medium text-muted-foreground py-2">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: startDayOfWeek }).map((_, i) => (
              <div key={`empty-${i}`} className="aspect-square" />
            ))}

            {daysInMonth.map((day) => {
              const dayAppointments = getAppointmentsForDay(day);
              const hasAppointments = dayAppointments.length > 0;
              const isSelected = selectedDate && isSameDay(day, selectedDate);
              const today = isToday(day);

              return (
                <button
                  key={day.toISOString()}
                  onClick={() => setSelectedDate(day)}
                  className={`aspect-square rounded-xl flex flex-col items-center justify-center text-sm transition-all relative
                    ${isSelected ? "bg-primary text-primary-foreground" : ""}
                    ${today && !isSelected ? "bg-secondary font-semibold" : ""}
                    ${!isSelected && !today ? "hover:bg-secondary/50" : ""}
                    ${!isSameMonth(day, currentMonth) ? "text-muted-foreground/30" : "text-foreground"}
                  `}
                >
                  <span>{format(day, "d")}</span>
                  {hasAppointments && (
                    <div className="flex gap-0.5 mt-0.5">
                      {dayAppointments.slice(0, 3).map((a) => (
                        <div key={a.id}
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? "bg-primary-foreground/70" : 
                            a.status === "confirmed" ? "bg-emerald-500" : 
                            a.status === "pending" ? "bg-amber-500" : "bg-muted-foreground/40"
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Details */}
        <div className="space-y-4">
          <div className="p-6 rounded-2xl border border-border/50 bg-card">
            <h3 className="font-display text-base font-semibold text-foreground mb-4">
              {selectedDate ? format(selectedDate, "d 'de' MMMM", { locale: ptBR }) : "Selecione um dia"}
            </h3>

            {!selectedDate && (
              <p className="text-sm text-muted-foreground">Clique em um dia no calendário para ver as visitas agendadas.</p>
            )}

            {selectedDate && selectedAppointments.length === 0 && (
              <div className="text-center py-8">
                <Calendar className="w-8 h-8 mx-auto text-muted-foreground/40 mb-3" />
                <p className="text-sm text-muted-foreground">Nenhuma visita neste dia.</p>
              </div>
            )}

            {selectedAppointments.map((a) => (
              <motion.div key={a.id} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }}
                className="p-4 rounded-xl border border-border/50 bg-background mb-3 last:mb-0">
                <div className="flex items-center justify-between mb-2">
                  <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                    <Clock className="w-3.5 h-3.5" />
                    {a.scheduled_time?.slice(0, 5)} • {a.duration_minutes}min
                  </span>
                  <span className={`text-xs px-2 py-0.5 rounded-none border ${statusColors[a.status] || ""}`}>
                    {statusLabels[a.status] || a.status}
                  </span>
                </div>
                {a.buyer_name && (
                  <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <User className="w-3.5 h-3.5" />
                    <span>{a.buyer_name}</span>
                  </div>
                )}
                {canManage(a) && a.buyer_phone && (
                  <a href={`tel:${a.buyer_phone}`} className="flex items-center gap-1.5 text-sm text-primary hover:underline mt-0.5">
                    <Phone className="w-3.5 h-3.5" />
                    <span>{a.buyer_phone}</span>
                  </a>
                )}
                {showsManyProperties && (
                  <div className="flex items-center gap-1.5 text-sm text-muted-foreground mt-0.5">
                    <Home className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{propertyLabel(a)}</span>
                  </div>
                )}
                {a.notes && (
                  <p className="text-xs text-muted-foreground mt-2 border-t border-border/30 pt-2">{a.notes}</p>
                )}
                <a href={buildGoogleCalendarUrl(a)} target="_blank" rel="noopener noreferrer"
                  className="mt-2 flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
                  <ExternalLink className="w-3 h-3" />
                  Adicionar ao Google Calendar
                </a>

                {canManage(a) && a.status !== "cancelled" && a.status !== "completed" && (
                  <div className="flex gap-2 mt-3 pt-3 border-t border-border/30">
                    {a.status === "pending" ? (
                      <Button size="sm" className="flex-1 h-9 text-xs gap-1.5 rounded-none"
                        onClick={() => updateStatus(a.id, "confirmed")}>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Confirmar
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" className="flex-1 h-9 text-xs gap-1.5 rounded-lg"
                        onClick={() => updateStatus(a.id, "completed")}>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Realizada
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" className="flex-1 h-9 text-xs gap-1.5 rounded-lg text-red-600 hover:text-red-700 hover:bg-red-50"
                      onClick={() => updateStatus(a.id, "cancelled")}>
                      <XCircle className="w-3.5 h-3.5" /> Cancelar
                    </Button>
                  </div>
                )}
              </motion.div>
            ))}
          </div>

          {/* Upcoming Appointments */}
          <div className="p-6 rounded-2xl border border-border/50 bg-card">
            <h3 className="font-display text-base font-semibold text-foreground mb-4">Próximas visitas</h3>
            {upcomingAppointments.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma visita futura agendada.</p>
            ) : (
              <div className="space-y-3">
                {upcomingAppointments.slice(0, 5).map((a) => (
                    <div key={a.id} className="flex items-center gap-3 text-sm">
                      <div className="w-10 h-10 rounded-lg bg-secondary flex flex-col items-center justify-center shrink-0">
                        <span className="text-[10px] font-medium text-muted-foreground uppercase">
                          {format(parseLocalDate(a.scheduled_date), "MMM", { locale: ptBR })}
                        </span>
                        <span className="text-sm font-semibold text-foreground leading-none">
                          {format(parseLocalDate(a.scheduled_date), "d")}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-foreground truncate">{a.buyer_name || "Visitante"}</p>
                        <div className="flex items-center gap-2">
                          <p className="text-xs text-muted-foreground">{a.scheduled_time?.slice(0, 5)}</p>
                          <a href={buildGoogleCalendarUrl(a)} target="_blank" rel="noopener noreferrer" className="text-xs text-primary hover:underline">
                            +Agenda
                          </a>
                        </div>
                        {showsManyProperties && (
                          <p className="text-[11px] text-muted-foreground/80 truncate mt-0.5">{propertyLabel(a)}</p>
                        )}
                      </div>
                      <Badge variant={a.status === "confirmed" ? "default" : "secondary"} className="text-[10px]">
                        {statusLabels[a.status] || a.status}
                      </Badge>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      </div>

    </div>
  );
};

export default DashboardCalendar;