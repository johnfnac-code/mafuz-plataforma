import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useAgencyId } from "@/hooks/useAgencyId";
import { useToast } from "@/hooks/use-toast";

/**
 * Listens for realtime changes on agency_leads and fires
 * toast notifications for new leads assigned and SLA breaches.
 */
export const useRealtimeLeadAlerts = () => {
  const { user, roles } = useAuth();
  const { agencyId } = useAgencyId();
  const { toast } = useToast();
  const slaIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const isAgency = roles.includes("agency" as any);

  useEffect(() => {
    if (!user || !isAgency || !agencyId) return;

    // 1. Realtime: new leads inserted
    const channel = supabase
      .channel("agency-lead-alerts")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "agency_leads",
          filter: `agency_user_id=eq.${agencyId}`,
        },
        (payload) => {
          const lead = payload.new as any;
          toast({
            title: "🆕 Novo lead captado",
            description: `${lead.name} — ${lead.source || "manual"}`,
          });

          // Also create a notification row
          supabase.from("notifications").insert({
            user_id: user.id,
            title: "Novo lead captado",
            message: `${lead.name} (${lead.phone}) foi adicionado ao pipeline.`,
            type: "lead",
            related_entity_id: lead.id,
            related_entity_type: "agency_lead",
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "agency_leads",
          filter: `agency_user_id=eq.${agencyId}`,
        },
        (payload) => {
          const newLead = payload.new as any;
          const oldLead = payload.old as any;

          // Notify on stage changes
          if (oldLead.stage !== newLead.stage) {
            toast({
              title: "📋 Lead atualizado",
              description: `${newLead.name} movido para ${newLead.stage}`,
            });
          }

          // Notify on broker assignment
          if (!oldLead.assigned_broker_id && newLead.assigned_broker_id) {
            toast({
              title: "👤 Lead atribuído",
              description: `${newLead.name} foi atribuído a um corretor`,
            });
          }
        }
      )
      .subscribe();

    // 2. SLA check every 60s
    const SLA_HOURS: Record<string, number> = {
      new: 2,
      contacted: 24,
      visit_scheduled: 12,
      documentation: 48,
    };

    const checkSLA = async () => {
      const { data: leads } = await supabase
        .from("agency_leads")
        .select("id, name, stage, last_contact_at, created_at")
        .eq("agency_user_id", agencyId)
        .not("stage", "in", "(won,lost)");

      if (!leads) return;

      const now = Date.now();
      for (const lead of leads) {
        const ref = lead.last_contact_at || lead.created_at;
        const hours = (now - new Date(ref).getTime()) / (1000 * 60 * 60);
        const limit = SLA_HOURS[lead.stage] || Infinity;

        if (hours > limit && hours < limit + 1) {
          // Only alert once near breach window
          toast({
            title: "⚡ SLA em risco",
            description: `${lead.name} — estágio "${lead.stage}" excedeu ${limit}h`,
            variant: "destructive",
          });
        }
      }
    };

    slaIntervalRef.current = setInterval(checkSLA, 60000);
    // Run once immediately
    checkSLA();

    return () => {
      supabase.removeChannel(channel);
      if (slaIntervalRef.current) clearInterval(slaIntervalRef.current);
    };
  }, [user, isAgency, agencyId, toast]);
};
