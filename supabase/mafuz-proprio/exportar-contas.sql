-- MAFUZ · exportar as contas da MAFUZ (SÓ LEITURA: este comando não altera nada)
--
-- Onde rodar: Supabase do projeto ATUAL › SQL Editor › New query.
-- Cole tudo, clique Run. Aparece UMA célula chamada "contas_mafuz".
-- Copie o conteúdo dessa célula e cole no arquivo:
--   C:\mafuz\mafuz-site\supabase\mafuz-proprio\dados-white-stone\contas-mafuz.json
-- (o arquivo já existe vazio; abra com o Bloco de Notas, cole, salve).
-- NUNCA cole esse conteúdo no chat: ele tem os dados de login da equipe.
--
-- O que sai: só as contas ligadas à MAFUZ (conta da agência, corretores vinculados,
-- administração e pré-cadastro), com perfil e papel. As contas da White Stone ficam de fora.

with agencia as (
  select value::uuid as id from public.app_settings where key = 'mafuz_main_agency_id'
),
ids as (
  select id as uid from agencia
  union
  select b.broker_user_id from public.agency_brokers b, agencia a
   where b.agency_user_id = a.id and b.broker_user_id is not null and b.status <> 'inactive'
  union
  select m.member_user_id from public.agency_members m, agencia a
   where m.agency_user_id = a.id and m.member_user_id is not null and m.status = 'active'
  union
  select u.id from auth.users u
   where lower(u.email) in (
     'adm@mafuz.com.br', 'fernando@mafuz.com.br', 'thiagoibrito@gmail.com', 'raina@mafuz.com.br',
     'pinho4934@gmail.com', 'thaisrf1@hotmail.com', 'aldir@mafuz.com.br', 'admlagoasanta@mafuz.com.br', 'sabino@mafuz.com'
   )
)
select json_build_object(
  'exportado_em', now(),
  'agencia', (select id from agencia),
  'users', (select coalesce(json_agg(u), '[]') from auth.users u where u.id in (select uid from ids) and u.deleted_at is null),
  'identities', (select coalesce(json_agg(i), '[]') from auth.identities i where i.user_id in (select uid from ids)),
  'profiles', (select coalesce(json_agg(p), '[]') from public.profiles p where p.user_id in (select uid from ids)),
  'user_roles', (select coalesce(json_agg(r), '[]') from public.user_roles r
                  where r.user_id in (select uid from ids) and r.role::text in ('agency', 'super_admin', 'broker', 'buyer'))
) as contas_mafuz;
