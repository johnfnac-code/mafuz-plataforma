import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const supabaseUser = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const token = authHeader.replace("Bearer ", "");
    const { data: claimsData, error: claimsError } = await supabaseUser.auth.getClaims(token);
    if (claimsError || !claimsData?.claims) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const userId = claimsData.claims.sub;
    const { role } = await req.json();

    // 'agency' NÃO é auto-atribuível: a conta de imobiliária exige aprovação do
    // super admin (MAFUZ) via approve_agency(). Permitir 'agency' aqui
    // reabriria o self-service que essa mudança fechou.
    //
    // 'broker' só é entregue a quem foi CONVIDADO por uma imobiliária (existe
    // um registro em agency_brokers com o e-mail da conta). Sem convite, o
    // corretor segue o cadastro como "aguardando liberação" e ganha o papel
    // quando o super admin aprova (approve_broker). Antes qualquer conta se
    // dava 'broker' e passava a ler leads e pedidos de busca.
    const validRoles = ["buyer_private", "seller_private", "broker"];
    if (typeof role !== "string" || !validRoles.includes(role)) {
      return new Response(JSON.stringify({ error: "Invalid role" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Use service role to assign
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    if (role === "broker") {
      const email = String(claimsData.claims.email || "").trim().toLowerCase();
      // Convite válido = registro em agency_brokers de uma imobiliária APROVADA.
      // (Qualquer conta consegue criar uma linha em agency_brokers apontando
      // para si mesma, então a linha sozinha não prova convite.)
      const { data: convites } = email
        ? await supabaseAdmin
            .from("agency_brokers")
            .select("agency_user_id")
            .ilike("broker_email", email.replace(/[\\%_]/g, (c) => "\\" + c))
            .in("status", ["invited", "pending", "active"])
            .neq("agency_user_id", userId)
            .limit(10)
        : { data: [] };
      const agencias = [...new Set((convites || []).map((c: { agency_user_id: string }) => c.agency_user_id))];
      let convite = false;
      if (agencias.length) {
        const { data: aprovadas } = await supabaseAdmin
          .from("agency_profiles")
          .select("user_id")
          .in("user_id", agencias)
          .eq("approval_status", "approved")
          .limit(1);
        convite = !!(aprovadas && aprovadas.length);
      }
      if (!convite) {
        return new Response(JSON.stringify({ success: false, pending: true, error: "convite_necessario" }), { status: 202, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }

    const { error: rpcErr } = await supabaseAdmin.rpc("assign_user_role", { _user_id: userId, _role: role });
    if (rpcErr) throw rpcErr;

    return new Response(JSON.stringify({ success: true }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (err) {
    console.error("assign-role", err);
    return new Response(JSON.stringify({ error: "internal_error" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
