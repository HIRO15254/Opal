// The auction a drill starts from, put together call by call: who opens, and what each of the
// following may have said.
import { Button, Group, SegmentedControl, Stack, Text } from "@mantine/core";
import { useState } from "react";
import type { Seat } from "../../lib/bridge";
import { isSeat, nextSeat } from "../../lib/bridge";
import type { BidSpec } from "../../lib/drill/spec";
import { HERO } from "../../lib/drill/spec";
import type { Said } from "../../lib/review/sim";
import { menuAt } from "../../lib/review/system";
import { CallText } from "../cards";
import { BiddingBox } from "./BiddingBox";

export const SEAT_NAME: Record<Seat, string> = {
  N: "パートナー",
  E: "右の相手",
  S: "あなた",
  W: "左の相手",
};
const OPENERS: Array<Seat> = ["S", "N", "E", "W"];

type Course = Pick<BidSpec, "opener" | "calls">;

// Auctions looked at to find what can be said next.
const WAYS = 24;

/** The calls the systems have for the next seat after any of the ways the auction may have gone. */
function possible(first: Seat, calls: Course["calls"]): Set<string> {
  let ways: Array<Array<Said>> = [[]];
  calls.forEach((turn, i) => {
    ways = ways
      .flatMap((said) => turn.map((text) => [...said, { seat: nextSeat(first, i), text }]))
      .slice(0, WAYS);
  });
  const seat = nextSeat(first, calls.length);
  const found = new Set(ways.flatMap((said) => menuAt(said, seat, HERO).map((o) => o.call)));
  if (calls.length === 0) {
    found.delete("Pass");
  }
  return found;
}

/** The calls of a course in a row; the last is the user's turn. */
export function CourseText({ course }: { course: Course }) {
  return (
    <Group gap={6}>
      {course.calls.map((turn, i) => (
        <Group key={i} gap={3} title={SEAT_NAME[nextSeat(course.opener ?? HERO, i)]}>
          {turn.map((c, k) => (
            <span key={c}>
              {k > 0 && "/"}
              <CallText text={c} />
            </span>
          ))}
          <Text span c="dimmed">
            –
          </Text>
        </Group>
      ))}
      <Text span fw={650}>
        あなた
      </Text>
    </Group>
  );
}

export function AuctionEdit({
  course,
  onDone,
}: {
  course: Course;
  onDone: (course: Course) => void;
}) {
  const [first, setFirst] = useState<Seat>(course.opener ?? HERO);
  const [calls, setCalls] = useState(course.calls);
  const [picked, setPicked] = useState<Array<string>>([]);
  // The user's own turn: where the drill begins, unless their call is given too.
  const [further, setFurther] = useState(false);
  const seat = nextSeat(first, calls.length);
  const mine = seat === HERO && !further;
  const options = possible(first, calls);

  const back = (to: number) => {
    setPicked(calls[to] ?? []);
    setCalls(calls.slice(0, to));
    setFurther(nextSeat(first, to) === HERO);
  };

  return (
    <Stack gap="md">
      <div>
        <Text fz="sm" fw={600} mb={6}>
          最初にビッドする人
        </Text>
        <SegmentedControl
          fullWidth
          size="xs"
          data={OPENERS.map((s) => ({ value: s, label: SEAT_NAME[s] }))}
          value={first}
          onChange={(v) => {
            if (isSeat(v)) {
              setFirst(v);
              setCalls([]);
              setPicked([]);
              setFurther(false);
            }
          }}
        />
      </div>
      {calls.length > 0 && (
        <Group gap={6}>
          {calls.map((turn, i) => (
            <Button key={i} variant="default" size="compact-md" px={8} onClick={() => back(i)}>
              <Text span fz="xs" c="dimmed" mr={6}>
                {SEAT_NAME[nextSeat(first, i)]}
              </Text>
              {turn.slice(0, 3).map((c, k) => (
                <span key={c}>
                  {k > 0 && "/"}
                  <CallText text={c} bare />
                </span>
              ))}
              {turn.length > 3 && "…"}
            </Button>
          ))}
        </Group>
      )}
      {mine ? (
        <Stack gap="xs">
          <Text fz="sm">
            {calls.length === 0
              ? "まだ誰もオープンしていません。あなたの番です。"
              : "ここで、あなたの番です。"}
          </Text>
          <Button onClick={() => onDone({ opener: calls.length === 0 ? null : first, calls })}>
            この場面にする
          </Button>
          <Button variant="default" onClick={() => setFurther(true)}>
            あなたのコールも決めて、先へ進める
          </Button>
        </Stack>
      ) : (
        <Stack gap="xs">
          <Text fz="sm" fw={600}>
            {SEAT_NAME[seat]}のコール（いくつでも）
          </Text>
          <BiddingBox
            can={(call) => options.has(call)}
            picked={picked}
            onCall={(call) =>
              setPicked(
                picked.includes(call) ? picked.filter((c) => c !== call) : [...picked, call],
              )
            }
          />
          <Button
            disabled={picked.length === 0}
            onClick={() => {
              setCalls([...calls, picked]);
              setPicked([]);
              setFurther(false);
            }}
          >
            次の人へ
          </Button>
        </Stack>
      )}
    </Stack>
  );
}
