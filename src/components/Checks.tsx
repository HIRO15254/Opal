import { Loader, Text } from "@mantine/core";
import { useRouter } from "@void/react";
import { useEffect, useState } from "react";
import { fetch } from "void/client";

/** How often to ask how far the boards are, while some are being computed. */
const EVERY = 8000;

/**
 * How many of the user's boards are still being computed on the server, asked for as long as there
 * are any; the page is brought up to date whenever some are done.
 */
export function useChecks(): number {
  const router = useRouter();
  const { path } = router;
  const [left, setLeft] = useState(0);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let before: number | null = null;
    const ask = async () => {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") {
        return;
      }
      try {
        const now = await fetch("/api/checks");
        if (!live) {
          return;
        }
        setLeft(now.left);
        if (before !== null && now.left < before) {
          void router.refresh();
        }
        before = now.left;
      } catch {
        // Out of reach: asked again below, as if nothing had changed.
      }
      if (live && before !== 0) {
        timer = setTimeout(() => void ask(), EVERY);
      }
    };
    const again = () => void ask();
    again();
    document.addEventListener("visibilitychange", again);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", again);
    };
  }, [path, router]);
  return left;
}

/** How the computing goes; nothing while there is none. */
export const ChecksLeft = ({ left }: { left: number }) =>
  left > 0 ? (
    <Text component="div" fz="sm" c="dimmed" role="status">
      <Loader size={12} mr={7} aria-hidden />
      ボードを評価しています・全部で残り{left}ボード
    </Text>
  ) : null;
