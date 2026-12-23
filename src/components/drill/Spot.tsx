// What the user sees of a drill's question: the auction so far and their hand; and, once they ask
// for them, the other hands.
import { Text } from "@mantine/core";
import type { Seat } from "../../lib/bridge";
import { nextSeat, parseDeal, SEATS, SUITS } from "../../lib/bridge";
import type { Question } from "../../lib/drill/question";
import { HERO, VULNERABLE, VULNERABLE_LABEL } from "../../lib/drill/spec";
import type { Hand } from "../../lib/review/info";
import { handHcp } from "../../lib/review/info";
import { CallText, PlayedText } from "../cards";
import { Fan, Rows } from "../replay/CardTable";
import table from "../replay/CardTable.module.css";
import { SEAT_NAME } from "./AuctionEdit";
import classes from "./Drill.module.css";

const COLUMNS: Array<Seat> = ["W", "N", "E", "S"];

export function AuctionSoFar({
  dealer,
  calls,
  asking,
  chosen,
}: {
  dealer: Seat;
  calls: Array<string>;
  /** The user is to call next. */
  asking: boolean;
  /** What they called. */
  chosen: string | null;
}) {
  const skip = COLUMNS.indexOf(dealer);
  const said = chosen ? [...calls, chosen] : calls;
  const seatOf = (i: number) => nextSeat(dealer, i);
  return (
    <div className={table.auction}>
      {COLUMNS.map((s) => (
        <b key={s} title={SEAT_NAME[s]}>
          {s}
        </b>
      ))}
      {said.map((c, i) => (
        <span
          key={i}
          className={table.call}
          style={{ cursor: "default", ...(i === 0 && { gridColumnStart: skip + 1 }) }}
          data-own={seatOf(i) === HERO || undefined}
          data-bid={/^[1-7]/.test(c) || undefined}
          aria-current={chosen && i === calls.length ? "step" : undefined}
        >
          {c === "Pass" ? "P" : c === "X" || c === "XX" ? c : <CallText text={c} bare />}
        </span>
      ))}
      {asking && !chosen && (
        <span
          className={`${table.call} ${classes.now}`}
          style={calls.length === 0 ? { gridColumnStart: skip + 1 } : undefined}
        >
          ?
        </span>
      )}
    </div>
  );
}

export const SeatName = ({ seat, hand }: { seat: Seat; hand?: Hand }) => (
  <span className={table.name}>
    <b>{seat}</b>
    {SEAT_NAME[seat]}
    {hand && <strong>{handHcp(hand)} HCP</strong>}
  </span>
);

function OtherHands({ hands }: { hands: Record<Seat, Hand> }) {
  return (
    <div className={classes.others}>
      {SEATS.filter((s) => s !== HERO).map((s) => (
        <div key={s} data-seat={s}>
          <SeatName seat={s} hand={hands[s]} />
          <Rows hand={hands[s]} />
        </div>
      ))}
    </div>
  );
}

/** The whole of it: scoring, auction and hand, with the answer once there is one. */
export function Spot({
  question: q,
  choice,
  picked = null,
  onPick = null,
  open,
  auction = null,
}: {
  question: Question;
  choice: string | null;
  /** A card picked up but not led yet. */
  picked?: string | null;
  onPick?: ((card: string) => void) | null;
  /** Show the other hands. */
  open: boolean;
  /** The auction to its end, when it was bid on. */
  auction?: Array<string> | null;
}) {
  const hands = parseDeal(q.deal);
  if (!hands) {
    return null;
  }
  const hand = hands[HERO];
  const lead = q.kind === "lead";
  return (
    <div className={classes.spot}>
      <Text fz="sm" c="dimmed">
        {q.unit === "mp" ? "MP" : "IMP"}・
        {VULNERABLE_LABEL[VULNERABLE.find((v) => v === q.vulnerable) ?? "any"]}
        {lead && (
          <>
            ・
            <PlayedText contract={q.contract} declarer={q.declarer} />
          </>
        )}
      </Text>
      <AuctionSoFar
        dealer={q.dealer}
        calls={auction ?? q.calls}
        asking={!lead && !auction}
        chosen={lead || auction ? null : choice}
      />
      {open && <OtherHands hands={hands} />}
      <div className={classes.hand}>
        <Fan
          hand={hand}
          legal={lead ? SUITS.flatMap((u) => hand[u].split("").map((r) => u + r)) : null}
          chosen={lead ? (choice ?? picked) : null}
          marks={lead && choice ? new Map(q.options.map((o) => [o.card, o.grade])) : null}
          onPick={lead && !choice ? onPick : null}
        />
      </div>
      <SeatName seat={HERO} hand={hand} />
    </div>
  );
}
