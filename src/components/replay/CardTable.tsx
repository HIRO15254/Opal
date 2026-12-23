// The card table at one moment: the hands the user saw as cards, the hidden ones as what could
// be told about them, and in the middle the auction or the trick.
import { Text } from "@mantine/core";
import type { Seat, Suit } from "../../lib/bridge";
import { nextSeat, SUITS } from "../../lib/bridge";
import type { CallMoment, Moment, Places, Replay } from "../../lib/replay";
import { gist, knownAt, placesFrom, seen, suitOf } from "../../lib/replay";
import type { Grade } from "../../lib/review/grade";
import type { Claim, Hand } from "../../lib/review/info";
import { describe } from "../../lib/review/info";
import type { DecisionKey } from "../../lib/review/prompt";
import type { Odds } from "../../lib/review/odds";
import { CallText, SuitIcon } from "../cards";
import { GradeMark } from "../grade";
import { Prose } from "../Prose";
import classes from "./CardTable.module.css";

// Red and black apart, as players sort their cards.
const FAN: Array<Suit> = ["S", "H", "C", "D"];

export function roleOf(r: Replay, seat: Seat): string {
  if (seat === r.hero) {
    return "あなた";
  }
  if (seat === r.dummy) {
    return "ダミー";
  }
  if (seat === r.declarer) {
    return "ディクレアラー";
  }
  return seat === nextSeat(r.hero, 2) ? "パートナー" : "相手";
}

function Face({ card }: { card: string }) {
  return (
    <>
      {card.slice(1)}
      <SuitIcon suit={suitOf(card)} />
    </>
  );
}

export function Fan({
  hand,
  legal,
  chosen,
  marks,
  onPick,
}: {
  hand: Hand;
  /** The cards that may be played now; null when it is not this hand's turn. */
  legal: Array<string> | null;
  chosen: string | null;
  /** How each legal card would have been graded. */
  marks: Map<string, Grade> | null;
  /** Asks for a card instead of showing one. */
  onPick: ((card: string) => void) | null;
}) {
  return (
    <div className={classes.fan}>
      {FAN.map((u) =>
        hand[u] ? (
          <span key={u}>
            {hand[u].split("").map((rank) => {
              const card = u + rank;
              const can = legal?.includes(card) ?? false;
              const mark = can ? marks?.get(card) : undefined;
              return (
                <span key={card} className={classes.slot}>
                  {onPick && can ? (
                    <button
                      type="button"
                      className={classes.card}
                      data-suit={suitOf(card)}
                      data-played={card === chosen || undefined}
                      onClick={() => onPick(card)}
                    >
                      <Face card={card} />
                    </button>
                  ) : (
                    <span
                      className={classes.card}
                      data-suit={suitOf(card)}
                      data-dim={(legal && !can) || undefined}
                      data-played={card === chosen || undefined}
                    >
                      <Face card={card} />
                    </span>
                  )}
                  {marks && legal && (
                    <span className={classes.under}>
                      {mark && <GradeMark grade={mark} size={16} />}
                    </span>
                  )}
                </span>
              );
            })}
          </span>
        ) : null,
      )}
    </div>
  );
}

export function Rows({ hand }: { hand: Hand }) {
  return (
    <div className={classes.rows}>
      {SUITS.map((u) => (
        <span key={u}>
          <SuitIcon suit={u} />
          {hand[u] || "—"}
        </span>
      ))}
    </div>
  );
}

/** A hidden hand as the odds see it, or the gist of what is known about it. */
function Ghost({ seat, odds, claims }: { seat: Seat; odds: Odds | null; claims: Array<Claim> }) {
  const likely = odds?.seats.find((s) => s.seat === seat);
  if (likely) {
    return (
      <div className={classes.ghost}>
        <span>
          HCP{" "}
          <strong>
            {likely.hcp[0] === likely.hcp[1] ? likely.hcp[0] : `${likely.hcp[0]}–${likely.hcp[1]}`}
          </strong>
        </span>
        <span className={classes.lengths}>
          {likely.lengths.map((l) => (
            <span
              key={l.suit}
              className={classes.length}
              title={`${l.length}枚の見込み ${Math.round(l.chance * 100)}%`}
            >
              <SuitIcon suit={l.suit} />
              <b style={{ opacity: 0.35 + 0.65 * l.chance }}>{l.length}</b>
            </span>
          ))}
        </span>
      </div>
    );
  }
  const known = gist(claims);
  return (
    <div className={classes.ghost}>
      <span>{known ? <Prose text={describe(known)} /> : "まだ分からない"}</span>
    </div>
  );
}

const short = (text: string) => (text === "Pass" ? "P" : text);

