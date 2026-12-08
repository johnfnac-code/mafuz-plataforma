import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { limitarTaxa } from "../_shared/limite.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SLACK_API_URL = "https://slack.com/api";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const bloqueio = await limitarTaxa(req, "slack-notify", 30, corsHeaders);
  if (bloqueio) return bloqueio;

  try {
    const SLACK_BOT_TOKEN = Deno.env.get("SLACK_BOT_TOKEN");
    if (!SLACK_BOT_TOKEN) {
      // No-op silencioso: notificações Slack desligadas (env vazia).
      return new Response(JSON.stringify({ success: false, skipped: "slack_disabled" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey);

    const { event_type, data } = await req.json();

    let channel = "#leads"; // default channel
    let text = "";
    let blocks: any[] = [];

    switch (event_type) {
      case "new_lead": {
        text = `🔔 Novo lead: ${data.name}`;
        blocks = [
          {
            type: "header",
            text: { type: "plain_text", text: "🔔 Novo Lead Recebido", emoji: true },
          },
          {
            type: "section",
            fields: [
              { type: "mrkdwn", text: `*Nome:*\n${data.name}` },
              { type: "mrkdwn", text: `*Telefone:*\n${data.phone}` },
              { type: "mrkdwn", text: `*E-mail:*\n${data.email || "—"}` },
              { type: "mrkdwn", text: `*Cidade:*\n${data.city || "BH"}` },
            ],
          },
          ...(data.property_title
            ? [{ type: "section", text: { type: "mrkdwn", text: `*Imóvel de interesse:*\n${data.property_title}` } }]
            : []),
          { type: "divider" },
        ];
        break;
      }

      case "new_appointment": {
        channel = "#visitas";
        text = `📅 Nova visita agendada: ${data.property_title}`;
        blocks = [
          {
            type: "header",
            text: { type: "plain_text", text: "📅 Visita Agendada", emoji: true },
          },
          {
            type: "section",
            fields: [
              { type: "mrkdwn", text: `*Imóvel:*\n${data.property_title}` },
              { type: "mrkdwn", text: `*Data:*\n${data.scheduled_date}` },
              { type: "mrkdwn", text: `*Horário:*\n${data.scheduled_time}` },
              { type: "mrkdwn", text: `*Comprador:*\n${data.buyer_name || "—"}` },
            ],
          },
          { type: "divider" },
        ];
        break;
      }

      case "new_proposal": {
        channel = "#propostas";
        const value = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(data.proposed_value);
        text = `💰 Nova proposta: ${value} para ${data.property_title}`;
        blocks = [
          {
            type: "header",
            text: { type: "plain_text", text: "💰 Nova Proposta Recebida", emoji: true },
          },
          {
            type: "section",
            fields: [
              { type: "mrkdwn", text: `*Imóvel:*\n${data.property_title}` },
              { type: "mrkdwn", text: `*Valor:*\n${value}` },
              { type: "mrkdwn", text: `*Pagamento:*\n${data.payment_method || "—"}` },
              { type: "mrkdwn", text: `*Status:*\nPendente` },
            ],
          },
          ...(data.conditions ? [{ type: "section", text: { type: "mrkdwn", text: `*Condições:*\n${data.conditions}` } }] : []),
          { type: "divider" },
        ];
        break;
      }

      case "referral_converted": {
        channel = "#leads";
        text = `🎯 Indicação convertida de ${data.referrer_name || "usuário"}`;
        blocks = [
          {
            type: "header",
            text: { type: "plain_text", text: "🎯 Indicação Convertida", emoji: true },
          },
          {
            type: "section",
            fields: [
              { type: "mrkdwn", text: `*Indicado por:*\n${data.referrer_name || "—"}` },
              { type: "mrkdwn", text: `*Código:*\n${data.referral_code}` },
              { type: "mrkdwn", text: `*Recompensa:*\n${data.reward_tier || "—"}` },
            ],
          },
          { type: "divider" },
        ];
        break;
      }

      case "property_published": {
        channel = "#leads";
        text = `🏠 Novo imóvel publicado: ${data.title}`;
        blocks = [
          {
            type: "header",
            text: { type: "plain_text", text: "🏠 Imóvel Publicado", emoji: true },
          },
          {
            type: "section",
            fields: [
              { type: "mrkdwn", text: `*Título:*\n${data.title}` },
              { type: "mrkdwn", text: `*Bairro:*\n${data.neighborhood}` },
              { type: "mrkdwn", text: `*Preço:*\n${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(data.price)}` },
              { type: "mrkdwn", text: `*Tipo:*\n${data.property_type}` },
            ],
          },
          { type: "divider" },
        ];
        break;
      }

      case "broker_onboarded": {
        channel = "#leads";
        text = `👔 Novo corretor cadastrado: ${data.name}`;
        blocks = [
          {
            type: "header",
            text: { type: "plain_text", text: "👔 Novo Corretor", emoji: true },
          },
          {
            type: "section",
            fields: [
              { type: "mrkdwn", text: `*Nome:*\n${data.name}` },
              { type: "mrkdwn", text: `*CRECI:*\n${data.creci || "—"}` },
              { type: "mrkdwn", text: `*Especialidade:*\n${data.specialty || "—"}` },
            ],
          },
          { type: "divider" },
        ];
        break;
      }

      default:
        text = `📢 Evento: ${event_type}`;
        blocks = [
          { type: "section", text: { type: "mrkdwn", text: `Evento: \`${event_type}\`\n\`\`\`${JSON.stringify(data, null, 2)}\`\`\`` } },
        ];
    }

    // Send to Slack via direct Web API
    const slackResponse = await fetch(`${SLACK_API_URL}/chat.postMessage`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SLACK_BOT_TOKEN}`,
        "Content-Type": "application/json; charset=utf-8",
      },
      body: JSON.stringify({ channel, text, blocks }),
    });

    const slackData = await slackResponse.json();

    if (!slackResponse.ok || !slackData.ok) {
      // If channel doesn't exist, try #general
      if (slackData.error === "channel_not_found") {
        const fallback = await fetch(`${SLACK_API_URL}/chat.postMessage`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${SLACK_BOT_TOKEN}`,
            "Content-Type": "application/json; charset=utf-8",
          },
          body: JSON.stringify({ channel: "#general", text, blocks }),
        });
        const fallbackData = await fallback.json();
        return new Response(JSON.stringify({ success: fallbackData.ok, channel: "#general" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      console.error("Slack error:", slackData);
    }

    return new Response(JSON.stringify({ success: slackData.ok || false, channel }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Slack notification error:", err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
