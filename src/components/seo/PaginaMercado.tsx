import Link from "next/link";
import { ArrowRight, CheckCircle2, MinusCircle, XCircle } from "lucide-react";
import ImgRemoto from "@/components/ImgRemoto";
import { caminhoDaLiga, ligaPorHubSlug } from "@/lib/seoLigas";
import { caminhoIndice, caminhoMercado, diaMes, mercadosAtivos } from "@/lib/seoMercados";
import type { MercadoDados } from "@/lib/seoMercadoMontagem";

/**
 * Corpo de `/palpite-futebol-{data}/{mercado}` — Server Component.
 *
 * Três regras que valem em cada linha desta página:
 *  1. número sem procedência não aparece: a coluna de odd/EV fica "—" quando a
 *     casa não cotou, e o jogo só entra acima do piso do catálogo;
 *  2. `ontem` mostra o resultado REAL (verde/vermelho/cinza) — é a auditoria,
 *     não uma previsão reciclada;
 *  3. toda página linka para os outros mercados da mesma data e para a análise
 *     por liga, que é onde mora a intenção oposta (evita canibalização).
 */

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

const odd = (v: number | null) => (v == null ? "—" : v.toFixed(2).replace(".", ","));

const numero = (v: number | null) => (v == null ? "—" : `${v.toFixed(1).replace(".", ",")}%`);

function Selo({ resultado }: { resultado: MercadoDados["jogos"][number]["resultado"] }) {
  if (resultado === "green") {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-good/15 px-1.5 py-0.5 text-[8px] font-black uppercase text-good">
        <CheckCircle2 className="h-2.5 w-2.5" /> green
      </span>
    );
  }
  if (resultado === "red") {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-danger/15 px-1.5 py-0.5 text-[8px] font-black uppercase text-danger">
        <XCircle className="h-2.5 w-2.5" /> red
      </span>
    );
  }
  if (resultado === "void") {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-line px-1.5 py-0.5 text-[8px] font-black uppercase text-mut">
        <MinusCircle className="h-2.5 w-2.5" /> sem contagem
      </span>
    );
  }
  return null;
}

