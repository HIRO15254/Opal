import { Button, Group, Stack, Text, Title } from "@mantine/core";
import { Link } from "@void/react";

export default function HomePage() {
  return (
    <Stack gap="lg" p="xl" maw={560} mx="auto" mt="xl">
      <Title order={1}>Opal</Title>
      <Text c="dimmed">
        Import your Funbridge history (PBN from the History Exporter) and review every tournament
        and board: contracts, auction, play, double dummy and how the field played it.
      </Text>
      <Group>
        <Button component={Link} href="/signup">
          Sign up
        </Button>
        <Button component={Link} href="/login" variant="default">
          Log in
        </Button>
      </Group>
    </Stack>
  );
}
