import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { getUser } from "@/lib/auth";
import { carregarDia } from "@/lib/matchesLista";
import { hojeYmd } from "@/lib/semana";
import GamesBoard, { type ListaInicial } from "@/components/flash/GamesBoard";
import Atalhos from "@/components/home/Atalhos";
import ComparativoMetodo from "@/components/home/ComparativoMetodo";
import SeloTransparencia from "@/components/SeloTransparencia";
import {
  Sparkles,
  Radar,
  Swords,
  Scale,
  ArrowRight,
  Check,
  ShieldCheck,
  Zap,
  BarChart3,
  Clock,
  Activity,
  Layers,
  Bell,
} from "lucide-react";

/* Landing pública — mobile-first, dark + verde neon.
   O único caminho de conversão é o cadastro (Free: 1 análise grátis por dia). */

const PILARES = [
  {
    icon: Sparkles,
    titulo: "IA Analista",
    texto:
      "Modelo Poisson com peso por recência e xG no λ. Probabilidade do modelo, odd do mercado e o porquê lado a lado — sem número mágico sem explicação.",
    href: "/palpites-ia",
    cta: "Ver análise de um jogo",
  },
  {
    icon: Radar,
    titulo: "Player Props",
    texto:
      "Finalizações, chutes no gol, faltas e cartões por jogador. Over/Under com linha, confiança e amostra real de cada atleta.",
    href: "/gameread",
    cta: "Explorar props",
  },
  {
    icon: Swords,
    titulo: "Duelos",
    texto:
      "Índice de Ameaça contra índice de Muralha. Quem ataca melhor contra quem comete mais falta, com dominância e chance de acertar o gol.",
    href: "/edge/duelos",
    cta: "Ver confronto direto",
  },
  {
    icon: Scale,
    titulo: "Track Record",
    texto:
      "Todo pick é congelado antes do jogo e liquidado depois. Acerto, lucro em unidades e ROI aparecem aqui — inclusive quando dá red.",
    href: "/desempenho",
    cta: "Conferir histórico",
  },
];

const PASSOS = [
  {
    icon: Zap,
    titulo: "O modelo acha o valor",
    texto: "Probabilidade própria cruzada com a odd. Sem edge, não há pick.",
  },
  {
    icon: BarChart3,
    titulo: "Você vê o porquê",
    texto: "Amostra, λ, xG e H2H expostos. Nada de palpite caixa-preta.",
  },
  {
    icon: Clock,
    titulo: "O histórico cobra",
    texto: "Green ou red, o registro fica. É o único jeito de saber se funciona.",
  },
];

/* Recursos que só existem com o jogo rolando (ou logo antes do apito).
   Cada card diz também o que o produto NÃO faz — a honestidade é o argumento. */
const AO_VIVO = [
  {
    icon: Activity,
    titulo: "Win-Prob ao vivo",
    texto:
      "Probabilidade de vitória, empate e derrota recalculada minuto a minuto com o placar real e o ímpeto de cada time. A curva só aparece quando há lance suficiente para sustentá-la.",
    href: "/ao-vivo",
    cta: "Ver placares ao vivo",
    selo: "tempo real",
  },
  {
    icon: Layers,
    titulo: "Combo IA",
    texto:
      "Monta a combinada em três perfis — Seguro, Equilibrado e Ousado — com odd, probabilidade e EV calculado em cima da odd da Pinnacle. Pernas correlacionadas aparecem sem EV, nunca com EV inflado.",
    href: "/apitou",
    cta: "Montar uma combinada",
    selo: "novo",
  },
  {
    icon: Bell,
    titulo: "Alertas de gol e kickoff",
    texto:
      "Push no celular quando sai gol e 15 minutos antes do apito inicial. Só para quem escolheu aquele time e aquele tipo de alerta — nada de notificação em massa.",
    href: "/config",
    cta: "Escolher meus alertas",
    selo: "novo",
  },
];

export const metadata: Metadata = {
  title: "Análise esportiva quantitativa e alertas ao vivo",
  description:
    "Modelo Poisson próprio com xG, props por jogador, combinada com EV em odd da Pinnacle e alertas de gol no celular. Probabilidade, amostra e motivo à vista — sem promessa de lucro.",
  alternates: { canonical: "/" },
};

