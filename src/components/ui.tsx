import { ActionIcon, Box, Card, Group, Stack, Text } from "@mantine/core";
import { IconChevronLeft } from "@tabler/icons-react";
import type { LinkProps } from "@void/react";
import { Link } from "@void/react";
import type { ReactNode } from "react";

/** Screen title with an optional back link and right-side actions. */
export function PageHeader({
  title,
  back,
  right,
}: {
  title: ReactNode;
  back?: LinkProps["href"];
  right?: ReactNode;
}) {
  return (
    <Group h={44} wrap="nowrap" gap="xs" justify="space-between">
      <Box w={44}>
        {back && (
          <ActionIcon
            component={Link}
            href={back}
            variant="subtle"
            color="gray"
            size="lg"
            aria-label="Back"
          >
            <IconChevronLeft size={22} />
          </ActionIcon>
        )}
      </Box>
      <Text fw={700} fz={17} truncate ta="center" flex={1}>
        {title}
      </Text>
      <Group w={44} justify="flex-end" gap={0} wrap="nowrap">
        {right}
      </Group>
    </Group>
  );
}

export function Section({
  icon,
  title,
  right,
  children,
}: {
  icon?: ReactNode;
  title: ReactNode;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Stack gap={6}>
      <Group justify="space-between" mt={6}>
        <Group gap={6} c="dimmed">
          {icon}
          <Text fz="xs" fw={600} c="dimmed">
            {title}
          </Text>
        </Group>
        {right && (
          <Text fz="xs" c="dimmed">
            {right}
          </Text>
        )}
      </Group>
      {children}
    </Stack>
  );
}

export function Stat({
  label,
  icon,
  value,
}: {
  label: string;
  icon?: ReactNode;
  value: ReactNode;
}) {
  return (
    <Stack gap={2}>
      <Group gap={4} c="dimmed" fz="xs" wrap="nowrap">
        {icon}
        <span>{label}</span>
      </Group>
      <Text ff="monospace" fz={16} fw={500}>
        {value}
      </Text>
    </Stack>
  );
}

/** A bordered list whose rows are separated by hairlines. */
export function RowCard({ children }: { children: ReactNode }) {
  return (
    <Card withBorder padding={0} px="sm">
      <Stack gap={0} className="opal-rows">
        {children}
      </Stack>
    </Card>
  );
}

export const rowStyle = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  minHeight: 38,
  borderBottom: "1px solid var(--mantine-color-default-border)",
} as const;

export function Tile({ children }: { children: ReactNode }) {
  return (
    <Box
      w={40}
      h={40}
      style={{
        borderRadius: 9,
        background: "var(--mantine-color-default-hover)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      {children}
    </Box>
  );
}
