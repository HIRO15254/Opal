import { Alert, Group, Paper, Stack, Text, Textarea } from "@mantine/core";
import { useRouter } from "@void/react";
import { useActionState } from "react";
import { fetch } from "void/client";
import { usdText } from "../../lib/claude-models";
import { errorText } from "../../lib/fetch-error";
import { formString } from "../../lib/form-data";
import type { DecisionKey, Thread } from "../../lib/review/prompt";
import { QUESTION_MAX } from "../../lib/review/words";
import { Prose } from "../Prose";
import { SubmitButton } from "../SubmitButton";

/** The questions about a decision with Claude's answers, and the form for the next one. */
export function Ask({
  boardId,
  decision,
  threads,
}: {
  boardId: number;
  decision: DecisionKey;
  threads: Array<Thread>;
}) {
  const router = useRouter();
  const turns = threads.find((t) => t.decision === decision)?.turns ?? [];
  const [error, submit] = useActionState(async (_: string | null, form: FormData) => {
    const question = formString(form, "question").trim();
    if (!question) {
      return null;
    }
    try {
      await fetch("/api/boards/[id]/ask", {
        method: "POST",
        params: { id: String(boardId) },
        body: { decision, question },
      });
    } catch (error_) {
      return errorText(error_);
    }
    await router.refresh({ resolveOn: "data" });
    return null;
  }, null);

  return (
    <Stack gap="sm">
      {turns.map((t) => (
        <Stack key={t.at + t.question} gap={6}>
          <Paper
            withBorder={false}
            radius="md"
            px="sm"
            py={6}
            maw="88%"
            bg="var(--mantine-color-default-hover)"
            style={{ alignSelf: "flex-end" }}
          >
            <Text fz="sm" style={{ whiteSpace: "pre-wrap" }}>
              <Prose text={t.question} />
            </Text>
          </Paper>
          <Text fz="sm" lh={1.75} style={{ whiteSpace: "pre-wrap" }}>
            <Prose text={t.answer} />{" "}
            <Text span fz="xs" c="dimmed">
              {usdText(t.costUsd)}
            </Text>
          </Text>
        </Stack>
      ))}
      <form action={submit}>
        <Group gap="xs" align="flex-end" wrap="nowrap">
          <Textarea
            name="question"
            aria-label="質問"
            placeholder="この判断について聞く"
            autosize
            minRows={1}
            maxRows={6}
            maxLength={QUESTION_MAX}
            flex={1}
          />
          <SubmitButton>聞く</SubmitButton>
        </Group>
      </form>
      {error && <Alert color="red">{error}</Alert>}
    </Stack>
  );
}