export default async function LandingPage() {
  /*
   * Duas home no mesmo endereço:
   *  • quem já tem sessão vê a GRADE DE JOGOS (a mesma de /jogos, com o mesmo
   *    motor) e, abaixo dela, os atalhos para Screener/Valor/Desempenho;
   *  • visitante vê a landing de vendas.
   *
   * A lista é resolvida no SERVIDOR (`carregarDia`, o mesmo pipeline de
   * `/jogos` e de `/api/matches`), então a home logada abre com o HTML populado
   * — sem skeleton e sem uma segunda verdade de números.
   */
  const user = await getUser().catch(() => null);
  if (user) {
    const data = hojeYmd();
    /* Contexto do dia no topo: a data em Brasília é a única coisa que a grade
       não pode mostrar (ela já traz liga, jogo e modelo). Fica como `eyebrow`
       para não competir com o h1 da grade. */
    const diaLongo = new Date().toLocaleDateString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      weekday: "long",
      day: "2-digit",
      month: "long",
    });
    let initial: ListaInicial | null = null;
    try {
      const dia = await carregarDia(data.replace(/-/g, ""), { alertar: false });
      initial = {
        esporte: "football",
        data,
        rows: dia.matches,
        updated: dia.now,
        degradado: Boolean(dia.degradado),
        err: dia.error && dia.matches.length === 0 ? dia.error : "",
      };
    } catch {
      initial = null;
    }

    return (
      <div className="mx-auto max-w-3xl px-3 pb-12">
        <div className="mb-3 flex items-center justify-between gap-3 px-0.5">
          <p className="eyebrow min-w-0 truncate">{diaLongo}</p>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-acc/25 bg-acc/[0.07] px-2 py-1 text-[9px] font-black uppercase tracking-[0.12em] text-acc">
            <span className="h-1 w-1 rounded-full bg-acc" aria-hidden />
            grade do dia
          </span>
        </div>
        <Suspense
          fallback={
            <div className="space-y-2">
              <div className="skeleton h-14" />
              <div className="skeleton h-14" />
              <div className="skeleton h-14" />
            </div>
          }
        >
          <GamesBoard mode="all" initial={initial} />
        </Suspense>
        <div className="mt-6 mb-4 hairline" />
        <Atalhos />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pb-12">
      {/* ---------- HERO ---------- */}
      <section className="relative overflow-hidden rounded-3xl border border-acc/25 bg-panel px-5 py-10 sm:px-10 sm:py-16">
        {/* brilho neon de fundo */}
        <div
          aria-hidden
          className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-acc/20 blur-[90px]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-28 -right-16 h-64 w-64 rounded-full bg-good/10 blur-[80px]"
        />

        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-acc/40 bg-acc/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-acc">
            <Sparkles className="h-3 w-3" /> a conta aberta · pré-jogo e ao vivo
          </span>

          <h1 className="mt-4 text-3xl font-black leading-[1.05] text-txt sm:text-5xl">
            EV real, sem achismo.
            <br />
            <span className="bg-gradient-to-r from-acc via-acc to-good bg-clip-text text-transparent">
              Mostramos a conta.
            </span>
          </h1>

          <p className="mt-4 max-w-xl text-sm leading-relaxed text-mut sm:text-base">
            Odd é o que a casa cobra. Preço é o que a probabilidade vale — e a diferença é o EV.
            Aqui você vê a odd da Pinnacle, a nossa probabilidade e a fórmula que liga as duas,
            linha por linha. Quando não há dado, a tela diz{' '}
            <span className="font-bold text-txt">sem dados</span>: a gente não preenche o buraco
            com número inventado.
          </p>

          {/* Selo de transparência — só na home deslogada: é argumento de
              método para quem ainda não conhece o produto. */}
          <div className="mt-5">
            <SeloTransparencia variante="hero" comSubtitulo href="/metodologia" />
          </div>

          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <Link
              href="/cadastro"
              className="group inline-flex items-center justify-center gap-2 rounded-full bg-acc px-6 py-3.5 text-sm font-bold text-black shadow-[0_0_28px_-6px] shadow-acc/70 transition-transform hover:scale-[1.02] sm:text-sm"
            >
              Criar conta grátis e ver 1 análise por dia
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/edge"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-line bg-panel2 px-5 py-3.5 text-sm font-bold text-txt transition-colors hover:border-acc/50 hover:text-acc sm:text-sm"
            >
              Ver os picks de hoje e a conta de cada um
            </Link>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-bold text-mut">
            <span className="inline-flex items-center gap-1">
              <Check className="h-3.5 w-3.5 text-good" /> 1 análise grátis por dia, sem cartão
            </span>
            <span className="inline-flex items-center gap-1">
              <Check className="h-3.5 w-3.5 text-good" /> a conta aberta em cada pick
            </span>
            <span className="inline-flex items-center gap-1">
              <Check className="h-3.5 w-3.5 text-good" /> Pinnacle como âncora única
            </span>
            <span className="inline-flex items-center gap-1">
              <Check className="h-3.5 w-3.5 text-good" /> histórico aberto, inclusive o red
            </span>
          </div>
        </div>
      </section>

      {/* ---------- ÂNCORA DO SCREENER ----------
          Atalho leve: o painel pesado vive em /jogos?aba=screener. Aqui é só o
          convite — a Home não carrega nenhuma consulta de histórico. */}
      <Link
        href="/jogos?aba=screener"
        className="mt-4 flex items-center gap-3 rounded-2xl border border-acc/30 bg-panel px-4 py-3 card-hover"
      >
        <span className="text-xl">🔎</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-txt">Ver melhores oportunidades do dia</span>
          <span className="block text-xs text-mut">Screener: filtra os jogos que batem os mercados no histórico recente</span>
        </span>
        <span className="shrink-0 text-xs font-bold text-acc">Abrir →</span>
      </Link>

      {/* ---------- PILARES ---------- */}
      <section className="mt-10">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-txt sm:text-2xl">O que tem dentro</h2>
            <p className="mt-1 text-sm text-mut">Quatro pilares. Todos com o número aberto.</p>
          </div>
          <Link href="/metodologia" className="hidden shrink-0 text-xs font-bold text-acc hover:underline sm:block">
            Como o modelo calcula →
          </Link>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {PILARES.map((p) => {
            const Icon = p.icon;
            return (
              <article
                key={p.titulo}
                className="group rounded-2xl border border-line bg-panel p-4 transition-colors hover:border-acc/40"
              >
                <div className="flex items-center gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-xl border border-acc/30 bg-acc/10 text-acc">
                    <Icon className="h-4 w-4" />
                  </span>
                  <h3 className="text-base font-bold text-txt">{p.titulo}</h3>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-mut">{p.texto}</p>
                <Link
                  href={p.href}
                  className="mt-2.5 inline-flex items-center gap-1 text-xs font-bold text-acc group-hover:gap-1.5"
                >
                  {p.cta} <ArrowRight className="h-3 w-3" />
                </Link>
              </article>
            );
          })}
        </div>
      </section>

      {/* ---------- MÉTODO: HEURÍSTICA x MODELO ---------- */}
      <ComparativoMetodo />

      {/* ---------- AO VIVO ---------- */}
      <section className="mt-10">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-txt sm:text-2xl">Do apito ao apito</h2>
            <p className="mt-1 text-sm text-mut">
              Três recursos que só fazem sentido com o jogo rolando — e que mostram quando
              não têm dado para opinar.
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {AO_VIVO.map((r) => {
            const Icon = r.icon;
            return (
              <article
                key={r.titulo}
                className="group flex flex-col rounded-2xl border border-acc/25 bg-gradient-to-b from-acc/[0.06] to-panel p-4 transition-colors hover:border-acc/50"
              >
                <div className="flex items-center gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-xl border border-acc/30 bg-acc/10 text-acc">
                    <Icon className="h-4 w-4" />
                  </span>
                  <h3 className="text-base font-bold text-txt">{r.titulo}</h3>
                </div>
                <span className="mt-2 w-fit rounded-full border border-acc/30 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-acc">
                  {r.selo}
                </span>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-mut">{r.texto}</p>
                <Link
                  href={r.href}
                  className="mt-2.5 inline-flex items-center gap-1 text-xs font-bold text-acc group-hover:gap-1.5"
                >
                  {r.cta} <ArrowRight className="h-3 w-3" />
                </Link>
              </article>
            );
          })}
        </div>
      </section>

      {/* ---------- COMO FUNCIONA ---------- */}
      <section className="mt-10 rounded-3xl border border-line bg-panel2/60 p-5 sm:p-7">
        <h2 className="text-lg font-bold text-txt sm:text-xl">Como funciona, em três passos</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {PASSOS.map((p, i) => {
            const Icon = p.icon;
            return (
              <div key={p.titulo} className="relative rounded-2xl border border-line bg-panel p-4">
                <span className="absolute right-3 top-3 text-xs font-bold text-line">
                  0{i + 1}
                </span>
                <Icon className="h-4 w-4 text-acc" />
                <h3 className="mt-2 text-sm font-bold text-txt">{p.titulo}</h3>
                <p className="mt-1 text-xs leading-relaxed text-mut">{p.texto}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ---------- CTA FINAL ---------- */}
      <section className="relative mt-10 overflow-hidden rounded-3xl border border-acc/30 bg-gradient-to-br from-acc/15 via-panel to-panel p-6 text-center sm:p-10">
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-0 h-40 w-40 -translate-x-1/2 rounded-full bg-acc/20 blur-[70px]"
        />
        <div className="relative">
          <h2 className="text-xl font-bold text-txt sm:text-3xl">
            Comece com 1 análise grátis por dia
          </h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-mut sm:text-sm">
            Crie sua conta e libere IA Analista, Player Props, Duelos e o Track Record inteiro por 24
            horas. Depois, 1 análise grátis por dia — o contador zera à meia-noite. Sem cartão e sem
            promessa de lucro.
          </p>
          <div className="mt-5 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
            <Link
              href="/cadastro"
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-acc px-6 py-3.5 text-sm font-bold text-black shadow-[0_0_28px_-6px] shadow-acc/70 sm:w-auto sm:text-sm"
            >
              Criar conta grátis <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/edge"
              className="inline-flex w-full items-center justify-center rounded-full border border-line bg-panel px-5 py-3.5 text-sm font-bold text-txt hover:border-acc/50 sm:w-auto sm:text-sm"
            >
              Ver picks de hoje
            </Link>
          </div>

          <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-mut">
            <ShieldCheck className="h-3.5 w-3.5 text-good" />
            Plataforma de análise (18+). Não operamos apostas. Aposte com responsabilidade.
          </p>
        </div>
      </section>
    </div>
  );
}
