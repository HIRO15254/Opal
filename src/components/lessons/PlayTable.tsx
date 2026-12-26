// A board at one card: the user's hand below, dummy where it sits, the trick so far between them,
// and the tricks before it.
import { Group, Text } from "@mantine/core";
import type { Seat } from "../../lib/bridge";
import { contractText } from "../../lib/bridge";
import type { PlaySpot } from "../../lib/lessons/lessons";
import type { CardMoment } from "../../lib/replay";
import { buildReplay, placesFrom, suitOf } from "../../lib/replay";
import { CardText, PlayedText } from "../cards";
import { Face, Fan, roleOf, Rows } from "../replay/CardTable";
import table from "../replay/CardTable.module.css";

const PLACES = ["top", "right", "bottom", "left"] as const;

/** The tricks that are over, a line each, led by the first seat named. */
function Before({ cards }: { cards: Array<CardMoment> }) {
  const tricks = cards.filter((_, i) => i % 4 === 0).map((c, i) => cards.slice(i * 4, i * 4 + 4));
  return (
    <div>
      {tricks.map((cs, i) => (
        <Group key={cs[0].key} gap="sm" fz="sm" c="dimmed" justify="center">
          <span>{i + 1}トリック目</span>
          {cs.map((c) => (
            <span key={c.key}>
              {c.seat} <CardText card={c.card} />
            </span>
          ))}
        </Group>
      ))}
    </div>
  );
}

export function PlayTable({ spot }: { spot: PlaySpot }) {
  const r = buildReplay(spot.board, spot.hero);
  const played = r?.moments.flatMap((x) => (x.kind === "card" ? [x] : [])) ?? [];
  const m = played.at(spot.card - 1);
  if (!r?.contract || !r.declarer || !m) {
    return null;
  }
  // As it stood before the card: a trick's fourth card already counts its winner.
  const won = played.at(spot.card - 2)?.won;
  const { declarer, defence } = spot.card > 1 && won ? won : { declarer: 0, defence: 0 };
  const [ours, theirs] = r.declaring ? [declarer, defence] : [defence, declarer];
  const places = placesFrom(r.declaring ? r.declarer : r.hero);
  const cards = (seat: Seat, place: (typeof PLACES)[number]) => {
    const hand = m.before.hands[seat];
    if (seat !== r.dummy && place !== "bottom") {
      return null;
    }
    return place === "left" || place === "right" ? (
      <Rows hand={hand} />
    ) : (
      <Fan
        hand={hand}
        legal={m.seat === seat ? m.legal : null}
        chosen={null}
        marks={null}
        onPick={null}
      />
    );
  };
  return (
    <>
      <div className={table.table} data-play>
        {PLACES.map((place) => (
          <div
            key={place}
            className={`${table.seat} ${table[place]}`}
            data-turn={places[place] === m.seat || undefined}
          >
            <span className={table.name}>
              <b>{places[place]}</b>
              {r.declaring && place === "bottom" ? "手元" : roleOf(r, places[place])}
            </span>
            {cards(places[place], place)}
          </div>
        ))}
        <div className={table.center}>
          <div className={table.trick}>
            {PLACES.map((place) => {
              const on = m.before.trick.find((c) => c.seat === places[place]);
              return on ? (
                <span
                  key={place}
                  className={table.card}
                  data-place={place}
                  data-suit={suitOf(on.card)}
                >
                  <Face card={on.card} />
                </span>
              ) : (
                <span key={place} className={table.empty} data-place={place} />
              );
            })}
          </div>
        </div>
        <div className={table.score}>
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
      </div>
      {m.trick > 1 && <Before cards={played.slice(0, (m.trick - 1) * 4)} />}
      <Text ta="center" fw={600}>
        {r.declaring && (m.seat === r.dummy ? "ダミーから" : "手元から")}
        どのカードを{m.before.trick.length === 0 ? "リードしますか？" : "出しますか？"}
      </Text>
    </>
  );
}
