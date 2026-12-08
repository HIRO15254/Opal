import { Card, Group, Stack, Text } from "@mantine/core";
import { useRouter } from "@void/react";
import { auth } from "void/client";
import { ActionButton } from "../src/components/ActionButton";
import { ApiTokens } from "../src/components/ApiTokens";
import { ColorSchemeToggle } from "../src/components/ColorSchemeToggle";
import { AiInstructionsCard } from "../src/components/genui/AiInstructionsCard";
import { UsageCard } from "../src/components/genui/UsageCard";
import { SignInMethods } from "../src/components/SignInMethods";
import { PageHeader } from "../src/components/ui";
import type { Props } from "./settings.server";

export default function SettingsPage({
  user,
  signInMethods,
  linkError,
  tokens,
  aiInstructions,
  genuiUsage,
}: Props) {
  const router = useRouter();
  return (
    <Stack gap="sm" p="md" pt={4} maw={720} mx="auto">
      <PageHeader title="Settings" />
      <Card withBorder padding="md">
        <Stack gap={2}>
          <Text fw={600}>{user.name}</Text>
          <Text fz="sm" c="dimmed">
            {user.email}
          </Text>
        </Stack>
      </Card>
      <SignInMethods methods={signInMethods} linkError={linkError} />
      <Card withBorder padding="md">
        <Group justify="space-between">
          <Text>Light / dark</Text>
          <ColorSchemeToggle />
        </Group>
      </Card>
      <ApiTokens tokens={tokens} />
      {aiInstructions !== null && <AiInstructionsCard instructions={aiInstructions} />}
      {genuiUsage && <UsageCard rows={genuiUsage} />}
      <Group>
        <ActionButton
          variant="default"
          action={async () => {
            await auth.signOut();
            // Inside ActionButton's Transition, so resolveOn: "data" is required.
            await router.visit("/", { resolveOn: "data" });
          }}
        >
          Log out
        </ActionButton>
      </Group>
    </Stack>
  );
}
