import { Button, Container, Grid, Group, NavLink, Stack, Text, Title } from "@mantine/core";
import { IconCalendar } from "@tabler/icons-react";
import { Link } from "@void/react";
import { useRef, useState } from "react";
import { routeUrl } from "void/routes";
import { boardHref } from "../src/components/BoardStrip";
import { ChecksLeft, useChecks } from "../src/components/Checks";
import { CallText, CardText, PlayedText } from "../src/components/cards";
import { GradeBadge, GradeBar, GradeMark } from "../src/components/grade";
import { Fact } from "../src/components/Fact";
import { Prose } from "../src/components/Prose";
import { Sessions } from "../src/components/Session";
import { TagsOf } from "../src/components/tags";
import { Block, Page } from "../src/components/ui";
import { shortDay } from "../src/lib/format";
import { DOUBTFUL_GRADES, GRADES } from "../src/lib/review/grade";
import type { Doubt, Journal, Phase } from "../src/lib/review/journal";
import { percent } from "../src/lib/review/words";
import type { Props } from "./index.server";

export default function HomePage({ desk }: Props) {
  return desk ? <Desk desk={desk} /> : <Front />;
}

function Front() {
  return (
    <Container size="sm" py={{ base: 64, sm: 128 }}>
      <Stack gap="lg" align="flex-start">
        <Text fw={700} fz="lg">
          Opal
        </Text>
        <Title order={1} fz={{ base: 30, sm: 44 }} lh={1.35}>
          その一手を、もう一度考える。
        </Title>
        <Text fz="lg" c="dimmed" lh={1.8}>
          Funbridgeで打ったボードを、結果ではなく、そのとき見えていた情報から評価します。
        </Text>
        <Group gap={6}>
          {[...GRADES].reverse().map((g) => (
            <GradeBadge key={g} grade={g} />
          ))}
        </Group>
        <Group mt="sm">
          <Button component={Link} href="/signup" size="md">
            はじめる
          </Button>
          <Button component={Link} href="/login" size="md" variant="default">
            ログイン
          </Button>
        </Group>
      </Stack>
    </Container>
  );
}

type DeskProps = NonNullable<Props["desk"]>;

function Desk({ desk: { recent, journal, tagging, total } }: { desk: DeskProps }) {
  const left = useChecks();
  return (
    <TagsOf value={tagging}>
      <Page
        size="lg"
        title={
          journal
            ? `見直したい判断が${journal.doubts.length}件あります`
            : total > 0
              ? "ボードを評価しています"
              : "ボードを取り込みましょう"
        }
        note={
          journal
            ? `直近の${journal.boards}ボード、${journal.decisions}の判断から`
            : total > 0 && "取り込んだボードを、新しいものから順に計算します。"
        }
      >
        <ChecksLeft left={left} />
        {recent.length > 0 ? (
          <Block
            title="最近のセッション"
            right={
              <Button
                component={Link}
                href="/tournaments"
                variant="subtle"
                size="compact-sm"
                mr={-8}
              >
                すべて見る
              </Button>
            }
          >
            <Sessions events={recent} />
          </Block>
        ) : total > 0 ? (
          <Block>
            <Group justify="space-between">
              <Text>全ボードを終えたセッションはまだありません。</Text>
              <Button
                component={Link}
                href={routeUrl("/tournaments", { query: { boards: "all" } })}
                variant="default"
              >
                途中のものも見る
              </Button>
            </Group>
          </Block>
        ) : (
          <Block>
            <Stack align="flex-start">
              <Text>
                Funbridge History Exporterで書き出したPBNかZIPを読み込みます。
                APIトークンを作ると、次からは拡張機能が直接送れます。
              </Text>
              <Group>
                <Button component={Link} href="/import">
                  取り込む
                </Button>
                <Button component={Link} href="/settings" variant="default">
                  APIトークンを作る
                </Button>
              </Group>
            </Stack>
          </Block>
        )}
        {journal && journal.doubts.length > 0 && <Notebook journal={journal} />}
      </Page>
    </TagsOf>
  );
}

const PHASE_NAME: Record<Phase, string> = {
  bidding: "ビッド",
  lead: "オープニングリード",
  declarer: "ディクレアラー",
  defence: "ディフェンス",
};
// Decisions listed before the rest are asked for.
const LISTED = 6;

