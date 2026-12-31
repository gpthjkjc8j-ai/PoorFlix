# PoorFlix — cinema livre, grátis e legal

PoorFlix é um streaming de filmes em **domínio público** e **licenças abertas** (Creative Commons), com interface em **português e inglês**, catálogo curado + acervo ao vivo do **Internet Archive**, player completo e **upscaling inteligente em tempo real no aparelho** para fontes abaixo de 1080p.

É ao mesmo tempo:

- **Site/PWA instalável** (funciona em tela cheia no Android, iPhone, iPad e computador, com shell offline);
- **App Android nativo** (casca WebView segura em `android/`, com download, tela cheia e botão voltar integrado ao app), compilável pelo GitHub Actions.

## O que já funciona

- **Catálogo**: 40+ títulos curados com sinopses e chamadas em PT/EN + milhares de filmes do acervo público (consulta ao vivo via API do Internet Archive, com deduplicação e filtro de conteúdo).
- **Player**: qualidades reais do arquivo (até 4K quando existe), troca de qualidade mantendo o ponto, retomada de onde parou, barra com buffer e preview, ±10s, volume, velocidade (0,5×–2×), legendas SRT/VTT com tamanho e ajuste de tempo, PiP, tela cheia, mini player, timer de sono, atalhos de teclado, downloads por qualidade e recomendações ao final.
- **PoorFlix Vision (IA de imagem)**: quando a melhor fonte tem menos de 1080p, o upscaler WebGL2 entra automaticamente e reconstrói a imagem até 1080p (Catmull-Rom + filtro bilateral + nitidez adaptativa com proteção anti-halo + grão sutil). Inclui intensidade ajustável e comparação “antes × depois” quadro a quadro. Tudo local, sem enviar vídeo para servidor.
- **Minha lista / Continuar / Histórico / Números**: tudo salvo no aparelho (localStorage).
- **Recomendador local e explicável**: cruza gêneros e climas do que você assistiu, curtiu e salvou; a prateleira “Escolhidos para você” mostra o porquê.
- **Explorar**: busca com sugestões ao vivo, filtros de gênero, clima, idioma, década, qualidade e ordenação; paginação “Carregar mais”; “Me surpreenda”.
- **Busca global**: overlay com atalhos (`/` ou `Ctrl/⌘ + K`), buscas recentes, sugestões e resultados combinando curadoria + acervo.
- **Ajustes**: idioma, tema escuro/claro, IA automática, economia de dados, limpeza de dados, instalação do PWA e seção “Sobre”.
- **Design próprio**: cartazes gerados originalmente para cada filme (paletas e 10 composições gráficas determinísticas, sem pôsteres protegidos), tipografia Gloock + Onest (SIL OFL) e paleta de sala de projeção com luz âmbar.

## Arquitetura

```
index.html            shell do PWA
server.js             servidor Node sem dependências (estático + proxy do Archive)
Dockerfile            imagem node:22-slim para Run/Publish
styles/               main.css (site) e player.css (player/IA)
src/                  SPA em ES modules
  app.js              rotas, shell, busca, ajustes, delegação
  player.js           PlayerController (streaming, IA, legendas, mini player)
  upscaler.js         PoorFlix Vision (WebGL2)
  poster.js           gerador de cartazes
  data.js             curadoria PT/EN, gêneros, climas, licenças
  api.js / store.js / recommend.js / components.js / ui.js / utils.js / i18n.js
  collections.js      coleções editoriais (“A Bobina”, noir, etc.)
  views/              home, explore, detail, mylist, collection
sw.js                 service worker (shell offline + cache de /api/item)
manifest.webmanifest  manifest PWA
android/              app Android (WebView + DownloadManager + fullscreen)
.github/workflows/    build do APK de debug
```

O servidor expõe:

