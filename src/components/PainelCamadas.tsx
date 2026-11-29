/**
 * PAINEL DE CAMADAS — a mesma partida lida por cinco caminhos independentes.
 *
 * Presentacional puro: recebe o `PainelCamadas` já calculado por
 * `lib/camadas.ts` (que é puro e testado) e desenha. Nenhuma conta de
 * probabilidade acontece aqui — se um número está na tela, ele veio do módulo.
 *
 * ## O que a tela tem que deixar claro
 *
 *  1. **Concordância não é probabilidade.** "4 de 5 camadas apontam o mandante"
 *     é uma CONTAGEM. A probabilidade é a média das cinco, mostrada ao lado,
 *     com o aviso escrito.
 *  2. **Camada sem dado aparece.** Ela fica na lista com o motivo ("a Pinnacle
 *     não cotou"), em vez de sumir. Painel que esconde a camada ausente vira
 *     "5 de 5" que na verdade era 3 de 3.
 *  3. **Divergência é informação, não ruído.** Quando as camadas concordam no
 *     lado mas discordam na força, o rodapé diz o tamanho do espalhamento.
 */

import type { Camada, Lado, PainelCamadas as Painel } from "@/lib/camadas";

const ROTULO_LADO: Record<Lado, string> = { home: "casa", draw: "empate", away: "fora" };

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const pct1 = (v: number): string => `${(v * 100).toFixed(1)}%`;

function nomeDoLado(lado: Lado, nomes: { home: string; away: string }): string {
  if (lado === "home") return nomes.home;
  if (lado === "away") return nomes.away;
  return "empate";
}

/** Barra fina de 3 seguimentos (casa / empate / fora). */
function Barra({ probs, destaque }: { probs: { home: number; draw: number; away: number }; destaque: Lado }) {
  const seg = [
    { lado: "home" as Lado, v: probs.home, cor: "bg-home" },
    { lado: "draw" as Lado, v: probs.draw, cor: "bg-mut" },
    { lado: "away" as Lado, v: probs.away, cor: "bg-away" },
  ];
  return (
    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-line/60" aria-hidden="true">
      {seg.map((s) => (
        <div
          key={s.lado}
          className={`${s.cor} ${s.lado === destaque ? "opacity-100" : "opacity-45"}`}
          style={{ width: `${Math.max(0, Math.min(100, s.v * 100))}%` }}
        />
      ))}
    </div>
  );
}

function LinhaCamada({ c, nomes, ladoConsenso }: { c: Camada; nomes: { home: string; away: string }; ladoConsenso: Lado | null }) {
  const concorda = c.disponivel && c.pick != null && c.pick === ladoConsenso;

  return (
    <li className={`rounded-xl border px-2.5 py-2 ${concorda ? "border-acc/40 bg-acc/[0.06]" : "border-line bg-panel2/60"}`}>
      <div className="flex items-center gap-2">
        <span
          className={`flex h-6 w-7 shrink-0 items-center justify-center rounded-md text-[10px] font-black ${
            c.disponivel ? "bg-acc/20 text-acc" : "bg-line/60 text-mut"
          }`}
          title={c.descricao}
        >
          {c.sigla}
        </span>

        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-bold text-ink">{c.rotulo}</p>
          {c.disponivel && c.pick ? (
            <p className="truncate text-[9px] text-mut">
              aponta {nomeDoLado(c.pick, nomes)}
              {c.lambda ? ` · λ ${c.lambda.home.toFixed(2)}–${c.lambda.away.toFixed(2)}` : " · sem margem"}
            </p>
          ) : (
            <p className="truncate text-[9px] text-warn">{c.motivo ?? "sem dado"}</p>
          )}
        </div>

        {c.disponivel && c.probs ? (
          <div className="w-[104px] shrink-0 text-right">
            <p className="text-[10px] font-bold tabular-nums text-ink">
              {pct(c.probs[c.pick ?? "home"])}
            </p>
            <p className="text-[8px] tabular-nums text-mut">
              {pct(c.probs.home)} · {pct(c.probs.draw)} · {pct(c.probs.away)}
            </p>
          </div>
        ) : (
          <span className="shrink-0 rounded-md bg-line/50 px-1.5 py-0.5 text-[9px] font-bold text-mut">fora</span>
        )}
      </div>

      {c.disponivel && c.probs && (
        <div className="mt-1.5">
          <Barra probs={c.probs} destaque={c.pick ?? "home"} />
        </div>
      )}
    </li>
  );
}

