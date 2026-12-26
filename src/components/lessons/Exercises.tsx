// The hands to try at the end of a lesson, one at a time.
import { Button, Group, Paper, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconCheck, IconX } from "@tabler/icons-react";
import { useState } from "react";
import { HERO } from "../../lib/drill/spec";
import type { Exercise, Lesson, PlayExercise } from "../../lib/lessons/lessons";
import { drillOf } from "../../lib/lessons/lessons";
import type { Hand } from "../../lib/review/info";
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

export function Exercises({ lesson }: { lesson: Lesson }) {
  const [picks, setPicks] = useState<Array<string>>([]);
  const [at, setAt] = useState(0);
  const all = lesson.exercises;
  const over = at === all.length;
  const right = picks.filter((p, i) => p === all[i].answer).length;
  const tried: Tried | null = over
    ? null
    : lesson.kind === "play"
      ? { kind: lesson.kind, exercise: lesson.exercises[at] }
      : { kind: lesson.kind, exercise: lesson.exercises[at] };

  return (
    <Paper component="section" p={{ base: "md", sm: "lg" }}>
      <Group justify="space-between" mb="md">
        <Text component="h2" fw={650}>
          例題
        </Text>
        <Text fz="sm" c="dimmed">
          {over ? `${all.length}問中${right}問正解` : `${at + 1} / ${all.length}`}
        </Text>
      </Group>
      {!tried ? (
        <Stack gap="md">
          <Text lh={1.8}>
            {right === all.length
              ? drillOf(lesson)
                ? "全問正解です。次は、毎回違う手で練習してみましょう。"
                : "全問正解です。次の実戦で、同じ形が出たら思い出してください。"
              : "間違えたところは、上の「考える順番」に戻って確かめてみてください。"}
          </Text>
          <Button
            variant="default"
            onClick={() => {
              setPicks([]);
              setAt(0);
            }}
          >
            もう一度解く
          </Button>
        </Stack>
      ) : (
        <Stack gap="md">
          <Trial tried={tried} picked={picks[at] ?? null} onPick={(c) => setPicks([...picks, c])} />
          {picks[at] !== undefined && (
            <Button size="md" onClick={() => setAt(at + 1)}>
              {at + 1 === all.length ? "結果を見る" : "次の例題"}
            </Button>
          )}
        </Stack>
      )}
    </Paper>
  );
}
