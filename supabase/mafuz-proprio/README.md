# MAFUZ · banco e servidor próprios (separação da White Stone)

Hoje o site da MAFUZ usa o projeto Supabase `gdkzyhvqyqucnbwtsryg`, que é da White Stone:
mesma lista de usuários, mesmos leads, mesmas funções e o mesmo armazenamento de fotos.
Esta pasta cria um projeto **só da MAFUZ** e troca o site para ele. Depois da troca,
nada da MAFUZ passa pelo projeto da White Stone.

Tempo estimado: 40 minutos. Plano recomendado: Pro do Supabase (confira o valor atual em supabase.com/pricing),
recomendado pelo backup diário e por não pausar o projeto.

## O que já está pronto neste repositório

| Peça | Onde |
|---|---|
| Banco inteiro (103 migrações, testadas do zero num Postgres limpo: 0 falhas) | `supabase/migrations` |
| Rotinas: carteira a cada 15 min, varredura completa de madrugada, atendimentos a cada 10 min | `migrations/20260927000000_mafuz_infraestrutura_propria.sql` |
| Webhook do Imoview que sincroniza na hora e avisa a Gabi | `functions/imoview-webhook` |
| Funções com a identidade MAFUZ (e-mails, Mafuz Index, contatos) | `functions/_shared/brand.ts`, `contact.ts` |
| Contas antigas com senha no arquivo, fora do projeto novo | `supabase/historico-white-stone/` |

## Passo a passo

1. **Criar o projeto.** Em supabase.com crie uma organização **MAFUZ** (separada da White Stone)
   e um projeto `mafuz` na região São Paulo (`sa-east-1`). Guarde a senha do banco.
   Em *Project Settings › API* copie: Project URL, `anon` key e `service_role` key.

2. **Publicar o banco e as funções** (na raiz do repositório, com Node 20):
   ```sh
   export SUPABASE_ACCESS_TOKEN=...          # Account › Access Tokens
   export MAFUZ_PROJECT_REF=<ref do projeto novo>
   bash supabase/mafuz-proprio/publicar.sh
   ```

3. **Segredos das funções** (uma vez):
   ```sh
   npx supabase secrets set --project-ref $MAFUZ_PROJECT_REF \
     IMOVIEW_API_KEY=<chave do Imoview> \
     OPENAI_API_KEY=<chave nova da OpenAI> \
     IMOVIEW_WEBHOOK_SECRET=<uma senha longa inventada> \
     GABI_WEBHOOK_URL="https://mafuz-agente-production.up.railway.app/webhook/imoview?secret=<WEBHOOK_SECRET da Railway>"
   ```

4. **Contas da equipe, com as mesmas senhas.** Quem já tem conta continua com o mesmo login e a mesma senha:
   o script copia só as contas da MAFUZ (mesmo id e o hash da senha, como o Supabase guarda), lendo o projeto atual
   sem gravar nada nele. As contas da White Stone ficam onde estão.
   ```sh
   export ORIGEM_DATABASE_URL="postgresql://postgres:<senha>@db.gdkzyhvqyqucnbwtsryg.supabase.co:5432/postgres"  # atual, só leitura
   export DATABASE_URL="postgresql://postgres:<senha>@db.<ref novo>.supabase.co:5432/postgres"
   node supabase/mafuz-proprio/migrar-usuarios.mjs --simular     # mostra quem vai
   node supabase/mafuz-proprio/migrar-usuarios.mjs
   ```
   Quem ainda não tinha conta entra pelo convite ou pelo pré-cadastro, como hoje. Para criar uma conta avulsa:
   `node supabase/mafuz-proprio/criar-conta-equipe.mjs`.
   Depois grave o id da conta da agência em `app_settings`, no SQL Editor do projeto novo:
   `insert into app_settings(key,value) select 'mafuz_main_agency_id', id::text from auth.users where email='adm@mafuz.com.br' on conflict (key) do update set value = excluded.value;`

5. **Trazer os dados da MAFUZ que estavam na White Stone** (extração de 17/11/2026: 2.726 imóveis, 60.113 fotos,
   1.396 acessos, leads, visitas e o anúncio pendente). Rode depois do passo 4 e antes da carga do Imoview. Os imóveis entram com os mesmos ids de hoje, então os links
   já enviados pela Gabi continuam abrindo a página certa.
   ```sh
   npm install                                   # instala o pg (só para este script)
   export DATABASE_URL="postgresql://postgres:<senha>@db.<ref>.supabase.co:5432/postgres"
   node supabase/mafuz-proprio/importar-banco-white-stone.mjs --simular   # confere sem gravar
   node supabase/mafuz-proprio/importar-banco-white-stone.mjs
   ```
   A pasta `dados-white-stone/` tem dados pessoais e não vai para o git. Pode rodar de novo sem duplicar nada.

6. **Configurar e carregar a carteira:**
   ```sh
   export NOVO_SUPABASE_URL=https://<ref>.supabase.co NOVO_ANON_KEY=... NOVO_SERVICE_ROLE_KEY=...
   CRON_SECRET=<o mesmo valor gravado nas funções> node supabase/mafuz-proprio/configurar.mjs
   ```
   Gere o CRON_SECRET uma vez com `openssl rand -hex 32` e grave nas funções com
   `npx supabase secrets set CRON_SECRET=...`. As rotinas de 15 minutos só são aceitas com ele.
   Grava o endereço do projeto para as rotinas, copia as 26 mídias que o site usa e faz a primeira
   carga completa do Imoview (cerca de 2.600 imóveis).

7. **Login com Google (opcional).** *Authentication › Providers › Google* com um cliente OAuth da MAFUZ;
   *URL Configuration*: Site URL `https://mafuz.site` e Redirect `https://mafuz.site/auth/callback`.

8. **Webhook no Imoview.** No painel do Imoview (Integrações › Webhook), cadastre:
   `https://<ref>.supabase.co/functions/v1/imoview-webhook` com o cabeçalho
   `x-webhook-secret: <IMOVIEW_WEBHOOK_SECRET>`. Se o Imoview não oferecer webhook no seu plano,
   a rotina de 15 minutos cobre sozinha.

9. **Trocar o site para o projeto novo:**
   ```sh
   node supabase/mafuz-proprio/trocar-projeto.mjs
   git commit -am "MAFUZ no Supabase próprio" && git push
   ```

10. **Gabi (Railway).** Em *Variables*, troque `SITE_SUPABASE_URL` e `SITE_SUPABASE_ANON_KEY` pelos do projeto novo.

## Conferência

- `https://mafuz.site` abre com a carteira e a contagem da busca.
- No painel, *Imóveis* mostra os imóveis do Imoview e *Visitas* e *Funil* respondem.
- No Supabase novo, *Database › Cron Jobs* lista `mafuz-imoview-15min` e as da madrugada.
- *Edge Functions › imoview-sync › Logs* mostra uma execução a cada 15 minutos.

## Depois da troca

- Os leads antigos do site continuam no projeto da White Stone. Exporte o CSV pelo painel
  antigo se quiser guardar o histórico; decida com a White Stone se eles devem ser apagados de lá.
- Troque as senhas das contas da MAFUZ que existiam no projeto antigo.
- Nunca rode `supabase link` com o ref `gdkzyhvqyqucnbwtsryg` neste repositório: os scripts param sozinhos se isso acontecer.

## Teste local das migrações

`teste-local-base.sql` imita as partes do Supabase (auth, storage, cron) num Postgres comum,
só para validar a sequência de migrações sem tocar em nenhum projeto real.
