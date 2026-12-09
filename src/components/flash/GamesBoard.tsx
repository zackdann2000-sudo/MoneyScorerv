"use client";
import ImgRemoto from "@/components/ImgRemoto";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Star, RefreshCw, ChevronDown, Loader2, Search, BrainCircuit, SearchX, TriangleAlert } from "lucide-react";
import { useApp } from "@/context/AppContext";
import DateStrip7 from "@/components/DateStrip7";
import { hojeYmd } from "@/lib/semana";
import { isMainLeague, isMainLeagueCode } from "@/lib/mainLeagues";
import LeagueFilterPill, { usePrincipaisLigas } from "@/components/LeagueFilter";
import { contarStatus, normalizarStatus, passaStatus as recortaStatus, type StatusFiltro } from "@/lib/listaStatus";

/* =============================================================================
   GRADE DE JOGOS — lista do dia.

   Três mudanças estruturantes em relação à versão anterior:

   1. MOTOR ÚNICO. Os números (probabilidade, melhor odd, casa, EV) vêm de
      `/api/matches` → `hubLinhasPorEspnIds`, isto é, das mesmas linhas gravadas
      que a home (`hubGames`) e o detalhe leem. Antes o card mostrava um "TRUST"
      calculado pela tabela da liga, o que dava uma segunda verdade para o mesmo
      jogo. Nada de heurístico local: a lista só formata o que o hub mandou.

   2. URL COMO ESTADO. `?data= &liga= &esporte= &status= &q=` — voltar do jogo
      detalhe (ou colar um link) devolve a tela exatamente como estava. Antes o
      filtro vivia em `useState` e o "voltar" resetava para "Todos / hoje".

   3. CACHE DE LISTA. `CACHE` (módulo) guarda a última resposta por dia+esporte:
      voltar do detalhe pinta a lista na hora, sem skeleton e sem refetch — e a
      posição de scroll é restaurada. Enquanto a chave nova carrega, os dados da
      chave anterior continuam na tela (`keepPreviousData`), marcados como
      "atualizando", em vez de sumir em 8 skeletons.
   ========================================================================== */

type Equipe = { id: string; name: string; logo: string; score: number | null; form?: string };

type HubLinha = {
  probabilidades: { home: number; draw: number; away: number } | null;
  expectedGoals: number | null;
  xg: { home: number; away: number } | null;
  /** green/red = liquidado; void = anulada (não conta); null = em aberto. */
  resultado?: "green" | "red" | "void" | null;
  /** Selo "9/10 vence": frequência do pick no histórico do time (cache do hub). */
  frequencia?: { hit: number; n: number; rotulo: string; lado: "casa" | "fora" } | null;
  pick: {
    rotulo: string;
    mercado: string;
    selecao: string;
    /** 0..1 */
    prob: number;
    odd: number | null;
    casa: string | null;
    /** fração: prob × odd − 1 */
    ev: number | null;
    origem: "valor" | "1x2";
  } | null;
};

type Row = {
  id: string; league: string; leagueName: string; country: string; flag: string; date: string;
  state: string; clock: string; live: boolean; finished: boolean; status: string;
  home: Equipe;
  away: Equipe;
  hub?: HubLinha | null;
  /**
   * Badge de oportunidade: a Top 1 do Daniel Tips Score, calculada no servidor
   * sobre o cache de histórico dos dois times. `null`/ausente = sem base → o
   * badge NÃO aparece (nunca inventamos número para preencher a linha).
   */
  insight?: { rotulo: string; linha: number; pct: number; acertos: number; amostra: number; escopo: "casa" | "fora" | "jogo" } | null;
};

/** Lista já resolvida no SERVIDOR (SSR) — semeia o cache e mata o skeleton. */
export type ListaInicial = {
  esporte: Esporte;
  /** YYYY-MM-DD, o mesmo formato que a URL usa. */
  data: string;
  rows: Row[];
  /** `Date.now()` do servidor no momento do render. */
  updated: number;
  degradado: boolean;
  err: string;
};

type Esporte = "football" | "nba" | "tennis";

const ESPORTES: Array<{ id: Esporte; label: string }> = [
  { id: "football", label: "Futebol" },
  { id: "nba", label: "NBA" },
  { id: "tennis", label: "Tênis" },
];

const STATUS: Array<{ id: StatusFiltro; label: string }> = [
  { id: "all", label: "Todos" },
  { id: "live", label: "Ao vivo" },
  { id: "pre", label: "Agenda" },
  { id: "post", label: "Encerrados" },
];

/* ------------------------------------------------------------------ helpers */

const pct = (v: number): string => {
  const n = Math.round(v * 1000) / 10;
  return `${n.toFixed(n % 1 === 0 ? 0 : 1).replace(".", ",")}%`;
};
const odd2 = (v: number): string => v.toFixed(2).replace(".", ",");

function horaSP(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  } catch {
    return "--:--";
  }
}

/** "LLDLL" (ESPN) → "d d e d d" para as bolinhas de forma. */
function formaDez(form?: string): Array<"v" | "e" | "d"> {
  if (!form) return [];
  return form
    .replace(/[^WDLVEDI]/gi, "")
    .slice(-5)
    .split("")
    .map((c) => {
      const u = c.toUpperCase();
      if (u === "W" || u === "V") return "v" as const;
      if (u === "D" || u === "E") return "e" as const;
      return "d" as const;
    });
}

