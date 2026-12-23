import "@mantine/core/styles.css";
import "../src/styles.css";
import { AppShell, Button, Group, MantineProvider, Text } from "@mantine/core";
import { IconList, IconPlayCard, IconSettings, IconTargetArrow } from "@tabler/icons-react";
import { Link, useRouter, useShared } from "@void/react";
import type { ReactNode } from "react";
import { theme } from "../src/theme";
import classes from "./layout.module.css";

const NAV = [
  { href: "/", under: [], label: "見直す", Icon: IconPlayCard },
  {
    href: "/drills",
    under: ["/drills", "/lessons", "/answers"],
    label: "練習",
    Icon: IconTargetArrow,
  },
  {
    href: "/tournaments",
    under: ["/tournaments", "/boards", "/import", "/tags"],
    label: "記録",
    Icon: IconList,
  },
  { href: "/settings", under: ["/settings"], label: "設定", Icon: IconSettings },
] as const;

export default function RootLayout({ children }: { children: ReactNode }) {
  const { auth } = useShared();
  const path = useRouter().path;
  // A board, a drill and an answer bring their own bars to a narrow screen, with the way back in them.
  const tabs = Boolean(auth.user) && !/^\/(boards|drills|answers)\/./.test(path);
  const nav = NAV.map((n) => ({
    ...n,
    on: path === n.href || n.under.some((u) => path.startsWith(u)),
  }));

  return (
    <MantineProvider theme={theme} defaultColorScheme="auto">
      <AppShell
        header={auth.user ? { height: { base: 0, md: 56 } } : undefined}
        footer={
          tabs ? { height: { base: "calc(56px + env(safe-area-inset-bottom))", md: 0 } } : undefined
        }
      >
        {auth.user && (
          <AppShell.Header px="lg" visibleFrom="md">
            <Group h="100%" gap="lg">
              <Text component={Link} href="/" fw={700} fz="lg" c="inherit" td="none">
                Opal
              </Text>
              <Group component="nav" gap={4}>
                {nav.map((n) => (
                  <Button
                    key={n.href}
                    component={Link}
                    href={n.href}
                    size="compact-md"
                    fz="sm"
                    px="sm"
                    variant={n.on ? "light" : "subtle"}
                    c={n.on ? undefined : "dimmed"}
                    aria-current={n.on ? "page" : undefined}
                  >
                    {n.label}
                  </Button>
                ))}
              </Group>
            </Group>
          </AppShell.Header>
        )}
        <AppShell.Main>{children}</AppShell.Main>
        {tabs && (
          <AppShell.Footer component="nav" hiddenFrom="md" className={classes.tabs}>
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={classes.tab}
                aria-current={n.on ? "page" : undefined}
              >
                <n.Icon size={22} stroke={1.7} aria-hidden />
                {n.label}
              </Link>
            ))}
          </AppShell.Footer>
        )}
      </AppShell>
    </MantineProvider>
  );
}
