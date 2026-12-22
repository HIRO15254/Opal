import { Stack, Text } from "@mantine/core";
import type { Why } from "../../lib/review/odds";
import { gainText, lossText, percent } from "../../lib/review/words";
import type { Unit } from "../../lib/score";
import { CardText, HandText, SuitIcon } from "../cards";

function Layout({ when }: { when: Why["when"] }) {
  if ("card" in when) {
    return (
      <>
        {when.seat}が <CardText card={when.card} /> を{when.holds ? "持っている" : "持っていない"}
      </>
    );
  }
  const [lo, hi] = when.length;
  return (
    <>
      {when.seat}の <SuitIcon suit={when.suit} /> が
      {lo === hi
        ? `${lo}枚の`
        : hi >= 13
          ? `${lo}枚以上の`
          : lo === 0
            ? `${hi}枚以下の`
            : `${lo}〜${hi}枚の`}
    </>
  );
}

/** The layout of the hidden hands on which the card loses, with one deal as an example. */
export function LosesWhere({ why, unit, played }: { why: Why; unit: Unit; played: string }) {
  return (
    <Stack gap="xs">
      <Text fz="sm" lh={1.75}>
        <Layout when={why.when} />
        とき（{percent(why.share)}）、
        <CardText card={why.against} /> に対して{lossText(why.loss, unit)}。それ以外では
        {why.otherwise < 0
          ? `逆に${gainText(-why.otherwise, unit)}`
          : lossText(why.otherwise, unit)}
        。
      </Text>
      <Text fz="xs" c="dimmed" lh={1.75}>
        作ったディールの例（実際の配置ではありません）:{" "}
        {why.example.hands.map((h) => (
          <span key={h.seat}>
            {h.seat} <HandText hand={h.hand} />{" "}
          </span>
        ))}
        <br />
        <CardText card={why.against} /> なら{why.example.best}トリック、
        <CardText card={played} /> なら{why.example.played}トリック。
      </Text>
    </Stack>
  );
}
