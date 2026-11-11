# Homologação e backups

Toda mudança passa por um ambiente de homologação antes de chegar a mafuz.site, e o banco tem cópia diária criptografada.

## 1. Site em homologação (Netlify)

O `netlify.toml` já tem o contexto `homologacao`. Para ativar:

1. Crie a branch `homologacao` a partir da `main` e envie ao GitHub.
2. Na Netlify: *Site configuration › Build & deploy › Branches and deploy contexts* e marque **Let me add individual branches**, com `homologacao`.
3. O endereço fica `https://homologacao--<nome-do-site>.netlify.app`. Endereços `*.netlify.app` recebem `noindex` e não aparecem no Google.
4. Fluxo: alteração entra primeiro na `homologacao`, a equipe confere, e só então a `homologacao` é mesclada na `main`.

Cada pull request também ganha uma prévia automática (*Deploy Preview*), também com `noindex`.

## 2. Gabi em homologação (Railway)

1. No projeto da Railway, *Environments › New environment* e escolha **Duplicate production**, nome `homologacao`.
2. Nesse ambiente, troque as variáveis que falam com o mundo real:
   - `BOT_ATIVO=false` (a Gabi não responde clientes);
   - `RESUMO_8H=false`, `RESUMO_DIRETORIA=false`, `REENGAJAMENTO=false`, `RADAR=false`, `LEMBRETE_VISITA=false`, `DISTRIBUICAO=false`, `MONITOR=false`;
   - `ZAPI_INSTANCE_ID` e `ZAPI_TOKEN` de uma instância de teste, se houver.
3. Aponte o site de homologação para a Gabi de homologação: em `netlify.toml`, contexto `homologacao`, variável `VITE_GABI_CHAT_URL` (já com um valor de exemplo para trocar).
4. Para conversar com a Gabi de homologação sem enviar nada: `/admin/simular?token=...&texto=oi`.

## 3. Backup diário do banco

Arquivo: `.github/workflows/backup-banco.yml`.

- Roda todo dia às 03h15 (Brasília) e sob demanda em *Actions › Backup do banco › Run workflow*.
- Gera um `pg_dump` dos esquemas `public`, `auth` e `storage` (metadados), criptografa com AES-256 e guarda como artefato por 30 dias.
- Segredos do repositório: `SUPABASE_DB_URL` (conexão do banco próprio da MAFUZ) e `BACKUP_PASSPHRASE`.
- O workflow recusa a base compartilhada `gdkzyhvqyqucnbwtsryg`.

As fotos do Storage e os arquivos da Gabi (`/app/data` na Railway) não entram no dump. Para a Gabi, mantenha o Volume da Railway com backup ativado (*Volume › Backups*).

### Restaurar

```sh
gpg --decrypt mafuz-AAAA-MM-DD.dump.gpg > mafuz.dump
pg_restore --no-owner --no-privileges --clean --if-exists -d "$URL_DO_BANCO_DESTINO" mafuz.dump
```

Teste a restauração num projeto Supabase de homologação a cada trimestre.

## 4. Rotinas agendadas do banco próprio

`supabase/migrations/20260929120000_mafuz_rotinas_completas.sql` (só no projeto próprio):

- leads do Imoview a cada 5 minutos, pelas duas pontas da listagem;
- varredura completa dos atendimentos de madrugada;
- limpeza semanal do histórico das rotinas;
- `public.mafuz_rotinas_atrasadas()` lista as rotinas atrasadas ou com falha.
