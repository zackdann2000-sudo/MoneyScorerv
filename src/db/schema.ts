import { sql } from "drizzle-orm";
import { pgTable, serial, text, integer, timestamp, boolean, jsonb, real, uuid, check, uniqueIndex, index } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  /**
   * Id público (M4/D1). A PK continua `serial` — reescrever PK com sessão ativa,
   * FKs e webhook em produção é cirurgia de alto risco para um ganho que o
   * `public_id` entrega: id não enumerável para expor em URL/API.
   * `gen_random_uuid()` no banco garante o valor mesmo em INSERT fora do app.
   */
  publicId: uuid("public_id").notNull().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passHash: text("pass_hash").notNull(),
  role: text("role").notNull().default("user"), // user | admin | owner
  plan: text("plan").notNull().default("trial"), // free | trial | vip | starter | pro | expert
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  /**
   * QUOTA DIÁRIA. `plan` diz *o que* a pessoa pode ver, `dailyQuota` diz
   * *quanto por dia*: free 1, starter 6, pro 20, expert 999.
   * `quotaUsed` zera quando `quotaDay` deixa de ser hoje — a virada é
   * detectada na leitura (sem cron e sem job de reset).
   */
  dailyQuota: integer("daily_quota").notNull().default(1),
  quotaUsed: integer("quota_used").notNull().default(0),
  quotaDay: text("quota_day").notNull().default(""),
  /** UUID do dispositivo (localStorage) — base do anti-fraude do trial. */
  deviceId: text("device_id"),
  /** IP de origem do cadastro — segunda barreira do anti-fraude. */
  registrationIp: text("registration_ip"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** M4/D4 — tocado pelo trigger `touch_updated_at()` (não pelo app). */
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
}, (t) => [
  uniqueIndex("users_public_id_idx").on(t.publicId),
  index("users_device_idx").on(t.deviceId),
  index("users_ip_idx").on(t.registrationIp),
  // M4/D3 — os valores reais usados no código (trialPolicy.ts, admin/users, stripe).
  check("users_plan_chk", sql`${t.plan} in ('free', 'trial', 'vip', 'starter', 'pro', 'expert')`),
  index("users_quota_day_idx").on(t.quotaDay),
  check("users_role_chk", sql`${t.role} in ('user', 'admin', 'owner')`),
]);

export const sessions = pgTable("sessions", {
  token: text("token").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  // A PK é o token: sem este índice, login/logout e o cascade de users ->
  // sessions varrem a tabela inteira (o Postgres precisa de userId à esquerda).
  index("sessions_user_idx").on(t.userId),
  index("sessions_expires_idx").on(t.expiresAt),
]);

