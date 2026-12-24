import { Replay } from "../../src/components/replay/Replay";
import { toSeat } from "../../src/lib/bridge";
import { buildReplay } from "../../src/lib/replay";
import type { Props } from "./[id].server";

export default function BoardPage(props: Props) {
  const { board: b, tournament: t, saved } = props;
  const game = buildReplay(b, toSeat(t.heroSeat, "S"));
  // Keyed by the saved row, so that another board or a new review starts afresh.
  return game ? (
    <Replay key={`${b.id}:${saved?.updatedAt ?? ""}`} {...props} game={game} />
  ) : (
    <p style={{ padding: 20 }}>このボードの配り札を読めませんでした。</p>
  );
}
