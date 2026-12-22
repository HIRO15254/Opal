import { SegmentedControl, useMantineColorScheme } from "@mantine/core";
import { useSyncExternalStore } from "react";

const CHOICES = [
  { value: "light", label: "明るい" },
  { value: "dark", label: "暗い" },
  { value: "auto", label: "端末に合わせる" },
];
const never = () => () => undefined;

/**
 * Light, dark or the device's scheme; kept in localStorage by Mantine. The server does not know
 * the choice, so none is marked until the browser has taken over.
 */
export function SchemeChoice() {
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const inBrowser = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return (
    <SegmentedControl
      aria-label="配色"
      size="xs"
      data={CHOICES}
      value={inBrowser ? colorScheme : ""}
      onChange={(v) => setColorScheme(v === "light" || v === "dark" ? v : "auto")}
    />
  );
}