const CONTA_PAIS: Record<string, string> = {
  Brasil: "BR", Inglaterra: "GB", Espanha: "ES", Itália: "IT", Alemanha: "DE", França: "FR",
  Portugal: "PT", Holanda: "NL", Argentina: "AR", México: "MX", Mexico: "MX", EUA: "US", Europa: "EU",
  "América do Sul": "SA", Bélgica: "BE", "Arábia Saudita": "SA", Chile: "CL", Colômbia: "CO", Bolívia: "BO",
};

/* -------------------------------------------------------------------- cache */

type Entrada = { chave: string; rows: Row[]; updated: number; degradado: boolean; err: string };

/** Última resposta por dia+esporte. Sobrevive à remontagem do componente. */
const CACHE = new Map<string, Entrada>();
const CHAVE_SCROLL = "gs_jogos_scroll";
const chaveDe = (esporte: string, data: string) => `${esporte}:${data}`;
const ymdValido = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

function mapear(j: { matches?: Row[]; cards?: Array<Record<string, unknown>> } | null, esporte: Esporte): Row[] {
  /* Toda linha passa por `normalizarStatus` UMA vez, aqui: `state`, `live` e
     `finished` saem coerentes entre si. É o que garante que o chip (que conta
     pelo estado) e o card (que pinta "Enc." por `finished`) leiam o mesmo dado
     mesmo quando o fornecedor manda só `state` ou só `finished`. */
  if (esporte === "football") return ((j?.matches || []) as Row[]).map((m) => normalizarStatus(m));
  return (j?.cards || []).map((c) => {
    const card = c as unknown as Row;
    return normalizarStatus({
      id: String(card.id), league: card.league, leagueName: card.leagueName, country: card.country,
      flag: card.flag, date: card.date, state: card.state, clock: card.clock, live: card.live,
      finished: card.finished, status: card.status, home: card.home, away: card.away, hub: null,
    } as Row);
  });
}

/* ========================================================================== */

