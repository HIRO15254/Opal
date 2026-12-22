// What each card the user could have played gives up, best first.
import { Box, Group, Table, Text } from "@mantine/core";
import type { Bands, Odds } from "../../lib/review/odds";
import { BANDS } from "../../lib/review/odds";
import { gradeOfLoss } from "../../lib/review/grade";
import type { Grade } from "../../lib/review/grade";
import { lossFigure, percent } from "../../lib/review/words";
import { CardList } from "../cards";
import { GradeMark, gradeColor } from "../grade";

type Option = Odds["options"][number];

/** Cards that do equally well share a row. */
function rowsOf(options: Array<Option>): Array<{ cards: Array<string>; option: Option }> {
  const rows: Array<{ cards: Array<string>; option: Option }> = [];
  for (const o of options) {
    const same = rows.find(
      ({ option: x }) =>
        x.loss.toFixed(3) === o.loss.toFixed(3) &&
        x.tricks.toFixed(3) === o.tricks.toFixed(3) &&
        x.goal.toFixed(3) === o.goal.toFixed(3),
    );
    if (same) {
      same.cards.push(o.card);
    } else {
      rows.push({ cards: [o.card], option: o });
    }
  }
  return rows;
}

/** The grade of every option at the bands given. */
export const gradesOfOptions = (odds: Odds, bands: Bands): Map<string, Grade> =>
  new Map(
    odds.options.map((o) => [o.card, gradeOfLoss(o.loss, o.sure, odds.unit ?? "tricks", bands)]),
  );

export function Options({
  odds,
  bands = BANDS[odds.unit ?? "tricks"],
  marks = gradesOfOptions(odds, bands),
  chosen,
  declaring,
}: {
  odds: Odds;
  bands?: Bands;
  marks?: Map<string, Grade>;
  chosen: string;
  declaring: boolean;
}) {
  const unit = odds.unit ?? "tricks";
  const most = Math.max(...odds.options.map((o) => o.loss), 0);
  return (
    <Table fz="sm" horizontalSpacing={6} verticalSpacing={6}>
      <Table.Thead style={{ whiteSpace: "nowrap" }}>
        <Table.Tr>
          <Table.Th pl={0}>カード</Table.Th>
          <Table.Th w="36%">損失</Table.Th>
          <Table.Th ta="right">{declaring ? "メイク" : "ダウン"}</Table.Th>
          <Table.Th ta="right" pr={0}>
            トリック
          </Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rowsOf(odds.options).map(({ cards, option: o }) => {
          const mine = cards.includes(chosen);
          const grade = marks.get(mine ? chosen : cards[0]) ?? "close";
          return (
            <Table.Tr key={o.card} fw={mine ? 650 : undefined}>
              <Table.Td pl={0}>
                <Group gap={6} wrap="nowrap">
                  <GradeMark grade={grade} size={16} />
                  <CardList cards={cards} />
                  {mine && (
                    <Text span fz="xs" fw={400} c="dimmed" style={{ whiteSpace: "nowrap" }}>
                      あなた
                    </Text>
                  )}
                </Group>
              </Table.Td>
              <Table.Td style={{ whiteSpace: "nowrap" }}>
                {lossFigure(o.loss, unit)}
                <Box
                  h={4}
                  miw={2}
                  w={`${most > 0 ? (Math.max(0, o.loss) / most) * 100 : 0}%`}
                  bg={gradeColor(grade)}
                  bdrs="xl"
                />
              </Table.Td>
              <Table.Td ta="right">{percent(o.goal)}</Table.Td>
              <Table.Td ta="right" pr={0}>
                {o.tricks.toFixed(2)}
              </Table.Td>
            </Table.Tr>
          );
        })}
      </Table.Tbody>
    </Table>
  );
}
