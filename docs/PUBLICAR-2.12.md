# Publicar a versão 2.12 da plataforma MAFUZ

Tempo total: cerca de 30 minutos, mais 1 a 2 dias para a Meta e o ManyChat, se a conta do WhatsApp ainda não estiver no ManyChat.
Nada sai do ar durante a troca: o site atual continua no ar até o deploy novo terminar.

Já está feito e não precisa repetir:
- banco da MAFUZ (Supabase `ejgoarzyolblepjgpvil`): as migrações 2.12 foram aplicadas;
- funções do Supabase: `earth-api` e as funções com limite de chamadas já estão publicadas;
- coordenadas do estoque gravadas com o Google (mapa do site e MAFUZ Earth).

---

## 1 · Site na Netlify

### Como a Netlify publica

O site está no GitHub, em `johnfnac-code/mafuz-plataforma`, branch `main`. A cada envio (push) para a `main`, a Netlify:
1. roda `npm run build`;
2. publica a pasta `dist` e as funções de `netlify/functions`, que incluem a Gabi IA do site.

O `netlify.toml` já diz tudo isso.

**Confira uma vez:** Netlify › site da MAFUZ › **Site configuration › Build & deploy › Continuous deployment › Repository**. Tem que aparecer `johnfnac-code/mafuz-plataforma`, branch `main`.
- Se aparecer outro repositório, clique **Manage repository › Link to a different repository** e escolha esse.

### Publicar

1. Envie a versão para o GitHub. O Claude faz o commit e o push quando você autorizar. Pelo GitHub Desktop: **Commit to main › Push origin**.
2. Netlify › **Deploys**: o deploy novo aparece em segundos e termina em 3 a 5 minutos, com o status **Published**.
3. Se algo der errado: em **Deploys**, abra o deploy anterior › **Publish deploy**. A versão antiga volta na hora.

> Não use "arrastar a pasta dist" no painel da Netlify. Desse jeito as funções (Gabi IA do site e sitemap) não sobem.
>
> Sem GitHub, use o terminal: `npx netlify-cli login`, depois `npx netlify-cli link`, depois `npx netlify-cli deploy --build --prod`.

### Variáveis de ambiente

Onde ficam: Netlify › **Site configuration › Environment variables › Add a variable**.

Variáveis que você precisa **criar**:

| Variável | Valor | Escopo | Para quê |
|---|---|---|---|
| `OPENAI_API_KEY` | chave da OpenAI da MAFUZ | **Functions** (marque "Contains secret values") | Gabi IA do site (`/mercado` e caixa da home). Sem ela, a Gabi manda a pessoa para o WhatsApp. |
| `VITE_EARTH_GOOGLE_KEY` | a chave do Google enviada para o MAFUZ Earth (termina em `EJ7M`) | **Builds** | 3D do MAFUZ Earth. Sem ela, o Earth usa a chave do mapa. |

Variáveis **opcionais**:

| Variável | Valor | Para quê |
|---|---|---|
| `OPENAI_MODEL` | `gpt-5.4-mini` (padrão) | trocar o modelo da Gabi do site |
| `VITE_GOOGLE_CLIENT_ID` | ID do cliente OAuth Web | Google Agenda no painel |

