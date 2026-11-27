# MAFUZ 2.11 · Ativação

Site 2.11.0 e Gabi 2.11.0 prontos e testados em `C:\mafuz` (commits locais). Este guia liga tudo, na ordem.
**[Você]** = só você pode fazer (login, pagamento, painel de terceiros). **[Claude]** = eu faço assim que os logins
estiverem feitos.

## 0. Diagnóstico de hoje (27/11)

- Site publicado: a base tem só **4 imóveis**. A chave do Imoview gravada nas funções do Supabase atual está
  "inexistente ou desativada", então a carga parou.
- Chave nova do Imoview (enviada no chat): libera **imóveis** (2.192 disponíveis), mas **não libera Atendimentos**
  (leads): o Imoview responde "Esta chave não dá acesso a este endpoint".
- `mafuzimoveisdeluxo.com` abre o site, mas o HTML publicado declara `canonical = mafuz.site`, então o Google mostra
  mafuz.site. Corrigido na 2.11 (falta publicar).
- Gabi na Railway: fora do ar.

## 1. Logins (10 min) · [Você]

No PowerShell, um de cada vez. Cada comando abre o navegador; nenhuma senha passa pelo chat.

```powershell
winget install --id GitHub.cli -e
gh auth login
npx supabase login
npx netlify-cli login
npx @railway/cli login
```

## 2. Imoview (5 min) · [Você]

No Imoview (Configurações › Integrações › API, ou pelo suporte), peça **uma chave com acesso a Imóveis e a
Atendimentos**. Sem Atendimentos, nenhum lead do Imoview entra. Grave a chave só nas variáveis (passo 4), nunca no
chat. Depois da troca, desative a chave que foi colada no chat.

## 3. Supabase próprio da MAFUZ (40 min)

- **[Você]** Criar a organização **MAFUZ** e o projeto `mafuz` em São Paulo (`sa-east-1`), plano Pro (decisão de custo
  sua). Guardar a senha do banco.
- **[Claude]** `publicar.sh` (banco com as 108 migrações, inclusive a 2.11, e as funções), segredos, `configurar.mjs`
  (rotinas e carga completa da carteira) e `trocar-projeto.mjs`.
- **Contas com as mesmas senhas.** `migrar-usuarios.mjs` lê o projeto atual **só para leitura** e copia as contas da
  MAFUZ (equipe, corretores vinculados, administração) com o mesmo id, o mesmo hash de senha, perfil e papel.
  Ninguém troca senha. Como esse script lê o projeto compartilhado, **ele roda por você**, ou por mim só com a sua
  autorização explícita para essa leitura:
  ```powershell
  $env:ORIGEM_DATABASE_URL="postgresql://postgres:<senha atual>@db.gdkzyhvqyqucnbwtsryg.supabase.co:5432/postgres"
  $env:DATABASE_URL="postgresql://postgres:<senha nova>@db.<ref novo>.supabase.co:5432/postgres"
  node supabase/mafuz-proprio/migrar-usuarios.mjs --simular
  node supabase/mafuz-proprio/migrar-usuarios.mjs
  ```
- **Dados antigos (leads do site, visitas, anúncio pendente).** A pasta `dados-white-stone/` (extração de 17/11) **não
  está neste computador**. Se você tiver o arquivo, coloque em `supabase/mafuz-proprio/dados-white-stone/`; sem ela,
  os imóveis vêm do Imoview normalmente e só esse histórico fica para depois.
- **[Você]** Authentication › URL Configuration: Site URL `https://mafuzimoveisdeluxo.com`; Redirect URLs
  `https://mafuzimoveisdeluxo.com/**` e `https://mafuz.site/**`. Sem isso, o link de "esqueci a senha" abre o domínio
  errado.
- **[Você]** E-mail de senha: Resend com o domínio `mafuzimoveisdeluxo.com` verificado e SMTP no Supabase
  (Authentication › Emails › SMTP). Modelos em `mafuz-lancamento-kit/mafuz-emails/`.

## 4. Variáveis (5 min) · [Claude], com os valores que você colar direto nos painéis

| Onde | Variável |
|---|---|
| Supabase › Edge Functions › Secrets | `IMOVIEW_API_KEY` (chave do passo 2), `CRON_SECRET`, `IMOVIEW_WEBHOOK_SECRET`, `OPENAI_API_KEY` (também cria o índice semântico da busca) |
| Netlify › Environment variables | `OPENAI_API_KEY` (Gabi do site) |
| Railway › Variables | `IMOVIEW_API_KEY`, `SITE_SUPABASE_URL` e `SITE_SUPABASE_ANON_KEY` do projeto novo, `PAINEL_EMAIL`/`PAINEL_SENHA` (conta da Gabi), e as do ManyChat (passo 7) |

