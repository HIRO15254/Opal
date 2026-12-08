import "@mantine/core/styles.css";
import "@mantine/charts/styles.css";
import "../src/styles.css";
import {
  AppShell,
  Box,
  Group,
  MantineProvider,
  NavLink,
  Stack,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { IconCards, IconLayoutDashboard, IconSettings, IconUpload } from "@tabler/icons-react";
import { Link, useRouter, useShared } from "@void/react";
import type { ReactNode } from "react";
import { routeUrl } from "void/routes";
import { theme } from "../src/theme";

const TABS = [
  { href: "/tournaments", also: "/boards", label: "Boards", Icon: IconCards },
  { href: "/views", also: "/parts", label: "Views", Icon: IconLayoutDashboard },
  { href: "/import", label: "Import", Icon: IconUpload },
  { href: "/settings", label: "Settings", Icon: IconSettings },
] as const;

type Tab = (typeof TABS)[number];

function useActive(tab: Tab) {
  const path = useRouter().path;
  return path.startsWith(tab.href) || ("also" in tab && path.startsWith(tab.also));
}

export default function RootLayout({ children }: { children: ReactNode }) {
  const { auth, views } = useShared();
  const signedIn = Boolean(auth.user);

  return (
    <MantineProvider theme={theme} defaultColorScheme="auto">
      <AppShell
        padding={0}
        navbar={
          signedIn ? { width: 220, breakpoint: "sm", collapsed: { mobile: true } } : undefined
        }
      >
        {signedIn && (
          <AppShell.Navbar p="sm">
            <Group gap={8} px="xs" py="sm" mb="xs">
              <OpalMark />
              <Text fw={700}>Opal</Text>
            </Group>
            <Stack gap={2}>
              {TABS.map((t) => (
                <SideLink key={t.href} tab={t} />
              ))}
            </Stack>
            {views.length > 0 && (
              <>
                <Text fz="xs" fw={600} c="dimmed" px="sm" mt="md" mb={4}>
                  Views
                </Text>
                <Stack gap={2}>
                  {views.map((v) => (
                    <ViewLink key={v.id} id={v.id} title={v.title} />
                  ))}
                </Stack>
              </>
            )}
          </AppShell.Navbar>
        )}
        <AppShell.Main>
          <Box pb={signedIn ? { base: 84, sm: 0 } : 0} mih="100dvh">
            {children}
          </Box>
          {signedIn && <TabBar />}
        </AppShell.Main>
      </AppShell>
    </MantineProvider>
  );
}

function OpalMark() {
  return (
    <Box
      w={26}
      h={26}
      style={{
        borderRadius: 8,
        background: "var(--mantine-primary-color-filled)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "var(--mantine-color-white)",
        fontWeight: 800,
        fontSize: 14,
      }}
      aria-hidden
    >
      O
    </Box>
  );
}

function SideLink({ tab }: { tab: Tab }) {
  const active = useActive(tab);
  return (
    <NavLink
      component={Link}
      href={tab.href}
      label={tab.label}
      leftSection={<tab.Icon size={18} />}
      active={active}
      style={{ borderRadius: 8 }}
    />
  );
}

function ViewLink({ id, title }: { id: number; title: string }) {
  const href = routeUrl("/views/[id]", { params: { id: String(id) } });
  const active = useRouter().path === href;
  return (
    <NavLink
      component={Link}
      href={href}
      label={title}
      active={active}
      style={{ borderRadius: 8 }}
    />
  );
}

function TabBar() {
  return (
    <Box
      component="nav"
      hiddenFrom="sm"
      style={{
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        height: 72,
        paddingBottom: "env(safe-area-inset-bottom)",
        background: "var(--mantine-color-body)",
        borderTop: "1px solid var(--mantine-color-default-border)",
        display: "flex",
        zIndex: 100,
      }}
    >
      {TABS.map((t) => (
        <TabItem key={t.href} tab={t} />
      ))}
    </Box>
  );
}

function TabItem({ tab }: { tab: Tab }) {
  const active = useActive(tab);
  return (
    <UnstyledButton
      component={Link}
      href={tab.href}
      aria-current={active ? "page" : undefined}
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
        color: active ? "var(--mantine-primary-color-text)" : "var(--mantine-color-dimmed)",
      }}
    >
      <tab.Icon size={22} />
      <Text fz={11} fw={500} c="inherit">
        {tab.label}
      </Text>
    </UnstyledButton>
  );
}
