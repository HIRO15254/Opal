import { Accordion } from "@mantine/core";
import type { ReactNode } from "react";

export interface Fold {
  value: string;
  title: ReactNode;
  body: ReactNode;
}

/** The details behind what is said first, each folded away until asked for. */
export function Folds({
  items,
  open,
  onChange,
}: {
  items: Array<Fold | null | undefined | false>;
  /** Kept by the caller, so that a detail left open stays open at the next moment. */
  open: Array<string>;
  onChange: (open: Array<string>) => void;
}) {
  return (
    <Accordion
      multiple
      value={open}
      onChange={onChange}
      styles={{
        control: { paddingInline: 4 },
        label: { paddingBlock: 10, fontSize: "var(--mantine-font-size-sm)", fontWeight: 600 },
        content: { paddingInline: 4, paddingTop: 2 },
      }}
    >
      {items.map(
        (x) =>
          x && (
            <Accordion.Item key={x.value} value={x.value}>
              <Accordion.Control>{x.title}</Accordion.Control>
              <Accordion.Panel>{x.body}</Accordion.Panel>
            </Accordion.Item>
          ),
      )}
    </Accordion>
  );
}
