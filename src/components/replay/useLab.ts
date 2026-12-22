// The odds of the user's cards under conditions of their own: what was known about the hidden
// hands switched off, re-weighed or added to, and the odds computed again. Every change is saved.
// The solver starts with the first change, in a Web Worker.
import { useEffect, useRef, useState } from "react";
import { fetch } from "void/client";
import type { Seat } from "../../lib/bridge";
import { errorText } from "../../lib/fetch-error";
import type { Claim, Info, ReadCard, ReviewBoard, Shows } from "../../lib/review/info";
import { CONFIDENCE } from "../../lib/review/info";
import type { Lab, LabResult, LabSettings, SavedLab } from "../../lib/review/lab";
import { startLab } from "../../lib/review/lab";
import type { Bands, Judged, Odds } from "../../lib/review/odds";
import { BANDS, judge } from "../../lib/review/odds";
import type { Scored } from "../../lib/score";
import { unitOf } from "../../lib/score";

/** A claim as the user has it: switched on or off, from the board or added by hand. */
export interface LabClaim extends Claim {
  on: boolean;
  manual: boolean;
}

interface LabState {
  claims: Array<LabClaim>;
  settings: LabSettings;
  results: Array<LabResult>;
}

/** What a board has to start from: its reading, the review's odds and what was saved last. */
export interface LabSource {
  read: Array<ReadCard>;
  odds: Array<Odds> | null;
  saved: SavedLab | null;
  /** The saved row's updatedAt: a row read or reviewed again since is not written to. */
  updatedAt: string;
}

export type LabStatus =
  | { at: "idle" | "loading" | "ready" }
  | { at: "error" | "empty"; message: string };

export interface LabApi {
  status: LabStatus;
  start: () => void;
  claims: Array<LabClaim>;
  settings: LabSettings;
  /** The cards of the play that can be computed, by number. */
  decisions: Array<number>;
  resultOf: (n: number) => LabResult | null;
  /** How the user's card fares under these conditions; null until it is computed. */
  judgedOf: (n: number) => Judged | null;
  bandsOf: (odds: Odds) => Bands;
  setClaim: (id: string, patch: Partial<Pick<LabClaim, "on" | "certainty">>) => void;
  addClaim: (seat: Seat, shows: Shows, certainty: Claim["certainty"]) => void;
  setSettings: (settings: LabSettings) => void;
  compute: (cards: Array<number>) => Promise<void>;
  busy: boolean;
  error: string | null;
}

const MANUAL_NOTE = "手で追加";

/** The review's own settings at a scoring. */
const defaults = (unit: Scored): LabSettings => ({
  deals: 200,
  agreed: CONFIDENCE.agreed,
  inferred: CONFIDENCE.inferred,
  fine: BANDS[unit].fine,
  mistake: BANDS[unit].mistake,
  unit,
});

/** As it was left; without a saved state every claim is on and the odds are the review's. */
function startState(info: Info, source: LabSource, unit: Scored): LabState {
  const { saved, odds } = source;
  const switched = new Map(saved?.switched.map((s) => [s.id, s]));
  const claims = [
    ...info.claims.map((c): LabClaim => {
      const s = switched.get(c.id);
      return { ...c, on: s?.on ?? true, certainty: s?.certainty ?? c.certainty, manual: false };
    }),
    ...(saved?.added ?? []).map((a): LabClaim => ({
      ...a,
      phase: "auction",
      n: 0,
      note: MANUAL_NOTE,
      manual: true,
    })),
  ];
  if (saved) {
    const decisions = new Set(info.views.map((v) => v.n));
    return {
      claims,
      // Bands kept in tricks do not carry over to the scoring.
      settings:
        saved.settings.unit === unit
          ? saved.settings
          : { ...saved.settings, fine: BANDS[unit].fine, mistake: BANDS[unit].mistake, unit },
      results: saved.results.filter((r) => decisions.has(r.n)),
    };
  }
  return {
    claims,
    settings: defaults(unit),
    results:
      odds?.length === info.views.length
        ? info.views.map((v, i) => ({ n: v.n, odds: odds[i], ms: null }))
        : [],
  };
}

const toSaved = (s: LabState): SavedLab => ({
  switched: s.claims.flatMap((c) =>
    c.manual ? [] : [{ id: c.id, on: c.on, certainty: c.certainty }],
  ),
  added: s.claims.flatMap((c) =>
    c.manual ? [{ id: c.id, seat: c.seat, shows: c.shows, certainty: c.certainty, on: c.on }] : [],
  ),
  settings: s.settings,
  results: s.results,
});