export default function GamesBoard({ mode = "all", initial = null }: { mode?: "all" | "live" | "favorites"; initial?: ListaInicial | null }) {
  const { favorites, isFavorite, toggleFavorite } = useApp();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  /* ---- a URL manda: data, liga, esporte, status e busca ---- */
  const urlData = searchParams.get("data");
  const date = ymdValido(urlData) ? urlData : hojeYmd();
  const liga = searchParams.get("liga") || null;
  const urlEsporte = searchParams.get("esporte");
  const sport: Esporte = urlEsporte === "nba" || urlEsporte === "tennis" ? urlEsporte : "football";
  const urlStatus = searchParams.get("status");
  const status: StatusFiltro =
    urlStatus === "live" || urlStatus === "post" || urlStatus === "pre" || urlStatus === "all"
      ? urlStatus
      : mode === "live"
        ? "live"
        : "all";
  const q = searchParams.get("q") || "";

  const [soPrincipais, setSoPrincipais] = usePrincipaisLigas();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [favLeagues, setFavLeagues] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try { return JSON.parse(localStorage.getItem("gs_fav_leagues") || "[]"); } catch { return []; }
  });
  const [showSearch, setShowSearch] = useState(Boolean(q));
  const [qDraft, setQDraft] = useState(q);
  const [boxes, setBoxes] = useState<Record<string, unknown>>({});
  const [nowTs, setNowTs] = useState(0);

  const chave = chaveDe(sport, date);

  /* SSR/RSC: adota a lista que o SERVIDOR mandou para esta chave, se ela for
     mais nova que a do cache. É escrita idempotente no cache do módulo — feita
     no render, sem `setState` e sem efeito — porque o render logo abaixo já lê o
     valor atualizado.

     Isso evita trabalho dobrado: trocar de dia refaz o render do servidor
     (página dinâmica) e, sem esta adoção, o cliente ainda dispararia o próprio
     `fetch` para o mesmo dia. Com ela, o efeito de busca encontra o cache fresco
     e sai pelo guarda de 20s. */
  const chaveDoServidor = initial ? chaveDe(initial.esporte, initial.data) : null;
  if (initial && chaveDoServidor === chave) {
    const atual = CACHE.get(chave);
    if (!atual || atual.updated < initial.updated) {
      CACHE.set(chave, {
        chave,
        rows: initial.rows,
        updated: initial.updated,
        degradado: initial.degradado,
        err: initial.err,
      });
    }
  }

  const emCache = CACHE.get(chave) ?? null;
  const [remoto, setRemoto] = useState<Entrada | null>(() => CACHE.get(chaveDe(sport, date)) ?? null);

  /* keepPreviousData: a chave em cache vence; sem ela, seguimos mostrando a
     entrada anterior (de outro dia) até a nova chegar. */
  const dados = emCache ?? remoto;
  const atualizando = !!dados && dados.chave !== chave;
  const rows = dados?.rows ?? null;
  const err = !atualizando ? dados?.err ?? "" : "";
  const degradado = !atualizando && !!dados?.degradado;
  const updated = atualizando ? 0 : dados?.updated ?? 0;

  /** Escreve na URL sem empilhar histórico. */
  const setParams = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === "") next.delete(k);
        else next.set(k, v);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const buscar = useCallback(async (esporte: Esporte, data: string) => {
    const k = chaveDe(esporte, data);
    const anterior = CACHE.get(k) ?? null;
    try {
      const url = esporte === "football"
        ? `/api/matches?date=${data}`
        : `/api/supertips/cards?sport=${esporte}&date=${data.replace(/-/g, "")}`;
      const j = await fetch(url, { cache: "no-store" }).then((r) => r.json());
      const lista = mapear(j, esporte);
      const entrada: Entrada = {
        chave: k,
        /* Resposta vazia com base anterior: mantém a lista viva em vez de
           apagar a tela por um blip da fonte. */
        rows: lista.length ? lista : anterior?.rows?.length ? anterior.rows : lista,
        updated: Date.now(),
        degradado: Boolean(j?.degradado),
        err: j?.error && !lista.length ? String(j.error) : "",
      };
      CACHE.set(k, entrada);
      setRemoto(entrada);
    } catch {
      const entrada: Entrada = {
        chave: k,
        rows: anterior?.rows ?? [],
        updated: anterior?.updated ?? Date.now(),
        degradado: false,
        err: anterior?.rows?.length ? "" : "Falha ao carregar os jogos. Tente de novo.",
      };
      CACHE.set(k, entrada);
      setRemoto(entrada);
    }
  }, []);

  useEffect(() => {
    const emCache = CACHE.get(chave);
    /* Se o SSR acabou de entregar (ou o cliente já buscou há segundos), não
       gastamos uma chamada em cima do mesmo dado. */
    if (emCache && Date.now() - emCache.updated < 20_000) return;
    (async () => {
      await buscar(sport, date);
    })();
  }, [buscar, sport, date, chave]);

  /* Polling de 30s: a chave atual, sempre. */
  useEffect(() => {
    const t = setInterval(() => { void buscar(sport, date); }, 30000);
    return () => clearInterval(t);
  }, [buscar, sport, date]);

  /* Micro-stats do ao vivo (escanteios, cartões, faltas) — só dos jogos na tela. */
  useEffect(() => {
    const aoVivo = (rows || []).filter((m) => m.live).slice(0, 12);
    if (!aoVivo.length) return;
    const ids = aoVivo.map((m) => `${m.id}:${m.league}`).join(",");
    let vivo = true;
    fetch(`/api/live-box?q=${encodeURIComponent(ids)}`)
      .then((r) => r.json())
      .then((j) => { if (vivo) setBoxes(j.boxes || {}); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [rows]);

  /* Relógio para o "há Xs" (fora do render, para não instabilizar). */
  useEffect(() => {
    const t = setInterval(() => setNowTs(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);

  /* Scroll: guarda ao sair para o detalhe, devolve ao voltar.

     A posição viaja junto com a query string do momento. Sem isso, trocar de dia
     (ou de filtro) remontava o componente e jogava a página para o meio de uma
     lista que o usuário nem viu — o remédio virava bug. */
  const qsAtual = searchParams.toString();
  const qsRef = useRef(qsAtual);
  useEffect(() => { qsRef.current = qsAtual; }, [qsAtual]);

  useEffect(() => {
    let salvo: { y: number; qs: string } | null = null;
    try { salvo = JSON.parse(sessionStorage.getItem(CHAVE_SCROLL) || "null"); } catch { salvo = null; }
    let raf = 0;
    if (salvo && salvo.qs === qsAtual && salvo.y > 4) {
      raf = requestAnimationFrame(() => window.scrollTo({ top: salvo!.y }));
    }
    return () => {
      if (raf) cancelAnimationFrame(raf);
      try { sessionStorage.setItem(CHAVE_SCROLL, JSON.stringify({ y: window.scrollY, qs: qsRef.current })); } catch { /* modo privado */ }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só na montagem: o qs vivo vem do ref
  }, []);

  /* Busca: digitação local + debounce para a URL. */
  useEffect(() => {
    if (qDraft.trim() === q) return;
    const t = setTimeout(() => setParams({ q: qDraft.trim() || null }), 350);
    return () => clearTimeout(t);
  }, [qDraft, q, setParams]);

  const mudarDia = useCallback((ymd: string) => setParams({ data: ymd }), [setParams]);
  const mudarStatus = useCallback((s: StatusFiltro) => setParams({ status: s }), [setParams]);
  const mudarEsporte = useCallback((e: Esporte) => setParams({ esporte: e }), [setParams]);
  const abrirLiga = useCallback((code: string) => setParams({ liga: code }), [setParams]);
  const voltarParaLigas = useCallback(() => setParams({ liga: null }), [setParams]);

  /* ------------------------------------------------------------ derivados */

  const base = useMemo(() => {
    let list = rows || [];
    if (mode === "favorites") {
      const ids = new Set(favorites.map((f) => f.id));
      list = list.filter((m) => ids.has(m.home.id) || ids.has(m.away.id));
    }
    if (soPrincipais)
      list = list.filter((m) => isMainLeagueCode("espn", m.league) || isMainLeague(m.leagueName, m.country));
    if (q.trim()) {
      const s = q.trim().toLowerCase();
      list = list.filter((m) => `${m.home.name} ${m.away.name} ${m.leagueName} ${m.country}`.toLowerCase().includes(s));
    }
    return list;
  }, [rows, mode, favorites, q, soPrincipais]);

  /* Recorte de status: a MESMA função (`@/lib/listaStatus`) que alimenta os
     contadores abaixo. Antes a lista usava `m.finished` e o contador de
     "Agenda" usava `m.state`, então um payload sem uma das flags fazia o chip
     mostrar 0 com a lista cheia. */
  const passaStatus = useCallback((m: Row) => recortaStatus(m, status), [status]);

  /* Recorte único da tela: dia → modo → principais → busca → liga aberta.
     Contadores e lista saem da MESMA fonte (`escopo`). Quando o recorte vivia
     só na lista, o chip "Encerrados" contava o dia inteiro e a lista mostrava
     apenas a liga aberta — o número do filtro não descrevia o que se via. */
  const escopo = useMemo(
    () => (liga ? base.filter((m) => m.league === liga) : base),
    [base, liga],
  );

  const aoVivo = useMemo(() => escopo.filter((m) => recortaStatus(m, "live")), [escopo]);

  /* Bloco do topo = "o que está rolando agora". Quando ele existe, esses jogos
     saem da lista por liga para não aparecerem duas vezes na mesma tela. */
  const blocoAoVivo = aoVivo.length > 0 && (status === "all" || status === "live") && (mode === "all" || mode === "live");

  const lista = useMemo(
    () => escopo.filter(passaStatus).filter((m) => (blocoAoVivo ? !m.live : true)),
    [escopo, passaStatus, blocoAoVivo],
  );

  const ligaAberta = useMemo(() => {
    if (!liga) return null;
    const doDia = (rows || []).filter((m) => m.league === liga);
    const head = doDia[0];
    return {
      code: liga,
      nome: head?.leagueName || liga,
      pais: head?.country || "",
      totalNoDia: doDia.length,
    };
  }, [liga, rows]);

  const visiveis = useMemo(
    () => (liga ? lista.filter((m) => m.league === liga) : lista),
    [lista, liga],
  );

  const groups = useMemo(() => {
    const map = new Map<string, Row[]>();
    visiveis.forEach((m) => map.set(m.league, [...(map.get(m.league) || []), m]));
    return [...map.entries()].sort(
      (a, b) =>
        Number(favLeagues.includes(b[0])) - Number(favLeagues.includes(a[0])) ||
        (a[1][0]?.leagueName || "").localeCompare(b[1][0]?.leagueName || ""),
    );
  }, [visiveis, favLeagues]);

  /* Contadores dos chips: `contarStatus` conta pelo mesmo estado que a lista
     recorta, sobre o MESMO `escopo` (dia → modo → principais → busca → liga
     aberta). Se a lista tem 3 encerrados, o chip mostra 3. */
  const counts = useMemo(
    () => ({
      ...contarStatus(escopo),
      comEv: escopo.filter((m) => (m.hub?.pick?.ev ?? -1) > 0).length,
    }),
    [escopo],
  );

  const toggleLeague = (code: string) => {
    const next = favLeagues.includes(code) ? favLeagues.filter((x) => x !== code) : [...favLeagues, code];
    setFavLeagues(next);
    localStorage.setItem("gs_fav_leagues", JSON.stringify(next));
  };

  const ago = updated && nowTs ? Math.max(0, Math.round((nowTs - updated) / 1000)) : 0;
  const selo = atualizando ? "atualizando…" : ago < 5 ? "agora" : ago < 60 ? `há ${ago}s` : `há ${Math.floor(ago / 60)} min`;
  const titulo = mode === "favorites" ? "Favoritos" : mode === "live" ? "Ao vivo" : "Futebol";
  const vazio = lista.length === 0 && !(blocoAoVivo && status === "live") && rows !== null && (rows?.length ?? 0) > 0;

  return (
    <div>
      {/* ---------------- cabeçalho ---------------- */}
      <div className="mb-2 flex items-center gap-2">
        <h1 className="font-display text-[22px] font-bold leading-none tracking-tight">{titulo}</h1>
        {atualizando && <Loader2 size={12} className="animate-spin text-acc" aria-label="Atualizando" />}
        <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line/60 bg-panel/70 px-2 py-1 text-[10px] font-bold text-mut">
          <span className={`h-1.5 w-1.5 rounded-full ${atualizando ? "bg-acc" : "bg-line"}`} aria-hidden />
          <span className="num">{selo}</span>
        </span>
        <button
          onClick={() => setShowSearch((v) => !v)}
          aria-label="Buscar time ou liga"
          aria-expanded={showSearch}
          className="flex h-11 w-11 items-center justify-center text-ink"
        >
          <Search size={18} />
        </button>
        <button
          onClick={() => void buscar(sport, date)}
          aria-label="Atualizar lista"
          className="flex h-11 w-11 items-center justify-center text-ink"
        >
          <RefreshCw size={16} />
        </button>
      </div>

      {showSearch && (
        <input
          value={qDraft}
          onChange={(e) => setQDraft(e.target.value)}
          placeholder="Buscar time ou liga"
          className="mb-2 w-full rounded-lg border border-line bg-panel px-3 py-2 text-sm text-ink"
        />
      )}

      {/* ---------------- esporte (URL) ---------------- */}
      {mode === "all" && (
        <div className="mb-2 flex gap-2">
          {ESPORTES.map((e) => (
            <button
              key={e.id}
              onClick={() => mudarEsporte(e.id)}
              aria-pressed={sport === e.id}
              className={`rounded-full border px-3 py-1.5 min-h-11 inline-flex items-center text-sm font-bold ${sport === e.id ? "border-live text-live" : "border-line text-mut"}`}
            >
              {e.label}
            </button>
          ))}
        </div>
      )}

      <DateStrip7 value={date} onChange={mudarDia} />

      <div className="mb-2 flex flex-wrap items-center gap-2">
        <LeagueFilterPill principais={soPrincipais} onChange={setSoPrincipais} />
      </div>

      {/* ---------------- status (URL) ---------------- */}
      <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto">
        {STATUS.map((s) => (
          <button
            key={s.id}
            onClick={() => mudarStatus(s.id)}
            aria-pressed={status === s.id}
            className={`h-11 shrink-0 rounded-full px-3 text-sm font-bold ${status === s.id ? "bg-live text-white" : "border border-line bg-panel text-ink"}`}
          >
            {s.label} <span className={`tabular-nums ${status === s.id ? "text-white/80" : "text-mut"}`}>{counts[s.id]}</span>
          </button>
        ))}
      </div>

      {/* ---------------- faixa de resumo ----------------
          Três números grandes e o rótulo em `eyebrow`: o dado lê-se antes do
          texto. Superfície única do sistema (`.surface`), sem vidro — blur em
          lista longa custa GPU no celular e derruba o contraste. */}
      {rows && rows.length > 0 && (
        <div className="surface mb-3 grid grid-cols-3 divide-x divide-line/50 overflow-hidden">
          <div className="px-2 py-3 text-center">
            <b className="metric block text-[26px] font-bold text-ink">{counts.all}</b>
            <small className="eyebrow mt-1.5 block">jogos</small>
          </div>
          <div className="px-2 py-3 text-center">
            <b className={`metric block text-[26px] font-bold ${counts.live ? "text-live" : "text-ink"}`}>{counts.live}</b>
            <small className="eyebrow mt-1.5 block">ao vivo</small>
          </div>
          <div className="px-2 py-3 text-center">
            <b className={`metric block text-[26px] font-bold ${counts.comEv ? "text-acc" : "text-ink"}`}>{counts.comEv}</b>
            <small className="eyebrow mt-1.5 block">com EV+</small>
          </div>
        </div>
      )}

      {/* ---------------- carregando ---------------- */}
      {rows === null && (
        <div className="space-y-2">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton h-14" />)}</div>
      )}

      {degradado && (rows?.length ?? 0) > 0 && (
        <p className="mb-2 text-xs font-medium text-warn">
          Fonte instável: a lista pode estar incompleta e se corrige na próxima atualização.
        </p>
      )}

      {err && (rows?.length ?? 0) === 0 && (
        <div className="px-4 py-12 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-danger/30 bg-danger/10 text-danger">
            <TriangleAlert size={20} aria-hidden />
          </span>
          <p className="mt-3 text-sm font-bold text-ink">Não foi possível carregar</p>
          <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-mut">{err}</p>
          <button onClick={() => void buscar(sport, date)} className="mt-4 h-11 rounded-full bg-live px-5 text-sm font-bold text-white transition active:scale-[0.98]">
            Tentar de novo
          </button>
        </div>
      )}

      {/* ---------------- base vazia (fonte ainda não publicou) ---------------- */}
      {rows?.length === 0 && !err && (
        <div className="rounded-2xl border border-line bg-panel px-4 py-8 text-center">
          <span className="mx-auto grid h-11 w-11 place-items-center rounded-2xl border border-acc/30 bg-acc/10 text-acc">
            <Loader2 size={18} className="animate-spin" />
          </span>
          <p className="mt-3 font-bold text-ink">Buscando jogos do dia…</p>
          <p className="mx-auto mt-1 max-w-xs break-words text-sm leading-relaxed text-mut">
            A fonte ainda não devolveu partidas para esta data. A lista se atualiza sozinha a cada 30 segundos — não precisa recarregar.
          </p>
          <div className="mt-4 flex flex-col items-center gap-2 sm:flex-row sm:justify-center">
            <button onClick={() => void buscar(sport, date)} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-acc px-4 text-sm font-bold text-black">
              <RefreshCw size={13} /> Tentar agora
            </button>
            <Link href="/ao-vivo" className="inline-flex h-10 items-center justify-center rounded-full border border-line bg-panel2 px-4 text-sm font-bold text-ink">
              Ver placares ao vivo
            </Link>
          </div>
        </div>
      )}

      {/* ---------------- bloco AO VIVO ---------------- */}
      {blocoAoVivo && (
        <section className="mb-2 overflow-hidden rounded-2xl border border-live/35 bg-gradient-to-b from-live/10 to-transparent">
          <div className="flex items-center gap-2 border-b border-live/25 px-3 py-2">
            <span className="h-[7px] w-[7px] animate-pulse rounded-full bg-live motion-reduce:animate-none" />
            <b className="text-xs font-bold uppercase tracking-[0.09em] text-live">Ao vivo agora</b>
            <span className="ml-auto text-xs font-bold text-mut">
              {aoVivo.length} {aoVivo.length === 1 ? "partida" : "partidas"}
            </span>
          </div>
          {aoVivo.map((m) => (
            <LinhaJogo
              key={m.id}
              m={m}
              sport={sport}
              box={boxes[m.id]}
              starredHome={isFavorite(m.home.id)}
              starredAway={isFavorite(m.away.id)}
              onStarHome={() => toggleFavorite({ id: m.home.id, name: m.home.name, league: m.league, logo: m.home.logo })}
              onStarAway={() => toggleFavorite({ id: m.away.id, name: m.away.name, league: m.league, logo: m.away.logo })}
              comMicro
            />
          ))}
        </section>
      )}

      {/* ---------------- liga aberta (drill-down) ---------------- */}
      {ligaAberta && (
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-acc/40 bg-acc/10 px-2 py-1.5">
          <button
            onClick={voltarParaLigas}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-acc/60 bg-panel px-2.5 text-xs font-bold text-acc"
          >
            <ArrowLeft size={13} /> Voltar às ligas
          </button>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold text-ink">{ligaAberta.nome}</span>
            <span className="block text-xs text-mut">
              {ligaAberta.pais ? `${ligaAberta.pais} · ` : ""}
              {visiveis.length} de {ligaAberta.totalNoDia} no dia
            </span>
          </span>
        </div>
      )}

      {/* ---------------- lista por liga ---------------- */}
      {groups.map(([code, list]) => {
        const collapsed = open[code] === false;
        const head = list[0];
        const fav = favLeagues.includes(code);
        return (
          <section key={code} className="mb-1">
            <div className="group/liga flex items-center gap-1 px-1">
              <button onClick={() => abrirLiga(code)} className="flex min-w-0 flex-1 items-center gap-2 py-2.5 text-left">
                <span className="shrink-0 text-sm leading-none">{head.flag || "🏳️"}</span>
                <span className="truncate text-[13px] font-bold leading-tight tracking-tight text-ink">{head.leagueName}</span>
                <span className="eyebrow ml-0.5 truncate">{head.country}</span>
                <span className="ml-auto shrink-0 text-[11px] font-bold num text-mut-dim">{list.length}</span>
              </button>
              <button
                onClick={() => toggleLeague(code)}
                role="checkbox"
                aria-checked={fav}
                aria-label={`Competição favorita: ${head.leagueName}`}
                className="flex h-11 w-8 shrink-0 items-center justify-center"
              >
                <Star size={14} className={fav ? "fill-warn text-warn" : "text-mut/70"} />
              </button>
              <button
                onClick={() => setOpen((p) => ({ ...p, [code]: collapsed }))}
                aria-label={collapsed ? `Expandir ${head.leagueName}` : `Recolher ${head.leagueName}`}
                className="flex h-11 w-7 shrink-0 items-center justify-center"
              >
                <ChevronDown size={14} className={`text-mut transition-transform ${collapsed ? "-rotate-90" : ""}`} />
              </button>
            </div>

            {!collapsed && (
              <div className="surface overflow-hidden">
                {list.map((m) => (
                  <LinhaJogo
                    key={m.id}
                    m={m}
                    sport={sport}
                    box={boxes[m.id]}
                    starredHome={isFavorite(m.home.id)}
                    starredAway={isFavorite(m.away.id)}
                    onStarHome={() => toggleFavorite({ id: m.home.id, name: m.home.name, league: m.league, logo: m.home.logo })}
                    onStarAway={() => toggleFavorite({ id: m.away.id, name: m.away.name, league: m.league, logo: m.away.logo })}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })}

      {/* ---------------- vazio por filtro ---------------- */}
      {vazio && !err && (
        <div className="rounded-2xl border border-line/80 bg-panel px-4 py-10 text-center">
          {mode === "favorites" ? (
            <>
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-line/80 bg-panel2 text-mut-dim">
                <Star size={20} aria-hidden />
              </span>
              <p className="mt-3 text-sm font-bold text-ink">Comece a adicionar suas equipes</p>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-mut">Tenha as partidas das equipes favoritas em um só lugar.</p>
              <Link href="/ligas" className="mt-4 inline-flex h-11 items-center rounded-full border border-acc/40 bg-acc/10 px-5 text-sm font-bold text-acc transition-colors hover:border-acc">
                BUSCAR EQUIPES
              </Link>
            </>
          ) : (
            <>
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-line/80 bg-panel2 text-mut-dim">
                <SearchX size={20} aria-hidden />
              </span>
              <p className="mt-3 text-sm font-bold text-ink">Nenhum jogo neste filtro</p>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-mut">
                {soPrincipais
                  ? "Nenhum jogo das Principais Ligas nesta data. A grade só publica as ligas do catálogo."
                  : "A fonte não publicou partidas para esta data e este recorte. O contador usa a mesma lista."}
              </p>
              {status !== "all" && (
                <button onClick={() => mudarStatus("all")} className="mt-4 h-11 rounded-full border border-line bg-panel2 px-5 text-sm font-bold text-ink transition-colors hover:border-acc/50">
                  Ver todos os jogos
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* =============================================================================
   LINHA DO JOGO

   Quatro colunas e uma linha de modelo — o layout aprovado no protótipo:
     [status] [time A + forma] [placar] [EV · odd · casa]
     [modelo: prob · rótulo · odd justa]

   Um único `<Link>` cobre a linha inteira (`absolute inset-0`), então o teclado
   para UMA vez por jogo — antes eram três links para o mesmo destino. As
   estrelas ficam acima dele (`relative z-10`) para continuarem clicáveis.
   ========================================================================== */

function LinhaJogo({
  m, sport, box, starredHome, starredAway, onStarHome, onStarAway, comMicro,
}: {
  m: Row;
  sport: Esporte;
  box?: unknown;
  starredHome: boolean;
  starredAway: boolean;
  onStarHome: () => void;
  onStarAway: () => void;
  comMicro?: boolean;
}) {
  const href = sport === "football"
    ? `/jogos/${m.id}?league=${m.league}`
    : `/supertips/jogo/${m.id}?league=${m.league}&sport=${sport}`;

  const pick = m.hub?.pick ?? null;
  /* Selo "9/10": frequência do pick no histórico do time, calculada no servidor. */
  const freq = m.hub?.frequencia ?? null;
  /* Badge de oportunidade: Top 1 do Daniel Tips (motor do card do detalhe). */
  const insight = m.insight ?? null;
  const ev = pick?.ev ?? null;
  const odd = pick?.odd ?? null;
  const evPositivo = ev != null && ev > 0;
  const homeWin = m.finished && (m.home.score ?? 0) > (m.away.score ?? 0);
  const awayWin = m.finished && (m.away.score ?? 0) > (m.home.score ?? 0);
  const micro = box && typeof box === "object" ? (box as Record<string, number | null>) : null;
  const gols = m.home.score != null && m.away.score != null ? m.home.score + m.away.score : null;
  const cartoes = micro && (micro.yellow != null || micro.red != null) ? (micro.yellow ?? 0) + (micro.red ?? 0) : null;

  return (
    <div className="relative border-t border-line/45 first:border-t-0 transition-colors hover:bg-panel2/40 active:bg-panel2/60">
      <Link href={href} className="absolute inset-0 z-0" aria-label={`${m.home.name} x ${m.away.name} — abrir análise`} />

      <div className="pointer-events-none flex items-stretch">
        {/* status: minuto / hora / encerrado */}
        <div className="flex w-[46px] shrink-0 items-center justify-center">
          {m.live ? (
            <span className="animate-pulse text-sm font-black tabular-nums text-live motion-reduce:animate-none">
              {m.clock || "LIVE"}
            </span>
          ) : m.finished ? (
            <span className="inline-flex items-center rounded-full border border-line/70 bg-panel2/70 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-mut">
              Enc.
            </span>
          ) : (
            <span className="text-sm font-bold tabular-nums text-ink">{horaSP(m.date)}</span>
          )}
        </div>

        {/* times + forma + favoritar */}
        <div className="min-w-0 flex-1 py-2.5">
          <EquipeLinha
            nome={m.home.name}
            logo={m.home.logo}
            forma={m.home.form}
            forte={homeWin || m.live}
            starred={starredHome}
            onStar={onStarHome}
          />
          <EquipeLinha
            nome={m.away.name}
            logo={m.away.logo}
            forma={m.away.form}
            forte={awayWin}
            starred={starredAway}
            onStar={onStarAway}
          />
        </div>

        {/* placar */}
        <div className="flex w-[22px] shrink-0 flex-col justify-center gap-[3px] py-2.5 text-right">
          <span className={`metric text-[17px] leading-[19px] ${m.live ? "font-bold text-live" : homeWin ? "font-bold text-ink" : "font-medium text-mut"}`}>
            {m.state === "pre" ? "–" : m.home.score ?? 0}
          </span>
          <span className={`metric text-[17px] leading-[19px] ${m.live ? "font-bold text-live" : awayWin ? "font-bold text-ink" : "font-medium text-mut"}`}>
            {m.state === "pre" ? "–" : m.away.score ?? 0}
          </span>
        </div>

        {/* valor: EV · odd · casa — cada informação na sua linha (antes colavam:
            "4,21Consenso (Bzzoiro)"). A casa some quando é agregação. */}
        <div className="flex w-[88px] shrink-0 flex-col items-end justify-center gap-[3px] py-2.5 pr-2 text-right">
          {ev != null ? (
            <span
              className={`metric text-[16px] leading-none ${evPositivo ? "text-acc" : "text-mut"}`}
              title={`EV ${evPositivo ? "+" : ""}${(ev * 100).toFixed(1)}% — probabilidade do modelo × melhor odd − 1`}
            >
              EV {evPositivo ? "+" : ""}{pct(ev)}
            </span>
          ) : (
            <span className="text-[11px] font-bold leading-none text-mut-dim">{pick ? "sem odd" : "sem análise"}</span>
          )}
          {odd != null ? (
            <span className="metric text-[16px] leading-none text-ink">{odd2(odd)}</span>
          ) : (
            <span className="max-w-full text-xs leading-none text-mut-dim">{pick ? "casa não cotou" : "hub sem dados"}</span>
          )}
          {pick?.casa ? (
            <span className="max-w-full truncate text-xs font-bold leading-none text-mut">{pick.casa}</span>
          ) : null}
          {/* Prova antes do clique: quantos dos últimos jogos do time passaram
              esta linha. Some quando não há amostra (nunca inventamos prova). */}
          {freq ? (
            <span
              className="inline-flex max-w-full items-center gap-1 rounded border border-acc/25 bg-acc/[0.07] px-1 py-[1px] text-[10px] font-bold leading-none text-acc"
              title={`Frequência histórica do ${freq.lado === "fora" ? "visitante" : "mandante"}: ${freq.hit} de ${freq.n} jogos com "${freq.rotulo}"`}
            >
              <b className="num">
                {freq.hit}/{freq.n}
              </b>
              <span className="truncate font-bold text-mut">{freq.rotulo}</span>
            </span>
          ) : null}
        </div>
      </div>

      {/* linha do modelo — substitui o "TRUST" cru. O fio acima separa dado de
          mercado (EV · odd) de leitura do modelo, sem virar outra caixa. */}
      {pick ? (
        <div className="pointer-events-none mt-[3px] flex min-h-[20px] items-center gap-1.5 border-t border-line/40 pb-[7px] pl-[46px] pr-2 pt-[5px] text-[11px] text-mut">
          <span className="eyebrow">modelo</span>
          <span className="metric text-[13px] font-bold text-ink">{pct(pick.prob)}</span>
          <span className="truncate">{pick.rotulo}</span>
          <span className="num whitespace-nowrap">· justa {pick.prob > 0 ? odd2(1 / pick.prob) : "—"}</span>
          <Selo resultado={m.hub?.resultado ?? null} prob={pick.prob} ev={ev} />
        </div>
      ) : (
        <div className="pointer-events-none flex min-h-[20px] items-center gap-1.5 pb-2 pl-[46px] pr-2 text-[11px] text-mut-dim">
          <BrainCircuit size={12} aria-hidden className="shrink-0" />
          <span className="truncate">Sem análise do modelo para este jogo.</span>
        </div>
      )}

      {/* BADGE DE OPORTUNIDADE — a "aposta de ouro" do jogo, já na lista.
          É a Top 1 do Daniel Tips Score: frequência observada nos últimos 10
          jogos dos dois times, sem odd e sem promessa. Sem base → sem badge. */}
      {insight && (
        <div className="pointer-events-none flex min-h-[20px] items-center pb-[7px] pl-[46px] pr-2">
          <span
            className="inline-flex max-w-full items-center gap-1 rounded border border-warn/30 bg-warn/10 px-1.5 py-[1px] text-[10px] font-extrabold leading-4 text-warn"
            title={`Top 1 do Daniel Tips Score: ${insight.rotulo} +${odd2(insight.linha)} em ${insight.acertos} de ${insight.amostra} jogos (${insight.pct}%). Escopo: ${insight.escopo === "jogo" ? "o jogo" : insight.escopo === "casa" ? "mandante" : "visitante"}.`}
            aria-label={`Melhor oportunidade: ${insight.rotulo} mais de ${insight.linha}, ${insight.pct}% de acerto observado`}
          >
            <span aria-hidden>🔥</span>
            <span className="truncate">
              Melhor: {insight.rotulo} +{odd2(insight.linha)}
            </span>
            <b className="shrink-0 num">{insight.pct}%</b>
          </span>
        </div>
      )}

      {/* micro-stats do ao vivo (só no bloco do topo) */}
      {comMicro && m.live && micro && (
        <div className="pointer-events-none flex flex-wrap gap-1 pb-2 pl-[46px] pr-2">
          {gols != null && <Chip rotulo="GOLS" valor={gols} />}
          {micro.corners != null && <Chip rotulo="ESC" valor={micro.corners} />}
          {cartoes != null && <Chip rotulo="CART" valor={cartoes} />}
          {micro.fouls != null && <Chip rotulo="FALTAS" valor={micro.fouls} />}
          {m.hub?.xg && (
            <span className="rounded-md border border-line bg-panel2 px-1.5 py-0.5 text-xs tabular-nums text-ink">
              <b className="text-xs font-bold text-mut">xG</b> {m.hub.xg.home.toFixed(1)} · {m.hub.xg.away.toFixed(1)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Selo do pick — a "prova visual" que o protótipo previu.
 *
 * Ordem das regras (a primeira que casa vence):
 *   1. Liquidado: GREN (acertou) ou RED (errou). Anulada não recebe selo.
 *   2. Em aberto, EV positivo e probabilidade alta: VALOR — a melhor odd paga
 *      acima da probabilidade do modelo. Isso é preço, não promessa de acerto.
 *   3. Nada. O selo nunca é inventado.
 */
function Selo({ resultado, prob, ev }: { resultado: "green" | "red" | "void" | null; prob: number | null; ev: number | null }) {
  const base = "ml-auto shrink-0 rounded px-1 text-xs font-bold leading-4 tracking-wide";
  if (resultado === "green") {
    return (
      <span className={`${base} bg-acc text-black`} title="O modelo acertou este mercado (resultado liquidado)." aria-label="GREN: o modelo acertou">
        GREN
      </span>
    );
  }
  if (resultado === "red") {
    return (
      <span className={`${base} border border-danger/40 bg-danger/10 text-danger`} title="O modelo errou este mercado — publicamos os erros também." aria-label="RED: o modelo errou">
        RED
      </span>
    );
  }
  /* Anulada: não é acerto nem erro, então não vira selo. */
  if (resultado === "void") return null;
  if (ev != null && ev > 0 && (prob ?? 0) >= 0.5) {
    return (
      <span className={`${base} border border-acc/30 bg-acc/10 text-acc`} title="VALOR: a melhor odd paga acima da probabilidade do modelo (EV positivo)." aria-label="VALOR: EV positivo no mercado do modelo">
        VALOR
      </span>
    );
  }
  return null;
}

function Chip({ rotulo, valor }: { rotulo: string; valor: number }) {  return (
    <span className="rounded-md border border-line bg-panel2 px-1.5 py-0.5 text-[11px] num text-ink">
      <b className="eyebrow inline">{rotulo}</b> {valor}
    </span>
  );
}

/**
 * Uma linha de time: escudo, nome, forma (5 bolinhas) e estrela.
 *
 * As bolinhas usam `home.form` — o dado já vinha da ESPN e era descartado.
 * A estrela é por time (antes só o mandante podia ser favoritado).
 */
function EquipeLinha({
  nome, logo, forma, forte, starred, onStar,
}: {
  nome: string;
  logo?: string;
  forma?: string;
  forte?: boolean;
  starred: boolean;
  onStar: () => void;
}) {
  const pontos = formaDez(forma);
  return (
    <span className="flex h-7 items-center gap-1.5">
      <span className="relative grid h-5 w-5 shrink-0 place-items-center overflow-hidden rounded-full bg-panel2 text-[11px] font-bold text-mut ring-1 ring-line/60">
        {nome.slice(0, 2).toUpperCase()}
        {logo ? (
          <ImgRemoto src={logo} alt="" width={20} height={20} loading="lazy" className="absolute inset-0 h-5 w-5 object-contain" />
        ) : null}
      </span>
      <span className={`truncate text-sm ${forte ? "font-bold text-ink" : "font-medium text-ink"}`}>{nome}</span>
      {pontos.length > 0 && (
        <span
          className="ml-auto flex shrink-0 items-center gap-[2.5px]"
          title={`Últimos ${pontos.length}: ${pontos.map((p) => (p === "v" ? "V" : p === "e" ? "E" : "D")).join(" ")}`}
        >
          {pontos.map((p, i) => (
            <span
              key={i}
              className={`block h-[3.5px] w-[3.5px] rounded-full ${p === "v" ? "bg-acc" : p === "e" ? "bg-mut/60" : "bg-danger"}`}
            />
          ))}
        </span>
      )}
      <button
        onClick={onStar}
        aria-label={`Favoritar ${nome}`}
        aria-pressed={starred}
        className="pointer-events-auto relative z-10 -mr-1 flex h-7 w-6 shrink-0 items-center justify-center"
      >
        <Star size={12} className={starred ? "fill-warn text-warn" : "text-mut/40"} />
      </button>
    </span>
  );
}
