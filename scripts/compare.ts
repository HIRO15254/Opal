// What several models wrote about the same boards, side by side in one page (scripts/review.ts). The
// cards are graded by the numbers, which are the same for all; the calls and the texts differ.
import type { ModelId } from "../src/lib/claude-models";
import { modelLabel, usdText } from "../src/lib/claude-models";
import { readNotation } from "../src/lib/notation";
import type { Grade } from "../src/lib/review/grade";
import { GRADES, gradeOfCall, gradeOfCard, gradesOf } from "../src/lib/review/grade";
import type { Reasoning, Review } from "../src/lib/review/prompt";
import { citedIn, GRADE_LABEL } from "../src/lib/review/words";

export interface Written {
  board: number;
  name: string;
  model: ModelId;
  /** What it would have cost at the API. */
  usd: number;
  review: Review;
}

type Rules = ReadonlySet<string>;

const SUITS = { S: "♠", H: "♥", D: "♦", C: "♣" };

const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function prose(text: string, rules: Rules): string {
  const parts = readNotation(text, rules).map((p) => {
    switch (p.kind) {
      case "text": {
        return p.text;
      }
      case "suit": {
        return `${SUITS[p.suit]}${p.count ?? ""}`;
      }
      case "cards": {
        return SUITS[p.suit] + p.ranks;
      }
      case "contract": {
        return p.contract;
      }
      case "call": {
        return p.call;
      }
      case "ref": {
        return `[${p.id}]`;
      }
      default: {
        return `${p.from} → ${p.to}`;
      }
    }
  });
  return escape(parts.join(""));
}

const mark = (grade: Grade, n?: number) =>
  `<b class="${grade}">${GRADE_LABEL[grade]}${n === undefined ? "" : ` ${n}`}</b>`;

/** Texts under their names, without the empty ones. */
const parts = (named: Array<[name: string, text: string | null | undefined]>, rules: Rules) =>
  named
    .flatMap(([name, text]) => (text ? [`<p><i>${name}</i>${prose(text, rules)}</p>`] : []))
    .join("");

const said = (r: Reasoning | string, rules: Rules) =>
  typeof r === "string"
    ? parts([["", r]], rules)
    : parts(
        [
          ["前提", r.known],
          ["判断", r.follows],
          ["問題点", r.conflict],
        ],
        rules,
      );

function overall({ review, usd }: Written, rules: Rules): string {
  const grades = gradesOf(review);
  const counts = GRADES.flatMap((g) => {
    const n = grades.filter((x) => x === g).length;
    return n > 0 ? [mark(g, n)] : [];
  });
  const { summary } = review;
  return `<p>${counts.join(" ")} <small>APIなら ${usdText(usd)}</small></p>${parts(
    [
      ...(typeof summary === "string"
        ? [["", summary] satisfies [string, string]]
        : [
            ["ビッド", summary.bidding] satisfies [string, string | null],
            ["プレイ", summary.play] satisfies [string, string | null],
          ]),
      ...review.lessons.map((l): [string, string] => [
        "次に活かす",
        typeof l === "string" ? l : `${l.when} → ${l.then}`,
      ]),
    ],
    rules,
  )}`;
}

/** The parts of a review by the row they stand in: the whole, then every decision. */
function rowsOf(w: Written): Map<string, string> {
  const { review } = w;
  const rules = citedIn(review);
  const rows = new Map([["全体", overall(w, rules)]]);
  for (const x of review.bidding) {
    const better = x.indicated.filter((c) => c !== x.text);
    const grade = x.unread ? "評価なし" : mark(gradeOfCall(x));
    rows.set(
      `ビッド ${x.call}手目 ${escape(x.text)}`,
      `<p>${grade}${better.length > 0 ? ` 推奨 ${escape(better.join(", "))}` : ""}</p>${said(x.reasoning, rules)}`,
    );
  }
  for (const x of review.play) {
    rows.set(
      `${x.trick}トリック目 ${prose(x.played, rules)}`,
      `<p>${mark(gradeOfCard(x))}</p>${said(x.reasoning, rules)}`,
    );
  }
  return rows;
}

/** The page: a table for each board, a column for each model. */
export function comparison(written: Array<Written>, models: Array<ModelId>): string {
  const boards = [...new Set(written.map((w) => w.board))];
  const tables = boards.map((board) => {
    const own = models.flatMap((m) => written.filter((w) => w.board === board && w.model === m));
    const columns = own.map(rowsOf);
    const heads = own.map((w) => `<th>${modelLabel(w.model)}</th>`).join("");
    const rows = [...columns[0].keys()].map(
      (row) =>
        `<tr><th>${row}</th>${columns.map((c) => `<td>${c.get(row) ?? ""}</td>`).join("")}</tr>`,
    );
    return `<h2>${escape(own[0].name)}</h2><table><thead><tr><th></th>${heads}</tr></thead><tbody>${rows.join("\n")}</tbody></table>`;
  });
  return `<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<title>レビューの比較</title>
<style>
body { font: 14px/1.75 system-ui, sans-serif; margin: 24px; color: #222; background: #fff; }
table { border-collapse: collapse; margin-bottom: 48px; }
th, td { border: 1px solid #ddd; padding: 8px 12px; vertical-align: top; text-align: left; }
td { min-width: 300px; }
tbody th { white-space: nowrap; }
thead th { position: sticky; top: 0; background: #f4f4f4; }
p { margin: 0 0 6px; }
i { font-style: normal; color: #777; margin-right: 8px; }
small { color: #777; }
.good, .best, .fine { color: #197a3d; }
.close { color: #666; }
.questionable { color: #946200; }
.mistake { color: #b84a00; }
.blunder { color: #c01f1f; }
</style>
<h1>レビューの比較</h1>
${tables.join("\n")}
</html>
`;
}
