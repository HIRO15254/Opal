import {
  Button,
  Grid,
  Group,
  NativeSelect,
  NavLink,
  SegmentedControl,
  Stack,
  Text,
} from "@mantine/core";
import { IconTargetArrow } from "@tabler/icons-react";
import { Link, useRouter } from "@void/react";
import { routeUrl } from "void/routes";
import { Arrow, CallText, CardText, HandText } from "../../src/components/cards";
import { GradeBar, GradeMark } from "../../src/components/grade";
import { Block, Page } from "../../src/components/ui";
import { parseDeal } from "../../src/lib/bridge";
import type { Looked } from "../../src/lib/drill/looked";
import { lookedQuery } from "../../src/lib/drill/looked";
import type { Spec } from "../../src/lib/drill/spec";
import { HERO, nameOf } from "../../src/lib/drill/spec";
import { shortDay } from "../../src/lib/format";
import type { Grade } from "../../src/lib/review/grade";
import { DOUBTFUL_GRADES } from "../../src/lib/review/grade";
import { lossFigure, percent } from "../../src/lib/review/words";
import type { Props } from "./index.server";

type Counts = Props["counts"];
type Answer = Props["answers"][number];

const DAYS = 7;
const MORE = 30;

const isDoubtful = (g: Grade) => DOUBTFUL_GRADES.includes(g);
const doubtsIn = (counts: Counts) => sum(counts.filter((c) => isDoubtful(c.grade)));
const sum = (counts: Counts) => counts.reduce((n, c) => n + c.n, 0);
/** The share of the answers nothing was wrong with. */
const soundOf = (counts: Counts) => 1 - doubtsIn(counts) / Math.max(1, sum(counts));

const fullName = (spec: Spec) => `${nameOf(spec)}（${spec.unit === "mp" ? "MP" : "IMP"}）`;

function Tally({ counts, name }: { counts: Counts; name: string }) {
  const grades: Partial<Record<Grade, number>> = {};
  for (const c of counts) {
    grades[c.grade] = (grades[c.grade] ?? 0) + c.n;
  }
  return <GradeBar grades={grades} label={`${name}の評価の内訳`} />;
}

const Share = ({ counts }: { counts: Counts }) => (
  <Text span fz="sm" c="dimmed" miw={88} ta="right" style={{ whiteSpace: "nowrap" }}>
    {sum(counts)}問・{percent(soundOf(counts))}
  </Text>
);

function Row({ answer: a, looked }: { answer: Answer; looked: Looked }) {
  const hand = parseDeal(a.deal)?.[HERO];
  const move = (v: string) => (a.kind === "bid" ? <CallText text={v} /> : <CardText card={v} />);
  return (
    <NavLink
      component={Link}
      href={routeUrl("/answers/[id]", {
        params: { id: String(a.id) },
        query: lookedQuery(looked),
      })}
      leftSection={<GradeMark grade={a.grade} size={28} />}
      label={
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Text span fw={600}>
            {move(a.choice)}
            {isDoubtful(a.grade) && a.right !== a.choice && (
              <>
                <Arrow />
                {move(a.right)}
              </>
            )}
          </Text>
          <Text span fz="sm" style={{ whiteSpace: "nowrap" }}>
            {a.loss > 0 && lossFigure(a.loss, a.spec.unit)}
          </Text>
        </Group>
      }
      description={
        <>
          {hand && (
            <Text span display="block" fz="sm" c="var(--mantine-color-text)" my={2}>
              <HandText hand={hand} />
            </Text>
          )}
          {shortDay(a.day)}・{fullName(a.spec)}
        </>
      }
      styles={{ root: { borderRadius: 8, paddingInline: 8 }, body: { minWidth: 0 } }}
    />
  );
}

