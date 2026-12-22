// The few shapes every page is made of.
import type { ContainerProps } from "@mantine/core";
import { Container, Group, Paper, Stack, Text, Title } from "@mantine/core";
import type { ReactNode } from "react";

export function Page({
  title,
  note,
  right,
  size = "md",
  children,
}: {
  title: ReactNode;
  note?: ReactNode;
  right?: ReactNode;
  size?: ContainerProps["size"];
  children: ReactNode;
}) {
  return (
    <Container size={size} py={{ base: "md", sm: "xl" }}>
      <Stack gap="lg">
        <Group justify="space-between" align="flex-end" gap="sm">
          <div>
            <Title order={1} fz={{ base: 22, sm: 28 }}>
              {title}
            </Title>
            {note && (
              <Text c="dimmed" fz="sm" mt={4}>
                {note}
              </Text>
            )}
          </div>
          {right}
        </Group>
        {children}
      </Stack>
    </Container>
  );
}

/** A panel with a heading. */
export function Block({
  title,
  note,
  right,
  children,
}: {
  title?: ReactNode;
  note?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Paper component="section" p={{ base: "md", sm: "lg" }}>
      {title && (
        <Group justify="space-between" align={note ? "flex-start" : "center"} mb="sm" gap="xs">
          <div>
            <Title order={2} fz="md">
              {title}
            </Title>
            {note && (
              <Text c="dimmed" fz="sm">
                {note}
              </Text>
            )}
          </div>
          {right}
        </Group>
      )}
      {children}
    </Paper>
  );
}
