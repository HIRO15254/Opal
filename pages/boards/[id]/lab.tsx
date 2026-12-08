import { Stack } from "@mantine/core";
import { routeUrl } from "void/routes";
import { SolverLab } from "../../../src/components/SolverLab";
import { PageHeader } from "../../../src/components/ui";
import { toSeat } from "../../../src/lib/bridge";
import type { Props } from "./lab.server";

export default function LabPage({ id, heroSeat, board, read }: Props) {
  return (
    <Stack gap="sm" p="md" pt={4} maw={1100} mx="auto">
      <PageHeader
        title={`Solver lab · Board ${board.boardNo}`}
        back={routeUrl("/boards/[id]", { params: { id: String(id) } })}
      />
      <SolverLab key={id} board={board} hero={toSeat(heroSeat, "S")} read={read} />
    </Stack>
  );
}
