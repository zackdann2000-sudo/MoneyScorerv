# GreenScorer Analyse — Fatia 1: Extração de Dados do APK

Alvo: `replica/greenscorer_audit2/apk_extract/com.greenscorer.analise.apk`
Data: extração concluída. Stack real: **React Native (Expo) + Clerk + OneSignal + Notifee + Stripe/Kirvano**.
O dex contém apenas runtime/bibliotecas — **toda a lógica de negócio está em `assets/index.android.bundle`** (Hermes, 5,97 MB).

## 1. jadx
Comando usado (o `-Xmx900m` do pedido não é opção do jadx; passado via `JADX_OPTS`):

```
JADX_OPTS="-Xmx900m" jadx -j 2 --no-res -d replica/greenscorer_audit2/jadx_out \
  replica/greenscorer_audit2/apk_extract/com.greenscorer.analise.apk
```
Resultado: **sem OOM**. 10.049 arquivos `.java`, 41 erros de decompilação, ~9 min.

## 2. Backends (os achados principais)

| Host | Papel |
|---|---|
| `https://greenscorerappserver.fly.dev` | API principal do app |
| `https://greenscoreranalisebackend.fly.dev` | backend de análise / motor de predição |
| `https://notificationserve.fly.dev` | serviço de notificações/push |
| `https://scorealarm-stats.freetls.fastly.net` | CDN de assets (flags, design system) |
| `https://superscore.live/bucket/media/v2/...` | CDN de mídia (competição, árbitro, escudos) |
| `https://clerk.greenscorer.com.br` | instância Clerk (auth) |
| `https://www.greenscorer.com.br/privacy-tips`, `/termos` | páginas legais |
| `https://pay.kirvano.com/77005e95-fc3a-4602-b413-f3403fe7cc7` | checkout do plano |
| `https://dashboard.clerk.com` | painel Clerk |
| fontes de dados esportivas | `cdn.sportmonks.com`, `img.sofascore.com`, `images.fotmob.com`, `a.espncdn.com` |

## 3. Segredos / chaves

- **Clerk publishable key (live)**: `pk_live_Y2xlcmsuZ3JlZW5zY29yZXIuY29tLmJyJA`
  → base64 = `clerk.greenscorer.com.br$` (instância = `clerk.greenscorer.com.br`)
  Obs.: publishable key é client-side por design — não é vazamento crítico, mas confirma o tenant.
- **Google/Firebase API key**: `AIzaSyCj-3Gn4yVEE74nlJ50fkMKSnJdPZJAVg4`
  (client key; verificar restrição por package/SHA-1 no console GCP)
- Env usada no build: `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`
- **Nenhum** `sk_live`/`sk_test`/`client_secret` real encontrado (`sk_live_eventsNotifyReadyTiro` é falso positivo: concatenação do nome de catálogo de eventos Clerk + texto vizinho na tabela de strings Hermes).
- Auth de API = JWT de sessão do Clerk via header `Authorization: Bearer` — **não há token estático da API** embutido.

## 4. Superfície de API descoberta (`/api/spv2/...`)

```
bet-slip/analyze            bruxobingo/analyze-image/jpeg   bruxobingo/markets
bruxobingo/result           bruxobingo/save                bruxobingo/unlock-early
bruxotips/candidates        bruxotips/hot-games-referees   bruxotips/player-candidates
bruxotips/report/{...}      bruxotips/result               bruxotips/select
bruxotips/unlock-early      category-flag                  competitions/players-ranking/filters
competitions/popularTournaments  competitions/referees-ranking
competitions/teams-ranking/filters  daily-player-props     daily-team-props
games  h2h  highlights  live-games  main-games  match-lineups  match-performance
match-stats  news  player-performance-stats  player-props  players-ranking
standings  team-props  team-squad  top  tournaments  world-cup/match-performance
world-cup/simulator-results  world-cup/squad  world-cup/team-performance  world-cup/teams
/api/basket/games/{info,lineups,liveGame,event-team-statistics}
```

## 5. Pontos de atenção para a próxima fatia

- O motor de predição está separado (`analisebackend`) — provável endpoint de inferência a mapear.
- Símbolos internos relevantes no bundle: `Prediction`, `setPrediction`, `wc_simulator_predictions_v1`,
  `greenscorer_bet_slip_history_v1`, `scoring_frequency`, `unlock-early` (paywall de conteúdo).
- Próximo passo barato: mapear cada rota chamando o app (ou testar `GET` público) para ver quais
  exigem Bearer e quais são abertas.
