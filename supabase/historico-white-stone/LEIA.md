# Migrações que NÃO vão para o projeto próprio da MAFUZ

Estas duas migrações criavam e transferiam contas diretamente no banco que a MAFUZ
dividia com a White Stone, com senha escrita no arquivo. Elas dependem de usuários
que só existem lá e **não devem ser aplicadas** no projeto novo.

No projeto próprio, as contas da equipe são criadas pelo `supabase/mafuz-proprio/criar-admin.mjs`
(senha digitada na hora, nunca gravada no repositório).

Como as senhas estiveram no histórico do git, troque-as depois da migração.
