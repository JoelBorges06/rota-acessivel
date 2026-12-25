# Relatos e administração

O site estático e o Android funcionam sem conta por padrão. Nesse modo, fotos e relatos ficam no dispositivo. A escolha de compartilhar aparece apenas após a autenticação. Nenhuma migração torna os relatos antigos públicos.

## Ativação em ambiente com contas

1. Use o banco do projeto com PostGIS. O comando `npm run db:setup` aplica a migração local `db/04-community.sql`. Para um banco existente gerenciado, aplique essa migração e os privilégios de `obstacle_checks` previstos em `scripts/db.cjs` com o responsável pelo banco.
2. Configure na API `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `WEB_ORIGIN`. A API Nest escuta em loopback e requer proxy HTTPS para acesso externo.
3. Defina `ROTA_ADMIN_IDS` apenas no servidor com os UUIDs de administradores separados por vírgulas. Sem essa lista, o painel permanece bloqueado. O total de usuários conta contas distintas com perfil ou relato. A grade de regiões é agregada em 0,1 grau.
4. No build web, defina `NEXT_PUBLIC_API` com o endereço HTTPS da API sem barra final, `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. O aplicativo usa a mesma página. Não inclua segredos no build do cliente.

## Fluxo

Ao publicar um obstáculo por opção explícita, as outras contas poderão visualizar a posição, tipo e foto e confirmar ou contestar sua presença. Cada conta diferente da autora tem um voto atualizável. O resumo abrange 30 dias. Uma contestação não remove automaticamente uma barreira do cálculo. Excluir o relato apaga a foto e as confirmações.

Favoritos, ritmo e os dez trajetos mais recentes ficam no navegador por conta. Os mapas offline são compartilhados no dispositivo e incluem o traçado selecionado. Para apagá-los, abra Mapas offline e remova cada região. A consulta depende de armazenamento local e suporte a service workers. O download usa dados vetoriais do Overpass sem baixar mosaicos do servidor de mapas do OpenStreetMap.
