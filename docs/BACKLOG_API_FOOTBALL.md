# BACKLOG — API-Football (integração aditiva)

**Regra de ouro da integração:** a Bzzoiro continua sendo a fonte principal. A
API-Football entra **por cima**, como fonte adicional, sempre cacheada, e nunca
reescreve um número que já existe. Se ela falhar, estourar cota ou não tiver o
dado, a tela mostra "Indisponível" — não se inventa nada.

Status: **Passo 1 ✅ entregue** (minutos do jogador) · **Passo 2 ⬜ backlog**
(cascata no Halves Sync).

---

## Passo 1 — Minutos do jogador no card "Últimos 10" ✅

Entregue em 2026-03 (deploy ativo em `money-scorerv.vercel.app`).

### O que resolve

O ESPN não publica minutos por atleta no resumo da partida, então o card
"Últimos 10" (`PlayerLast10Card`) mostrava **"Indisponível"** em todas as linhas.
Agora os minutos vêm de `statistics[0].games.minutes` da API-Football.

### Arquivos

| Arquivo | Papel |
|---|---|
| `src/lib/playerMinutes.ts` | **Puro.** Normalização de nome, datas, casamento ESPN↔API-Football (±1 dia), recusa em adivinhar. |
| `src/lib/playerMinutesAF.ts` | **Dados.** Coleta `games.minutes` e grava em `player_props_cache` (chave `afmin:<time normalizado>`), TTL 24h. |
| `src/lib/playerLast10.ts` | Ganhou `aplicarMinutos()` — só preenche `minutos === null`. |
| `src/app/api/players/[id]/last10/route.ts` | Aceita `?time=<nome do time>` e faz a passada aditiva. Devolve `minutosFonte`. |
| `src/components/match/PlayerLast10Card.tsx` | Recebe `timeNome`, mostra o minuto real e a procedência no rodapé. |
| `src/components/match/PropsTab.tsx` | Passa `p.time` para o card. |
| `src/lib/playerProps.ts` | `resolverTime` e `ultimosFixtures` viraram `export` (reuso, zero mudança de comportamento). |

### Cota e segurança (ler antes de mexer)

- **1 linha de cache por TIME** serve todos os jogadores e todos os cards daquele
  time. A API só é chamada com cache expirado (24h).
- Custo da coleta fria: 1 `/teams?search` + 1 `/fixtures` + até
  `AF_MINUTOS_MAX_JOGOS` chamadas de `/fixtures/players` (default 6).
- **Disjuntor de 10 min**: cota/limite **ou** chave inválida/suspensa pausa as
  chamadas (`playerMinutesAF.ts`). Sem isso, um token errado queimaria o plano
  free de 100 req/dia a cada abertura de card.
- Envs novas (documentadas no `.env.example`):
  - `AF_MINUTOS_MAX_JOGOS` — teto de fixtures por time (default 6, min 3, max 10).
  - `AF_MINUTOS_DISABLED=1` — desliga só os minutos (card volta a "Indisponível").
  - `PLAYER_PROPS_DISABLED` também desliga.
- Teste do disjuntor (rodado localmente, chave inválida): 1ª chamada 2,7 s →
  2ª chamada 144 ms, **zero** linhas falsas gravadas em `afmin:`.

### Validação

`npx tsc --noEmit` limpo · `./scripts/unit-tests.sh` 71 suítes verdes (2 novas:
`playerMinutes`, `aplicarMinutos`) · `eslint` sem avisos nos arquivos tocados.

### Pendência conhecida (não é bug de código)

A `API_FOOTBALL_KEY` do `.env` **local** é recusada pela API-Football
(`{"token":"Error/Missing application key..."}`), inclusive testando
`x-apisports-key` e `x-rapidapi-key` — o formato do request está certo, o token
é que não é aceito. A chave de produção (Vercel) não pôde ser verificada daqui.

**Checar na próxima sessão:** `/status` da API devolve `plan` e
`requests.current/limit_day`? Se `plan = Free`, `/fixtures?last=N` e as
temporadas correntes podem não liberar — o código cai para 2022–2024 e as datas
não casam com os jogos recentes do ESPN, mantendo "Indisponível" (comportamento
honesto, mas inútil). Confirmar com uma chamada real:

```
GET /api/players/<id real>/last10?league=bra.1&teamId=202&metrica=finalizacoes&janela=10&time=Flamengo
```

Se `minutosFonte` vier `null` e todos os minutos `null`, investigar nesta ordem:
(1) `/status` (chave/plano), (2) `player_props_cache` com `team_key LIKE 'afmin:%'`
(3) nomes — se o casamento de nome falhar, criar mapa de aliases
ESPN→API-Football (ex.: `src/lib/playerAliases.ts`), nunca fuzzy agressivo.

