import { Alert, Center, Divider, Paper, Stack, Text, Title } from "@mantine/core";
import { Link } from "@void/react";
import type { ReactNode } from "react";

/** ログイン・新規登録画面の共通の枠。 */
export function Entry({
  title,
  action,
  error,
  children,
  other,
}: {
  title: string;
  /** React のフォームアクション。送信中は SubmitButton が自動で loading になる。 */
  action: (formData: FormData) => void;
  error: string | null;
  children: ReactNode;
  /** フォーム以外の入り方。 */
  other: ReactNode;
}) {
  return (
    <Center mih="100dvh" p="md">
      <Paper w="100%" maw={400} p="xl">
        <Text component={Link} href="/" fw={700} c="dimmed" td="none">
          Opal
        </Text>
        <Title order={1} fz={24} mb="lg">
          {title}
        </Title>
        <form action={action}>
          <Stack>
            {error && (
              <Alert color="red" role="alert">
                {error}
              </Alert>
            )}
            {children}
          </Stack>
        </form>
        <Divider label="または" my="lg" />
        <Stack gap="xs">{other}</Stack>
      </Paper>
    </Center>
  );
}
