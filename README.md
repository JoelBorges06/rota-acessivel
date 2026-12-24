# Rota Acessível · piloto de Salvador

## Publicação e versões do Android

O aplicativo Android abre o [Rota Acessível na Vercel](https://rotaacessivel.vercel.app/). A configuração de publicação na raiz do domínio está em `vercel.json`. Cada envio à `main` aciona `.github/workflows/pilot.yml` para publicar a [cópia do site](https://joelborges06.github.io/rota-acessivel/) e as atualizações assinadas do Android no GitHub Pages. A API local fica fora da publicação.

Instale **Rota Acessível Beta** em [Releases](https://github.com/JoelBorges06/rota-acessivel/releases). A versão 0.1.0 tinha assinatura temporária. O Beta usa outro identificador e mantém os dados separados. Confira as preferências e permissões antes de remover o aplicativo antigo.

Ao iniciar o Beta com internet, o Expo Updates baixa o pacote compatível em segundo plano. Encerre e abra o app novamente após o download. A atualização não interrompe a navegação. Compare o identificador em **Como usar → Sobre esta versão** com os oito primeiros caracteres do segundo campo de `node mobile/scripts/verify-ota.cjs --live`. Esse comando valida assinatura, compatibilidade e hashes do pacote público. A versão do site corresponde ao início do commit publicado.

Ao mudar dependências nativas ou permissões, aumente a versão e o `android.versionCode` em `mobile/app.json` e sincronize a versão do pacote npm. Inclua novos arquivos de configuração nativa em `mobile/scripts/runtime.cjs`. Um novo identificador de compatibilidade gera outro APK assinado e uma pré-versão no GitHub. Instale esse APK manualmente. O Pages hospeda apenas o pacote da versão nativa atual.

O fluxo Android usa `ROTA_ANDROID_UPDATES=1` e dispensa conta Expo. Como o Pages não define os cabeçalhos do Expo, o instalador adapta o leitor Android do `expo-updates` 29.0.20 para extrair o manifesto e a assinatura do JSON. Revise o adaptador ao atualizar a biblioteca. A validação nativa usa o certificado público `mobile/updates-cert.pem`. Mantenha os segredos `ROTA_OTA_KEY`, `ROTA_ANDROID_STORE` e `ROTA_ANDROID_PASSWORD` fora do repositório.

Projeto em desenvolvimento. Compara trajetos a pé pelas barreiras registradas e pelas preferências da pessoa. Não atesta a acessibilidade das ruas.

## Primeiro teste

Use Node.js 22 LTS com npm. Na raiz deste projeto execute:

    npm ci
    npm test
    npm run web

Abra http://localhost:3000 e selecione **Testar exemplo em Salvador**. Com o perfil de cadeira de rodas, escolha **Testar escada na orla** e **Aplicar teste**. O caminho de 1.091 m dá lugar ao de 1.201 m. Ao sair, os relatos simulados são descartados. Com o perfil sem preferência, a escada continua visível sem alterar a ordem.

Para testar outro trajeto, saia do exemplo, aproxime o mapa, clique na origem e no destino e calcule. Em **Registrar obstáculo**, toque na posição da barreira, escolha o tipo e salve. Os registros locais ficam no navegador. A seleção de perfil é temporária. Se o roteador retornar uma opção única, só será possível exibir alertas.

## Navegação em tempo real

Depois de calcular uma rota, escolha o trajeto e toque em **Iniciar navegação** no mapa. No navegador, autorize a localização em HTTPS ou localhost e mantenha a página aberta em primeiro plano. O ponto azul acompanha as atualizações do dispositivo. Arraste o mapa para explorar e toque em **Recentrar** para voltar a seguir a posição. **Encerrar**, limpar ou trocar o trajeto interrompe o acompanhamento. O aplicativo não grava o histórico das posições.

A distância restante usa o ponto mais próximo na linha da rota e pode variar em cruzamentos. Se a precisão informada for pior que 50 m, o painel avisa que a localização é imprecisa. Fora da demonstração, o mapa recalcula após leituras consecutivas por pelo menos 5 segundos a mais de 30 m da rota e além da margem de precisão do GPS. O navegador envia a posição atual e o destino ao OSRM, com intervalo mínimo de 30 segundos entre recálculos. As alternativas passam pela mesma classificação de barreiras e relevo. O retorno à rota cancela a consulta e uma falha mantém o trajeto anterior. No app instalado, consulte a seção de navegação com a tela bloqueada.

## Orientações por voz

Ao iniciar, o navegador tenta falar em português do Brasil. Use **Silenciar** e **Ativar voz** para controlar o áudio. As instruções também aparecem no mapa. A reprodução depende da síntese de voz disponível no dispositivo. No navegador, a navegação precisa ficar em primeiro plano.

O app anuncia curvas do OSRM até 35 m antes e as confirma nos últimos 9 m. Avisa sobre ladeiras estimadas e relatos de escadas ou outros obstáculos até 45 m à frente. Os avisos dependem do GPS, das alternativas do roteador e dos dados disponíveis. Um relato próximo pode estar do outro lado da rua. A chegada é aproximada ao fim do percurso calculado. O recálculo substitui as instruções anteriores.

## Preferências de mobilidade

Ao entrar, escolha um perfil, ajuste as barreiras e clique em **Salvar preferências na conta**. Cada ajuste reordena os trajetos imediatamente. O próximo login restaura a última seleção salva. Sem login, a seleção é temporária. Para testar, escolha **Sem preferência**, ative **Ladeiras · preferir trechos planos** e use **Testar ladeira na orla** na demonstração. A opção inclui relatos de subida íngreme. A inclinação é estimada. Relatos podem estar incompletos.

## Arquitetura

- web — Next.js, React, TypeScript, Tailwind e MapLibre GL JS. Mapa raster do OpenStreetMap. O serviço público de pedestres OSRM recebe as coordenadas e fornece as alternativas. A demonstração usa geometrias pré-calculadas de Salvador. O mapa exige internet e WebGL.
- src — avaliação local da distância aproximada entre cada obstáculo e os segmentos de cada rota. Conta prioridades em até 25 m e desempata pela distância. Proximidade não determina o lado da rua. Obras e bloqueios sempre contam.
- api — NestJS com validação do token do Supabase, consultas parametrizadas e registros privados por conta. GET /health não testa credenciais. O cliente usa o armazenamento local se não houver sessão. Os dados não migram automaticamente ao entrar.
- db — PostgreSQL, PostGIS e pgRouting. Duas arestas paralelas representam os dois trajetos do piloto. POST /salvador recebe um token Bearer e um JSON como {"avoid":["Escada"]}. Devolve o ID da alternativa escolhida no banco para os registros da conta. O painel usa a classificação local. A malha viária nacional ainda não foi importada.
- mobile — aplicativo React Native via Expo com WebView para a interface responsiva. O mapa usa a WebView. A localização e a voz usam módulos nativos no aplicativo instalado.
- design/rota-figma.svg — referência vetorial para importar no Figma. O desenho do mapa é ilustrativo.
- .github/workflows/check.yml — compilação e testes em GitHub Actions após envio para um repositório.

## API e conta opcional

1. Abra o Docker Desktop em modo Linux. Com as dependências instaladas (npm ci), rode `npm run db:setup` na raiz. O comando cria .env e api/.env se ausentes, inicia o PostgreSQL em 127.0.0.1:5432, configura PostGIS e pgRouting e testa o desvio com a conta rota_api. A senha de cada conta é gerada localmente. Não envie esses arquivos ao GitHub.
2. Para interromper sem apagar o volume use `npm run db:stop`. Reexecute `npm run db:setup` para iniciar e verificar. Preserve as credenciais do volume existente.
3. Para login, adicione a URL e a chave publicável do Supabase em api/.env e web/.env.local conforme os exemplos, mantendo DATABASE_URL. Configure http://localhost:3000 como redirecionamento no Supabase. Use `npm run api` em outro terminal e reinicie a web.

## Supabase Auth local no Windows

Com o Docker ativo e o banco já preparado, execute `Iniciar-Auth.cmd` e aguarde a confirmação. Em seguida abra `Iniciar-API.cmd` e `Iniciar-Mapa.cmd`. Mantenha as duas janelas abertas. Use http://localhost:3000 fora do exemplo de Salvador. Em **Conta**, escolha **Criar conta local**, informe um e-mail e uma senha de pelo menos 10 caracteres e clique em **Cadastrar**. O cadastro inicia a sessão automaticamente.

Para repetir o teste de integração com a API ativa, rode `node test/auth-local.cjs` na raiz. O teste cria uma conta temporária e a remove ao terminar.

O modo local tem prioridade quando LOCAL_AUTH_URL e NEXT_PUBLIC_LOCAL_AUTH_URL estão configuradas. É apenas para desenvolvimento, com confirmação automática e sem envio de e-mail. Para usar o serviço em nuvem, remova essas duas variáveis, siga o passo 3 acima e reinicie a API e a interface.

## Aplicativo móvel

### Navegação com a tela bloqueada

Use uma compilação nativa do aplicativo para Android ou iOS. O Expo Go e o navegador não oferecem esse modo. Na pasta mobile execute `npm ci`. Configure EXPO_PUBLIC_WEB_URL no ambiente de compilação para a URL HTTPS da interface atualizada. Em desenvolvimento local use mobile/.env. Para EAS, forneça o valor no ambiente do perfil de build. A API também deve estar acessível por HTTPS se desejar usar uma conta.

Com um SDK configurado, use `npx expo run:android --device` ou, em um Mac, `npx expo run:ios --device`. Para distribuição interna existe o perfil preview em mobile/eas.json. Confira os identificadores do aplicativo e as credenciais de assinatura antes de gerar uma versão distribuível.

1. Em aparelho físico, calcule uma rota e toque em **Iniciar navegação**. Permita a localização precisa, escolha **Continuar** e habilite a localização sempre. O Android pode abrir as configurações do sistema. Confira o indicador de GPS no painel e a notificação no Android.
2. Bloqueie a tela e percorra um trecho conhecido com segurança. Confira o áudio de uma curva e de uma barreira registrada. Ao desbloquear, confirme a atualização do marcador. Teste também **Silenciar** e a alternativa **Só com a tela aberta**.
3. Toque em **Encerrar** e confira se o indicador de localização desaparece. A sessão mantém em cache privado o caminho, avisos e preferências de voz, sem gravar o histórico dos deslocamentos. O cache é removido ao encerrar e uma sessão expirada é descartada na próxima atualização após 12 horas.

Enquanto a página está suspensa, o app calcula os alertas a partir do trajeto recebido e avisa ao detectar um desvio. A consulta de novas rotas continua na interface em primeiro plano. O sistema pode atrasar atualizações por economia de energia. Forçar o fechamento, recarregar a página ou perder o processo pode interromper a navegação. O áudio depende da voz instalada e das configurações do dispositivo. A autenticação por link no celular ainda requer validação.

## Antes de um piloto com pessoas

Validar o percurso em campo, rotas por teclado e leitor de tela, consentimento, moderação e validade dos relatos. Os servidores públicos são para desenvolvimento de baixo volume. Prever infraestrutura própria para operação. Fontes dos dados: [OpenStreetMap e colaboradores](https://www.openstreetmap.org/copyright), [OSRM da FOSSGIS](https://routing.openstreetmap.de/). Coordenadas internas usam latitude e longitude. MapLibre e PostGIS usam longitude e latitude.


## Elevação de Salvador

O navegador usa web/public/salvador-dem.bin (4 MB) sem enviar coordenadas a um serviço de elevação. A grade cobre de 12,70° a 13,05° S e 38,70° a 38,25° O. Para regenerar, baixe os dois arquivos de https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_S13_00_W039_00_DEM/Copernicus_DSM_COG_10_S13_00_W039_00_DEM.tif (substitua S13 por S14 em ambos os pontos para o segundo arquivo). Salve em .runtime/13.tif e .runtime/14.tif e rode node scripts/terrain.mjs.

Amostragem bilinear até 30 m, suavização de três pontos e inclinação em janelas de aproximadamente 90 m. A preferência por ladeiras usa a inclinação máxima absoluta e o desnível acumulado, com peso de 10 m por ponto percentual arredondado. Subida íngreme penaliza apenas aclives acima de 8% arredondados. São critérios de ordenação, sem garantia de acessibilidade. A comparação só ocorre se todas as alternativas tiverem dados e entre 90 m e 100 km. A classificação é da interface, sem alterar o endpoint de demonstração do pgRouting.

produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.