function Auction({
  calls,
  places,
  at,
  onGo,
}: {
  calls: Array<CallMoment>;
  places: Places;
  at: Moment | null;
  onGo: (key: DecisionKey) => void;
}) {
  if (calls.length === 0) {
    return (
      <Text fz="xs" c="dimmed">
        ビッドの記録なし
      </Text>
    );
  }
  const columns = [places.left, places.top, places.right, places.bottom];
  const skip = columns.indexOf(calls[0].seat);
  return (
    <div className={classes.auction}>
      {columns.map((s) => (
        <b key={s}>{s}</b>
      ))}
      {calls.map((c, i) => (
        <button
          key={c.key}
          type="button"
          className={classes.call}
          style={i === 0 ? { gridColumnStart: skip + 1 } : undefined}
          data-own={c.own || undefined}
          data-bid={/^[1-7]/.test(c.text) || undefined}
          data-later={(at?.kind === "call" && c.n > at.n) || undefined}
          aria-current={at?.key === c.key ? "step" : undefined}
          onClick={() => onGo(c.key)}
        >
          {c.text === "Pass" || c.text === "X" || c.text === "XX" ? (
            short(c.text)
          ) : (
            <CallText text={c.text} bare />
          )}
        </button>
      ))}
    </div>
  );
}

const PLACES = ["top", "right", "bottom", "left"] as const;

export function CardTable({
  replay: r,
  moment: m,
  open,
  odds,
  claims,
  marks,
  hideChoice,
  onPick,
  onGo,
}: {
  replay: Replay;
  /** Null for the board as a whole: every hand as it was dealt. */
  moment: Moment | null;
  /** Show the hidden hands. */
  open: boolean;
  odds: Odds | null;
  claims: Array<Claim>;
  marks: Map<string, Grade> | null;
  /** The user is still thinking: do not show what they chose. */
  hideChoice: boolean;
  onPick: ((card: string) => void) | null;
  onGo: (key: DecisionKey) => void;
}) {
  const places = placesFrom(r.hero);
  const visible = m && !open ? seen(r, m) : PLACES.map((p) => places[p]);
  const hands = m?.kind === "card" ? m.before.hands : r.hands;
  const known = m ? knownAt(claims, r, m) : [];
  // The user's own choice is shown in the hand; everyone else's card is already on the table.
  const trick =
    m?.kind === "card"
      ? [...m.before.trick, ...(m.own ? [] : [{ seat: m.seat, card: m.card }])]
      : [];

  const [ours, theirs] =
    m?.kind === "card"
      ? r.declaring
        ? [m.before.won.declarer, m.before.won.defence]
        : [m.before.won.defence, m.before.won.declarer]
      : [0, 0];
  const tally = `${ours} – ${theirs}`;

  return (
    <div className={classes.table}>
      {PLACES.map((place) => {
        const seat = places[place];
        const turn = m?.seat === seat;
        const flat = place === "top" || place === "bottom";
        return (
          <div
            key={place}
            className={`${classes.seat} ${classes[place]}`}
            data-turn={turn || undefined}
          >
            <span className={classes.name}>
              <b>{seat}</b>
              {roleOf(r, seat)}
              {place === "bottom" && m?.kind === "card" && (
                <span className={classes.tally}>{tally}</span>
              )}
            </span>
            {!visible.includes(seat) ? (
              <Ghost seat={seat} odds={odds} claims={known.filter((c) => c.seat === seat)} />
            ) : flat ? (
              <Fan
                hand={hands[seat]}
                legal={m?.kind === "card" && turn && m.own ? m.legal : null}
                chosen={m?.kind === "card" && turn && !hideChoice ? m.card : null}
                marks={turn ? marks : null}
                onPick={turn ? onPick : null}
              />
            ) : (
              <Rows hand={hands[seat]} />
            )}
          </div>
        );
      })}

      <div className={classes.center}>
        {m?.kind === "card" ? (
          <div className={classes.trick}>
            {PLACES.map((place) => {
              const on = trick.find((c) => c.seat === places[place]);
              return on ? (
                <span
                  key={place}
                  className={classes.card}
                  data-place={place}
                  data-suit={suitOf(on.card)}
                  data-played={(on.seat === m.seat && !m.own) || undefined}
                >
                  <Face card={on.card} />
                </span>
              ) : (
                <span key={place} className={classes.empty} data-place={place} />
              );
            })}
            <span className={classes.won}>{tally}</span>
          </div>
        ) : (
          <Auction
            calls={r.moments.flatMap((x) => (x.kind === "call" ? [x] : []))}
            places={places}
            at={m}
            onGo={onGo}
          />
        )}
      </div>
    </div>
  );
}