export default function PainelCamadas({
  painel,
  nomes,
}: {
  painel: Painel;
  nomes: { home: string; away: string };
}) {
  const { camadas, consenso } = painel;
  const ok = consenso.status === "ok";
  const confCor = consenso.confianca >= 0.55 ? "text-acc" : consenso.confianca >= 0.4 ? "text-warn" : "text-danger";

  return (
    <section className="rounded-2xl border border-line bg-gradient-to-br from-acc/[0.08] via-panel to-panel p-3">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-[13px] font-black uppercase tracking-wide text-ink">Painel de camadas</h2>
          <p className="text-[9px] text-mut">
            {nomes.home} × {nomes.away} · cinco leituras independentes, média = consenso
          </p>
        </div>
        <span className="shrink-0 rounded-md bg-panel2 px-1.5 py-0.5 text-[9px] font-bold text-mut">
          {consenso.total}/{camadas.length} com dado
        </span>
      </div>

      {/* Consenso: o número que a tela publica */}
      {ok ? (
        <div className="mb-2 rounded-xl border border-acc/30 bg-panel/70 px-2.5 py-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[9px] font-black uppercase tracking-wide text-acc">Consenso das camadas</p>
            <p className={`text-[11px] font-black tabular-nums ${confCor}`}>{pct1(consenso.confianca)}</p>
          </div>
          <p className="mt-0.5 text-[13px] font-extrabold leading-tight text-ink">
            {consenso.pick === "draw" ? "Empate" : nomeDoLado(consenso.pick, nomes)}
          </p>
          <div className="mt-1.5">
            <Barra probs={consenso.probs} destaque={consenso.pick} />
          </div>
          <div className="mt-1 flex items-center justify-between text-[9px] tabular-nums text-mut">
            <span>casa {pct(consenso.probs.home)}</span>
            <span>empate {pct(consenso.probs.draw)}</span>
            <span>fora {pct(consenso.probs.away)}</span>
          </div>
          <p className="mt-1.5 rounded-lg bg-acc/10 px-2 py-1 text-[10px] font-bold text-acc">
            {consenso.selo}
          </p>
        </div>
      ) : (
        <div className="mb-2 rounded-xl border border-warn/40 bg-warn/10 px-2.5 py-2">
          <p className="text-[11px] font-bold text-warn">{consenso.selo}</p>
          <p className="mt-0.5 text-[9px] leading-snug text-mut">
            Sem pelo menos 3 camadas com dado não publicamos média: consenso de duas leituras
            não é evidência, é média de dois números.
          </p>
        </div>
      )}

      {/* As cinco linhas, sempre na mesma ordem */}
      <ul className="space-y-1.5">
        {camadas.map((c) => (
          <LinhaCamada key={c.key} c={c} nomes={nomes} ladoConsenso={ok ? consenso.pick : null} />
        ))}
      </ul>

      {ok && (
        <div className="mt-2 space-y-1 border-t border-line/60 pt-2 text-[9px] leading-snug text-mut">
          <p>
            <strong className="text-ink">Concordância não é probabilidade:</strong> “{consenso.selo}” conta
            camadas; a chance publicada ({pct1(consenso.confianca)}) é a média das cinco.
          </p>
          {consenso.divergencia >= 5 && (
            <p>
              As camadas <strong className="text-ink">concordam no lado, não na força</strong>: para o
              mesmo desfecho elas vão de {pct1(consenso.faixaForca.min)} a {pct1(consenso.faixaForca.max)}{" "}
              ({consenso.divergencia.toFixed(1)} p.p. de espalhamento), enquanto a média publica{" "}
              {pct1(consenso.confianca)}.
            </p>
          )}
          {consenso.oposicao && consenso.oposicao.prob >= 0.25 && (
            <p>
              O risco do painel é {nomeDoLado(consenso.oposicao.lado, nomes)}, que a camada{" "}
              <strong className="text-ink">{consenso.oposicao.rotulo}</strong> vê em{" "}
              {pct(consenso.oposicao.prob)}.
            </p>
          )}
          <p className="text-mut/80">
            Peso igual entre as camadas. Nenhuma camada vê a resposta da outra — quando todas
            concordam, o palpite é mais firme; quando divergem, a divergência é o aviso.
          </p>
        </div>
      )}
    </section>
  );
}

export { ROTULO_LADO };