Variáveis que **já estão no `netlify.toml`**. Não precisa criar, e o arquivo vale mais que o painel:
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_PROJECT_ID`, `VITE_SUPABASE_PUBLISHABLE_KEY` (banco da MAFUZ);
- `VITE_GOOGLE_MAPS_API_KEY`, `VITE_GOOGLE_MAP_TILES_API_KEY`;
- `VITE_GABI_CHAT_URL`, `VITE_BACKEND_PROPRIO`, `VITE_BRAND`, `NODE_VERSION`.

**Apague do painel** qualquer variável antiga que aponte para outro projeto do Supabase (endereço diferente de `ejgoarzyolblepjgpvil`). Apague também chaves que o site não usa mais, como `SUPABASE_SERVICE_ROLE_KEY` ou chaves do Imoview: o site não precisa delas.

Depois de mudar uma variável, refaça o deploy: **Deploys › Trigger deploy › Deploy site**.

### Chaves do Google: liberar o domínio

Google Cloud › **APIs e serviços › Credenciais**. Abra cada uma das duas chaves e vá em **Restrições de aplicativo › Referenciadores HTTP**. Adicione:

```
mafuzimoveisdeluxo.com/*
*.mafuzimoveisdeluxo.com/*
mafuz.site/*
*.netlify.app/*
localhost:8091/*
```

Em **Restrições de API**, cada chave precisa destas APIs:
- **Chave do mapa** (termina em `RtME`): Maps JavaScript API, Geocoding API, Map Tiles API.
- **Chave do Earth** (termina em `EJ7M`): Map Tiles API, Maps JavaScript API, Geocoding API, Places API.

### Conferir depois do deploy

- [ ] `/imoveis`: os filtros respondem.
  - Tipos: Casa, Apartamento, Cobertura, Terreno, Comercial, Rural.
  - Também: quartos, banheiros, preço, área e bairro (todos os 214 bairros na lista).
  - Ordenação: menor e maior preço, maior área.
- [ ] `/buscar`: o mapa mostra os imóveis. Os de endereço incompleto aparecem com o aviso "Localização aproximada".
- [ ] `/mercado`: pergunte "casa em condomínio em Nova Lima com 4 suítes até 5 milhões". Devem aparecer:
  - até 5 cards com a % de combinação;
  - os botões de refino;
  - o "entendi".
- [ ] `/earth`, logado:
  - a intro mostra o logo da MAFUZ;
  - a barra de busca aparece no topo;
  - os pins dos imóveis aparecem;
  - a etiqueta "Acesso demo" aparece.
- [ ] `/painel`: abas Imoview, Studio, Earth e Mafuz GPT; o Pipeline rola dentro de cada coluna.

---

## 2 · Gabi no servidor (Railway)

Railway › projeto da Gabi › serviço `mafuz-agente` › **Variables**:

| Variável | Valor |
|---|---|
| `IMOVIEW_API_KEY` | a chave nova do Imoview (todas as permissões) |
| `SITE_URL` | `https://mafuzimoveisdeluxo.com` |
| `SITE_CHAT_ORIGINS` | `https://mafuzimoveisdeluxo.com,https://www.mafuzimoveisdeluxo.com,https://mafuz.site` |
| `SITE_SUPABASE_URL` | `https://ejgoarzyolblepjgpvil.supabase.co` (é o padrão; pode deixar vazio) |
| `SUPABASE_SERVICE_KEY` | a chave `service_role` do projeto **da MAFUZ**. Supabase › Project Settings › API Keys. Nunca a de outro projeto. |
| `CRON_SECRET` | o mesmo segredo configurado nas funções do Supabase da MAFUZ |

Salve. A Railway refaz o deploy sozinha. Depois confira:
- `https://mafuz-agente-production.up.railway.app/health` responde `ok`.

---

## 3 · Gabi no WhatsApp pelo ManyChat

O ManyChat é só o canal. O número **+55 31 3157-8732** fica conectado no ManyChat, e quem pensa e responde é a Gabi na Railway: imóveis com foto, link do site, agendamento e aviso para a equipe.

### Antes de começar
- Conta do ManyChat no **plano Pro**.
- O número só pode estar em **um** provedor. Se ele estiver na API oficial em outro app da Meta (ou em outro sistema), desconecte de lá primeiro.
- Uma conta do **Meta Business** verificada (o ManyChat pede durante a conexão).

### Passo a passo

1. **Conectar o número.**
   1. ManyChat › **Settings › Channels › WhatsApp › Connect**.
   2. Entre com o Facebook do administrador do Meta Business.
   3. Escolha (ou crie) a conta do WhatsApp Business e o número +55 31 3157-8732.
   4. Confirme o código por SMS ou ligação.
2. **Chave da API.** ManyChat › **Settings › API › Generate your API Key**. Copie e cole na Railway como `MANYCHAT_API_KEY`.
3. **Segredo do webhook.** Invente uma senha longa (30 letras e números, sem espaços). Ela vai em dois lugares:
   - na Railway, como `MANYCHAT_WEBHOOK_SECRET`;
   - no cabeçalho do passo 4.
4. **Fazer a Resposta padrão chamar a Gabi.** ManyChat › **Automation › Default Reply** › canal **WhatsApp** › **Edit flow**.
   1. Adicione **Actions › External Request**.
   2. Método **POST**. URL: `https://mafuz-agente-production.up.railway.app/webhook/manychat`
   3. **Headers:**
      - `x-webhook-secret`: o segredo do passo 3
      - `Content-Type`: `application/json`
   4. **Body** (JSON):
      ```json
      {
        "subscriber_id": "{{user_id}}",
        "phone": "{{phone}}",
        "name": "{{full_name}}",
        "text": "{{last_input_text}}"
      }
      ```
   5. **Não** coloque mensagens de texto nesse fluxo: quem responde é a Gabi.
   6. **Publish**.
   - Se nos testes o `text` chegar vazio, troque por um bloco **User Input** que salva a resposta no campo `gabi_msg`. No corpo, mande `"gabi_msg": "{{gabi_msg}}"`.
5. **Pausa quando um corretor assume.** ManyChat › **Settings › Live Chat** › ligue "Pause automation when an agent replies". Assim a Gabi não atropela o corretor no meio da conversa.
6. **Aviso para a equipe fora da janela de 24 h.** Serve para o resumo das 8h, o lead novo e o lembrete de visita.
   1. **Settings › Fields › New User Field**, tipo texto, nome `gabi_aviso`.
   2. **Settings › WhatsApp › Message Templates › New**:
      - categoria **Utility**;
      - texto `Aviso da Gabi MAFUZ: {{1}}`;
      - envie para aprovação da Meta (de minutos a 1 dia).
   3. Crie o fluxo "Aviso da equipe". Ele começa com esse modelo, com `{{1}}` = campo `gabi_aviso`.
   4. Copie o ID do fluxo (no fluxo, **⋯ › Copy flow ID**, começa com `content`) e cole na Railway como `MANYCHAT_FLUXO_AVISO`.
7. **Variáveis na Railway:**

   | Variável | Valor |
   |---|---|
   | `WHATSAPP_PROVEDOR` | `manychat` |
   | `MANYCHAT_API_KEY` | chave do passo 2 |
   | `MANYCHAT_WEBHOOK_SECRET` | segredo do passo 3 |
   | `MANYCHAT_FLUXO_AVISO` | ID do passo 6 |
   | `MANYCHAT_CAMPO_AVISO` | `gabi_aviso` |

   A Z-API fica desligada: nunca use `WHATSAPP_PROVEDOR=zapi`.
8. **Testar.**
   - `https://mafuz-agente-production.up.railway.app/admin/diagnostico?token=<ADMIN_TOKEN>` deve mostrar `provedor = manychat` e `connected = true`.
   - De um celular, mande para o número: "Oi, procuro casa no Vila da Serra até 5 milhões". A Gabi responde em segundos com até 4 imóveis, foto e link do site.
   - Responda você mesmo pelo Live Chat do ManyChat: a Gabi para de responder naquela conversa.

### Se não responder
- **ManyChat › Audience** › abra o contato › **Automation**: veja se o External Request falhou.
  - 401: o segredo não confere entre o cabeçalho e a Railway.
  - Tempo esgotado: a Railway está fora do ar.
- **Railway › Deployments › View logs**: procure `manychat_recebido`. Se não aparece, o ManyChat não está chamando a URL.
