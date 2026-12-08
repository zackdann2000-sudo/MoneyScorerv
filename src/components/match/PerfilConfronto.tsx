"use client";
import { useEffect, useState } from "react";
import { Crest } from "@/components/ui";
import { NOME_FONTE, type GrupoPerfil, type LadoMetrica, type PerfilConfronto, type ResolucaoMetrica } from "@/lib/perfilConfronto";
import type { MelhorApostaTime } from "@/lib/danielTipsScore";
import type { MetricaId } from "@/lib/perfilConfronto";
import type { MercadoIndividualId } from "@/lib/playerStatsEngine";
import TopJogadoresModal from "./TopJogadoresModal";

/**
 * Métrica do Raio-X → mercado individual de jogador.
 *
 * Só existe botão "Ver Top Jogadores" onde um mercado equivalente tem dado por
 * atleta no motor (`playerStatsEngine`). Métrica sem par (posse, passes longos,
 * xG…) não ganha botão: não haveria o que mostrar.
 */
const MERCADO_DA_METRICA: Partial<Record<MetricaId, MercadoIndividualId>> = {
  finalizacoes: "finalizacoes",
  chutesNoGol: "chutes_no_gol",
  desarmes: "desarmes",
  faltasCometidas: "faltas_cometidas",
  faltasSofridas: "faltas_sofridas",
  cartoesAmarelos: "cartoes_amarelos",
  cartoesVermelhos: "cartoes_vermelhos",
  defesas: "defesas",
};

/**
 * PERFIL DO CONFRONTO — Raio-X Tático multi-API.
 *
 * Médias dos últimos 10 jogos de cada time, agrupadas em Ataque / Posse /
 * Defesa / Goleiro, com barra comparativa em cada métrica.
 *
 * REGRA DE OURO (a razão deste componente existir do jeito que existe):
 * métrica que nenhuma das 5 APIs entregou não vira `0`. A linha aparece com
 * "Indisponível" e a barra fica neutra — zero é um número, ausência não é, e
 * uma média 0,0 de desarmes seria uma mentira sobre o time. Métrica sem número
 * nos dois lados não desenha barra nenhuma: ela desce para a linha
 * "Indisponível nas APIs" no rodapé do grupo.
 *
 * Quem decide disponibilidade é o servidor (`lib/perfilConfronto.ts`); aqui só
 * se desenha o que veio.
 */

type Team = { id?: string; name: string; short?: string; logo?: string };

type Resposta = {
  match?: { home: Team; away: Team };
  perfil?: PerfilConfronto;
  /** Matchup Engine: melhor aposta de cada lado (frequência, não média). */
  matchup?: {
    melhor?: { casa: MelhorApostaTime | null; fora: MelhorApostaTime | null };
  };
  fontes?: { casa: { fonte: string; jogos: number; origem: string }; fora: { fonte: string; jogos: number; origem: string } };
  error?: string;
};

/**
 * ⓘ de credibilidade — o IC de Wilson sem poluir o número.
 *
 * Desktop: abre no hover/focus. Mobile: abre no toque (não existe hover).
 * O tooltip é `pointer-events-none` para não roubar o toque que o fecharia.
 */
function InfoIC({ acertos, amostra, ic }: { acertos: number; amostra: number; ic: { low: number; high: number } | null }) {
  const [aberto, setAberto] = useState(false);
  if (!ic) return null;
  return (
    <span className="relative inline-flex shrink-0">
      <button
        type="button"
        aria-label={`Intervalo de confiança de 95%: ${ic.low}% a ${ic.high}%, em ${amostra} jogos`}
        aria-expanded={aberto}
        onMouseEnter={() => setAberto(true)}
        onMouseLeave={() => setAberto(false)}
        onFocus={() => setAberto(true)}
        onBlur={() => setAberto(false)}
        onClick={(e) => {
          e.stopPropagation();
          setAberto((v) => !v);
        }}
        className="grid h-4 w-4 place-items-center rounded-full text-[9px] font-bold text-mut/80 transition-colors hover:text-acc focus-visible:text-acc focus-visible:outline-none"
      >
        i
      </button>
      {aberto && (
        <span
          role="tooltip"
          className="pointer-events-none absolute bottom-full right-0 z-20 mb-1.5 w-max max-w-[190px] rounded-lg border border-line bg-panel2 px-2 py-1.5 text-left shadow-lg"
        >
          <span className="block text-[9px] font-extrabold uppercase tracking-widest text-mut">IC 95%</span>
          <span className="block text-[11px] font-bold tabular-nums text-ink">
            {ic.low}% – {ic.high}%
          </span>
          <span className="mt-0.5 block text-[9px] leading-snug text-mut">
            {acertos} de {amostra} jogos. O acerto real fica nesta faixa — não no ponto.
          </span>
        </span>
      )}
    </span>
  );
}