/** The doubtful decisions, narrowed by the part of the game or the rule they come back to. */
function Notebook({ journal }: { journal: Journal }) {
  const [phase, setPhase] = useState<Phase | null>(null);
  const [rule, setRule] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const found = journal.doubts.filter(
    (d) => (!phase || d.phase === phase) && (!rule || d.rules.includes(rule)),
  );
  const worstFirst = DOUBTFUL_GRADES.flatMap((g) => found.filter((d) => d.grade === g));
  const listed = all ? worstFirst : worstFirst.slice(0, LISTED);

  // The list is above on a narrow screen: back up to what the choice left of it.
  const narrow = (by: { phase: Phase | null; rule: string | null }) => {
    setPhase(by.phase);
    setRule(by.rule);
    list.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  return (
    <Grid gap="lg">
      <Grid.Col span={{ base: 12, md: 7 }} ref={list} style={{ scrollMarginTop: 72 }}>
        <Block
          title="見直したい判断"
          note={
            phase || rule
              ? `${[phase && PHASE_NAME[phase], rule].filter(Boolean).join("・")}で${found.length}件`
              : undefined
          }
          right={
            (phase ?? rule) && (
              <Button
                variant="subtle"
                size="compact-sm"
                mr={-8}
                onClick={() => narrow({ phase: null, rule: null })}
              >
                絞り込みを解除
              </Button>
            )
          }
        >
          <Stack gap="xs">
            {listed.map((d) => (
              <DoubtRow key={`${d.boardId}:${d.key}`} doubt={d} />
            ))}
            {found.length === 0 && (
              <Text c="dimmed" fz="sm">
                この条件に合う判断はありません。
              </Text>
            )}
            {worstFirst.length > LISTED && (
              <Button variant="default" onClick={() => setAll(!all)}>
                {all ? "少なく表示" : `残り${worstFirst.length - LISTED}件を表示`}
              </Button>
            )}
          </Stack>
        </Block>
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 5 }}>
        <Stack gap="lg">
          <Block title="局面ごと" note="見直したい判断の割合">
            <Stack gap={2}>
              {journal.phases.map((p) => {
                const doubtful = DOUBTFUL_GRADES.reduce((n, g) => n + (p.grades[g] ?? 0), 0);
                return (
                  <NavLink
                    key={p.phase}
                    component="button"
                    type="button"
                    active={phase === p.phase}
                    aria-pressed={phase === p.phase}
                    onClick={() => narrow({ phase: phase === p.phase ? null : p.phase, rule })}
                    label={PHASE_NAME[p.phase]}
                    description={<GradeBar grades={p.grades} label={`${p.total}件の評価の内訳`} />}
                    rightSection={
                      <Text fz="sm" c="dimmed">
                        {p.total > 0 ? percent(doubtful / p.total) : "—"}
                      </Text>
                    }
                    styles={{ root: { borderRadius: 8 }, description: { marginTop: 6 } }}
                  />
                );
              })}
            </Stack>
          </Block>
          {journal.rules.length > 0 && (
            <Block title="くり返し出てくる規則">
              <Stack gap={2}>
                {journal.rules.map((r) => (
                  <NavLink
                    key={r.id}
                    component="button"
                    type="button"
                    active={rule === r.id}
                    aria-pressed={rule === r.id}
                    onClick={() => narrow({ phase, rule: rule === r.id ? null : r.id })}
                    label={<Prose text={r.title} plain />}
                    description={rule === r.id ? <Prose text={r.body} plain /> : r.id}
                    rightSection={
                      <Text fz="sm" c="dimmed">
                        {r.count}回
                      </Text>
                    }
                    styles={{ root: { borderRadius: 8 }, description: { lineHeight: 1.7 } }}
                  />
                ))}
              </Stack>
            </Block>
          )}
        </Stack>
      </Grid.Col>
    </Grid>
  );
}

function Move({ of, value }: { of: Doubt; value: string }) {
  return of.phase === "bidding" ? <CallText text={value} /> : <CardText card={value} />;
}

function DoubtRow({ doubt: d }: { doubt: Doubt }) {
  return (
    <NavLink
      component={Link}
      href={boardHref(d.boardId, d.key)}
      // The board scrolls to its table itself.
      preserveScroll
      leftSection={<GradeMark grade={d.grade} size={28} />}
      label={
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Text span fw={600}>
            <Move of={d} value={d.chosen} />
            {d.indicated[0] && (
              <>
                <Text span c="dimmed" mx={6}>
                  →
                </Text>
                <Move of={d} value={d.indicated[0]} />
              </>
            )}
          </Text>
          {/* A call's cost is a sentence, which belongs to the board; a card's is a figure. */}
          {d.phase !== "bidding" && (
            <Text span fz="sm">
              {d.cost}
            </Text>
          )}
        </Group>
      }
      description={
        <>
          <Fact icon={IconCalendar} label="日付">
            {shortDay(d.date)}
          </Fact>
          ・{d.tournament}・<span style={{ whiteSpace: "nowrap" }}>ボード{d.boardNo}</span>・
          <PlayedText contract={d.contract} declarer={d.declarer} />
        </>
      }
      styles={{ root: { borderRadius: 8, paddingInline: 8 }, body: { minWidth: 0 } }}
    />
  );
}