---

## Passo 2 — Cascata no Halves Sync ⬜ BACKLOG

### Objetivo

`sincronizarHalves()` (`src/lib/hub/halvesSync.ts`) hoje só sabe falar com a
Bzzoiro: `bzHalfStatsForEvent()` → `/events/{id}/stats/`. Quando ela responde
sem 1º/2º tempo (**`semDados`**), o jogo fica sem linha em `match_halves_cache`
e o mercado de período aparece "Indisponível" para sempre. O Passo 2 adiciona
uma **segunda tentativa** na API-Football antes de desistir.

### ⚠️ Limite técnico descoberto (leia antes de planejar a UI)

A v3 da API-Football **não** entrega as métricas de `HalvesMetrics` por tempo:

| Métrica (`HalvesMetrics`) | API-Football por tempo? | Como obter |
|---|---|---|
| `cards` | ✅ sim | `/fixtures/events?fixture=` — `elapsed <= 45` → 1T, senão 2T |
| `corners` | ❌ não | só total da partida em `/fixtures/statistics` |
| `shots`, `sot`, `fouls`, `offsides`, `saves` | ❌ não | idem |

Ou seja: a cascata **só melhora cartões por tempo**. Escanteios/finalizações por
tempo têm de continuar `null` (a UI lê `null` como "Indisponível" — é o
comportamento correto). Antes de codar, confirmar isso numa fixture real:

```
GET /fixtures/statistics?fixture=<id>
```

Se o plano contratado devolver split de tempo nesse endpoint, a cascata fica bem
mais valiosa — **verificar primeiro, prometer depois**.

### Desenho proposto (fatias finas)

1. **`src/lib/hub/afHalves.ts`** (novo, dados): `afHalfStatsForFixture(fixtureId)`
   → lê `/fixtures/events`, acumula cartões por tempo e lado, devolve
   `{ firstHalf, secondHalf }` com **só `cards` preenchido** e o resto `null`.
   Devolve `null` quando não há evento casável (nunca inventa).
2. **`halvesSync.ts`** (cirúrgico, ~10 linhas): no `catch`/`semDados` do
   `bzHalfStatsForEvent`, tentar `afHalfStatsForFixture` **antes** de contar
   `semDados++`. Gravar com `source: "api-football"` (a coluna já existe em
   `match_halves_cache`). Contadores novos: `viaApiFootball` e
   `semDadosAposCascata`.
3. **Cota**: a cascata roda **só para os jogos que a Bzzoiro não cobriu**, dentro
   do `budgetMs` que já existe, com o mesmo `executarComConcorrencia(3)`. Reusar
   o disjuntor de `playerMinutesAF.ts` (extrair para `src/lib/afBreaker.ts` se
   virar terceiro consumidor) e um env `AF_HALVES_MAX_POR_EXECUCAO` (sugestão:
   10) para o cron nunca esgotar o dia em uma rodada.
4. **Mapeamento de fixture**: `hubFixture` precisa do id da API-Football. Avaliar
   (a) tabela `hub_fixture_source` com `provider: 'api-football'` (padrão já
   existente, requer popular o id) ou (b) casar por data + nomes com
   `afFindFixtureId` (já em `src/lib/providers.ts`) — **1 request por jogo**, o
   que dobra o custo. Preferir (a) se o id já existir para alguma fonte.
5. **Testes**: suíte pura nova (`afHalves.test.cjs`) para a acumulação de
   cartões por tempo/lado a partir de eventos crus; nada de rede no teste.
6. **Prova de regressão**: rodar `docker`/cron local com `?acao=halves` antes e
   depois e comparar `gravados`/`semDados` — a cascata só pode **aumentar**
   `gravados`, nunca reduzir nem alterar linhas já existentes
   (`ON CONFLICT DO NOTHING` já protege).

### Critérios de aceite do Passo 2

- [ ] Jogo sem 1º/2º tempo na Bzzoiro passa a ter linha quando a API-Football
      tem os eventos — `source = 'api-football'`.
- [ ] Nenhuma linha da Bzzoiro é sobrescrita (`ON CONFLICT DO NOTHING` intacto).
- [ ] Cota sob controle: teto por execução + disjuntor + cache; medir
      `requests.current` no `/status` antes e depois de uma rodada cheia.
- [ ] Jogo sem dado em nenhuma das duas fontes continua sem linha → tela
      "Indisponível".
- [ ] `npx tsc --noEmit` limpo e todas as suítes verdes.
