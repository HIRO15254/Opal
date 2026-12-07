// Double dummy analysis in a Web Worker (bridge-dds, WebAssembly). Browser only.
import { Dds, loadDds } from "bridge-dds";
import { z } from "zod";

const seat = z.enum(["N", "E", "S", "W"]);
const requestSchema = z.object({
  deal: z.string(), // PBN "N:..." deal
  dealer: seat,
  vulnerable: z.string(),
  /** For play analysis: trump strain, opening leader and the cards played, e.g. "D8D2DQDT". */
  play: z
    .object({ trump: z.enum(["S", "H", "D", "C", "NT"]), leader: seat, cards: z.string() })
    .optional(),
});

export type DdsRequest = z.infer<typeof requestSchema>;

export interface DdsResponse {
  ok: true;
  /** Tricks by strain then seat: table.NT.N */
  table: Record<string, Record<string, number>>;
  par: { score: number; contracts: Array<string> };
  /** Declarer-side DD tricks before each card (index 0 = before the lead). */
  playTricks: Array<number> | null;
}

const SEATS = ["N", "E", "S", "W"] as const;
const STRAINS = ["S", "H", "D", "C", "NT"] as const;
const vul = (v: string) => (v === "Both" || v === "All" ? 1 : v === "NS" ? 2 : v === "EW" ? 3 : 0);

let ddsPromise: Promise<Dds> | null = null;
const getDds = () => (ddsPromise ??= loadDds().then((m) => new Dds(m)));

async function solve(data: DdsRequest): Promise<DdsResponse | { ok: false; error: string }> {
  try {
    const dds = await getDds();
    const res = dds.CalcDDTablePBN({ cards: data.deal });
    const table: DdsResponse["table"] = {};
    STRAINS.forEach((st, i) => {
      table[st] = {};
      SEATS.forEach((se, j) => {
        table[st][se] = res.resTable[i]?.[j] ?? 0;
      });
    });
    const par = dds.DealerPar(res, SEATS.indexOf(data.dealer), vul(data.vulnerable));
    let playTricks: Array<number> | null = null;
    if (data.play && data.play.cards) {
      const solved = dds.AnalysePlayPBN(
        {
          trump: STRAINS.indexOf(data.play.trump),
          first: SEATS.indexOf(data.play.leader),
          currentTrickSuit: [0, 0, 0],
          currentTrickRank: [0, 0, 0],
          remainCards: data.deal,
        },
        { cards: data.play.cards },
      );
      playTricks = solved.tricks;
    }
    return {
      ok: true,
      table,
      par: { score: par.score, contracts: par.contracts },
      playTricks,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

// In a dedicated worker, the global postMessage sends the result back to the page.
addEventListener("message", (e: MessageEvent<string>) => {
  const parsed = requestSchema.safeParse(JSON.parse(e.data));
  if (!parsed.success) {
    postMessage({ ok: false, error: "Bad solver request" }, {});
    return;
  }
  void solve(parsed.data).then((r) => postMessage(r, {}));
});
