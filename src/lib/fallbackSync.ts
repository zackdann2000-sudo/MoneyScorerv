/**
 * Manutenção automática da base de fallback (cron `/api/cron/fallback`).
 *
 * Duas operações independentes, cada uma com o seu try/catch:
 *
 *  1. `importarJogadoresBoleiros()` — relê o arquivo Boleiros e faz upsert em
 *     `fallback_players`. Idempotente: linha igual não é reescrita.
 *  2. `preencherIdsFaltantes()` — para cada liga conhecida, lê a lista de times
 *     da ESPN e PREENCHE apenas `external_team_id` que está NULL.
 *
 * Regra que o cron respeita e que os scripts manuais não precisam: ele NUNCA
 * sobrescreve um `external_team_id` já preenchido. Vínculo confirmado à mão não
 * é desfeito por uma rodada automática — se o clube mudar de divisão (Leeds na
 * Série A, West Ham na Championship), o id continua o mesmo e o fallback
 * segue achando o plantel.
 *
 * Aliases abaixo são os casos em que a ESPN usa outro nome e o casamento exato
 * falha. Todos foram conferidos na lista de times da fonte, não são chute.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq, isNull } from "drizzle-orm";
import { db, pool } from "@/db";
import { fallbackPlayers, fallbackTeamMap } from "@/db/schema";
import { isUnverified, normName } from "@/lib/playerKey";

const ARQUIVO = "boleiros_nomes_reais_v6.json";
const LOTE = 500;

/** Contagens do arquivo. Se mudarem, o import para e reporta (não adivinha). */
const ESPERADO = { jogadores: 15200, naoVerificados: 1069, times: 760 };

/** Ligas onde já sabemos que existe time nosso no mapa. */
const LIGAS: { league: string; pais: string }[] = [
  { league: "bra.1", pais: "br" },
  { league: "bra.2", pais: "br" },
  { league: "por.1", pais: "pt" },
  { league: "ita.1", pais: "it" },
  { league: "esp.1", pais: "es" },
  { league: "fra.1", pais: "fr" },
  { league: "fra.2", pais: "fr" },
  { league: "eng.1", pais: "en" },
  { league: "eng.2", pais: "en" },
  { league: "ger.1", pais: "de" },
  { league: "ger.2", pais: "de" },
  { league: "ned.1", pais: "nl" },
  { league: "bel.1", pais: "be" },
  { league: "tur.1", pais: "tr" },
  { league: "mex.1", pais: "mx" },
  { league: "usa.1", pais: "us" },
  { league: "arg.1", pais: "ar" },
  { league: "ksa.1", pais: "sa" }, // Arábia Saudita: a ESPN usa ksa.1 (sau.1 não existe)
];

/** Nome no mapa → nome na ESPN, quando o casamento exato não acontece. */
const ALIAS_ESPN: Record<string, string> = {
  "inter de milao": "Internazionale",
  roma: "AS Roma",
  "athletic bilbao": "Athletic Club",
  "atletico de madrid": "Atlético Madrid",
  "celta de vigo": "Celta Vigo",
  psg: "Paris Saint-Germain",
  rennes: "Stade Rennais",
  "le havre": "Le Havre AC",
  "hamburger sv": "Hamburg SV",
  "fc koln": "FC Cologne",
  "vfl wolfsburg": "VfL Wolfsburg",
  "west ham": "West Ham United",
  wolverhampton: "Wolverhampton Wanderers",
  tottenham: "Tottenham Hotspur",
};

const norm = (s: string) => normName(s);

export type RelatorioImport = {
  ok: boolean;
  erro?: string;
  jogadores: number;
  naoVerificados: number;
  inseridos: number;
  atualizados: number;
  inativados: number;
};

export type RelatorioLink = {
  ligas: { league: string; fonte: number; preenchidos: number; erro?: string }[];
  preenchidos: number;
  semId: number;
};

