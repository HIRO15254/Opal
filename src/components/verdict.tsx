import { Badge } from "@mantine/core";
import type { Verdict } from "../lib/review/odds";

export const VERDICT_COLOR: Record<Verdict, string> = {
  good: "teal",
  fine: "green",
  questionable: "yellow",
  mistake: "red",
};

export const VERDICT_LABEL: Record<Verdict, string> = {
  good: "好判断",
  fine: "妥当",
  questionable: "疑問",
  mistake: "ミス",
};

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  return (
    <Badge color={VERDICT_COLOR[verdict]} variant="light" tt="none">
      {VERDICT_LABEL[verdict]}
    </Badge>
  );
}
