// The words the review and the odds are shown in. Pure; used by pages and loaders.
import type { Unit } from "../score";
import { amountText } from "../score";
import type { Grade } from "./grade";
import type { Claim } from "./info";
import type { Severity } from "./odds";
import type { Review } from "./prompt";

/** How firmly a claim holds. */
export const CERTAINTY: Record<Claim["certainty"], string> = { agreed: "約束", inferred: "推測" };

export const GRADE_LABEL: Record<Grade, string> = {
  good: "好判断",
  best: "最善",
  fine: "良い",
  close: "微妙",
  questionable: "疑問",
  mistake: "ミス",
  blunder: "大ミス",
};

export const SEVERITY_LABEL: Record<Severity, string> = {
  none: "なし",
  small: "小",
  medium: "中",
  large: "大",
};

/** The rules a review cites: a word such as D2 in its texts may be one of them, not a card. */
export const citedIn = (review: Review): Set<string> =>
  new Set(
    [...review.bidding, ...review.play].flatMap((x) => [
      ...x.knowledge,
      ...("rule" in x && x.rule ? [x.rule.id] : []),
    ]),
  );

export const percent = (x: number) => `${Math.round(x * 100)}%`;

/** A loss in words. */
export const lossText = (x: number, unit: Unit) => {
  const amount = amountText(Math.max(0, x), unit);
  return unit === "imp"
    ? `平均 −${amount}`
    : unit === "pct"
      ? `得点率 −${amount}`
      : unit === "mp"
        ? `差し引き${amount}のディールで負け`
        : `期待 −${amount}トリック`;
};

export const gainText = (x: number, unit: Unit) =>
  unit === "imp"
    ? `平均 +${amountText(x, unit)}`
    : unit === "pct"
      ? `得点率 +${amountText(x, unit)}`
      : unit === "mp"
        ? `差し引き${amountText(x, unit)}のディールで勝ち`
        : `期待 +${amountText(x, unit)}トリック`;

/** A loss as a short figure beside a card: "−1.20 IMP", "−6.4%", "−0.30". */
export const lossFigure = (x: number, unit: Unit) =>
  x <= 0 ? "0" : `−${amountText(x, unit)}${unit === "tricks" ? "トリック" : ""}`;

/** What a loss counts, for a footnote. */
export const UNIT_NOTE: Record<Unit, string> = {
  imp: "損失は、推奨カードより平均で何IMP減るかです。",
  pct: "損失は、推奨カードより得点率が平均でどれだけ下がるかです。ほかの卓も同じコントラクトをプレイし、実際の成績と同じくらい結果がばらつくとみなします。",
  mp: "損失は、推奨カードより悪い結果になるディールの割合から、良い結果になる割合を引いたものです。",
  tricks: "損失は期待トリックの差です。",
};

/** What a doubtful card gives up on average; "" when that is not clear of the sampling error. */
export const costOfCard = (p: Pick<Review["play"][number], "loss" | "sure" | "unit">) =>
  p.sure > 0 ? `${p.unit === "pct" ? "得点率 " : ""}${lossFigure(p.loss, p.unit ?? "tricks")}` : "";

/** The longest question about a decision, in characters. */
export const QUESTION_MAX = 500;