type Registro = {
  teamKey: string;
  countryCode: string;
  division: number;
  position: string;
  name: string;
  nameNorm: string;
  verified: boolean;
  sourceVersion: string;
};

function divisaoDoIndice(i: number) {
  if (i < 20) return 1;
  if (i < 40) return 2;
  return 3;
}

/** Lê e valida o arquivo. Devolve `null` quando ele não está no runtime. */
function lerArquivo(): { registros: Registro[]; versao: string } | null {
  let bruto: string;
  try {
    bruto = readFileSync(join(process.cwd(), ARQUIVO), "utf8");
  } catch {
    return null;
  }
  const doc = JSON.parse(bruto) as { versao?: string; elencos?: Record<string, Record<string, string[]>> };
  const elencos = doc.elencos ?? {};
  const versao = String(doc.versao ?? "");

  const registros: Registro[] = [];
  for (const [teamKey, elenco] of Object.entries(elencos)) {
    const m = /^([a-z]{2})_(\d+)$/.exec(teamKey);
    if (!m) continue;
    const countryCode = m[1];
    const division = divisaoDoIndice(Number(m[2]));
    for (const [position, lista] of Object.entries(elenco)) {
      if (!Array.isArray(lista)) continue;
      for (const brutoNome of lista) {
        const name = String(brutoNome ?? "").replace(/\s+/g, " ").trim();
        const nameNorm = norm(name);
        if (!nameNorm) continue;
        registros.push({
          teamKey,
          countryCode,
          division,
          position,
          name,
          nameNorm,
          verified: !isUnverified(String(brutoNome ?? "")),
          sourceVersion: versao,
        });
      }
    }
  }

  // Integridade: contagem fora do esperado significa arquivo trocado/corrompido.
  const naoVerificados = registros.filter((r) => !r.verified).length;
  if (
    registros.length !== ESPERADO.jogadores ||
    naoVerificados !== ESPERADO.naoVerificados ||
    Object.keys(elencos).length !== ESPERADO.times
  ) {
    return null;
  }
  return { registros, versao };
}

/**
 * Upsert idempotente por (team_key, position, name_norm).
 * Não toca em linha cuja `source` não é `boleiros_v6` (dado de API) e não
 * reescreve linha idêntica.
 */
export async function importarJogadoresBoleiros(): Promise<RelatorioImport> {
  const vazio = { jogadores: 0, naoVerificados: 0, inseridos: 0, atualizados: 0, inativados: 0 };
  const lido = lerArquivo();
  if (!lido) {
    return { ok: false, erro: `arquivo ${ARQUIVO} ausente ou fora das contagens esperadas`, ...vazio };
  }
  const { registros } = lido;

  let inseridos = 0;
  let atualizados = 0;
  for (let i = 0; i < registros.length; i += LOTE) {
    const lote = registros.slice(i, i + LOTE);
    const valores: string[] = [];
    const params: (string | number | boolean)[] = [];
    lote.forEach((r, idx) => {
      const b = idx * 8;
      valores.push(`($${b + 1},$${b + 2},$${b + 3}::smallint,$${b + 4},$${b + 5},$${b + 6},$${b + 7}::boolean,$${b + 8})`);
      params.push(r.teamKey, r.countryCode, r.division, r.position, r.name, r.nameNorm, r.verified, r.sourceVersion);
    });

    // Drizzle não monta VALUES multi-linha em massa; o pool do pg resolve.
    const resultado = await pool.query(sqlDoLote(valores), params);
    const linhas = resultado.rows as { inserido: boolean }[];
    const novos = linhas.filter((x) => x.inserido).length;
    inseridos += novos;
    atualizados += linhas.length - novos;
  }

  const chaves = registros.map((r) => r.teamKey);
  const posicoes = registros.map((r) => r.position);
  const nomes = registros.map((r) => r.nameNorm);
  const inativados = await pool.query(sqlInativar(), [chaves, posicoes, nomes]);

  return {
    ok: true,
    jogadores: registros.length,
    naoVerificados: registros.filter((r) => !r.verified).length,
    inseridos,
    atualizados,
    inativados: inativados.rowCount ?? 0,
  };
}

