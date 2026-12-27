// The hands to try at the end of a lesson, one at a time.
import { Alert, Button, Group, Paper, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconCheck, IconX } from "@tabler/icons-react";
import { useRouter } from "@void/react";
import { useState } from "react";
import { fetch } from "void/client";
import { HERO } from "../../lib/drill/spec";
import type { Exercise, Lesson, PlayExercise } from "../../lib/lessons/lessons";
import { drillOf } from "../../lib/lessons/lessons";
import { exerciseKey } from "../../lib/lessons/progress";
import type { Hand } from "../../lib/review/info";
import { ActionButton } from "../ActionButton";
import { CallText, CardText } from "../cards";
import drill from "../drill/Drill.module.css";
import { AuctionSoFar, SeatName } from "../drill/Spot";
import { Prose } from "../Prose";
import { Fan } from "../replay/CardTable";
import { PlayTable } from "./PlayTable";

const handOf = (text: string): Hand => {
  const [S = "", H = "", D = "", C = ""] = text.split(".");
  return { S, H, D, C };
};

const QUESTION = { bid: "何とコールしますか？", lead: "どのカードをリードしますか？" };

function Spot({ exercise: e, kind }: { exercise: Exercise; kind: "bid" | "lead" }) {
  const hand = handOf(e.hand);
  return (
    <>
      <div className={drill.spot}>
        <AuctionSoFar dealer={e.first} calls={e.calls} asking={kind === "bid"} chosen={null} />
        <div className={drill.hand}>
          <Fan hand={hand} legal={null} chosen={null} marks={null} onPick={null} />
        </div>
        <SeatName seat={HERO} hand={hand} />
      </div>
      <Text ta="center" fw={600}>
        {e.ask ? <Prose text={e.ask} plain /> : QUESTION[kind]}
      </Text>
    </>
  );
}

type Tried =
  | { kind: "bid" | "lead"; exercise: Exercise }
  | { kind: "play"; exercise: PlayExercise };

function Trial({
  tried,
  picked,
  onPick,
}: {
  tried: Tried;
  picked: string | null;
  onPick: (choice: string) => void;
}) {
  const { kind, exercise: e } = tried;
  return (
    <Stack gap="md">
      {tried.kind === "play" ? (
        <PlayTable spot={tried.exercise.spot} />
      ) : (
        <Spot exercise={tried.exercise} kind={tried.kind} />
      )}
      <SimpleGrid cols={e.choices.length} spacing="xs">
        {e.choices.map((c) => {
          const right = picked !== null && c === e.answer;
          const wrong = picked === c && !right;
          return (
            <Button
              key={c}
              size="md"
              px={6}
              variant={right || wrong ? "light" : "default"}
              color={right ? "green" : wrong ? "red" : undefined}
              // Answered: the others only stay to be compared.
              disabled={picked !== null && !right && !wrong}
              onClick={() => {
                if (picked === null) {
                  onPick(c);
                }
              }}
              leftSection={
                right ? (
                  <IconCheck size={17} aria-label="正解" />
                ) : wrong ? (
                  <IconX size={17} aria-label="不正解" />
                ) : undefined
              }
            >
              {kind === "bid" ? <CallText text={c} bare /> : <CardText card={c} />}
            </Button>
          );
        })}
      </SimpleGrid>
      {picked !== null && (
        <Text lh={1.8} role="status" style={{ wordBreak: "auto-phrase" }}>
          <Prose text={e.why} />
        </Text>
      )}
    </Stack>
  );
}

interface Answer {
  exercise: string;
  choice: string;
}

/** `solved`: the keys of those answered right before; they are not asked again unless asked for. */
export function Exercises({ lesson, solved }: { lesson: Lesson; solved: Array<string> }) {
  const router = useRouter();
  const all = lesson.exercises;
  const keys = all.map(exerciseKey);
  const [right, setRight] = useState(solved);
  // Still to be answered in this round; one answered wrong goes to the end.
  const [queue, setQueue] = useState(() =>
    [...all.keys()].filter((i) => !solved.includes(keys[i])),
  );
  const [picked, setPicked] = useState<string | null>(null);
  const [unsent, setUnsent] = useState<Array<Answer>>([]);
  const at = queue.at(0);
  const tried: Tried | null =
    at === undefined
      ? null
      : lesson.kind === "play"
        ? { kind: lesson.kind, exercise: lesson.exercises[at] }
        : { kind: lesson.kind, exercise: lesson.exercises[at] };
  const wrong = tried !== null && picked !== null && picked !== tried.exercise.answer;
  const over = queue.length === 1 && !wrong;

  const send = async (answer: Answer) => {
    try {
      await fetch("/api/lessons/[id]/answers", {
        method: "POST",
        params: { id: lesson.id },
        body: answer,
      });
      setUnsent((had) => had.filter((x) => x !== answer));
    } catch {
      setUnsent((had) => (had.includes(answer) ? had : [...had, answer]));
    }
  };

  const pick = async (choice: string) => {
    if (!tried) {
      return;
    }
    const exercise = exerciseKey(tried.exercise);
    setPicked(choice);
    const now =
      choice === tried.exercise.answer && !right.includes(exercise) ? [...right, exercise] : right;
    setRight(now);
    await send({ exercise, choice });
    if (now !== right) {
      // The page says what is left of the lesson.
      await router.refresh();
    }
  };

  const next = () => {
    const [first, ...rest] = queue;
    setQueue(wrong ? [...rest, first] : rest);
    setPicked(null);
  };

  return (
    <Paper component="section" p={{ base: "md", sm: "lg" }}>
      <Group justify="space-between" mb="md">
        <Text component="h2" fw={650}>
          例題
        </Text>
        <Text fz="sm" c="dimmed">
          {all.length}問中{right.length}問正解
        </Text>
      </Group>
      {unsent.length > 0 && (
        <Alert color="red" mb="md">
          <Text fz="sm">答えを保存できませんでした。</Text>
          <ActionButton
            size="xs"
            variant="default"
            mt="sm"
            action={async () => {
              for (const answer of unsent) {
                await send(answer);
              }
              await router.refresh({ resolveOn: "data" });
            }}
          >
            もう一度送る
          </ActionButton>
        </Alert>
      )}
      {!tried ? (
        <Stack gap="md">
          <Text lh={1.8}>
            {drillOf(lesson)
              ? "全問正解です。次は、毎回違う手で練習してみましょう。"
              : "全問正解です。次の実戦で、同じ形が出たら思い出してください。"}
          </Text>
          <Button variant="default" onClick={() => setQueue([...all.keys()])}>
            もう一度解く
          </Button>
        </Stack>
      ) : (
        <Stack gap="md">
          <Trial tried={tried} picked={picked} onPick={(c) => void pick(c)} />
          {picked !== null && (
            <>
              {wrong && (
                <Text fz="sm" c="dimmed">
                  この問題は、最後にもう一度出ます。
                </Text>
              )}
              <Button size="md" onClick={next}>
                {over ? "結果を見る" : wrong && queue.length === 1 ? "もう一度解く" : "次の例題"}
              </Button>
            </>
          )}
        </Stack>
      )}
    </Paper>
  );
}