export function useLab(a: {
  id: number;
  board: ReviewBoard;
  hero: Seat;
  scoring: string;
  source: LabSource | null;
}): LabApi | null {
  const unit = unitOf(a.scoring);
  const worker = useRef<Lab | null>(null);
  const [status, setStatus] = useState<LabStatus>({ at: "idle" });
  const [info, setInfo] = useState<Info | null>(null);
  const [state, setState] = useState<LabState>({
    claims: [],
    settings: defaults(unit),
    results: [],
  });
  // The state as of the last change, for handlers that outlive a render (a run of computations).
  const latest = useRef(state);
  // A save is on its way; `dirty`: the state changed meanwhile, so it is saved again once back.
  const saving = useRef(false);
  const dirty = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    () => () => {
      worker.current?.close();
      worker.current = null;
    },
    [],
  );

  const { source } = a;
  if (!source) {
    return null;
  }

  const start = () => {
    if (worker.current) {
      return;
    }
    const lab = startLab();
    worker.current = lab;
    setStatus({ at: "loading" });
    lab.open(a.board, a.hero, source.read).then(
      (opened) => {
        if (worker.current !== lab) {
          return;
        }
        if (!opened || opened.views.length === 0) {
          setStatus({ at: "empty", message: "計算できるカードの判断がありません。" });
          return;
        }
        latest.current = startState(opened, source, unit);
        setState(latest.current);
        setInfo(opened);
        setStatus({ at: "ready" });
      },
      (error_: unknown) => {
        setStatus({
          at: "error",
          message: `ソルバーを始められませんでした: ${errorText(error_)}`,
        });
      },
    );
  };

  const save = async () => {
    saving.current = true;
    try {
      do {
        dirty.current = false;
        const { saved } = await fetch("/api/boards/[id]/lab", {
          method: "PUT",
          params: { id: String(a.id) },
          body: { since: source.updatedAt, lab: toSaved(latest.current) },
        });
        if (!saved) {
          setError(
            "このボードは別の画面でレビューし直されています。ページを再読み込みしてください。変更は保存していません。",
          );
        }
      } while (dirty.current);
    } catch (error_) {
      setError(`保存できませんでした: ${errorText(error_)}`);
    } finally {
      saving.current = false;
    }
  };

  const update = (change: (s: LabState) => LabState) => {
    latest.current = change(latest.current);
    setState(latest.current);
    setError(null);
    if (saving.current) {
      dirty.current = true;
    } else {
      void save();
    }
  };

  const bandsOf = (odds: Odds): Bands =>
    odds.unit === unit
      ? { fine: state.settings.fine, mistake: state.settings.mistake }
      : BANDS[odds.unit ?? "tricks"];
  const resultOf = (n: number) => state.results.find((r) => r.n === n) ?? null;

  return {
    status,
    start,
    claims: state.claims,
    settings: state.settings,
    decisions: info?.views.map((v) => v.n) ?? [],
    resultOf,
    judgedOf(n) {
      const result = resultOf(n);
      const view = info?.views.find((v) => v.n === n);
      return info && view && result
        ? judge(result.odds, info.cards[n - 1].card, view.agreements, bandsOf(result.odds))
        : null;
    },
    bandsOf,
    setClaim: (id, patch) =>
      update((s) => ({
        ...s,
        claims: s.claims.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      })),
    addClaim: (seat, shows, certainty) =>
      update((s) => ({
        ...s,
        claims: [
          ...s.claims,
          {
            id: `U${s.claims.filter((c) => c.manual).length + 1}`,
            seat,
            shows,
            certainty,
            phase: "auction",
            n: 0,
            note: MANUAL_NOTE,
            on: true,
            manual: true,
          },
        ],
      })),
    setSettings: (settings) => update((s) => ({ ...s, settings })),
    async compute(cards) {
      const lab = worker.current;
      if (!lab || !info) {
        return;
      }
      setBusy(true);
      setError(null);
      // The conditions as they are when the button is pressed.
      const { claims, settings } = latest.current;
      const confidence = { seen: 1, agreed: settings.agreed, inferred: settings.inferred };
      try {
        // One decision at a time, so that each result shows as soon as it is there.
        for (const n of cards) {
          const view = info.views.find((v) => v.n === n);
          if (!view) {
            continue;
          }
          const used = claims.filter(
            (c) =>
              c.on &&
              (c.manual || view.claims.includes(c.id)) &&
              view.hidden.some((h) => h.seat === c.seat),
          );
          const solved = await lab.odds(
            { ...info, claims: used, views: [{ ...view, claims: used.map((c) => c.id) }] },
            { unit, deals: settings.deals, confidence },
          );
          update((s) => ({
            ...s,
            results: [...s.results.filter((r) => r.n !== n), { n, ...solved }],
          }));
        }
      } catch (error_) {
        setError(`計算できませんでした: ${errorText(error_)}`);
      } finally {
        setBusy(false);
      }
    },
    busy,
    error,
  };
}
