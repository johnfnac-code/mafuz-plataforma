import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey);

    const { action, referral_code, referred_user_id } = await req.json();

    if (action === "lookup") {
      // Find referrer by code
      const { data, error } = await supabase
        .from("referrals")
        .select("referrer_user_id, referral_code")
        .eq("referral_code", referral_code)
        .limit(1);

      if (error) throw error;

      // Also check if the code matches a user's generated code pattern
      // Codes are generated from user_id, so we check profiles
      return new Response(JSON.stringify({ found: (data && data.length > 0), data: data?.[0] || null }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "register_click") {
      // Record a referral click/visit
      const { data: existing } = await supabase
        .from("referrals")
        .select("id")
        .eq("referral_code", referral_code)
        .is("referred_user_id", null)
        .eq("status", "pending")
        .limit(1);

      if (!existing || existing.length === 0) {
        // Find the referrer
        const { data: allRefs } = await supabase
          .from("referrals")
          .select("referrer_user_id")
          .eq("referral_code", referral_code)
          .limit(1);

        const referrer_id = allRefs?.[0]?.referrer_user_id;
        if (!referrer_id) {
          return new Response(JSON.stringify({ error: "Invalid referral code" }), {
            status: 404,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        await supabase.from("referrals").insert({
          referrer_user_id: referrer_id,
          referral_code,
          status: "clicked",
          metadata: { clicked_at: new Date().toISOString() },
        });
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "convert") {
      // Convert a referral when a referred user signs up
      if (!referred_user_id || !referral_code) {
        return new Response(JSON.stringify({ error: "Missing data" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Find oldest pending/clicked referral with this code
      const { data: pending } = await supabase
        .from("referrals")
        .select("id, referrer_user_id")
        .eq("referral_code", referral_code)
        .in("status", ["pending", "clicked"])
        .is("referred_user_id", null)
        .order("created_at", { ascending: true })
        .limit(1);

      if (pending && pending.length > 0) {
        // Count existing conversions for reward tier
        const { count } = await supabase
          .from("referrals")
          .select("id", { count: "exact", head: true })
          .eq("referrer_user_id", pending[0].referrer_user_id)
          .eq("status", "converted");

        const totalConverted = (count || 0) + 1;
        let reward_tier = "credit_500";
        if (totalConverted >= 10) reward_tier = "special_commission";
        else if (totalConverted >= 5) reward_tier = "exclusive_consulting";
        else if (totalConverted >= 3) reward_tier = "premium_month";

        await supabase
          .from("referrals")
          .update({
            referred_user_id,
            status: "converted",
            converted_at: new Date().toISOString(),
            reward_tier,
          })
          .eq("id", pending[0].id);

        // Notify referrer
        await supabase.from("notifications").insert({
          user_id: pending[0].referrer_user_id,
          title: "Indicação convertida! 🎉",
          message: `Uma pessoa que você indicou acabou de se cadastrar. Recompensa: ${reward_tier}`,
          type: "referral",
        });
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "ensure_code") {
      // Ensure a referral code entry exists for the user
      const authHeader = req.headers.get("Authorization");
      if (!authHeader) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const token = authHeader.replace("Bearer ", "");
      const { data: { user } } = await supabase.auth.getUser(token);
      if (!user) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const code = `WS${user.id.slice(0, 6).toUpperCase()}`;

      // Check if already exists
      const { data: existing } = await supabase
        .from("referrals")
        .select("referral_code")
        .eq("referrer_user_id", user.id)
        .eq("referral_code", code)
        .limit(1);

      if (!existing || existing.length === 0) {
        await supabase.from("referrals").insert({
          referrer_user_id: user.id,
          referral_code: code,
          status: "active",
          metadata: { type: "seed" },
        });
      }

      // Get stats
      const { data: allRefs } = await supabase
        .from("referrals")
        .select("status")
        .eq("referrer_user_id", user.id)
        .neq("status", "active");

      const total = allRefs?.length || 0;
      const converted = allRefs?.filter((r: any) => r.status === "converted").length || 0;
      const pending = total - converted;

      return new Response(JSON.stringify({ code, stats: { total, converted, pending } }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Unknown action" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