export default function PaginaMercado({ dados }: { dados: MercadoDados }) {
  const { mercado, janela, jogos, ligas, cobertura, porta, atualizadoEm } = dados;
  const indice = caminhoIndice(janela);
  const outrosMercados = mercadosAtivos().filter((m) => m.slug !== mercado.slug);
  const outrasJanelas = [
    { slug: "hoje", rotulo: "hoje" },
    { slug: "amanha", rotulo: "amanhã" },
    { slug: "ontem", rotulo: "ontem" },
  ].filter((j) => j.slug !== janela.slug);

  const ligasComPagina = ligas
    .map((l) => ({ nome: l.nome, liga: ligaPorHubSlug(l.slug) }))
    .filter((l): l is { nome: string; liga: NonNullable<ReturnType<typeof ligaPorHubSlug>> } => !!l.liga);

  return (
    <article className="mx-auto max-w-3xl px-3 pb-10 sm:px-4">
      {/* ---------- cabeçalho ---------- */}
      <nav aria-label="Você está aqui" className="flex flex-wrap items-center gap-1 pt-3 text-[10px] text-mut">
        <Link href="/palpites" className="hover:text-acc">Palpites</Link>
        <span aria-hidden>›</span>
        <Link href={indice} className="hover:text-acc">Mercados de {janela.rotulo}</Link>
        <span aria-hidden>›</span>
        <span className="truncate font-bold text-ink">{mercado.rotulo}</span>
      </nav>

      <header className="mt-2">
        <h1 className="font-display text-2xl font-extrabold uppercase leading-tight text-ink">
          {mercado.familia === "valor" ? "Melhores dicas" : mercado.rotulo.replace(/^Gols: /, "")} de {janela.rotulo}
        </h1>
        <p className="mt-1 text-[11px] leading-relaxed text-mut">
          {mercado.familia === "valor"
            ? "Picks escolhidos por valor esperado"
            : `Probabilidade do modelo para ${mercado.rotulo.toLowerCase()}`}{" "}
          — <strong className="text-ink">{cobertura.jogos}</strong> jogo{cobertura.jogos === 1 ? "" : "s"} em{" "}
          <strong className="text-ink">{cobertura.ligas}</strong> liga{cobertura.ligas === 1 ? "" : "s"}.
          {janela.mostraResultado ? " Resultado real de cada linha, não previsão." : " Números gravados antes do apito."}
        </p>
        {janela.mostraResultado && (
          <p className="mt-1 text-[10px] text-mut/80">
            Green = a seleção mostrada aconteceu. Red = não aconteceu. Sem contagem = jogo adiado ou linha não liquidável.
          </p>
        )}
      </header>

      {/* aviso de base curta: a página existe, mas não pede indexação */}
      {!porta.indexavel && (
        <p className="mt-3 rounded-lg border border-warn/30 bg-warn/10 px-2.5 py-2 text-[10px] leading-snug text-warn">
          Base curta para esta data ({porta.motivos.join(" · ")}). A lista abaixo é tudo o que existe — não completamos
          com jogo sem análise.
        </p>
      )}

      {/* ---------- tabela ---------- */}
      {jogos.length === 0 ? (
        <section className="mt-3 rounded-2xl border border-line bg-panel p-4">
          <p className="text-[12px] font-bold text-ink">
            {janela.mostraResultado ? "Nenhum jogo liquidado nesta data" : "Nenhum jogo passou o piso deste mercado"}
          </p>
          <p className="mt-1 text-[10px] leading-snug text-mut">
            O motor só publica o que tem base: sem histórico recente dos dois times, o jogo não aparece — em vez de
            aparecer com número inventado. Veja os outros mercados de {janela.rotulo} ou a análise por liga.
          </p>
        </section>
      ) : (
        <ol className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-panel">
          {jogos.map((j) => {
            const liga = ligaPorHubSlug(j.ligaSlug);
            return (
              <li key={j.fixtureId}>
                <div className="flex items-center gap-2 px-3 py-2.5">
                  <div className="w-10 shrink-0 text-[10px] font-extrabold tabular-nums text-mut">
                    {j.placar ?? hora(j.inicio)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 text-[9px] text-mut">
                      <span className="truncate font-bold uppercase">{j.liga}</span>
                      {j.pais ? <span className="hidden sm:inline">· {j.pais}</span> : null}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {j.logoCasa ? (
                        <ImgRemoto src={j.logoCasa} alt="" width={14} height={14} loading="lazy" className="h-3.5 w-3.5 shrink-0 object-contain" />
                      ) : null}
                      <p className="truncate text-[12px] font-bold text-ink">
                        {j.casa} <span className="text-mut">x</span> {j.fora}
                      </p>
                      {j.logoFora ? (
                        <ImgRemoto src={j.logoFora} alt="" width={14} height={14} loading="lazy" className="h-3.5 w-3.5 shrink-0 object-contain" />
                      ) : null}
                    </div>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-[10px] font-bold text-mut">
                      <span className="text-acc">{j.sel}</span>
                      {j.probOposta != null && <span className="text-mut/70">· contrário {numero(j.probOposta)}</span>}
                      <Selo resultado={j.resultado} />
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="font-display text-[15px] font-black leading-none tabular-nums text-ink">{numero(j.prob)}</p>
                    <p className="mt-0.5 text-[9px] font-bold tabular-nums text-mut">
                      odd {odd(j.odd)}
                      {j.ev != null && (
                        <span className={j.ev > 0 ? " text-good" : ""}>
                          {" · "}EV {j.ev > 0 ? "+" : ""}
                          {j.ev.toFixed(1)}%
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2 px-3 pb-2">
                  <Link href={`/hub/${j.fixtureId}`} className="text-[9px] font-extrabold text-acc hover:underline">
                    abrir jogo →
                  </Link>
                  {liga && (
                    <Link href={caminhoDaLiga(liga)} className="text-[9px] font-bold text-mut hover:text-acc">
                      análise da {liga.nome}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {/* ---------- como o número é calculado ---------- */}
      <section className="mt-4 space-y-2 rounded-2xl border border-line bg-panel p-3">
        <h2 className="font-display text-[12px] font-black uppercase tracking-wide text-ink">
          Como este número é calculado
        </h2>
        <p className="text-[11px] leading-relaxed text-mut">{mercado.metodologia}</p>
        <p className="rounded-lg border border-line/70 bg-panel2 px-2.5 py-2 text-[10px] leading-snug text-mut">
          <strong className="text-ink">O que esta página não promete:</strong> {mercado.limite}
        </p>
        <p className="text-[9px] leading-snug text-mut/70">
          Histórico público de acerto e ROI em{" "}
          <Link href="/desempenho" className="font-bold text-acc hover:underline">Desempenho</Link>.
          {atualizadoEm ? ` Análises gravadas em ${new Date(atualizadoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" })}.` : ""}
        </p>
      </section>

      {/* ---------- perguntas frequentes ---------- */}
      <section className="mt-4 space-y-2">
        <h2 className="font-display text-[12px] font-black uppercase tracking-wide text-ink">Perguntas frequentes</h2>
        <dl className="space-y-2">
          {mercado.faq.map((f) => (
            <div key={f.pergunta} className="rounded-xl border border-line bg-panel px-3 py-2">
              <dt className="text-[11px] font-extrabold text-ink">{f.pergunta}</dt>
              <dd className="mt-1 text-[10px] leading-relaxed text-mut">{f.resposta}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ---------- links internos ---------- */}
      <nav className="mt-4 space-y-3" aria-label="Continue navegando">
        <div>
          <p className="text-[9px] font-black uppercase tracking-widest text-mut">Outros mercados de {janela.rotulo}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Link href={indice} className="rounded-full border border-acc/40 bg-acc/10 px-2.5 py-1 text-[10px] font-extrabold text-acc">
              ver todos
            </Link>
            {outrosMercados.map((m) => (
              <Link
                key={m.slug}
                href={caminhoMercado(janela, m)}
                className="rounded-full border border-line bg-panel px-2.5 py-1 text-[10px] font-bold text-mut hover:border-acc/50 hover:text-acc"
              >
                {m.rotuloCurto}
              </Link>
            ))}
          </div>
        </div>

        <div>
          <p className="text-[9px] font-black uppercase tracking-widest text-mut">Este mercado em outra data</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {outrasJanelas.map((j) => (
              <Link
                key={j.slug}
                href={`/palpite-futebol-${j.slug}/${mercado.slug}`}
                className="rounded-full border border-line bg-panel px-2.5 py-1 text-[10px] font-bold text-mut hover:border-acc/50 hover:text-acc"
              >
                {mercado.rotuloCurto} {j.rotulo}
              </Link>
            ))}
          </div>
        </div>

        {ligasComPagina.length > 0 && (
          <div>
            <p className="text-[9px] font-black uppercase tracking-widest text-mut">Análise completa por liga</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {ligasComPagina.slice(0, 8).map((l) => (
                <Link
                  key={l.liga.slug}
                  href={caminhoDaLiga(l.liga!)}
                  className="rounded-full border border-line bg-panel px-2.5 py-1 text-[10px] font-bold text-mut hover:border-acc/50 hover:text-acc"
                >
                  {l.liga.nome}
                </Link>
              ))}
            </div>
          </div>
        )}
      </nav>

      <p className="mt-5 text-center text-[9px] text-mut/60">
        Jogo responsável: conteúdo informativo, sem garantia de resultado. Proibido para menores de 18 anos.
      </p>
      <p className="mt-1 text-center text-[9px] text-mut/50">
        {diaMes(dados.data)} · probabilidade estimada, não certeza.{" "}
        <Link href="/metodologia" className="underline decoration-dotted">Como o modelo funciona</Link>
      </p>
    </article>
  );
}
