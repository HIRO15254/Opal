import { Badge } from "@mantine/core";
import type { Verdict } from "../lib/review/odds";

export const VERDICT_COLOR: Record<Verdict, string> = {
  good: "teal",
  fine: "green",
  questionable: "yellow",
  mistake: "red",
};

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  return (
    <Badge color={VERDICT_COLOR[verdict]} variant="light">
      {verdict}
    </Badge>
  );
}