export default function AnswersPage({ looked, show, answers, more, counts, drills }: Props) {
  const router = useRouter();
  const go = (l: Looked, n?: number) =>
    void router.visit(
      routeUrl("/answers", { query: { ...lookedQuery(l), ...(n && { show: String(n) }) } }),
      { preserveScroll: true },
    );
  const these = looked.drill === null ? counts : counts.filter((c) => c.drill === looked.drill);
  const days = [...new Set(these.map((c) => c.day))].slice(0, DAYS);
  // Where most is left to learn comes first.
  const byDrill = drills
    .map((d) => ({ ...d, counts: counts.filter((c) => c.drill === d.id) }))
    .sort((a, b) => soundOf(a.counts) - soundOf(b.counts));

  return (
    <Page
      size="lg"
      title="練習の記録"
      note={
        counts.length > 0 && `全部で${sum(counts)}問・疑問のない答え ${percent(soundOf(counts))}`
      }
      right={
        <Button
          component={Link}
          href="/drills"
          variant="default"
          leftSection={<IconTargetArrow size={17} />}
        >
          練習
        </Button>
      }
    >
      {counts.length === 0 ? (
        <Text c="dimmed">まだ答えた問題がありません。練習で答えると、ここに残ります。</Text>
      ) : (
        <Grid gap="lg">
          <Grid.Col span={{ base: 12, md: 5 }} order={{ base: 1, md: 2 }}>
            <Stack gap="lg">
              <Block
                title="日ごとの成績"
                note={`${drills.flatMap((d) => (d.id === looked.drill ? [`${fullName(d.spec)}・`] : [])).join("")}疑問のない答えの割合`}
              >
                <Stack gap="sm">
                  {days.map((d) => {
                    const on = these.filter((c) => c.day === d);
                    return (
                      <div key={d}>
                        <Group justify="space-between" mb={5}>
                          <Text span fz="sm" fw={600}>
                            {shortDay(d)}
                          </Text>
                          <Share counts={on} />
                        </Group>
                        <Tally counts={on} name={shortDay(d)} />
                      </div>
                    );
                  })}
                </Stack>
              </Block>
              {byDrill.length > 1 && (
                <Block title="練習ごとの成績" note="苦手な順です。押すと絞り込みます。">
                  <Stack gap={2}>
                    {byDrill.map((d) => (
                      <NavLink
                        key={d.id}
                        component="button"
                        type="button"
                        active={looked.drill === d.id}
                        aria-pressed={looked.drill === d.id}
                        onClick={() =>
                          go({ ...looked, drill: looked.drill === d.id ? null : d.id })
                        }
                        label={fullName(d.spec)}
                        description={<Tally counts={d.counts} name={nameOf(d.spec)} />}
                        rightSection={<Share counts={d.counts} />}
                        styles={{
                          root: { borderRadius: 8, paddingInline: 8 },
                          description: { marginTop: 6 },
                        }}
                      />
                    ))}
                  </Stack>
                </Block>
              )}
            </Stack>
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 7 }} order={{ base: 2, md: 1 }}>
            <Block title="答えた問題">
              <Stack gap="sm" mb="xs">
                <NativeSelect
                  aria-label="練習"
                  data={[
                    { value: "", label: "すべての練習" },
                    ...drills.map((d) => ({ value: String(d.id), label: fullName(d.spec) })),
                  ]}
                  value={looked.drill === null ? "" : String(looked.drill)}
                  onChange={(e) => go({ ...looked, drill: Number(e.currentTarget.value) || null })}
                />
                <SegmentedControl
                  fullWidth
                  data={[
                    { value: "all", label: "すべて" },
                    { value: "doubtful", label: `疑問以上（${doubtsIn(these)}）` },
                  ]}
                  value={looked.doubtful ? "doubtful" : "all"}
                  onChange={(v) => go({ ...looked, doubtful: v === "doubtful" })}
                />
              </Stack>
              <Stack gap={2}>
                {answers.map((a) => (
                  <Row key={a.id} answer={a} looked={looked} />
                ))}
                {answers.length === 0 && (
                  <Text c="dimmed" fz="sm">
                    この条件に合う問題はありません。
                  </Text>
                )}
                {more && (
                  <Button variant="default" mt="xs" onClick={() => go(looked, show + MORE)}>
                    さらに{MORE}問を表示
                  </Button>
                )}
              </Stack>
            </Block>
          </Grid.Col>
        </Grid>
      )}
    </Page>
  );
}