/* SQL cru fica em funções separadas para o import acima ficar legível. */
function sqlDoLote(valores: string[]) {
  return (
    `insert into fallback_players
       (team_key, country_code, division, position, name, name_norm, verified, source_version, source, division_source, ativo, updated_at)
     select v.team_key, v.country_code, v.division, v.position, v.name, v.name_norm, v.verified, v.source_version,
            'boleiros_v6', 'inferida_por_faixa', true, now()
       from (values ${valores.join(",")}) as v(team_key, country_code, division, position, name, name_norm, verified, source_version)
     on conflict (team_key, position, name_norm) do update
       set name = excluded.name,
           verified = excluded.verified,
           country_code = excluded.country_code,
           division = excluded.division,
           source_version = excluded.source_version,
           ativo = true,
           updated_at = now()
       where fallback_players.source = 'boleiros_v6'
         and (fallback_players.name, fallback_players.verified, fallback_players.ativo,
              fallback_players.country_code, fallback_players.division, fallback_players.source_version)
             is distinct from
             (excluded.name, excluded.verified, true,
              excluded.country_code, excluded.division, excluded.source_version)
     returning (xmax = 0) as inserido`
  );
}

function sqlInativar() {
  return (
    `update fallback_players set ativo = false, updated_at = now()
      where source = 'boleiros_v6' and ativo = true
        and (team_key, position, name_norm) not in (
          select * from unnest($1::text[], $2::text[], $3::text[])
        )`
  );
}

/** Preenche `external_team_id` que está NULL. Nunca sobrescreve vínculo. */
export async function preencherIdsFaltantes(): Promise<RelatorioLink> {
  const pendentes = await db
    .select({
      teamKey: fallbackTeamMap.teamKey,
      teamName: fallbackTeamMap.teamName,
      countryCode: fallbackTeamMap.countryCode,
    })
    .from(fallbackTeamMap)
    .where(isNull(fallbackTeamMap.externalTeamId));

  const semIdPorPais = new Map<string, typeof pendentes>();
  for (const t of pendentes) {
    const lista = semIdPorPais.get(t.countryCode) ?? [];
    lista.push(t);
    semIdPorPais.set(t.countryCode, lista);
  }

  const ligas: RelatorioLink["ligas"] = [];
  let preenchidos = 0;

  for (const { league, pais } of LIGAS) {
    const nossos = semIdPorPais.get(pais) ?? [];
    if (!nossos.length) {
      ligas.push({ league, fonte: 0, preenchidos: 0 });
      continue;
    }
    try {
      const resp = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/teams`, {
        signal: AbortSignal.timeout(12_000),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const dados = (await resp.json()) as {
        sports?: { leagues?: { teams?: { team?: { id?: string; displayName?: string } }[] }[] }[];
      };
      const times = (dados?.sports?.[0]?.leagues?.[0]?.teams ?? [])
        .map((x) => x.team)
        .filter((t): t is { id: string; displayName: string } => !!t?.id && !!t?.displayName);

      let desta = 0;
      for (const nosso of nossos) {
        const chave = norm(nosso.teamName);
        const alvo = ALIAS_ESPN[chave] ?? nosso.teamName;
        const achado = times.find((t) => norm(t.displayName) === norm(alvo));
        if (!achado) continue;
        await db
          .update(fallbackTeamMap)
          .set({ externalTeamId: String(achado.id), updatedAt: new Date() })
          .where(eq(fallbackTeamMap.teamKey, nosso.teamKey));
        desta++;
        preenchidos++;
      }
      ligas.push({ league, fonte: times.length, preenchidos: desta });
    } catch (e) {
      ligas.push({ league, fonte: 0, preenchidos: 0, erro: String((e as Error)?.message ?? e).slice(0, 120) });
    }
  }

  return { ligas, preenchidos, semId: pendentes.length - preenchidos };
}
