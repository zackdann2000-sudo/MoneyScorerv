"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  Bell,
  Check,
  ChevronLeft,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";

/**
 * Onboarding pós-cadastro — 4 telas, uma vez por navegador.
 *
 * Por que modal e não rota:
 * o cadastro termina em `router.push("/")`, que redireciona para /jogos. Uma
 * rota /onboarding precisaria de redirect extra e poderia ser pulada por link
 * direto. O modal aparece em qualquer entrada (primeiro login, retorno no mesmo
 * aparelho com conta nova) sem mudar o fluxo de navegação.
 *
 * FLAG: `gs_onboarding_v4` no localStorage. Gravamos em "Começar a usar" E em
 * "Pular" — quem pulou também não quer ver de novo. A chave é versionada
 * quando o conteúdo muda de propósito, para reexibir uma vez:
 *   v3 → acesso 24h, EV da Pinnacle, Combo IA e alertas
 *   v4 → como LER os números: TRUST (0–10), Estrelas (1–5) e EV (casa vs justa)
 *
 * Não renderiza nada até saber o resultado do localStorage: evita flash do
 * overlay para quem já viu.
 */

export const ONBOARDING_KEY = "gs_onboarding_v4";

/** Rotas onde o tutorial nunca deve cobrir a tela. */
const ROTAS_IGNORADAS = ["/login", "/cadastro"];

type Tela = {
  icone: typeof Target;
  etiqueta: string;
  titulo: string;
  texto: string;
  /** Bullets curtos — o que a pessoa ganha, não como o código funciona. */
  pontos: string[];
  /** Atalho para ver o recurso na prática. */
  acao: { label: string; href: string };
};

const TELAS: Tela[] = [
  {
    icone: Sparkles,
    etiqueta: "Tela 1 de 4",
    titulo: "Bem-vindo — como ler os números",
    texto:
      "Cada jogo traz a probabilidade do nosso modelo (Poisson + forma recente + H2H). Em cima dela existem três leituras que ajudam a decidir rápido: o TRUST, as Estrelas e o EV. Este guia leva 40 segundos.",
    pontos: [
      "Probabilidade é a chance calculada do evento — 62% significa 62 em 100 na média, não 'garantido'.",
      "TRUST resume a qualidade do pick em uma nota de 0 a 10.",
      "Estrelas traduzem o TRUST em 1 a 5 estrelas para bater o olho.",
      "EV mostra onde a odd da casa paga mais do que o modelo acha justo.",
    ],
    acao: { label: "Ver as oportunidades de hoje", href: "/palpites-ia" },
  },
  {
    icone: Target,
    etiqueta: "Tela 2 de 4",
    titulo: "TRUST: a nota de confiança (0 a 10)",
    texto:
      "O TRUST combina três coisas do próprio pick: a probabilidade do modelo (peso 45%), o EV (35%) e o tamanho da amostra (20%). Não é um número novo — é a leitura rápida do que já foi calculado.",
    pontos: [
      "Excelente (≥ 8): modelo e valor alinhados, com amostra decente.",
      "Boa (6 a 8): número sólido, com alguma ressalva.",
      "Cautela (< 6): pick frágil — EV baixo, probabilidade morna ou poucos jogos.",
      "Amostra abaixo de 5 jogos derruba a nota de propósito: pouco histórico é palpite, não estatística.",
    ],
    acao: { label: "Ver o TRUST em ação", href: "/oportunidades" },
  },
  {
    icone: Star,
    etiqueta: "Tela 3 de 4",
    titulo: "Estrelas: o TRUST em 1 olhada",
    texto:
      "As estrelas são a mesma nota do TRUST, só que em escala visual de 1 a 5. Servem para comparar picks de relance, sem ler número por número.",
    pontos: [
      "★★★★★ = TRUST 8,0 ou mais — confiança máxima.",
      "★★★★ = TRUST 7,0 a 7,9 — confiança alta.",
      "★★★ = TRUST 6,0 a 6,9 — confiança boa.",
      "★★ (4,0–5,9) e ★ (< 4,0) pedem cautela: reveja antes de apostar.",
    ],
    acao: { label: "Ver os destaques do dia", href: "/palpites-ia" },
  },
  {
    icone: TrendingUp,
    etiqueta: "Tela 4 de 4",
    titulo: "EV: onde a odd paga mais que o justo",
    texto:
      "EV (valor esperado) é a diferença entre o que o modelo calcula e o que a odd paga. Quando a casa paga acima da 'odd justa' (sem a comissão dela), há valor — mas valor positivo não é garantia de acerto.",
    pontos: [
      "Compara a odd da casa com a odd justa (de-vig): +% verde = a casa paga mais do que o preço justo.",
      "EV só aparece quando há odd de referência real. Sem cotação, mostramos só a probabilidade — nunca um EV inventado.",
      "Edite contextos e filtre por mercado, Casa/Fora e linha para achar o seu cenário.",
    ],
    acao: { label: "Abrir o validador de banca", href: "/validador" },
  },
];

