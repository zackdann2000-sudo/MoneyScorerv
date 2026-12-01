/**
 * INTENÇÃO DE TRIAL — growth hack do `?trial=72`.
 *
 * Quando a URL chega com `?trial=<horas>` (ex.: `/cadastro?trial=72`), a intenção
 * é guardada no `localStorage` (chave `gs_trial_intent`) para sobreviver à
 * navegação até o cadastro. O componente de cadastro envia essa intenção ao
 * backend, que aplica o trial estendido na criação do usuário.
 *
 * Segurança/limites:
 *  • `parseTrialHoras` só aceita inteiro entre 1h e 30 dias — qualquer coisa
 *    fora disso é ignorada (não dá para pedir "trial de 10 anos" pela URL).
 *  • O backend revalida com o MESMO parser; a URL nunca vira fonte de verdade.
 *
 * O módulo roda em SSR sem quebrar: nada de `window`/`localStorage` em nível de
 * módulo — só dentro das funções, sempre protegidas por guarda de ambiente.
 */

export const TRIAL_INTENT_KEY = "gs_trial_intent";

/** Janela aceita pela intenção: 1h até 30 dias. */
export const TRIAL_HORAS_MIN = 1;
export const TRIAL_HORAS_MAX = 24 * 30;

export type TrialIntent = { horas: number; ts: number };

/** Normaliza/valida um número de horas vindo da URL ou do storage. */
export function parseTrialHoras(raw: unknown): number | null {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const horas = Math.round(n);
  if (horas < TRIAL_HORAS_MIN || horas > TRIAL_HORAS_MAX) return null;
  return horas;
}

function store(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

/** Grava a intenção (na prática 72h). No-op quando não há storage ou valor inválido. */
export function saveTrialIntent(horas: number): void {
  const h = parseTrialHoras(horas);
  const s = store();
  if (h == null || !s) return;
  try {
    s.setItem(TRIAL_INTENT_KEY, JSON.stringify({ horas: h, ts: Date.now() }));
  } catch {
    /* storage cheio/privado — ignora */
  }
}

/** Lê as horas da intenção salva (ou null). */
export function getTrialHoras(): number | null {
  const s = store();
  if (!s) return null;
  try {
    const raw = s.getItem(TRIAL_INTENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TrialIntent>;
    return parseTrialHoras(parsed?.horas);
  } catch {
    return null;
  }
}

/** Remove a intenção (após o cadastro consumi-la). */
export function clearTrialIntent(): void {
  const s = store();
  if (!s) return;
  try {
    s.removeItem(TRIAL_INTENT_KEY);
  } catch {
    /* ignora */
  }
}

/**
 * Lê `?trial=<horas>` de `search` (ou da URL atual), salva no storage e limpa o
 * parâmetro da barra de endereço sem recarregar. Devolve as horas resolvidas —
 * prioriza a URL e cai para a intenção já salva quando não há parâmetro.
 */
export function captureTrialIntent(search?: string): number | null {
  let bruto: string | null = null;
  try {
    const qs = search ?? (typeof window !== "undefined" ? window.location.search : "");
    bruto = qs ? new URLSearchParams(qs).get("trial") : null;
  } catch {
    bruto = null;
  }

  const daUrl = parseTrialHoras(bruto);
  if (daUrl == null) return getTrialHoras();

  saveTrialIntent(daUrl);

  // Limpa o `?trial=` da URL (best-effort; não muda o histórico do usuário).
  if (typeof window !== "undefined") {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has("trial")) {
        url.searchParams.delete("trial");
        window.history.replaceState({}, "", url.toString());
      }
    } catch {
      /* sem history/replaceState — segue com o parâmetro na URL */
    }
  }

  return daUrl;
}
