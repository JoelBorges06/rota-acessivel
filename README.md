# Rota Acessível · piloto de Salvador

Projeto em desenvolvimento. Compara trajetos a pé pelas barreiras registradas e pelas preferências da pessoa. Não atesta a acessibilidade das ruas.

## Primeiro teste

Use Node.js 22 LTS com npm. Na raiz deste projeto execute:

    npm ci
    npm test
    npm run web

Abra http://localhost:3000 e selecione **Testar exemplo em Salvador**. Com o perfil de cadeira de rodas, escolha **Testar escada na orla** e **Aplicar teste**. O caminho de 1.091 m dá lugar ao de 1.201 m. Ao sair, os relatos simulados são descartados. Com o perfil sem preferência, a escada continua visível sem alterar a ordem.

Para testar outro trajeto, saia do exemplo, aproxime o mapa, clique na origem e no destino e calcule. Em **Registrar obstáculo**, toque na posição da barreira, escolha o tipo e salve. Os registros locais ficam no navegador. A seleção de perfil é temporária. Se o roteador retornar uma opção única, só será possível exibir alertas.

## Arquitetura

- web — Next.js, React, TypeScript, Tailwind e MapLibre GL JS. Mapa raster do OpenStreetMap. O serviço público de pedestres OSRM recebe as coordenadas e fornece as alternativas. A demonstração usa geometrias pré-calculadas de Salvador. O mapa exige internet e WebGL.
- src — avaliação local da distância aproximada entre cada obstáculo e os segmentos de cada rota. Conta prioridades em até 25 m e desempata pela distância. Proximidade não determina o lado da rua. Obras e bloqueios sempre contam.
- api — NestJS com validação do token do Supabase, consultas parametrizadas e registros privados por conta. GET /health não testa credenciais. O cliente usa o armazenamento local se não houver sessão. Os dados não migram automaticamente ao entrar.
- db — PostgreSQL, PostGIS e pgRouting. Duas arestas paralelas representam os dois trajetos do piloto. POST /salvador recebe um token Bearer e um JSON como {"avoid":["Escada"]}. Devolve o ID da alternativa escolhida no banco para os registros da conta. O painel usa a classificação local. A malha viária nacional ainda não foi importada.
- mobile — aplicativo React Native via Expo com WebView para a interface responsiva. Não há mapa nativo ou GPS em segundo plano.
- design/rota-figma.svg — referência vetorial para importar no Figma. O desenho do mapa é ilustrativo.
- .github/workflows/check.yml — compilação e testes em GitHub Actions após envio para um repositório.

## API e conta opcional

1. Copie .env.example para .env e defina uma senha exclusiva de desenvolvimento. Copie api/.env.example para api/.env e configure DATABASE_URL com a mesma senha codificada para URL. Não inclua segredos no Git.
2. Instale Docker com Compose e execute `docker compose up -d --wait`. Os scripts de inicialização só rodam em volumes novos.
3. Crie um projeto Supabase com acesso por link de e-mail e cadastre http://localhost:3000 como redirecionamento. Use a URL e a chave publicável em api/.env e em web/.env.local, conforme web/.env.example. Nunca coloque uma chave administrativa no cliente.
4. Execute `npm run api` em outro terminal e reinicie a web. Verifique http://127.0.0.1:3001/health. Para usar a conta, expanda **Conta**. Sem configuração, a API privada responde 503.
5. Para testar o banco no PowerShell, execute `Get-Content test/pilot.sql | docker compose exec -T db psql -U rota -d rota -v ON_ERROR_STOP=1`. O teste reverte os dados.

## Aplicativo móvel

Na pasta mobile execute `npm install`. Defina EXPO_PUBLIC_WEB_URL no arquivo mobile/.env com a URL HTTPS acessível pelo aparelho e execute `npx expo start`. A URL não pode apontar para localhost do computador quando o aparelho é físico. Use um cliente compatível com o SDK do projeto. A autenticação por link no celular ainda requer validação.

## Antes de um piloto com pessoas

Validar o percurso em campo, rotas por teclado e leitor de tela, consentimento, moderação e validade dos relatos. Os servidores públicos são para desenvolvimento de baixo volume. Prever infraestrutura própria para operação. Fontes dos dados: [OpenStreetMap e colaboradores](https://www.openstreetmap.org/copyright), [OSRM da FOSSGIS](https://routing.openstreetmap.de/). Coordenadas internas usam latitude e longitude. MapLibre e PostGIS usam longitude e latitude.