/**
 * Melhor aposta de UM lado — o Raio-X deixando de só mostrar média.
 * "8/10 jogos" é frequência observada; a média fica ao lado como contexto.
 * Sem candidato (amostra < 5), a linha diz isso em vez de sumir sem explicação.
 */
function MelhorAposta({ nome, aposta }: { nome: string; aposta: MelhorApostaTime | null | undefined }) {
  if (!aposta) {
    return (
      <div className="rounded-xl border border-line/70 px-2.5 py-1.5">
        <p className="text-[9px] font-extrabold uppercase tracking-widest text-mut truncate">{nome}</p>
        <p className="text-[10px] text-mut/80">Sem base de 5 jogos para apontar a melhor linha.</p>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-acc/30 bg-acc/[0.06] px-2.5 py-1.5">
      <p className="text-[9px] font-extrabold uppercase tracking-widest text-mut truncate">{nome}</p>
      <p className="mt-0.5 text-[11px] font-extrabold text-ink leading-tight">
        Mais de {fmt(aposta.linha)} {aposta.rotulo.toLowerCase()}
      </p>
      <div className="mt-1 flex items-center gap-1.5">
        <div className="h-1 flex-1 rounded-full bg-panel2 overflow-hidden">
          <div className="h-full rounded-full bar-grad transition-all" style={{ width: `${aposta.pct}%` }} />
        </div>
        <span className="text-[9px] font-bold tabular-nums text-mut shrink-0">
          {aposta.acertos}/{aposta.amostra}
        </span>
        <span className="text-[10px] font-extrabold tabular-nums text-acc shrink-0">{aposta.pct}%</span>
        <InfoIC acertos={aposta.acertos} amostra={aposta.amostra} ic={aposta.ic ?? null} />
      </div>
      <p className="text-[9px] text-mut mt-0.5">média {fmt(aposta.media)} por jogo</p>
    </div>
  );
}

const fmt = (v: number, sufixo?: string) => (Number.isInteger(v) ? String(v) : v.toFixed(1)) + (sufixo ?? "");

/** Barra dupla: proporção casa × fora. Só desenhada com os DOIS lados. */
function Barra({ casa, fora }: { casa: ResolucaoMetrica; fora: ResolucaoMetrica }) {
  const total = casa.media + fora.media;
  const pCasa = total > 0 ? (casa.media / total) * 100 : 50;
  return (
    <div className="flex gap-1 mt-1 h-1.5">
      <div className="flex-1 rounded-full overflow-hidden bg-panel2">
        <div className="h-full rounded-full transition-all" style={{ width: `${pCasa}%`, background: "var(--acc)" }} />
      </div>
      <div className="flex-1 rounded-full overflow-hidden bg-panel2">
        <div
          className="h-full rounded-full transition-all ml-auto"
          style={{ width: `${100 - pCasa}%`, background: "#4a5a66" }}
        />
      </div>
    </div>
  );
}

/**
 * Uma linha do painel: valor casa · rótulo · valor fora.
 *
 * Dois estados, e nenhum deles inventa número:
 *   • os dois lados têm dado → valores + barra comparativa;
 *   • só um lado tem dado     → valor de um lado, "—" do outro, sem barra.
 * Métrica sem NENHUM dos dois lados não chega aqui: vai para a linha
 * "Indisponível nas APIs" do rodapé do grupo.
 */
function LinhaMetrica({ m, onVerJogadores }: { m: LadoMetrica; onVerJogadores?: () => void }) {
  const casaLead = m.comparavel && m.casa!.media > m.fora!.media;
  const foraLead = m.comparavel && m.fora!.media > m.casa!.media;
  /* "melhor" diz para que lado o número joga: em faltas/impedimentos, menos é mais. */
  const destaque = (lead: boolean) => (lead ? (m.melhor === "maior" ? "text-acc" : "text-danger") : "text-ink/70");

  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className={`font-display font-bold text-sm tabular-nums w-14 text-left ${m.casa ? destaque(casaLead) : "text-mut/50"}`}>
          {m.casa ? fmt(m.casa.media, m.sufixo) : "—"}
        </span>
        <span className="text-[10px] font-bold text-mut uppercase tracking-wide text-center flex-1 truncate">
          {m.label}
          {m.derivada && <span className="text-mut/60 normal-case font-medium"> (via adversário)</span>}
          {m.semFonte && !m.casa && !m.fora && (
            <span className="text-mut/60 normal-case font-medium"> · sem fonte</span>
          )}
        </span>
        <span className={`font-display font-bold text-sm tabular-nums w-14 text-right ${m.fora ? destaque(foraLead) : "text-mut/50"}`}>
          {m.fora ? fmt(m.fora.media, m.sufixo) : "—"}
        </span>
      </div>
      {m.comparavel ? (
        <Barra casa={m.casa!} fora={m.fora!} />
      ) : (
        <p className="text-[9px] text-mut/60 text-center uppercase tracking-wide">
          {m.casa || m.fora ? "só um lado publica" : "Indisponível nas APIs"}
        </p>
      )}
      {onVerJogadores && (
        <button
          type="button"
          onClick={onVerJogadores}
          className="mt-1 text-[9px] font-extrabold uppercase tracking-wide text-acc/90"
        >
          Ver Top Jogadores ›
        </button>
      )}
    </div>
  );
}

