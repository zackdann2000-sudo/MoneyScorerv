import Link from "next/link";
import { ArrowRight, CalendarDays, Radar, Scale, Sparkles, Trophy } from "lucide-react";
import ImgRemoto from "@/components/ImgRemoto";
import type { SessionUser } from "@/lib/auth";
import type { TopJogosResumo } from "@/lib/homeDashboard";

/**
 * Home de quem já está logado: os jogos do dia com probabilidade, pick e preço.
 *
 * Server Component de propósito — nada aqui vira JS no cliente. A tabela chega
 * pronta (`montarTopJogos`), então a primeira pintura já tem número: quem tem
 * sessão não vê a landing de vendas nem espera um `fetch` no navegador.
 *
 * Regra de honestidade que vale em todo o app: sem odd publicada não existe EV
 * e a coluna fica "—"; jogo sem análise aparece como "sem análise", nunca com
 * probabilidade inventada.
 */

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

const odd = (v: number | null) => (v == null ? "—" : v.toFixed(2).replace(".", ","));

const numero = (v: number | null, sufixo = "%") => (v == null ? "—" : `${v.toFixed(1).replace(".", ",")}${sufixo}`);

const dataDeHoje = () =>
  new Date().toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    timeZone: "America/Sao_Paulo",
  });

export default function DashboardDia({ user, resumo }: { user: SessionUser; resumo: TopJogosResumo }) {
  const primeiroNome = (user.name || user.email || "").split(/[\s@]/)[0] || "apostador";
  const quota = user.quota;

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-3 pb-10 sm:px-4">
      {/* ---------- cabeçalho ---------- */}
      <header className="rounded-3xl border border-line bg-gradient-to-br from-acc/10 via-panel to-panel p-4 sm:p-6">
        <p className="text-[10px] font-black uppercase tracking-widest text-acc">Seu painel</p>
        <h1 className="mt-1 font-display text-xl font-extrabold leading-tight text-ink sm:text-2xl">
          Olá, {primeiroNome}
        </h1>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-mut">
          <CalendarDays className="h-3.5 w-3.5" aria-hidden />
          <span className="first-letter:uppercase">{dataDeHoje()}</span>
          <span aria-hidden>·</span>
          <span>
            <b className="text-ink">{resumo.total}</b> jogo{resumo.total === 1 ? "" : "s"} na janela
          </span>
          <span aria-hidden>·</span>
          <span>
            <b className="text-ink">{resumo.comValor}</b> com valor
          </span>
        </p>
        <p className="mt-1 text-[9px] leading-snug text-mut/80">
          {quota.ilimitada
            ? "Análises ilimitadas no seu plano."
            : `Análises hoje: ${quota.usado}/${quota.limite}${quota.esgotada ? " — volta amanhã" : ""}.`}{" "}
          Probabilidade e odd são gravadas antes do apito — o histórico é público em Desempenho.
        </p>
      </header>

      {/* ---------- top jogos ---------- */}
      <section className="rounded-2xl border border-line bg-panel">
        <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
          <h2 className="font-display text-[13px] font-black uppercase tracking-wide text-ink">Top jogos de hoje</h2>
          <span className="text-[9px] font-bold uppercase text-mut">prob · pick · odd · ev</span>
        </div>

        {resumo.jogos.length === 0 ? (
          <div className="px-3 py-6 text-center">
            <p className="text-[12px] font-bold text-ink">
              {resumo.demo ? "Nenhum jogo sincronizado agora" : "Nenhum jogo em aberto nesta janela"}
            </p>
            <p className="mx-auto mt-1 max-w-sm text-[10px] leading-snug text-mut">
              {resumo.aviso ??
                "O motor só publica o que tem base: sem histórico recente dos dois times, o jogo não aparece aqui — em vez de aparecer com número inventado."}
            </p>
            <Link
              href="/hub"
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-line bg-panel2 px-3 py-1.5 text-[10px] font-extrabold text-acc"
            >
              Abrir Centro de Jogos <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        ) : (
          <ol className="divide-y divide-line">
            {resumo.jogos.map((j) => (
              <li key={j.id}>
                <Link
                  href={`/hub/${j.id}`}
                  className="flex items-center gap-2 px-3 py-2 transition-colors hover:bg-panel2"
                >
                  <div className="w-11 shrink-0 text-[10px] font-extrabold tabular-nums text-mut">
                    {j.aoVivo ? <span className="text-danger">AO VIVO</span> : hora(j.inicioIso)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[10px] text-mut">
                      {j.liga}
                      {j.pais ? ` · ${j.pais}` : ""}
                    </p>
                    <div className="flex items-center gap-1.5">
                      {j.logoCasa ? (
                        <ImgRemoto src={j.logoCasa} alt="" width={14} height={14} loading="lazy" className="h-3.5 w-3.5 shrink-0 object-contain" />
                      ) : null}
                      <p className="truncate text-[11px] font-bold text-ink">
                        {j.casa} <span className="text-mut">x</span> {j.fora}
                      </p>
                      {j.logoFora ? (
                        <ImgRemoto src={j.logoFora} alt="" width={14} height={14} loading="lazy" className="h-3.5 w-3.5 shrink-0 object-contain" />
                      ) : null}
                      {j.placar && <span className="shrink-0 text-[10px] font-extrabold tabular-nums text-acc">{j.placar}</span>}
                    </div>
                    <p className="truncate text-[10px] font-bold text-mut">
                      {j.pick ?? <span className="text-mut/70">sem análise</span>}
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="font-display text-[15px] font-black leading-none tabular-nums text-acc">{numero(j.prob)}</p>
                    <p className="mt-0.5 text-[9px] font-bold tabular-nums text-mut">
                      odd {odd(j.odd)}
                      {j.ev != null && (
                        <span className={j.ev > 0 ? " text-good" : ""}>
                          {" · "}EV {j.ev > 0 ? "+" : ""}
                          {j.ev.toFixed(1)}
                        </span>
                      )}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ol>
        )}

        <div className="border-t border-line px-3 py-2">
          <p className="text-[9px] leading-snug text-mut/80">
            Probabilidade do modelo (Poisson com xG e peso por recência) e odd da casa. Sem odd publicada não há EV —
            a coluna fica “—”. {resumo.semAnalise > 0 ? `${resumo.semAnalise} jogo(s) sem análise nesta janela.` : ""}
          </p>
        </div>
      </section>

      {/* ---------- atalhos ---------- */}
      <nav className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { href: "/screener", label: "Screener", desc: "filtro por odd, prob e H2H", icon: Radar },
          { href: "/ev", label: "Valor esperado", desc: "só o que tem EV+", icon: Sparkles },
          { href: "/desempenho", label: "Desempenho", desc: "acerto, ROI e CLV", icon: Scale },
          { href: "/hub/classificacao", label: "Classificação", desc: "tabelas das ligas", icon: Trophy },
        ].map((a) => (
          <Link
            key={a.href}
            href={a.href}
            className="rounded-2xl border border-line bg-panel px-3 py-2.5 transition-colors hover:border-acc/50"
          >
            <a.icon className="h-3.5 w-3.5 text-acc" aria-hidden />
            <p className="mt-1 text-[11px] font-extrabold text-ink">{a.label}</p>
            <p className="text-[9px] leading-snug text-mut">{a.desc}</p>
          </Link>
        ))}
      </nav>
    </div>
  );
}