/** Marca em memória: se o localStorage estiver bloqueado, não repetimos o overlay
 *  a cada troca de rota na mesma sessão. */
let jaMostradoNestaSessao = false;

const semInscricao = () => () => {};

/** Lê a flag sem quebrar quando o storage está bloqueado. */
function lerVisto(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_KEY) !== null;
  } catch {
    return jaMostradoNestaSessao;
  }
}

export default function Onboarding() {
  const { user } = useApp();
  const path = usePathname();
  const [passo, setPasso] = useState(0);
  const [fechado, setFechado] = useState(false);

  /* `useSyncExternalStore` evita setState dentro de effect (regra do React 19) e
     resolve a hidratação: no servidor devolvemos "já visto" (nada renderiza) e
     o cliente corrige logo após montar. Como só nós escrevemos a flag, não há
     necessidade de subscribe. */
  const visto = useSyncExternalStore(semInscricao, lerVisto, () => true);

  const rotaIgnorada = ROTAS_IGNORADAS.some((r) => path === r || path.startsWith(`${r}/`));
  const aberto = Boolean(user) && !visto && !fechado && !rotaIgnorada;

  const concluir = () => {
    jaMostradoNestaSessao = true;
    try {
      localStorage.setItem(ONBOARDING_KEY, new Date().toISOString());
    } catch {
      /* sem storage: fecha mesmo assim, só não lembra na próxima visita */
    }
    setFechado(true);
  };

  if (!aberto) return null;

  const tela = TELAS[passo];
  const Icone = tela.icone;
  const ultimo = passo === TELAS.length - 1;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-titulo"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-line bg-panel shadow-2xl">
        {/* topo: progresso + fechar */}
        <div className="flex items-center gap-2 px-4 pt-4">
          <div className="flex flex-1 items-center gap-1.5" aria-hidden>
            {TELAS.map((_, i) => (
              <span
                key={i}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  i <= passo ? "bg-acc" : "bg-line"
                }`}
              />
            ))}
          </div>
          <button
            onClick={concluir}
            aria-label="Fechar tutorial"
            className="w-9 h-9 -mr-1 flex items-center justify-center rounded-full text-mut hover:text-ink"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-5 pb-5 pt-3 sm:px-6">
          <div className="flex items-center gap-2">
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-acc/30 bg-acc/10 text-acc">
              <Icone className="h-5 w-5" />
            </span>
            <p className="text-[10px] font-black uppercase tracking-widest text-acc">
              {tela.etiqueta}
            </p>
          </div>

          <h2 id="onboarding-titulo" className="mt-3 text-balance break-words text-xl font-black leading-tight text-ink sm:text-2xl">
            {tela.titulo}
          </h2>
          <p className="mt-2 break-words text-[12px] leading-relaxed text-mut [overflow-wrap:anywhere] sm:text-[13px]">
            {tela.texto}
          </p>

          <ul className="mt-3 space-y-2">
            {tela.pontos.map((p) => (
              <li key={p} className="flex items-start gap-2 text-[11px] leading-snug text-ink sm:text-[12px]">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-good" />
                {/* min-w-0 no filho: sem isso, o flex item não encolhe abaixo do
                    conteúdo e uma palavra longa (ex.: “Placar/estatística”) estoura
                    a tela de 320px em vez de quebrar. */}
                <span className="min-w-0 flex-1 break-words [overflow-wrap:anywhere]">{p}</span>
              </li>
            ))}
          </ul>

          <Link
            href={tela.acao.href}
            onClick={concluir}
            className="mt-3 inline-flex max-w-full items-center gap-1 break-words text-left text-[11px] font-black text-acc hover:underline"
          >
            {tela.acao.label} <ArrowRight className="h-3 w-3" />
          </Link>

          {/* rodapé */}
          <div className="mt-5 flex items-center gap-2">
            {passo > 0 ? (
              <button
                onClick={() => setPasso((p) => p - 1)}
                className="inline-flex h-11 items-center justify-center gap-1 rounded-xl border border-line bg-panel2 px-4 text-[12px] font-bold text-ink"
              >
                <ChevronLeft size={14} /> Voltar
              </button>
            ) : (
              <button
                onClick={concluir}
                className="h-11 px-3 text-[12px] font-bold text-mut hover:text-ink"
              >
                Pular
              </button>
            )}

            <button
              onClick={() => (ultimo ? concluir() : setPasso((p) => p + 1))}
              className="ml-auto inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-acc px-4 text-[13px] font-black text-black sm:flex-none sm:px-6"
            >
              {ultimo ? "Começar a usar" : "Próximo"}
              <ArrowRight size={15} />
            </button>
          </div>

          <p className="mt-3 text-center text-[10px] font-bold text-mut">
            <Bell className="mr-1 inline h-3 w-3 text-acc" />
            Análise esportiva (18+). Sem promessa de lucro — o histórico mostra o que deu certo e o que não deu.
          </p>
        </div>
      </div>
    </div>
  );
}
