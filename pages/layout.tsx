import "@mantine/core/styles.css";
import { Anchor, AppShell, Container, Group, MantineProvider, Text } from "@mantine/core";
import { Link, useRouter, useShared } from "@void/react";
import type { ReactNode } from "react";
import { auth } from "void/client";
import { ActionButton } from "../src/components/ActionButton";
import { ColorSchemeToggle } from "../src/components/ColorSchemeToggle";
import { theme } from "../src/theme";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <MantineProvider theme={theme} defaultColorScheme="auto">
      <AppShell header={{ height: 60 }} padding="md">
        <AppShell.Header>
          <Container size="md" h="100%">
            <Group h="100%" justify="space-between">
              <Anchor component={Link} href="/" fw={700} underline="never" c="inherit">
                Void App
              </Anchor>
              <Group gap="sm">
                <AuthMenu />
                <ColorSchemeToggle />
              </Group>
            </Group>
          </Container>
        </AppShell.Header>
        <AppShell.Main>
          <Container size="md">{children}</Container>
        </AppShell.Main>
      </AppShell>
    </MantineProvider>
  );
}

function AuthMenu() {
  const { auth: shared } = useShared();
  const router = useRouter();
  const user = shared.user;

  if (!user) {
    return (
      <Anchor component={Link} href="/login" size="sm">
        ログイン
      </Anchor>
    );
  }

  return (
    <>
      <Anchor component={Link} href="/dashboard" size="sm">
        ダッシュボード
      </Anchor>
      <Text size="sm" c="dimmed" visibleFrom="xs">
        {user.name}
      </Text>
      <ActionButton
        variant="default"
        size="xs"
        action={async () => {
          await auth.signOut();
          // ActionButton の Transition の中なので resolveOn: "data" が必要。
          await router.visit("/", { resolveOn: "data" });
        }}
      >
        ログアウト
      </ActionButton>
    </>
  );
}
