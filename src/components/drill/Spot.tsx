// What the user sees of a drill's question: the auction so far and their hand; and, once they ask
// for them, the other hands.
import type { Seat } from "../../lib/bridge";
import { nextSeat, SEATS } from "../../lib/bridge";
import { HERO } from "../../lib/drill/spec";
import type { Hand } from "../../lib/review/info";
import { handHcp } from "../../lib/review/info";
import { CallText } from "../cards";
import { Rows } from "../replay/CardTable";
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

export function OtherHands({ hands }: { hands: Record<Seat, Hand> }) {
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
