import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { CONTACT } from "../_shared/contact.ts";
import { PRICE_TABLE_VERSION, packPriceCents, validateCredits } from "../_shared/creditPacks.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const BOOST_PLANS: Record<string, { price_id: string; product_id: string }> = {
  essencial: {
    price_id: "price_1T4y5DPYvY18pqpEpP5YjTcm",
    product_id: "prod_U34DBNjqjm4hXA",
  },
  premium: {
    price_id: "price_1T4y5aPYvY18pqpEWfsbNAuy",
    product_id: "prod_U34E6IM6mimUiK",
  },
  elite: {
    price_id: "price_1T4y5nPYvY18pqpEtNap6BSe",
    product_id: "prod_U34ETF43RHiGDx",
  },
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? ""
  );

  try {
    const authHeader = req.headers.get("Authorization")!;
    const token = authHeader.replace("Bearer ", "");
    const { data } = await supabaseClient.auth.getUser(token);
    const user = data.user;
    if (!user?.email) throw new Error("User not authenticated");

    const body = await req.json();
    const { plan_id, property_id, price_id: directPriceId, type, conta } = body;

    /* Item 85: créditos comprados pelo painel da imobiliária (plano ou recarga)
       pertencem à conta DA IMOBILIÁRIA, não a quem clicou. Um co-admin que
       comprasse com o próprio uid deixaria o saldo preso na conta pessoal dele,
       invisível para o resto da equipe. A conta vem do vínculo (my_agency_ids,
       resolvido com o token de quem chama) — nunca de um id no corpo. */
    let contaUserId = user.id;
    if (conta === "agency") {
      const userClient = createClient(
        Deno.env.get("SUPABASE_URL") ?? "",
        Deno.env.get("SUPABASE_ANON_KEY") ?? "",
        { global: { headers: { Authorization: authHeader } } },
      );
      const { data: idsDaConta } = await userClient.rpc("my_agency_ids");
      const agencia = Array.isArray(idsDaConta) && idsDaConta.length > 0 ? idsDaConta[0] : null;
      if (!agencia) {
        return new Response(JSON.stringify({ error: "Conta de imobiliária não encontrada." }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 403,
        });
      }
      contaUserId = agencia;
    }

    /* Recarga AVULSA de créditos (item 94): pagamento único, valor calculado
       aqui. Sai antes de toda a lógica de assinatura porque não tem price_id no
       Stripe — o preço é dinâmico, e ter um produto por pacote (mais os valores
       personalizados) transformaria cada reajuste numa migração de catálogo.

       O corpo traz `credits`, nunca o valor. O preço vem de
       `_shared/creditPacks.ts`; se viesse do navegador, o comprador escolheria
       quanto pagar. */
    if (type === "broker_credits_topup") {
      const valido = validateCredits(body.credits);
      if (!valido.ok) {
        return new Response(JSON.stringify({ error: valido.motivo }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 400,
        });
      }
      const credits = valido.credits;
      const amount = packPriceCents(credits);

      const stripeTopup = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
        apiVersion: "2025-08-27.basil",
      });
      const existentes = await stripeTopup.customers.list({ email: user.email, limit: 1 });
      const customerTopup = existentes.data[0]?.id;
      const originTopup = req.headers.get("origin") || CONTACT.siteUrl;

      /* `credits` e `price_table_version` no metadata: é por eles que o webhook
         credita a conta, e é a versão que permite conciliar uma compra feita
         antes de um reajuste sem recalcular com a tabela nova. */
      const metadataTopup = {
        type: "broker_credits_topup",
        user_id: contaUserId,
        credits: String(credits),
        price_table_version: PRICE_TABLE_VERSION,
      };

      const sessaoTopup = await stripeTopup.checkout.sessions.create({
        customer: customerTopup,
        customer_email: customerTopup ? undefined : user.email,
        payment_method_types: ["card"],
        line_items: [{
          quantity: 1,
          price_data: {
            currency: "brl",
            unit_amount: amount,
            product_data: {
              name: `${credits} créditos de vitrine`,
              description: "Recarga avulsa — sem assinatura, sem renovação.",
            },
          },
        }],
        mode: "payment",
        success_url: `${originTopup}/dashboard?tab=credits&credits=success`,
        cancel_url: `${originTopup}/dashboard?tab=credits&credits=cancelled`,
        metadata: metadataTopup,
        payment_intent_data: { metadata: metadataTopup },
      });

      return new Response(JSON.stringify({ url: sessaoTopup.url }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      });
    }

    // type distingue o fluxo: "broker_credits" (assinatura de créditos de corretor,
    // sem imóvel) vs boost de imóvel (default). O webhook usa isso pra decidir o efeito.
    const checkoutType = type === "broker_credits" ? "broker_credits" : "property_boost";

    // Support both legacy plan_id lookup and direct price_id
    let priceId: string;
    if (directPriceId) {
      priceId = directPriceId;
    } else {
      const plan = BOOST_PLANS[plan_id];
      if (!plan) throw new Error("Invalid plan");
      priceId = plan.price_id;
    }

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2025-08-27.basil",
    });

    // Find or reference existing customer
    const customers = await stripe.customers.list({ email: user.email, limit: 1 });
    let customerId: string | undefined;
    if (customers.data.length > 0) {
      customerId = customers.data[0].id;
    }

    const origin = req.headers.get("origin") || CONTACT.siteUrl;

    // Create checkout session - Stripe Checkout natively supports Apple Pay
    // when enabled in the Stripe Dashboard payment method settings
    const isCredits = checkoutType === "broker_credits";
    const successUrl = isCredits
      ? `${origin}/dashboard?credits=success`
      : `${origin}/boost-success?plan=${plan_id}`;
    const cancelUrl = isCredits
      ? `${origin}/dashboard?credits=cancelled`
      : `${origin}/anunciar?boost=cancelled`;

    const metadata = {
      type: checkoutType,
      user_id: contaUserId,
      property_id: property_id || "",
      plan_id,
    };

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      customer_email: customerId ? undefined : user.email,
      payment_method_types: ["card"],
      line_items: [{ price: priceId, quantity: 1 }],
      mode: "subscription",
      success_url: successUrl,
      cancel_url: cancelUrl,
      metadata,
      subscription_data: { metadata },
    });

    return new Response(JSON.stringify({ url: session.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    return new Response(JSON.stringify({ error: msg }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
