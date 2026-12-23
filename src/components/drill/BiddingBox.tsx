import type { Strain } from "../../lib/bridge";
import { CallText } from "../cards";
import classes from "./Drill.module.css";

const LEVELS = [1, 2, 3, 4, 5, 6, 7];
const UP: Array<Strain> = ["C", "D", "H", "S", "NT"];

/** The calls laid out as in a bidding box; levels without any that can be made are left out. */
export function BiddingBox({
  can,
  picked = [],
  onCall,
}: {
  can: (call: string) => boolean;
  /** Where several may be chosen: those that are. */
  picked?: Array<string>;
  onCall: (call: string) => void;
}) {
  const key = (call: string) => (
    <button
      key={call}
      type="button"
      className={classes.bid}
      disabled={!can(call)}
      aria-pressed={picked.includes(call) || undefined}
      onClick={() => onCall(call)}
    >
      <CallText text={call} bare />
    </button>
  );
  return (
    <div className={classes.box}>
      <div className={classes.row} data-calls>
        {["Pass", "X", "XX"].map(key)}
      </div>
      {LEVELS.map(
        (l) =>
          UP.some((s) => can(`${l}${s}`)) && (
            <div key={l} className={classes.row}>
              {UP.map((s) => key(`${l}${s}`))}
            </div>
          ),
      )}
    </div>
  );
}