export const apiKeys = pgTable("api_keys", {
  provider: text("provider").primaryKey(), // espn | footballdata | sportmonks | bzzoiro | onesignal_rest
  token: text("token").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const favorites = pgTable("favorites", {
  id: serial("id").primaryKey(),
  publicId: uuid("public_id").notNull().defaultRandom(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  teamId: text("team_id").notNull(),
  teamName: text("team_name").notNull().default(""),
  league: text("league").notNull().default(""),
  logo: text("logo").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("fav_user_team").on(t.userId, t.teamId),
  uniqueIndex("favorites_public_id_idx").on(t.publicId),
]);

export const alertPrefs = pgTable("alert_prefs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  teamId: text("team_id").notNull().default("*"),
  matchId: text("match_id").notNull().default(""),
  alerts: jsonb("alerts").notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("pref_user_team_match").on(t.userId, t.teamId, t.matchId)]);

export const pushSubs = pgTable("push_subs", {
  endpoint: text("endpoint").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  keys: jsonb("keys").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const predictions = pgTable("predictions", {
  id: serial("id").primaryKey(),
  matchId: text("match_id").notNull().unique(),
  league: text("league").notNull().default(""),
  matchDate: timestamp("match_date", { withTimezone: true }),
  homeName: text("home_name").notNull().default(""),
  awayName: text("away_name").notNull().default(""),
  modelType: text("model_type").notNull().default(""),
  pHome: real("p_home").notNull().default(0),
  pDraw: real("p_draw").notNull().default(0),
  pAway: real("p_away").notNull().default(0),
  pOver25: real("p_over25").notNull().default(0),
  fav: text("fav").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  settled: boolean("settled").notNull().default(false),
  homeScore: integer("home_score"),
  awayScore: integer("away_score"),
  brier: real("brier"),
});

export const picks = pgTable("picks", {
  id: serial("id").primaryKey(),
  date: text("date").notNull().unique(),
  payload: jsonb("payload").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  settled: boolean("settled").notNull().default(false),
  green: boolean("green"),
});

export const alertState = pgTable("alert_state", {
  matchId: text("match_id").primaryKey(),
  state: jsonb("state").notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const visits = pgTable("visits", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  path: text("path").notNull().default("/"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * QUITAÇÃO DA COTA DIÁRIA — qual partida gastou a análise do dia.
 *
 * Existe para a cota ser cobrada UMA vez por partida/dia no SERVIDOR:
 * reabrir a mesma análise no mesmo dia não debita de novo, e abrir outra
 * partida depois de esgotar a cota é bloqueado. O índice único é a garantia
 * atômica (INSERT ... ON CONFLICT DO NOTHING): duas abas abertas ao mesmo tempo
 * não conseguem cobrar duas vezes a mesma partida.
 *
 * `dia` é o calendário de Brasília (YYYY-MM-DD), o mesmo de `users.quota_day` —
 * sem cron de reset: linha de ontem simplesmente não conta para hoje.
 *
 * Tabela `analyses_opened` — migração: scripts/apply-quota-analises-migration.mjs
 */
export const analysesOpened = pgTable("analyses_opened", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  matchId: text("match_id").notNull(),
  dia: text("dia").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("analyses_opened_uq").on(t.userId, t.matchId, t.dia),
  index("analyses_opened_dia_idx").on(t.dia),
]);

export const tipVotes = pgTable("tip_votes", {
  id: serial("id").primaryKey(),
  matchId: text("match_id").notNull(),
  voterKey: text("voter_key").notNull(),
  choice: text("choice").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("vote_match_voter").on(t.matchId, t.voterKey)]);

export const tipComments = pgTable("tip_comments", {
  id: serial("id").primaryKey(),
  matchId: text("match_id").notNull(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  author: text("author").notNull().default("Torcedor"),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tipLikes = pgTable("tip_likes", {
  id: serial("id").primaryKey(),
  voterKey: text("voter_key").notNull(),
  target: text("target").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("like_voter_target").on(t.voterKey, t.target)]);

export const tickets = pgTable("tickets", {
  id: serial("id").primaryKey(),
  publicId: uuid("public_id").notNull().defaultRandom(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull().default("Múltipla"),
  legs: jsonb("legs").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("tickets_public_id_idx").on(t.publicId)]);

/** Histórico imutável das picks publicadas (não substitui a tabela picks). */
export const pickLedger = pgTable("pick_ledger", {
  id: serial("id").primaryKey(),
  matchId: text("match_id").notNull(),
  date: text("date").notNull(),
  league: text("league").notNull().default(""),
  marketKey: text("market_key").notNull(),
  payload: jsonb("payload").notNull(),
  status: text("status").notNull().default("pendente"),
  oddMercado: real("odd_mercado"),
  oddJusta: real("odd_justa"),
  ev: real("ev"),
  profit: real("profit"),
  isPick: boolean("is_pick").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  settledAt: timestamp("settled_at", { withTimezone: true }),
}, (t) => [
  uniqueIndex("ledger_match_market").on(t.matchId, t.marketKey),
  // M4/D3 — valores reais: credibility.ts grava `ao_vivo` e `anulada`, além dos
  // três de liquidação. O plano listava só ('pendente','green','red','void'),
  // que teria quebrado o cron de liquidação com 500.
  check("ledger_status_chk", sql`${t.status} in ('pendente', 'ao_vivo', 'green', 'red', 'anulada')`),
]);

export const consents = pgTable("consents", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  voterKey: text("voter_key"),
  push: boolean("push").notNull().default(false),
  terms: boolean("terms").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const deletionRequests = pgTable("deletion_requests", {
  id: serial("id").primaryKey(),
  publicId: uuid("public_id").notNull().defaultRandom(),
  email: text("email").notNull(),
  // Registro legal (LGPD): sobrevive à exclusão da conta, por isso SET NULL e não CASCADE.
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  status: text("status").notNull().default("pendente"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("deletion_requests_public_id_idx").on(t.publicId),
  check("dr_status_chk", sql`${t.status} in ('pendente', 'concluido', 'recusado')`),
]);

/**
 * Contador de rate limiting por janela fixa.
 *
 * A chave é `<escopo>:<identificador>` (ex.: `login:203.0.113.5`) e a janela é
 * representada por `windowStart` (truncado ao início do bloco). O contador é
 * incrementado atomicamente em src/lib/rateLimit.ts, e as linhas vencidas são
 * apagadas pela mesma rotina — não há job de limpeza separado.
 */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  hits: integer("hits").notNull().default(0),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [index("rate_limits_expires_at_idx").on(t.expiresAt)]);
/**
 * Cache das estatísticas por jogador de UMA partida.
 *
 * Motivo: `/fixtures/players` da API-Football consome cota por requisição e o
 * plano gratuito permite apenas 100/dia. A regra é: consulta a API uma vez,
 * grava aqui, e passa a servir do banco. Para partidas ENCERRADAS o dado é
 * definitivo, então a linha vale 24h sem nova chamada (`finalizada`).
 *
 * `payload` guarda a lista já normalizada (nome, time, lado e os contadores),
 * para que a rota não precise reprocessar formatos de fornecedor differentes.
 */
export const playerStatsCache = pgTable("player_stats_cache", {
  matchId: text("match_id").primaryKey(),
  league: text("league").notNull().default(""),
  source: text("source").notNull().default(""),
  fixtureId: text("fixture_id").notNull().default(""),
  finalizada: boolean("finalizada").notNull().default(false),
  payload: jsonb("payload").notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("player_stats_cache_updated_idx").on(t.updatedAt)]);

/**
 * Foto do jogador (TheSportsDB). Gravada uma única vez na vida por jogador —
 * `playerKey` é o nome normalizado. `photo` nulo significa "já consultamos e
 * não existe", evitando repetir a busca a cada requisição.
 */
export const playerPhotos = pgTable("player_photos", {
  playerKey: text("player_key").primaryKey(),
  playerName: text("player_name").notNull().default(""),
  photo: text("photo"),
  source: text("source").notNull().default("TheSportsDB"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Escudo de time (TheSportsDB) — apenas fallback quando a ESPN não trouxe. */
export const teamBadges = pgTable("team_badges", {
  teamKey: text("team_key").primaryKey(),
  teamName: text("team_name").notNull().default(""),
  badge: text("badge"),
  source: text("source").notNull().default("TheSportsDB"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Cache das estatísticas COMPARATIVAS do time (mandante × visitante) de uma
 * partida — uma linha por jogo, porque `/fixtures/statistics` devolve os dois
 * times numa única resposta.
 *
 * Separada de `player_stats_cache` de propósito: contratos diferentes e
 * invalidação independente. Regra de validade na rota: 24h quando a partida
 * está encerrada (dado definitivo) e 5min quando está ao vivo.
 */
export const matchTeamStatsCache = pgTable("match_team_stats_cache", {
  matchId: text("match_id").primaryKey(),
  league: text("league").notNull().default(""),
  source: text("source").notNull().default(""),
  fixtureId: text("fixture_id").notNull().default(""),
  finalizada: boolean("finalizada").notNull().default(false),
  /** Lista de TeamStatMetric: { key, label, home, away, percent }. */
  payload: jsonb("payload").notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("match_team_stats_updated_idx").on(t.updatedAt)]);

/**
 * Cache persistido da API pública do GameRead (módulo ISOLADO /gameread).
 *
 * Motivo: a API é de terceiros, sem contrato e sem SLA. Sem cache, cada visita
 * da tela vira uma requisição pesada lá (o props-radar devolve ~280 KB/624
 * props); com tráfego real isso rende bloqueio de IP. TTL de 15min aplicado na
 * rota, não aqui — a tabela só guarda o último payload conhecido.
 *
 * `cacheKey` já embute o endpoint e a data/id ("props_radar:2026-11-16"), então
 * a mesma tabela serve jogos do dia, props, linhas e comparação.
 */
export const gamereadCache = pgTable("gameread_cache", {
  cacheKey: text("cache_key").primaryKey(),
  endpoint: text("endpoint").notNull().default(""),
  dateKey: text("date_key"),
  payload: jsonb("payload").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("gameread_cache_updated_idx").on(t.updatedAt)]);

/**
 * Props fixadas pelo usuário no radar do GameRead (módulo ISOLADO /gameread).
 *
 * `propKey` é o id estável montado pela lib (fixture:mercado:dono:linha:seleção),
 * então a mesma prop continua "pinada" entre uma sincronização e outra da API.
 * O payload relevante é denormalizado: se a API de terceiros sair do ar ou
 * mudar de formato, a lista do usuário continua legível.
 */
export const gamereadPinnedProps = pgTable("gameread_pinned_props", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  propKey: text("prop_key").notNull(),
  market: text("market").notNull().default(""),
  marketLabel: text("market_label").notNull().default(""),
  selection: text("selection").notNull().default(""),
  line: real("line"),
  odd: real("odd"),
  bookmaker: text("bookmaker").notNull().default(""),
  subjectName: text("subject_name").notNull().default(""),
  subjectPhoto: text("subject_photo").notNull().default(""),
  homeName: text("home_name").notNull().default(""),
  awayName: text("away_name").notNull().default(""),
  leagueName: text("league_name").notNull().default(""),
  fixtureId: text("fixture_id").notNull().default(""),
  kickoffUtc: text("kickoff_utc").notNull().default(""),
  hitRateL10: real("hit_rate_l10"),
  score: real("score"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("gr_pin_user_prop").on(t.userId, t.propKey)]);

/**
 * Cache das fontes públicas do apitou.com.br (módulo ISOLADO /apitou).
 *
 * O /dados.js original tem ~22 MB — não dá para baixar no request do usuário.
 * um job protegido baixa, faz o parse e grava aqui o RESUMO do dia; as telas
 * consomem somente este payload enxuto, com refresh sob demanda.
 */
export const apitouCache = pgTable("apitou_cache", {
  cacheKey: text("cache_key").primaryKey(),
  kind: text("kind").notNull().default(""), // "semana" | "linhas"
  geradoEm: text("gerado_em"),
  payload: jsonb("payload").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("apitou_cache_updated_idx").on(t.updatedAt)]);

/**
 * Cache do módulo King STATS (thekingstats.com).
 *
 * Guarda dois tipos de payload, discriminados por `kind`:
 *   "jogos"   — a lista do dia (cache_key "jogos:YYYYMMDD")
 *   "oport"   — oportunidades calculadas do dia (cache_key "oport:YYYYMMDD")
 *
 * O mesmo padrão do apitou: TTL de 15 min com stale-while-revalidate, para
 * não bater na fonte a cada request nem deixar a tela vazia.
 */
export const kingstatsCache = pgTable("kingstats_cache", {
  cacheKey: text("cache_key").primaryKey(),
  kind: text("kind").notNull().default(""),
  geradoEm: text("gerado_em"),
  payload: jsonb("payload").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("kingstats_cache_updated_idx").on(t.updatedAt)]);

/**
 * Cache do módulo NerdyTips (nerdytips.com).
 *
 * Uma linha por página já transformada:
 *   "palpites"   — board do dia
 *   "destaques"  — bet of the day + slip
 *   "progresso"  — desempenho público (KPIs + tabela mensal)
 *   "partida:<id>" — detalhe de um jogo
 *
 * Guardamos o resumo (poucos KB), nunca o HTML inteiro.
 */
export const nerdytipsCache = pgTable("nerdytips_cache", {
  cacheKey: text("cache_key").primaryKey(),
  payload: jsonb("payload").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("nerdytips_cache_updated_idx").on(t.updatedAt)]);

/**
 * Desajustes fixados pelo usuário (props com vantagem modelo × mercado).
 * `propKey` = fixtureId:mercado:selecao:linha (id estável entre refreshes).
 */
export const apitouPinnedDesajustes = pgTable("apitou_pinned_desajustes", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  propKey: text("prop_key").notNull(),
  mercado: text("mercado").notNull().default(""),
  selecao: text("selecao").notNull().default(""),
  linha: real("linha"),
  odd: real("odd"),
  probModelo: real("prob_modelo"),
  edge: real("edge"),
  qi: real("qi"),
  homeName: text("home_name").notNull().default(""),
  awayName: text("away_name").notNull().default(""),
  fixtureId: text("fixture_id").notNull().default(""),
  kickoffUtc: text("kickoff_utc").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("apt_pin_user_prop").on(t.userId, t.propKey)]);

/**
 * Eventos do Stripe já processados (idempotência do webhook).
 *
 * O Stripe reentrega um evento quando não recebe 2xx, e em pagamentos com
 * retry isso é rotina. Sem este registro, cada reentrega somaria mais dias de
 * VIP ao usuário. A PK no id do evento faz a segunda inserção falhar.
 */
export const stripeEventos = pgTable("stripe_eventos", {
  id: text("id").primaryKey(),
  tipo: text("tipo").notNull().default(""),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Cache do xG oficial por time (API-Football).
 * Chave = ID do time na API-Football; TTL de 24h controlado por `fetched_at`.
 * Evita estourar a cota refazendo `/fixtures/statistics` a cada render.
 */
export const teamXgCache = pgTable("team_xg_cache", {
  teamId: text("team_id").primaryKey(),
  teamName: text("team_name").notNull().default(""),
  /**
   * Nome normalizado (minúsculas, sem acento, só [a-z0-9]) — chave de busca.
   *
   * Existe para a leitura do cache ser um `WHERE` indexado em vez de trazer a
   * tabela inteira e comparar em JS. O valor gravado usa a MESMA função
   * `norm()` de `xgOfficial.ts`; preencher em SQL (migração 0026) replica a
   * regra para o acervo que já estava no banco.
   */
  teamNameNorm: text("team_name_norm").notNull().default(""),
  xgFor: real("xg_for").notNull().default(0),
  xgAgainst: real("xg_against").notNull().default(0),
  sample: integer("sample").notNull().default(0),
  source: text("source").notNull().default("api-football"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("team_xg_cache_norm_idx").on(t.teamNameNorm)]);

/**
 * Cache do xG do Understat (top-6 europeu), uma linha por liga+temporada.
 *
 * Por que existe: a página do Understat chega com a temporada INTEIRA em um
 * payload só (~20 times, ~38 rodadas cada). Rebaixar essa página a cada
 * requisição de análise seria caro e frágil — o site não tem API e já ficou
 * fora do ar por dias. Guardado o resultado, a análise continua funcionando
 * (com o dado de até 12h atrás) mesmo quando o Understat está indisponível.
 *
 * `id` é "{liga}:{temporada}" (ex.: "EPL:2025"). PK simples, mesmo padrão de
 * `team_history_cache`/`apitou_cache` — nenhuma tabela daqui usa PK composta.
 *
 * TTL é de LEITURA (12h, ver `UNDERSTAT_TTL_MS` em `lib/xgCascade.ts`); a linha
 * vencida continua no banco e serve de fallback se o refetch falhar.
 */
export const understatCache = pgTable("understat_cache", {
  id: text("id").primaryKey(),
  league: text("league").notNull(),
  season: integer("season").notNull(),
  /** `UnderstatTeam[]` — nome do time + xG/xGA médio por jogo + jogos. */
  data: jsonb("data").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("understat_cache_updated_idx").on(t.updatedAt)]);

/**
 * Histórico por time para o motor de tendências ("bateu X de Y").
 *
 * Por que existe: `getTeamHistory()` custa 1 chamada de schedule + N de summary
 * (10 jogos = 11 requisições por time, 22 por partida). O `cached()` de
 * `lib/cache.ts` é memória de instância — em serverless, cold start zera tudo e
 * a conta volta do zero. Esta tabela é o cache que sobrevive.
 *
 * `id` é "{league}:{teamId}": PK simples, mesmo padrão do resto do schema
 * (evita PK composta, que nenhuma outra tabela usa aqui).
 * `payload` guarda o `HistGame[]` já compactado — sem eventos, que é o peso
 * morto para esta finalidade.
 * TTL é de LEITURA (12h); a linha vencida continua servindo de fallback.
 */
export const teamHistoryCache = pgTable("team_history_cache", {
  id: text("id").primaryKey(),
  league: text("league").notNull(),
  teamId: text("team_id").notNull(),
  teamName: text("team_name").notNull().default(""),
  payload: jsonb("payload").notNull().default([]),
  amostra: integer("amostra").notNull().default(0),
  baseParcial: boolean("base_parcial").notNull().default(false),
  source: text("source").notNull().default("espn"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("team_history_fetched_idx").on(t.fetchedAt),
  index("team_history_league_idx").on(t.league),
]);

/**
 * Subconjunto de métricas de um tempo de jogo (1º ou 2º).
 *
 * Só o que o Tips Radar e os mercados de período realmente consomem — de
 * propósito NÃO guardamos as 41 métricas cruas do fornecedor: a linha fica
 * pequena e o formato, estável. Ampliar aqui é barato; carregar tudo é o que
 * a gente evita. Nulo = o fornecedor não publicou o número.
 */
export type HalvesMetrics = {
  corners: number | null;
  cards: number | null;
  shots: number | null;
  sot: number | null;
  offsides: number | null;
  fouls: number | null;
  saves: number | null;
};
export type HalvesLado = { home: HalvesMetrics; away: HalvesMetrics };

/**
 * Estatísticas por TEMPO de um jogo encerrado — fonte Bzzoiro.
 *
 * Por que tabela própria e não o `team_history_cache`:
 *   1. Aquele cache é um retrato por TIME vindo da ESPN (TTL curto). Aqui é
 *      por PARTIDA vindo da Bzzoiro e é IMUTÁVEL depois do apito (jogo
 *      encerrado não muda) — invariantes de invalidação diferentes.
 *   2. O Tips Radar precisa casar cada jogo do histórico do time (via
 *      `HistGame.id`, que é o id da ESPN) com o 1º tempo desse jogo. A chave
 *      de junção é `espn_id`, por isso ela é indexada aqui.
 *   3. Escrita assíncrona por cron: chega um jogo por vez; reescrever o
 *      `payload` inteiro de um time a cada linha seria caro e arriscado.
 *
 * NÃO é lida por request de fornecedor: só o cron escreve, o app só lê o
 * banco. Jogo sem linha aqui → o mercado de 1º tempo aparece "Indisponível".
 */
export const matchHalvesCache = pgTable("match_halves_cache", {
  /** `espn:<espnId>` quando existe, senão `bz:<bzzoiroEventId>`. */
  id: text("id").primaryKey(),
  /** Id do jogo na ESPN — chave de join com o histórico do time. */
  espnId: text("espn_id"),
  /** Id interno do Hub (`hub_fixture.id`), quando mapeado. */
  fixtureId: integer("fixture_id"),
  /** Id do evento na Bzzoiro (auditoria / refetch). */
  bzzoiroEventId: text("bzzoiro_event_id"),
  /** Ids ESPN dos times — resolvem de quem é o `home`/`away` no jsonb. */
  homeEspnId: text("home_espn_id").notNull().default(""),
  awayEspnId: text("away_espn_id").notNull().default(""),
  league: text("league").notNull().default(""),
  matchDate: timestamp("match_date", { withTimezone: true }),
  firstHalf: jsonb("first_half").$type<HalvesLado | null>(),
  secondHalf: jsonb("second_half").$type<HalvesLado | null>(),
  source: text("source").notNull().default("bzzoiro"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("match_halves_espn_idx").on(t.espnId),
  index("match_halves_bz_idx").on(t.bzzoiroEventId),
  index("match_halves_league_date_idx").on(t.league, t.matchDate),
]);

/**
 * Tokens de dispositivo FCM (Firebase Cloud Messaging).
 * Um usuário pode ter vários aparelhos. Token é a chave (único por instalação).
 */
export const fcmTokens = pgTable("fcm_tokens", {
  token: text("token").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  platform: text("platform").notNull().default("android"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("fcm_tokens_user_idx").on(t.userId)]);

/**
 * Log de alertas de valor já enviados — evita push duplicado da mesma
 * oportunidade (chave = matchId:mercado) dentro da janela de dedupe.
 */
export const valueAlertLog = pgTable("value_alert_log", {
  chave: text("chave").primaryKey(),
  matchId: text("match_id").notNull().default(""),
  mercado: text("mercado").notNull().default(""),
  evPct: real("ev_pct").notNull().default(0),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Track record (histórico de resultados) das oportunidades de valor.
 * Cada linha = um palpite gerado; `status` vai de pendente → green/red na
 * liquidação. Unidade de stake = % da banca (Half-Kelly).
 */
export const valueBetHistory = pgTable("value_bet_history", {
  id: serial("id").primaryKey(),
  matchId: text("match_id").notNull(),
  mercado: text("mercado").notNull(),
  rotulo: text("rotulo").notNull().default(""),
  linha: real("linha"),
  odd: real("odd").notNull().default(0),
  /**
   * CLV — o par de odds da Pinnacle que prova se batemos o mercado.
   *
   * `oddAbertura` é gravada no instante do pick (é a odd que a publicação usa).
   * `oddFechamento` é lida pelo cron de liquidação, na primeira passagem depois
   * do apito inicial — o Hub guarda só o último snapshot da Pinnacle, então
   * essa é a leitura mais próxima do fechamento que existe sem histórico.
   * `clvPct = (abertura / fechamento − 1) × 100`; positiva = mercado andou na
   * nossa direção. Sem as duas pontas da MESMA casa, os três campos ficam
   * nulos e a tela mostra "—" (nunca uma média inventada).
   */
  oddAbertura: real("odd_abertura"),
  oddFechamento: real("odd_fechamento"),
  clvPct: real("clv_pct"),
  fechamentoEm: timestamp("fechamento_em", { withTimezone: true }),
  /**
   * Odd justa no instante do pick — 1 / probModelo, congelada como COLUNA.
   *
   * Já existia em `motivo.oddJusta` (v1), mas jsonb não entra em índice nem em
   * ORDER BY barato. O ledger público ordena e filtra por "quanto pagamos acima
   * da odd justa", então precisa de coluna. `null` = pick anterior a esta
   * migração; a leitura deriva de `probModelo` e a tela marca como derivada.
   */
  oddJusta: real("odd_justa"),
  /**
   * De onde veio o resultado que fechou esta linha: `espn` | `api-football` | `both`.
   *
   * Quando ESPN e API-Football concordam gravamos `both` — é a linha mais forte
   * do ledger. Quando discordam a linha NÃO é liquidada: fica `pendente` com
   * `settlementNote`, porque escolher a fonte que dá green é exatamente o que
   * acusamos o mercado de fazer.
   */
  settledSource: text("settled_source"),
  /**
   * Por que a linha não fechou pelo caminho normal: `abandoned` | `no-result`
   * | `no-stats` | `source-conflict`.
   *
   * Linha `push` por abandono é ROI-neutra (devolve stake), o que é honesto —
   * diferente de sumir com a pick, que era o comportamento anterior.
   */
  settlementNote: text("settlement_note"),
  evPct: real("ev_pct").notNull().default(0),
  stake: real("stake").notNull().default(0),
  probModelo: real("prob_modelo").notNull().default(0),
  matchDate: text("match_date").notNull().default(""),
  homeName: text("home_name").notNull().default(""),
  awayName: text("away_name").notNull().default(""),
  leagueName: text("league_name").notNull().default(""),
  /**
   * Motivo congelado: retrato do cenário no instante em que a pick foi
   * registrada (probabilidade, odd, odd justa, edge, EV, stake, TRUST, amostra,
   * λ, xG, probs do jogo e a frase do motor). Ver `lib/motivoPick.ts`.
   *
   * `null` = pick anterior a esta coluna. A tela diz "Motivo não gravado" em
   * vez de reconstruir o passado com os dados de hoje — auditoria que se
   * reescreve não é auditoria.
   */
  motivo: jsonb("motivo"),
  status: text("status").notNull().default("pendente"), // pendente | green | red
  homeScore: integer("home_score"),
  awayScore: integer("away_score"),
  settledAt: timestamp("settled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("vbh_match_mercado").on(t.matchId, t.mercado),
  index("vbh_status_idx").on(t.status),
  index("vbh_date_idx").on(t.matchDate),
  index("vbh_clv_idx").on(t.clvPct),
  /** Ordem do ledger público: `settled_at` desc é a paginação natural. */
  index("vbh_settled_at_idx").on(t.settledAt),
  index("vbh_odd_justa_idx").on(t.oddJusta),
  /**
   * Os 4 estados que `resultadoDoMercado()` devolve. `push` entrou junto com a
   * correção do empate técnico: linha inteira 3 com 3 cartões é ANULADA, não
   * perdida — contabilizar isso como red era prejuízo inventado no ledger.
   */
  check("vbh_status_chk", sql`${t.status} in ('pendente', 'green', 'red', 'push')`),
]);

/**
 * Cache de Player Props por time (API-Football), TTL 24h.
 * O campo `payload` guarda a amostra normalizada dos jogadores (últimos jogos)
 * para não gastar cota a cada visita à aba.
 */
export const playerPropsCache = pgTable("player_props_cache", {
  teamKey: text("team_key").primaryKey(),
  teamId: text("team_id").notNull().default(""),
  teamName: text("team_name").notNull().default(""),
  sample: integer("sample").notNull().default(0),
  payload: jsonb("payload").notNull().default({}),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Cache dos RANKINGS por liga (tela /rankings), gravado pelo cron diário.
 *
 * `payload` guarda a base já montada (`EntradaTime[]`: time + jogos, com
 * escanteios e cartões por jogo). Sem isso o cron não serviria para nada, porque
 * o cache em memória morre junto com a lambda.
 */
export const rankingsCache = pgTable("rankings_cache", {
  liga: text("liga").primaryKey(),
  times: integer("times").notNull().default(0),
  jogos: integer("jogos").notNull().default(0),
  payload: jsonb("payload").notNull().default([]),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Log de tentativas de trial NEGADAS (modelo de negócio: 1 dia grátis por
 * device/IP).
 *
 * Por que existe, se `users.registration_ip` já guarda o IP de quem entrou:
 * aquela coluna só registra quem **ganhou** o trial. Aqui ficam as tentativas
 * recusadas — é o que permite responder "quantas contas estão tentando burlar
 * o trial, com qual IP e por qual motivo" sem inventar telemetria depois.
 *
 * Não é fonte de decisão: a decisão é lida de `users` (device_id + IP). Esta
 * tabela é histórico, por isso `motivo` é texto e não enum — novas regras
 * (ex.: e-mail descartável, ASN de datacenter) entram sem migration.
 */
export const trialIps = pgTable("trial_ips", {
  id: serial("id").primaryKey(),
  ip: text("ip").notNull(),
  email: text("email").notNull().default(""),
  /** `device` | `ip` — mesmo vocabulário de `motivoBloqueio()`. */
  motivo: text("motivo").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("trial_ips_ip_idx").on(t.ip, t.createdAt)]);

/**
 * Lock de trabalho entre processos (lease com expiração) — M3.
 *
 * Por que uma tabela e não `pg_try_advisory_lock`: o app roda no endpoint
 * POOLED do Neon (PgBouncer em modo transação), e ali dois clientes Node
 * distintos caem na MESMA sessão do Postgres (mesmo `pg_backend_pid`). Advisory
 * lock é de sessão, então é reentrante nesse cenário: medido, dois clientes
 * receberam `true` ao mesmo tempo e o lock não excluiu nada.
 *
 * O lease resolve com uma linha e um relógio:
 *   - pegar  = insert ... on conflict do update ... where expira_em < now()
 *              (atômico: só um vence; quem perde não espera)
 *   - soltar = delete where nome and dono
 *   - morrer = a lease expira sozinha (substitui o "unlock no finally")
 *
 * `dono` identifica a execução (uuid + origem), então um processo que perdeu a
 * lease por expiração não apaga o lock de quem pegou depois.
 */
export const syncLock = pgTable("sync_lock", {
  nome: text("nome").primaryKey(),
  dono: text("dono").notNull(),
  expiraEm: timestamp("expira_em", { withTimezone: true }).notNull(),
  criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp("atualizado_em", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("sync_lock_expira_idx").on(t.expiraEm)]);

/* =============================================================================
   FALLBACK DE JOGADORES (migration 0027) — base auxiliar do Screener/Escalações.

   Origem: `boleiros_nomes_reais_v6.json` (15.200 jogadores, 760 times). Não é
   fonte primária: a API manda. Estas tabelas só preenchem plantel que a API não
   trouxe, e `mergeSquad` (src/lib/fallbackPlayers.ts) garante que o dado de API
   nunca é sobrescrito.
   ========================================================================== */

/**
 * Vínculo entre a chave do arquivo ("br_0") e o clube real.
 *
 * O JSON não traz nome de time — só um índice de slot —, então este mapa só
 * pode ser preenchido à mão. `team_key` sem linha aqui significa "não sei de
 * que clube é este plantel": o fallback fica inativo para ele em vez de
 * arriscar servir a escalação do time errado.
 */
export const fallbackTeamMap = pgTable("fallback_team_map", {
  id: serial("id").primaryKey(),
  /** Chave do arquivo: `br_0`, `pt_3`, `sa_19`… */
  teamKey: text("team_key").notNull(),
  teamName: text("team_name").notNull(),
  /** Prefixo do arquivo (`br`, `pt`, `es`…), duas letras. */
  countryCode: text("country_code").notNull(),
  /** 1..3 — inferida pela faixa do índice do slot. */
  division: integer("division").notNull(),
  /** Id do clube numa fonte oficial (ESPN). Nulo = ainda não ligado. */
  externalTeamId: text("external_team_id"),
  source: text("source").notNull().default("manual"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("fallback_team_map_team_key_unique").on(t.teamKey),
  check("fallback_team_map_country_chk", sql`length(${t.countryCode}) = 2`),
  check("fallback_team_map_division_chk", sql`${t.division} between 1 and 3`),
]);

/**
 * Jogador da base auxiliar.
 *
 * `name` guarda o nome COMO ESTÁ no arquivo, inclusive o `*` de "não
 * verificado na fonte" (regra de ouro do projeto: 1.069 dos 15.200 têm `*`).
 * `nameNorm` é a chave de casamento com a API e NÃO leva o asterisco.
 *
 * A unique é (team_key, position, name_norm) e não (team_key, name_norm)
 * porque o arquivo tem sobrenome repetido dentro do mesmo time em posições
 * diferentes (sa_7/sa_13: Al-Ghamdi, Al-Rashidi) — são pessoas distintas.
 */
export const fallbackPlayers = pgTable("fallback_players", {
  id: serial("id").primaryKey(),
  teamKey: text("team_key").notNull(),
  countryCode: text("country_code").notNull(),
  division: integer("division").notNull(),
  /** De onde veio a divisão — no arquivo ela não existe, é inferida. */
  divisionSource: text("division_source").notNull().default("inferida_por_faixa"),
  position: text("position").notNull(), // GOL | ZAG | MEI | ATA
  /** Nome de exibição, com `*` quando não verificado. */
  name: text("name").notNull(),
  /** Nome normalizado para join (`normName`), sem `*` e sem acento. */
  nameNorm: text("name_norm").notNull(),
  /** `false` = o nome terminava em `*` no arquivo original. */
  verified: boolean("verified").notNull().default(false),
  /** Quem gravou. Linha com source de API nunca é tocada pelo importador. */
  source: text("source").notNull().default("boleiros_v6"),
  sourceVersion: text("source_version").notNull().default(""),
  /** Sumiu do arquivo → `false`; nunca DELETE. */
  ativo: boolean("ativo").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("fallback_players_natural_unique").on(t.teamKey, t.position, t.nameNorm),
  index("fallback_players_country_division_idx").on(t.countryCode, t.division),
  index("fallback_players_name_norm_idx").on(t.nameNorm),
  index("fallback_players_team_key_idx").on(t.teamKey),
  check("fallback_players_position_chk", sql`${t.position} in ('GOL','ZAG','MEI','ATA')`),
  check("fallback_players_country_chk", sql`length(${t.countryCode}) = 2`),
  check("fallback_players_division_chk", sql`${t.division} between 1 and 3`),
]);

/* Módulo Hub (clone funcional DumbleScore) — esquema próprio, reexportado para o drizzle-kit. */
export * from "./hub-schema";