- `GET /api/search` — busca normalizada no acervo (`q`, `genre`, `mood`, `lang`, `decade`, `quality`, `sort`, `page`, `rows`).
- `GET /api/item?id=` — metadados + arquivos MP4 reproduzíveis por faixa de qualidade + legendas.
- `GET /api/file?id=&path=` — proxy com suporte a `Range` (streaming), `HEAD` e `download=1`.
- `GET /api/thumb?id=` — capa do item no Archive (fallback).
- `GET /api/health`.

O proxy é necessário porque o acervo do Archive fica em outros domínios e nem sempre é alcançável diretamente pelo navegador do aparelho; o servidor busca os arquivos e entrega tudo na mesma origem, com streaming e cache em memória.

## Rodar localmente

Requer Node 22+ (ou Docker):

```bash
node server.js          # http://localhost:8080
# ou
docker build -t poorflix .
docker run --rm -p 8080:8080 poorflix
```

No FreeMilk: toque em **Run** para publicar a pré-visualização e abrir no navegador do chat; use **Publish**, em Project Details, para o link público.

## App Android

1. Publique o site (Run ou Publish) e copie o link.
2. Envie o projeto para o GitHub e abra **Actions → Android APK → Run workflow**, informando o link em `site_url` (o padrão é a pré-visualização `https://poorflix-radj--preview.freemilk.app/`).
3. Baixe o artefato `poorflix-android-debug` (APK de debug instalável, `app-debug.apk`).

Para compilar localmente: `cd android && gradle assembleDebug -PPOORFLIX_URL="https://seu-link/"`.

O app Android usa `minSdk 26`, `targetSdk 34`, Java 17 e AGP 8.5.2. Ele carrega o PWA publicado, abre links externos no navegador, reproduz vídeos em tela cheia, salva downloads na pasta Downloads e usa `window.PoorFlixBack` para fechar player/modais antes de sair.

Alternativa sem APK: o próprio site é um PWA instalável — no Chrome Android use **⋮ → Instalar aplicativo**; no iPhone, **Compartilhar → Adicionar à Tela de Início**.

## Legalidade e fontes

- O catálogo dinâmico consulta somente a coleção pública `feature_films` com arquivo H.264 do Internet Archive e exclui termos de conteúdo adulto.
- A curadoria usa obras em domínio público (EUA) e filmes abertos da Blender Foundation / “Sita Sings the Blues” sob Creative Commons.
- A situação de direitos varia por país; cada ficha mostra a fonte, a licença e um link para o item original. O PoorFlix não hospeda arquivos: ele indexa e reproduz a partir da fonte pública.
- O nome e a marca PoorFlix são originais deste projeto. “Internet Archive” pertence à sua instituição.

## Limitações conhecidas

- A maior parte do acervo público está em 480p/720p; 1080p e 4K existem apenas quando o item original os oferece. A IA melhora a percepção de nitidez, mas não recupera detalhe que não foi capturado.
- O “PoorFlix Vision” é um pipeline de super-resolução em tempo real inspirado em FSR/FSRCNN (não uma rede neural treinada); foi escolhido para rodar em celulares sem carregar modelos de dezenas de MB.
- O catálogo prioriza obras em inglês e línguas latinas; há poucos longas em português no acervo público (a interface, sinopses curadas e metadados são bilíngues).
- Build do Docker/APK e execução em dispositivo não foram testados neste ambiente de chat; a lógica foi revisada estaticamente e as consultas ao Archive foram verificadas via API.

## Créditos

- Tipografias: **Gloock** e **Onest** (SIL Open Font License; textos em `assets/fonts/`).
- Acervo: **Internet Archive** (archive.org).
- Pesquisa e técnicas públicas de upscaling: FSR 1.0 (AMD, MIT) e FSRCNN (Dong, Loy & Tang, ECCV 2016); implementação GLSL própria.
- Filmes abertos: Blender Foundation (Big Buck Bunny, Sintel, Elephants Dream, Cosmos Laundromat, Tears of Steel) e Nina Paley (Sita Sings the Blues).
