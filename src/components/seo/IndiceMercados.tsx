import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { caminhoMercado } from "@/lib/seoMercados";
import type { IndiceDados } from "@/lib/seoMercadoMontagem";

/**
 * Índice de `/palpite-futebol-{data}` — os mercados daquela data.
 *
 * Existe por dois motivos: é a porta de entrada de quem busca "palpites de hoje
 * por mercado" e distribui link interno para as folhas (página órfã demora a
 * ser indexada). Não repete número de folha: mostra a COBERTURA de cada mercado,
 * que é o que o leitor precisa para escolher onde clicar.
 */

const SETE = [
  { slug: "hoje", rotulo: "hoje" },
  { slug: "amanha", rotulo: "amanhã" },
  { slug: "ontem", rotulo: "ontem" },
];

export default function IndiceMercados({ indice }: { indice: IndiceDados }) {
  const { janela, itens, totalJogos } = indice;
  const publicados = itens;
  const outras = SETE.filter((j) => j.slug !== janela.slug);

  return (
    <article className="mx-auto max-w-3xl px-3 pb-10 sm:px-4">
      <nav aria-label="Você está aqui" className="flex items-center gap-1 pt-3 text-[10px] text-mut">
        <Link href="/palpites" className="hover:text-acc">Palpites</Link>
        <span aria-hidden>›</span>
        <span className="font-bold text-ink">Mercados de {janela.rotulo}</span>
      </nav>

      <header className="mt-2">
        <h1 className="font-display text-2xl font-extrabold uppercase leading-tight text-ink">
          Palpites de {janela.rotulo} por mercado
        </h1>
        <p className="mt-1 text-[11px] leading-relaxed text-mut">
          <strong className="text-ink">{totalJogos}</strong> jogo{totalJogos === 1 ? "" : "s"} na janela com análise do
          modelo. Escolha o mercado: cada página lista os jogos com maior probabilidade, a odd da casa e o valor
          esperado quando existe preço.
        </p>
      </header>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {publicados.map((i) => {
          const vazio = i.jogos === 0;
          return (
            <Link
              key={i.mercado.slug}
              href={caminhoMercado(janela, i.mercado)}
              className={`group rounded-2xl border p-3 transition-colors ${
                vazio ? "border-line bg-panel/60" : "border-line bg-panel hover:border-acc/50"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-display text-[13px] font-extrabold uppercase leading-tight text-ink">
                  {i.mercado.rotulo}
                </p>
                <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mut transition-colors group-hover:text-acc" />
              </div>
              <p className="mt-1 text-[10px] font-bold tabular-nums text-mut">
                {vazio ? "sem jogo acima do piso" : `${i.jogos} jogo${i.jogos === 1 ? "" : "s"} · ${i.ligas} liga${i.ligas === 1 ? "" : "s"}`}
              </p>
              {!vazio && !i.indexavel && (
                <p className="mt-0.5 text-[9px] leading-snug text-mut/70">{i.motivos.join(" · ")}</p>
              )}
            </Link>
          );
        })}
      </div>

      <nav className="mt-4 space-y-2" aria-label="Continue navegando">
        <div>
          <p className="text-[9px] font-black uppercase tracking-widest text-mut">Mesma lista em outra data</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {outras.map((j) => (
              <Link
                key={j.slug}
                href={`/palpite-futebol-${j.slug}`}
                className="rounded-full border border-line bg-panel px-2.5 py-1 text-[10px] font-bold text-mut hover:border-acc/50 hover:text-acc"
              >
                mercados de {j.rotulo}
              </Link>
            ))}
            <Link
              href="/palpites"
              className="rounded-full border border-acc/40 bg-acc/10 px-2.5 py-1 text-[10px] font-extrabold text-acc"
            >
              análise por liga
            </Link>
          </div>
        </div>
      </nav>

      <p className="mt-5 text-center text-[9px] text-mut/60">
        Jogo responsável: conteúdo informativo, sem garantia de resultado. Proibido para menores de 18 anos.
      </p>
    </article>
  );
}