## 5. Site e domínio (15 min)

- **[Claude]** Criar os repositórios `mafuz-site` e `mafuz-agente` no seu GitHub (privados), enviar, ligar a Netlify ao
  repositório e publicar a 2.11.
- **[Você ou Claude]** Netlify › Domain management: `mafuzimoveisdeluxo.com` como **primário**. O `_redirects` já faz 301
  de mafuz.site e dos `www` para ele, com o mesmo caminho (links antigos da Gabi continuam abrindo a ficha).
- **[Você]** Google Cloud › Credenciais › chave do Maps › Referenciadores: incluir `mafuzimoveisdeluxo.com/*` e
  `*.mafuzimoveisdeluxo.com/*`. Sem isso, o mapa some no domínio novo.
- **[Você]** Google Search Console: adicionar `mafuzimoveisdeluxo.com`, enviar `/sitemap.xml` e `/sitemap-imoveis.xml`
  e, na propriedade mafuz.site, usar **Mudança de endereço**. O Google troca o endereço nos resultados em dias a
  poucas semanas.

## 6. Leads do Imoview no painel (10 min, depois do passo 2)

1. Painel › Integrações › **Carga completa** (a carteira inteira) e **Sincronizar leads**.
2. Integrações › **Corretores do Imoview**: os nomes que não bateram aparecem como "Sem vínculo". Escolha o corretor
   da equipe e os leads abertos passam na hora; os próximos já chegam certos.
3. Confira o **rodízio** (padrão: Marcella, Raina, Thais, Ana Flávia) e deixe o **aviso de lead novo** ligado.
4. Clique em **Reprocessar leads sem corretor**.

Corretor que ainda não tem conta não recebe o aviso no sino até entrar a primeira vez. A administração recebe todos.

## 6b. Busca da Gabi IA do site (5 min, depois da carga completa)

- A Gabi do site pontua a carteira inteira (2.600+) a cada pergunta, mostra os 5 mais compatíveis com o **% de combinação** e 3 cartões para refinar (respostas prontas).
- A parte semântica ("cara de fazenda", "pé-direito alto", "pronto para morar") usa o índice de vetores do banco. Ele se monta sozinho a cada 20 minutos (função `indexar-imoveis`); para não esperar, **[Claude]** roda a primeira vez logo depois da carga.
- Conferir no SQL Editor: `select mafuz_busca_semantica_status();` deve mostrar `indexados` igual a `publicados`.
- Sem o índice, a busca continua funcionando por palavras-chave.

## 7. Gabi no ManyChat (30 min) · [Você] no ManyChat, [Claude] na Railway

Passo a passo em `mafuz-agente/ATUALIZACAO-2.11.md`. Resumo: plano Pro do ManyChat; número +55 31 3157-8732 conectado
ao ManyChat; Resposta padrão chama `POST /webhook/manychat`; Live Chat pausa a automação; fluxo "Aviso da equipe" com
modelo aprovado. Na Railway: `WHATSAPP_PROVEDOR=manychat` e as 3 variáveis do ManyChat. Sem disparo em massa e sem
Z-API (travada no código).

## 8. Conferência final

- [ ] `https://mafuz.site/imovel/<id>` vira `https://mafuzimoveisdeluxo.com/imovel/<id>` (301).
- [ ] A página Imóveis mostra cerca de 2.190 imóveis.
- [ ] Login de 2 pessoas da equipe com a senha de sempre.
- [ ] Integrações › Corretores do Imoview sem "Sem vínculo" pendente.
- [ ] Lead de teste pelo site aparece no sino da administração.
- [ ] WhatsApp: "casa no Vila da Serra até 5 milhões" volta com fotos e links do site.
- [ ] Railway `/health` ok; Supabase › Cron Jobs com `mafuz-imoview-15min`, `mafuz-imoview-rotativo` e `mafuz-indexar-busca`.
- [ ] Gabi IA do site: "casa no Alphaville até 5 milhões com piscina" volta com 5 imóveis, % de combinação e 3 cartões de refino.

## Próximas rodadas sugeridas

- Painel: modo de prévia com dados de exemplo (para demonstrar sem login), alerta de SLA no sino, relatório semanal
  por corretor (leads recebidos, tempo do primeiro contato, visitas).
- Imoview: devolver ao Imoview o corretor escolhido no painel e as visitas marcadas (precisa de chave com escrita).
- Site: fichas com dados estruturados (schema.org `RealEstateListing`) para aparecer melhor no Google.
