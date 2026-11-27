#!/usr/bin/env bash
# ============================================================================
# MAFUZ · publica o backend no projeto Supabase PRÓPRIO da MAFUZ.
#
# Uso (na raiz do repositório):
#   export SUPABASE_ACCESS_TOKEN=...        # supabase.com › Account › Access Tokens
#   export MAFUZ_PROJECT_REF=xxxxxxxxxxxx   # o ref do projeto NOVO da MAFUZ
#   bash supabase/mafuz-proprio/publicar.sh
#
# Trava de segurança: se o ref for o do projeto antigo (compartilhado), para na hora.
# ============================================================================
set -euo pipefail

PROJETO_ANTIGO="gdkzyhvqyqucnbwtsryg"
REF="${MAFUZ_PROJECT_REF:?Defina MAFUZ_PROJECT_REF com o ref do projeto novo da MAFUZ}"

if [[ "$REF" == "$PROJETO_ANTIGO" ]]; then
  echo "PARE: este é o projeto compartilhado com a White Stone. Use o projeto novo da MAFUZ." >&2
  exit 1
fi

cd "$(dirname "$0")/../.."

echo "› Vinculando ao projeto $REF"
npx --yes supabase@latest link --project-ref "$REF"

echo "› Aplicando o banco (migrações de supabase/migrations)"
npx --yes supabase@latest db push

# Funções que a MAFUZ usa. Ficam de fora as que eram só da outra plataforma:
# pagamento (stripe-webhook, create-boost-checkout, check-boost-subscription,
# customer-portal), indicação (track-referral), Slack (slack-notify) e 3D
# (generate-depth-map). Fora também, por segurança (curadoria 21/10/2026):
# send-sms-otp (devolvia o código na resposta e não é usada pelo site),
# notify-seller (dispara mensagem sem conferir quem pede), street-view-graph
# (sem uso) e auth-email-hook (só publique se configurar o hook no painel).
FUNCOES=(
  imoview imoview-sync imoview-webhook imoview-leads-sync
  market-ai qualify-lead recommend-properties recommend-by-region recommend-broker-matches
  search-request-worker calculate-wsi calculate-wsi-basic enhance-photo
  assign-role verify-creci verify-creci-j verify-broker-face export-report
  indexar-imoveis
)

echo "› Publicando ${#FUNCOES[@]} funções"
for f in "${FUNCOES[@]}"; do
  npx --yes supabase@latest functions deploy "$f" --project-ref "$REF"
done

cat <<'FIM'

✔ Backend publicado.

Agora, na ordem:
  1. Segredos das funções (uma vez):
       npx supabase secrets set --project-ref $MAFUZ_PROJECT_REF \
         IMOVIEW_API_KEY=... OPENAI_API_KEY=... IMOVIEW_WEBHOOK_SECRET=<invente> \
         CRON_SECRET=<o valor que o configurar.mjs mostrar> \
         GABI_WEBHOOK_URL=https://mafuz-agente-production.up.railway.app/webhook/imoview?secret=<WEBHOOK_SECRET da Railway>
  2. node supabase/mafuz-proprio/configurar.mjs          (endereço, mídia e primeira carga da carteira)
  3. node supabase/mafuz-proprio/criar-conta-equipe.mjs  (conta adm@mafuz.com.br e dos corretores)
  4. node supabase/mafuz-proprio/trocar-projeto.mjs      (site passa a usar o projeto novo)
FIM
