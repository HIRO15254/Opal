import { Button } from "@mantine/core";
import type { ReactNode } from "react";
import { useState } from "react";

/** A long list that is shown only when asked for. */
export function More({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      {open && children}
      <Button
        size="compact-sm"
        variant="subtle"
        c="dimmed"
        ml={-8}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? "閉じる" : label}
      </Button>
    </div>
  );
}
