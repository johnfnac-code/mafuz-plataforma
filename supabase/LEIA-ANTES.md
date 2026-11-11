# Backend da MAFUZ · leia antes de publicar

**Situação atual:** o site ainda lê o projeto Supabase `gdkzyhvqyqucnbwtsryg`, que pertence à
White Stone. Enquanto a troca não for feita, **não rode `supabase functions deploy` nem
`supabase db push` contra esse projeto** a partir deste repositório: ele atende as duas marcas.

**Destino:** um projeto Supabase só da MAFUZ. O passo a passo, os scripts e as travas de
segurança estão em [`mafuz-proprio/README.md`](mafuz-proprio/README.md). Todos os scripts
recusam o ref antigo.

Depois da troca, este repositório passa a ser o dono do backend da MAFUZ: migrações,
funções e rotinas agendadas saem daqui, para o projeto novo.
