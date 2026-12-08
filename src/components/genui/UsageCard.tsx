import { Card, Stack, Table, Text } from "@mantine/core";
import type { MonthUsage } from "../../lib/genui/store";
import { modelLabel, MONTHLY_BUDGET_USD, usdText } from "../../lib/genui/models";

/** Settings card for admins: estimated generated-UI spend by month and model. */
export function UsageCard({ rows }: { rows: Array<MonthUsage> }) {
  return (
    <Card withBorder padding="md">
      <Stack gap="sm">
        <Text fw={600}>生成UIの使用量（推定）</Text>
        {rows.length === 0 ? (
          <Text fz="sm" c="dimmed">
            まだ使われていません
          </Text>
        ) : (
          <Table.ScrollContainer minWidth={420}>
            <Table striped>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>月</Table.Th>
                  <Table.Th>モデル</Table.Th>
                  <Table.Th ta="right">回数</Table.Th>
                  <Table.Th ta="right">Web 検索</Table.Th>
                  <Table.Th ta="right">費用</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((r) => (
                  <Table.Tr key={`${r.month}-${r.model}`}>
                    <Table.Td>{r.month}</Table.Td>
                    <Table.Td>{modelLabel(r.model)}</Table.Td>
                    <Table.Td ta="right">{r.count}</Table.Td>
                    <Table.Td ta="right">{r.webSearches}</Table.Td>
                    <Table.Td ta="right">{usdText(r.costUsd)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
        <Text fz="xs" c="dimmed">
          上限は月 {usdText(MONTHLY_BUDGET_USD)}（src/lib/genui/models.ts の
          MONTHLY_BUDGET_USD）。実際の請求額は Claude Console で確認してください。
        </Text>
      </Stack>
    </Card>
  );
}
