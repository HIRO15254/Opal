import { Alert, Card, Group, Stack, Text, Textarea } from "@mantine/core";
import { action } from "@void/react";
import { useActionState } from "react";
import { formString } from "../../lib/form-data";
import { INSTRUCTIONS_MAX } from "../../lib/genui/models";
import { SubmitButton } from "../SubmitButton";

type State = { error: string | null; saved: boolean };

/** Settings card: the "AI への指示" added to every generated UI prompt. */
export function AiInstructionsCard({ instructions }: { instructions: string }) {
  const [state, save] = useActionState(
    async (_prev: State, formData: FormData): Promise<State> => {
      const res = await action("/settings?saveInstructions", {
        data: { instructions: formString(formData, "instructions") },
      });
      return res.ok ? { error: null, saved: true } : { error: res.error.message, saved: false };
    },
    { error: null, saved: false },
  );

  return (
    <Card withBorder padding="md">
      <form action={save}>
        <Stack gap="sm">
          <Stack gap={2}>
            <Text fw={600}>AI への指示</Text>
            <Text fz="sm" c="dimmed">
              生成UIを作るとき、毎回 AI に伝える指示です。例:
              見出しは短く。グラフは棒グラフを優先。数値は小数1桁。
            </Text>
          </Stack>
          <Textarea
            name="instructions"
            maxLength={INSTRUCTIONS_MAX}
            autosize
            minRows={4}
            defaultValue={instructions}
            aria-label="AI への指示"
          />
          {state.error && (
            <Alert color="red" variant="light">
              {state.error}
            </Alert>
          )}
          <Group justify="flex-end" gap="sm">
            {state.saved && (
              <Text fz="sm" c="dimmed">
                保存しました
              </Text>
            )}
            <SubmitButton>保存</SubmitButton>
          </Group>
        </Stack>
      </form>
    </Card>
  );
}
