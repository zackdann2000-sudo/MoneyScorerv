/**
 * COMPARATIVO DE MÉTODO — "Heurística (opinião)" vs "Poisson + Dixon-Coles".
 *
 * Presentacional puro, sem props: as duas colunas são copy estática. Nenhum
 * número de probabilidade aqui — de propósito. O bloco compara CATEGORIAS de
 * método, não um jogo, e por isso não pode envelhecer nem divergir do motor.
 *
 * Se um dia algum valor do motor mudar (RHO, blend de xG), ele está em
 * `src/lib/model.ts` — este arquivo cita o valor só como texto de método.
 * A fonte viva continua sendo `/metodologia`.
 */
import Link from "next/link";
import { ArrowRight, Check, Minus } from "lucide-react";

/** Linhas da coluna "opinião": o que uma chance sem conta publicada oferece. */
const HEURISTICA: readonly { campo: string; valor: string }[] = [
  { campo: "De onde vem a chance", valor: "Mistura de estatística recente, tabela e consenso — pesos não publicados" },
  { campo: "Odd justa", valor: "1 ÷ chance: a inversa da própria premissa" },
  { campo: "Modelo declarado", valor: "Nenhum" },
  { campo: "Intervalo de confiança", valor: "Não existe" },
  { campo: "Você refaz a conta", valor: "Só a divisão final" },
];

/** Linhas da nossa coluna — tudo verificável no código do motor. */
const NOSSO: readonly { campo: string; valor: string }[] = [
  { campo: "De onde vem a chance", valor: "λ montado com gols e xG dos últimos jogos, por time" },
  { campo: "Modelo declarado", valor: "Poisson com ajuste Dixon-Coles (ρ = −0,06)" },
  { campo: "Odd justa", valor: "Derivada da probabilidade do modelo, com intervalo" },
  { campo: "Confiança do número", valor: "Wilson + TRUST 0/10, com aviso de amostra pequena" },
  { campo: "Você refaz a conta", valor: "Sim: Confira a conta abre linha por linha" },
];

function Coluna({
  titulo,
  kicker,
  linhas,
  destaque,
}: {
  titulo: string;
  kicker: string;
  linhas: readonly { campo: string; valor: string }[];
  destaque?: boolean;
}) {
  return (
    <article
      className={
        destaque
          ? "rounded-2xl border border-acc/45 bg-gradient-to-b from-acc/[0.08] to-panel p-4"
          : "rounded-2xl border border-line bg-panel p-4"
      }
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className={`text-[10px] font-black uppercase tracking-[0.12em] ${destaque ? "text-acc" : "text-mut"}`}>
            {kicker}
          </p>
          <h3 className={`mt-1 text-base font-bold leading-tight ${destaque ? "text-txt" : "text-txt/80"}`}>
            {titulo}
          </h3>
        </div>
        <span
          className={
            destaque
              ? "grid h-7 w-7 shrink-0 place-items-center rounded-full border border-acc/40 bg-acc/15 text-acc"
              : "grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line bg-panel2 text-mut"
          }
          aria-hidden
        >
          {destaque ? <Check className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
        </span>
      </div>

      <dl className="mt-3 space-y-2">
        {linhas.map((l) => (
          <div key={l.campo} className="border-t border-line pt-2 first:border-0 first:pt-0">
            <dt className="text-[10px] font-bold uppercase tracking-wide text-mut">{l.campo}</dt>
            <dd className={`mt-0.5 text-[12px] leading-snug ${destaque ? "text-txt" : "text-mut"}`}>
              {l.valor}
            </dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

export default function ComparativoMetodo() {
  return (
    <section className="mt-10" aria-labelledby="metodo-titulo">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 id="metodo-titulo" className="text-xl font-bold text-txt sm:text-2xl">
            Chance estimada não é chute com nome bonito
          </h2>
          <p className="mt-1 text-sm text-mut">
            Dois jeitos de chegar em 68%. Só um deles você consegue refazer.
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Coluna
          kicker="Heurística"
          titulo="Opinião com número na frente"
          linhas={HEURISTICA}
        />
        <Coluna
          kicker="Matemática"
          titulo="Poisson + Dixon-Coles"
          linhas={NOSSO}
          destaque
        />
      </div>

      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] leading-relaxed text-mut">
        <span>
          A odd justa é a inversa da probabilidade. A pergunta que sobra é sempre a mesma: de onde
          veio a probabilidade?
        </span>
        <Link
          href="/metodologia"
          className="inline-flex items-center gap-1 font-bold text-acc hover:underline"
        >
          Ver o cálculo inteiro <ArrowRight className="h-3 w-3" />
        </Link>
      </p>
    </section>
  );
}
