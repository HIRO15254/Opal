import type { ButtonProps } from "@mantine/core";
import { Alert, Stack } from "@mantine/core";
import { useRouter } from "@void/react";
import type { ReactNode } from "react";
import { useState } from "react";
import { fetch } from "void/client";
import { routeUrl } from "void/routes";
import type { Spec } from "../../lib/drill/spec";
import { errorText } from "../../lib/fetch-error";
import { ActionButton } from "../ActionButton";

/** Opens the drill of these conditions, and says so when there can be none. */
export function StartDrill({
  spec,
  children,
  ...props
}: Omit<ButtonProps, "loading"> & { spec: Spec; children: ReactNode }) {
  const router = useRouter();
  const [failed, setFailed] = useState<{ spec: Spec; text: string } | null>(null);
  return (
    <Stack gap="sm">
      {/* What was wrong with other conditions says nothing of these. */}
      {failed?.spec === spec && <Alert color="red">{failed.text}</Alert>}
      <ActionButton
        size="md"
        {...props}
        action={async () => {
          try {
            const { id } = await fetch("/api/drills", { method: "POST", body: { spec } });
            await router.visit(routeUrl("/drills/[id]", { params: { id: String(id) } }), {
              resolveOn: "data",
            });
          } catch (error) {
            setFailed({ spec, text: errorText(error) });
          }
        }}
      >
        {children}
      </ActionButton>
    </Stack>
  );
}