/**
 * Grupo do Raio-X em ACORDEÃO.
 *
 * Aberto mostra as métricas com número e a barra comparativa. Fechado mostra só
 * o título e quantas métricas o grupo entrega — 30 métricas de uma vez viram
 * uma parede de linhas.
 *
 * Métrica que nenhuma API publica nunca some em silêncio: é listada na linha
 * "Indisponível nas APIs" no rodapé do grupo.
 */
function GrupoBloco({
  g,
  aberto,
  onToggle,
  onVerJogadores,
}: {
  g: GrupoPerfil;
  aberto: boolean;
  onToggle: () => void;
  onVerJogadores?: (mercado: MercadoIndividualId, rotulo: string) => void;
}) {
  const comNumero = g.metricas.filter((m) => m.casa != null || m.fora != null);
  const semNumero = g.metricas.filter((m) => m.casa == null && m.fora == null);

  return (
    <div className="bg-panel border border-line rounded-2xl overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={aberto}
        className="w-full flex items-center gap-2 px-3 py-2.5 text-left"
      >
        <p className="text-[10px] font-extrabold text-ink uppercase tracking-widest flex-1 truncate">{g.label}</p>
        <span
          className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full tabular-nums shrink-0 ${
            g.disponiveis > 0 ? "bg-acc/15 text-acc" : "bg-panel2 text-mut"
          }`}
        >
          {g.disponiveis > 0 ? `${g.disponiveis} métrica${g.disponiveis > 1 ? "s" : ""}` : "Indisponível"}
        </span>
        <span aria-hidden className={`text-mut transition-transform shrink-0 ${aberto ? "rotate-180" : ""}`}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>

      {aberto && (
        <div className="px-3 pb-2.5">
          {comNumero.length ? (
            <div className="divide-y divide-line/40">
              {comNumero.map((m) => (
                <LinhaMetrica
                  key={m.id}
                  m={m}
                  onVerJogadores={
                    onVerJogadores && MERCADO_DA_METRICA[m.id]
                      ? () => onVerJogadores(MERCADO_DA_METRICA[m.id]!, m.label)
                      : undefined
                  }
                />
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-mut py-3 text-center">
              Nenhuma métrica de {g.label.toLowerCase()} nos últimos jogos destes times nas fontes consultadas.
              <span className="block text-[10px] text-mut/70 mt-1">Nada é estimado no lugar do dado.</span>
            </p>
          )}

          {semNumero.length > 0 && (
            <p className="text-[9px] text-mut/70 leading-snug mt-2 pt-2 border-t border-line/40">
              <b className="text-mut/80 uppercase tracking-wide">Indisponível nas APIs:</b>{" "}
              {semNumero.map((m) => m.label).join(" · ")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default function PerfilConfronto({ matchId, league, home, away }: { matchId: string; league: string; home: Team; away: Team }) {
  const [d, setD] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  /* Grupo aberto do acordeão. `undefined` = ainda não decidido: o default é o
     primeiro grupo com número, escolhido quando o payload chega. */
  const [aberto, setAberto] = useState<string | null | undefined>(undefined);
  /* Mercado aberto no modal "Ver Top Jogadores" (null = modal fechado). */
  const [mercadoTop, setMercadoTop] = useState<{ id: MercadoIndividualId; rotulo: string } | null>(null);

  useEffect(() => {
    let on = true;
    fetch(`/api/matches/${matchId}/perfil-confronto?league=${league}`)
      .then((r) => r.json())
      .then((j: Resposta) => {
        if (!on) return;
        if (j.error) setErro(j.error);
        else setD(j);
      })
      .catch(() => on && setErro("Não foi possível carregar o perfil do confronto agora."));
    return () => {
      on = false;
    };
  }, [matchId, league]);

  if (erro) {
    return (
      <div className="bg-panel border border-line rounded-2xl p-4">
        <p className="text-[10px] font-extrabold text-mut uppercase tracking-widest mb-1">Perfil do confronto</p>
        <p className="text-[11px] text-mut">{erro}</p>
      </div>
    );
  }

  if (!d?.perfil) {
    return (
      <div className="bg-panel border border-line rounded-2xl p-4">
        <p className="text-[10px] font-extrabold text-mut uppercase tracking-widest mb-2">Perfil do confronto · Raio-X tático</p>
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="skeleton h-6 rounded-lg" />
          ))}
        </div>
        <p className="text-[10px] text-mut text-center mt-2">Somando os últimos 10 jogos dos dois times…</p>
      </div>
    );
  }

  const p = d.perfil;
  const casa = d.match?.home ?? home;
  const fora = d.match?.away ?? away;
  const fontes = p.fontes.map((f) => NOME_FONTE[f]);
  const grupoAberto = aberto === undefined ? (p.grupos.find((g) => g.disponiveis > 0)?.id ?? null) : aberto;

  return (
    <div className="space-y-2">
      <div className="bg-panel border border-line rounded-2xl p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-acc min-w-0">
            <Crest src={casa.logo} size={18} />
            <span className="truncate">{casa.short || casa.name}</span>
          </span>
          <span className="text-[9px] font-extrabold text-mut uppercase tracking-widest text-center shrink-0">
            Raio-X tático
            <span className="block text-[9px] font-bold text-mut/70 normal-case tracking-normal">
              média dos últimos {p.janela} jogos
            </span>
          </span>
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-ink min-w-0 justify-end">
            <span className="truncate">{fora.short || fora.name}</span>
            <Crest src={fora.logo} size={18} />
          </span>
        </div>
        <p className="text-[9px] text-mut text-center mt-2">
          {fontes.length ? `Fonte: ${fontes.join(" · ")}` : "Sem fonte com métricas de jogo"}
          {p.amostra > 0 && ` · amostra de até ${p.amostra} jogos`}
        </p>
      </div>

      {d.matchup?.melhor && (
        <div className="glass-card rounded-2xl p-2.5">
          <p className="text-[9px] font-extrabold uppercase tracking-widest text-mut mb-1.5">
            Melhor aposta de cada lado · últimos 10 jogos
          </p>
          <div className="grid grid-cols-2 gap-2">
            <MelhorAposta nome={casa.short || casa.name} aposta={d.matchup.melhor.casa} />
            <MelhorAposta nome={fora.short || fora.name} aposta={d.matchup.melhor.fora} />
          </div>
        </div>
      )}

      {/* ACORDEÃO: um grupo aberto por vez, começando no primeiro com número. */}
      {p.grupos.map((g) => (
        <GrupoBloco
          key={g.id}
          g={g}
          aberto={grupoAberto === g.id}
          onToggle={() => setAberto(grupoAberto === g.id ? null : g.id)}
          onVerJogadores={(mercado, rotulo) => setMercadoTop({ id: mercado, rotulo })}
        />
      ))}

      <p className="text-[9px] text-mut/70 text-center">
        Métrica ausente = “Indisponível”. Nenhum valor é estimado ou completado com zero.
      </p>

      {mercadoTop && (
        <TopJogadoresModal
          open
          onClose={() => setMercadoTop(null)}
          matchId={matchId}
          league={league}
          home={casa.name}
          away={fora.name}
          mercado={mercadoTop.id}
          rotulo={`Top jogadores · ${mercadoTop.rotulo}`}
        />
      )}
    </div>
  );
}
