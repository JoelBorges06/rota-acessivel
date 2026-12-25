# Relatos e administração

O site estático e o Android funcionam sem conta por padrão. Nesse modo, fotos e relatos ficam no dispositivo. A escolha de compartilhar aparece apenas após a autenticação. Nenhuma migração torna os relatos antigos públicos.

## Produção na Vercel com Supabase

O site e a WebView usam a mesma URL. Com `NEXT_PUBLIC_ROTA_COMMUNITY=1`, o cliente usa a função `rota_community` do Supabase. A API Nest continua disponível para o ambiente local.

- Em um projeto Supabase dedicado, mantenha a confirmação de e-mail ativa, configure o endereço do site para https://rotaacessivel.vercel.app/ e configure o envio de e-mails para contas externas.
- Aplique `db/production/supabase.sql` com o proprietário do projeto. O esquema privado não deve ser exposto pela API. Cadastre o e-mail autorizado em `rota_private.admins` em letras minúsculas, por parâmetro no servidor. O painel exige correspondência com o e-mail confirmado da sessão em `auth.users`. A remoção da linha revoga o acesso ao painel na próxima consulta.
- Configure na Vercel somente em produção `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` ou `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Ative o sinalizador acima e faça um novo build após validar a migração. Nunca use uma chave administrativa no cliente.
- O painel de produção conta usuários confirmados e relatos. O ranking por região agrega somente obstáculos compartilhados. Dados e fotos locais permanecem no dispositivo.
- O teste `test/supabase.cjs` executa em PostgreSQL temporário com usuários simulados. A verificação de integração usa PGlite, conforme `.github/workflows/check.yml`.

## Ambiente com API Nest e PostGIS

1. Use o banco do projeto com PostGIS. O comando `npm run db:setup` aplica a migração local `db/04-community.sql`. Para um banco existente gerenciado, aplique essa migração e os privilégios de `obstacle_checks` previstos em `scripts/db.cjs` com o responsável pelo banco.
2. Configure na API `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `WEB_ORIGIN`. A API Nest escuta em loopback e requer proxy HTTPS para acesso externo.
3. Defina `ROTA_ADMIN_IDS` apenas no servidor com os UUIDs de administradores separados por vírgulas. Sem essa lista, o painel permanece bloqueado. O total de usuários conta contas distintas com perfil ou relato. A grade de regiões é agregada em 0,1 grau.
4. No build web, defina `NEXT_PUBLIC_API` com o endereço HTTPS da API sem barra final, `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. O aplicativo usa a mesma página. Não inclua segredos no build do cliente.

## Fluxo

Ao publicar um obstáculo por opção explícita, as outras contas poderão visualizar a posição, tipo e foto e confirmar ou contestar sua presença. Cada conta diferente da autora tem um voto atualizável. O resumo abrange 30 dias. Uma contestação não remove automaticamente uma barreira do cálculo. Excluir o relato apaga a foto e as confirmações.

Favoritos, ritmo e os dez trajetos mais recentes ficam no navegador por conta. Os mapas offline são compartilhados no dispositivo e incluem o traçado selecionado. Para apagá-los, abra Mapas offline e remova cada região. A consulta depende de armazenamento local e suporte a service workers. O download usa dados vetoriais do Overpass sem baixar mosaicos do servidor de mapas do OpenStreetMap.
