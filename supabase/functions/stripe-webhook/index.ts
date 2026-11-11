import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, stripe-signature, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// price_id → créditos por ciclo (espelha os planos broker_credits_* em
// src/lib/stripe-plans.ts). ⚠️ Atualizar quando os price IDs reais forem criados.
const CREDIT_PLANS: Record<string, number> = {
  "price_PLACEHOLDER_credits_basic": 100,
  "price_PLACEHOLDER_credits_pro": 280,
  "price_PLACEHOLDER_credits_black": 650,
  // Item 85: planos da imobiliária também concedem créditos de vitrine — a conta
  // que recebe é a DA IMOBILIÁRIA (create-boost-checkout resolve pelo vínculo).
  "price_1T6cekPYvY18pqpEe4odeOrT": 500,   // agency_starter
  "price_1T6cf1PYvY18pqpEerWfZy06": 1500,  // agency_professional
  "price_1T6cfKPYvY18pqpEvFW2H2Fr": 3000,  // agency_enterprise
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!stripeKey) {
    return new Response(JSON.stringify({ error: "STRIPE_SECRET_KEY not configured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });

  const supabaseAdmin = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
  );

  try {
    const body = await req.text();
    let event: Stripe.Event;

    // Verify webhook signature if secret is configured
    if (webhookSecret) {
      const sig = req.headers.get("stripe-signature");
      if (!sig) throw new Error("Missing stripe-signature header");
      event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
    } else {
      // Fallback: parse without verification (dev mode)
      event = JSON.parse(body);
    }

    console.log(`[STRIPE-WEBHOOK] Event: ${event.type}`);

    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const metadata = session.metadata || {};
        const userId = metadata.user_id;
        const propertyId = metadata.property_id;
        const planId = metadata.plan_id;

        /* Recarga AVULSA (item 94): pagamento único, credita AQUI.
           A assinatura credita no `invoice.paid` porque ela recarrega todo mês e
           a fatura é o marco de cada ciclo. O avulso não tem fatura recorrente —
           o marco é a sessão de checkout, e é o id dela que vai para
           `stripe_invoice_id`: o índice único daquela coluna é o que impede
           creditar em dobro se o Stripe reenviar o evento (e ele reenvia). */
        if (metadata.type === "broker_credits_topup" && userId) {
          const credits = Number.parseInt(metadata.credits ?? "0", 10);
          if (!Number.isFinite(credits) || credits <= 0) {
            console.error(`[STRIPE-WEBHOOK] Topup sem quantidade válida: ${metadata.credits}`);
            break;
          }
          const { error } = await supabaseAdmin.from("broker_credit_ledger").insert({
            broker_user_id: userId,
            delta: credits,
            reason: "grant",
            ref_type: "topup",
            stripe_invoice_id: session.id,
            note: `Recarga avulsa de ${credits} créditos (tabela ${metadata.price_table_version ?? "?"})`,
          });
          if (error && !`${error.message}`.toLowerCase().includes("duplicate")) {
            console.error("[STRIPE-WEBHOOK] Falha ao creditar recarga avulsa:", error.message);
          } else if (!error) {
            await supabaseAdmin.from("notifications").insert({
              user_id: userId,
              title: "Créditos adicionados",
              message: `+${credits} créditos disponíveis para ocupar vagas na vitrine.`,
              type: "success",
            }).catch(() => {});
            console.log(`[STRIPE-WEBHOOK] +${credits} créditos (avulso) para ${userId}`);
          }
          break;
        }

        // Fluxo de CRÉDITOS de corretor: registra/atualiza a assinatura.
        // A concessão de créditos NÃO acontece aqui — o `invoice.paid` (que também
        // dispara na primeira fatura) é quem credita, garantindo idempotência.
        if (metadata.type === "broker_credits" && userId) {
          const priceId = planId;
          const credits = CREDIT_PLANS[priceId] ?? 0;
          await supabaseAdmin.from("broker_subscriptions").upsert({
            broker_user_id: userId,
            stripe_customer_id: (session.customer as string) || null,
            stripe_subscription_id: (session.subscription as string) || null,
            plan: priceId,
            credits_per_cycle: credits,
            status: "active",
          }, { onConflict: "broker_user_id" });
          console.log(`[STRIPE-WEBHOOK] Broker credits subscription registered for ${userId} (${credits}/ciclo)`);
          break;
        }

        if (userId && propertyId && planId) {
          // Update property boost_plan
          const { error } = await supabaseAdmin
            .from("properties")
            .update({ boost_plan: planId, status: "published" })
            .eq("id", propertyId)
            .eq("user_id", userId);

          if (error) {
            console.error("[STRIPE-WEBHOOK] Failed to update property:", error.message);
          } else {
            console.log(`[STRIPE-WEBHOOK] Property ${propertyId} upgraded to ${planId}`);
          }

          // Create notification for user
          await supabaseAdmin.from("notifications").insert({
            user_id: userId,
            title: "Plano ativado!",
            message: `Seu plano ${planId} foi ativado com sucesso. Seu imóvel agora tem prioridade.`,
            type: "success",
            related_entity_id: propertyId,
            related_entity_type: "property",
          }).catch(() => {});

          // Notify Slack (no-op if SLACK_BOT_TOKEN not configured)
          try {
            const SLACK_BOT_TOKEN = Deno.env.get("SLACK_BOT_TOKEN");
            if (SLACK_BOT_TOKEN) {
              await fetch("https://slack.com/api/chat.postMessage", {
                method: "POST",
                headers: {
                  "Authorization": `Bearer ${SLACK_BOT_TOKEN}`,
                  "Content-Type": "application/json; charset=utf-8",
                },
                body: JSON.stringify({
                  channel: "#pagamentos",
                  text: `💰 *Novo pagamento confirmado*\nPlano: ${planId}\nImóvel: ${propertyId}\nValor: ${session.amount_total ? `R$ ${(session.amount_total / 100).toFixed(2)}` : "N/A"}`,
                }),
              });
            }
          } catch (slackErr) {
            console.error("[STRIPE-WEBHOOK] Slack notification failed:", slackErr);
          }
        }
        break;
      }

      // Recarga mensal de créditos de corretor (também dispara na 1ª fatura).
      case "invoice.paid": {
        const invoice = event.data.object as Stripe.Invoice;
        const subId = invoice.subscription as string | null;
        if (!subId) break;

        // Acha a assinatura de créditos correspondente
        let brokerSub: { broker_user_id: string; credits_per_cycle: number } | null = null;
        const { data: existing } = await supabaseAdmin
          .from("broker_subscriptions")
          .select("broker_user_id, credits_per_cycle")
          .eq("stripe_subscription_id", subId)
          .maybeSingle();
        brokerSub = existing as typeof brokerSub;

        // invoice.paid pode chegar antes do checkout.session.completed — recupera do Stripe
        if (!brokerSub) {
          const stripeSub = await stripe.subscriptions.retrieve(subId);
          if (stripeSub.metadata?.type === "broker_credits" && stripeSub.metadata?.user_id) {
            const priceId = stripeSub.metadata?.plan_id ?? "";
            const credits = CREDIT_PLANS[priceId] ?? 0;
            await supabaseAdmin.from("broker_subscriptions").upsert({
              broker_user_id: stripeSub.metadata.user_id,
              stripe_customer_id: (stripeSub.customer as string) || null,
              stripe_subscription_id: subId,
              plan: priceId,
              credits_per_cycle: credits,
              status: "active",
            }, { onConflict: "broker_user_id" });
            brokerSub = { broker_user_id: stripeSub.metadata.user_id, credits_per_cycle: credits };
          }
        }

        if (brokerSub && brokerSub.credits_per_cycle > 0) {
          // Concessão idempotente: unique(stripe_invoice_id) impede recarga em dobro
          const { error } = await supabaseAdmin.from("broker_credit_ledger").insert({
            broker_user_id: brokerSub.broker_user_id,
            delta: brokerSub.credits_per_cycle,
            reason: "grant",
            ref_type: "subscription",
            stripe_invoice_id: invoice.id,
            note: "Recarga mensal de créditos",
          });
          if (error && !`${error.message}`.toLowerCase().includes("duplicate")) {
            console.error("[STRIPE-WEBHOOK] Falha ao creditar:", error.message);
          } else if (!error) {
            await supabaseAdmin.from("broker_subscriptions").update({
              status: "active",
              current_period_end: invoice.period_end ? new Date(invoice.period_end * 1000).toISOString() : null,
            }).eq("stripe_subscription_id", subId);
            await supabaseAdmin.from("notifications").insert({
              user_id: brokerSub.broker_user_id,
              title: "Créditos recarregados",
              message: `+${brokerSub.credits_per_cycle} créditos adicionados à sua conta.`,
              type: "success",
            }).catch(() => {});
            console.log(`[STRIPE-WEBHOOK] +${brokerSub.credits_per_cycle} créditos para ${brokerSub.broker_user_id}`);
          }
        }
        break;
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        const metadata = subscription.metadata || {};
        const userId = metadata.user_id;
        const propertyId = metadata.property_id;

        // Assinatura de créditos cancelada → marca inativa (créditos já concedidos ficam)
        if (metadata.type === "broker_credits" && userId) {
          await supabaseAdmin.from("broker_subscriptions")
            .update({ status: "canceled" })
            .eq("broker_user_id", userId);
          await supabaseAdmin.from("notifications").insert({
            user_id: userId,
            title: "Assinatura de créditos cancelada",
            message: "Você não receberá novas recargas. Seus créditos atuais continuam válidos.",
            type: "warning",
          }).catch(() => {});
          break;
        }

        if (userId && propertyId) {
          await supabaseAdmin
            .from("properties")
            .update({ boost_plan: "none" })
            .eq("id", propertyId)
            .eq("user_id", userId);

          await supabaseAdmin.from("notifications").insert({
            user_id: userId,
            title: "Plano expirado",
            message: "Seu plano de impulsionamento expirou. Renove para manter a visibilidade.",
            type: "warning",
            related_entity_id: propertyId,
            related_entity_type: "property",
          }).catch(() => {});

          console.log(`[STRIPE-WEBHOOK] Subscription cancelled for property ${propertyId}`);
        }
        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const subId = invoice.subscription;
        if (subId) {
          const sub = await stripe.subscriptions.retrieve(subId as string);
          const userId = sub.metadata?.user_id;
          if (userId) {
            await supabaseAdmin.from("notifications").insert({
              user_id: userId,
              title: "Falha no pagamento",
              message: "Não conseguimos processar seu pagamento. Atualize os dados do cartão.",
              type: "error",
            }).catch(() => {});
          }
        }
        break;
      }

      default:
        console.log(`[STRIPE-WEBHOOK] Unhandled event: ${event.type}`);
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    console.error("[STRIPE-WEBHOOK] Error:", msg);
    return new Response(JSON.stringify({ error: msg }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    });
  }
});
