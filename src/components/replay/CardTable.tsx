// The card table at one moment: the hands the user saw as cards, the hidden ones as what could
// be told about them, and in the middle the auction or the trick.
import { Text } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconInfoCircle } from "@tabler/icons-react";
import { useState } from "react";
import type { Seat, Suit } from "../../lib/bridge";
import { contractText, endOf, nextSeat, SUITS } from "../../lib/bridge";
import type { CallMoment, CardMoment, Moment, Places, Replay } from "../../lib/replay";
import { boundsAt, knownAt, placesFrom, seen, suitOf } from "../../lib/replay";
import type { Grade } from "../../lib/review/grade";
import type { Guesses } from "../../lib/review/guess";
import type { Claim, Hand } from "../../lib/review/info";
import type { DecisionKey } from "../../lib/review/prompt";
import { CallText, PlayedText, SuitIcon } from "../cards";
import { GradeMark } from "../grade";
import classes from "./CardTable.module.css";
import { Ghost, SeatSheet } from "./HiddenHand";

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

const short = (text: string) => (text === "Pass" ? "P" : text);

function Auction({
  calls,
  unanswered,
  places,
  at,
  onGo,
}: {
  calls: Array<CallMoment>;
  unanswered: number | null;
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
      {calls.slice(0, unanswered ?? undefined).map((c, i) => (
        <button
          key={c.key}
          type="button"
          className={classes.call}
          style={i === 0 ? { gridColumnStart: skip + 1 } : undefined}
          data-own={c.own || undefined}
          data-bid={(c.n !== unanswered && /^[1-7]/.test(c.text)) || undefined}
          data-later={(at?.kind === "call" && c.n > at.n) || undefined}
          aria-current={at?.key === c.key ? "step" : undefined}
          aria-label={c.n === unanswered ? "あなたのコール（未回答）" : undefined}
          onClick={() => onGo(c.key)}
        >
          {c.n === unanswered ? (
            "?"
          ) : c.text === "Pass" || c.text === "X" || c.text === "XX" ? (
            short(c.text)
          ) : (
            <CallText text={c.text} bare />
          )}
        </button>
      ))}
    </div>
  );
}

/** The contract the auction has come to. */
function Standing({ calls }: { calls: Array<CallMoment> }) {
  const end = endOf(calls);
  return (
    <div className={classes.score}>
      <span>
        <small>いまのコントラクト</small>
        {end ? (
          <PlayedText contract={contractText(end.contract)} declarer={end.declarer} />
        ) : (
          "まだなし"
        )}
      </span>
    </div>
  );
}

/** The contract, and the tricks each side has. */
function Score({ replay: r, won }: { replay: Replay; won: CardMoment["won"] }) {
  if (!r.contract) {
    return null;
  }
  const [ours, theirs] = r.declaring ? [won.declarer, won.defence] : [won.defence, won.declarer];
  return (
    <div className={classes.score}>
      <PlayedText contract={contractText(r.contract)} declarer={r.declarer} />
      <span>
        <small>自分側のトリック</small>
        <b>{ours}</b>
      </span>
      <span>
        <small>相手側のトリック</small>
        <b>{theirs}</b>
      </span>
    </div>
  );
}

const PLACES = ["top", "right", "bottom", "left"] as const;

export function CardTable({
  replay: r,
  moment: m,
  open,
  guesses,
  uncomputed,
  claims,
  marks,
  hideChoice,
  unanswered,
  onPick,
  onGo,
}: {
  replay: Replay;
  /** Null for the board as a whole: every hand as it was dealt. */
  moment: Moment | null;
  /** Show the hidden hands. */
  open: boolean;
  /** How the hidden hands probably looked; null while the user is to think for themselves. */
  guesses: Guesses | null;
  /** The server has not got to the guesses yet. */
  uncomputed: boolean;
  claims: Array<Claim>;
  marks: Map<string, Grade> | null;
  /** The user is still thinking: do not show what they chose. */
  hideChoice: boolean;
  /** The next call the user is to find first: it and those after it stay out of sight. */
  unanswered: number | null;
  onPick: ((card: string) => void) | null;
  onGo: (key: DecisionKey) => void;
}) {
  const places = placesFrom(r.hero);
  const visible = m && !open ? seen(r, m) : PLACES.map((p) => places[p]);
  const hands = m?.kind === "card" ? m.before.hands : r.hands;
  const known = m ? knownAt(claims, r, m) : [];
  const bounds = m ? boundsAt(r, m, claims) : null;
  // Nobody declares before the auction is over, and who will is not told while a call is asked for.
  const role = (seat: Seat) =>
    roleOf(
      m?.kind === "call" || unanswered !== null ? { ...r, declarer: null, dummy: null } : r,
      seat,
    );
  // The hidden hand asked about; kept while its sheet slides out.
  const [asked, setAsked] = useState<Seat | null>(null);
  const [asking, { open: ask, close: closeAsk }] = useDisclosure(false);
  const about = asked && bounds?.get(asked);
  const trick =
    m?.kind === "card"
      ? [...m.before.trick, ...(hideChoice ? [] : [{ seat: m.seat, card: m.card }])]
      : [];
  const calls = r.moments.flatMap((x) => (x.kind === "call" ? [x] : []));

  return (
    <div className={classes.table} data-play={m?.kind === "card" || undefined}>
      {PLACES.map((place) => {
        const seat = places[place];
        const turn = m?.seat === seat;
        const flat = place === "top" || place === "bottom";
        const hidden = visible.includes(seat) ? undefined : bounds?.get(seat);
        const name = (
          <span className={classes.name}>
            <b>{seat}</b>
            {role(seat)}
            {hidden && <IconInfoCircle size={14} aria-hidden />}
          </span>
        );
        return (
          <div
            key={place}
            className={`${classes.seat} ${classes[place]}`}
            data-turn={turn || undefined}
          >
            {!hidden && name}
            {hidden && m ? (
              <button
                type="button"
                className={classes.hidden}
                aria-haspopup="dialog"
                onClick={() => {
                  setAsked(seat);
                  ask();
                }}
              >
                {name}
                <Ghost moment={m} seat={seat} bounds={hidden} guesses={guesses} wide={flat} />
              </button>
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

      {m && asked && about && (
        <SeatSheet
          opened={asking && !visible.includes(asked)}
          onClose={closeAsk}
          title={`${asked}（${role(asked)}）の手`}
          replay={r}
          moment={m}
          seat={asked}
          bounds={about}
          claims={known}
          guesses={guesses}
          uncomputed={uncomputed}
        />
      )}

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
                  data-played={on.seat === m.seat || undefined}
                >
                  <Face card={on.card} />
                </span>
              ) : (
                <span key={place} className={classes.empty} data-place={place} />
              );
            })}
          </div>
        ) : (
          <Auction calls={calls} unanswered={unanswered} places={places} at={m} onGo={onGo} />
        )}
      </div>

      {m?.kind === "card" && <Score replay={r} won={hideChoice ? m.before.won : m.won} />}
      {m?.kind === "call" && (
        <Standing calls={calls.filter((c) => (hideChoice ? c.n < m.n : c.n <= m.n))} />
      )}
    </div>
  );
}
