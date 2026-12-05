import { Button, Group, Stack, Text, Title } from "@mantine/core";
import { Link, useShared } from "@void/react";

export default function HomePage() {
  const { auth } = useShared();

  return (
    <Stack gap="lg" py="xl">
      <Title order={1}>Void App Template</Title>
      <Text c="dimmed" maw={560}>
        Vite+・Void・Cloudflare・Mantine 10 で組んだテンプレートです。ログインすると、
        自分だけのメモを作成・削除できます。
      </Text>
      <Group>
        {auth.user ? (
          <Button component={Link} href="/dashboard">
            ダッシュボードへ
          </Button>
        ) : (
          <>
            <Button component={Link} href="/signup">
              新規登録
            </Button>
            <Button component={Link} href="/login" variant="default">
              ログイン
            </Button>
          </>
        )}
      </Group>
    </Stack>
  );
}
