import { Table, Text } from "@mantine/core";
import { useRouter } from "@void/react";
import { ActionButton } from "../src/components/ActionButton";
import { ApiTokens } from "../src/components/ApiTokens";
import { SchemeChoice } from "../src/components/SchemeChoice";
import { SignInMethods } from "../src/components/SignInMethods";
import { Block, Page } from "../src/components/ui";
import { auth } from "../src/lib/auth-client";
import { modelLabel, MONTHLY_BUDGET_USD, usdText } from "../src/lib/claude-models";
import type { Props } from "./settings.server";

export default function SettingsPage({
  user,
  signInMethods,
  passkeys,
  linkError,
  tokens,
  claudeUsage,
}: Props) {
  const router = useRouter();
  return (
    <Page
      size="xs"
      title="設定"
      note={`${user.name}・${user.email}`}
      right={
        <ActionButton
          size="xs"
          variant="default"
          action={async () => {
            await auth.signOut();
            // Inside ActionButton's Transition, so resolveOn: "data" is required.
            await router.visit("/", { resolveOn: "data" });
          }}
        >
          ログアウト
        </ActionButton>
      }
    >
      <ApiTokens tokens={tokens} />
      <SignInMethods methods={signInMethods} passkeys={passkeys} linkError={linkError} />
      <Block title="配色">
        <SchemeChoice />
      </Block>
      {claudeUsage && (
        <Block
          title="Claudeのレビューの費用"
          note={`推定額です。上限は月 ${usdText(MONTHLY_BUDGET_USD)}。`}
        >
          {claudeUsage.length === 0 ? (
            <Text fz="sm" c="dimmed">
              まだ使っていません。
            </Text>
          ) : (
            <Table horizontalSpacing={0}>
              <Table.Tbody>
                {claudeUsage.map((r) => (
                  <Table.Tr key={`${r.month}-${r.model}`}>
                    <Table.Td>{r.month}</Table.Td>
                    <Table.Td c="dimmed">{modelLabel(r.model)}</Table.Td>
                    <Table.Td ta="right" c="dimmed">
                      {r.count}回
                    </Table.Td>
                    <Table.Td ta="right">{usdText(r.costUsd)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
        </Block>
      )}
    </Page>
  );
}
