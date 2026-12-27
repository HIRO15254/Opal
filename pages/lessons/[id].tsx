import { Anchor, Button, Group, List, Stack, Table, Text, ThemeIcon } from "@mantine/core";
import { IconAlertTriangle, IconChevronRight } from "@tabler/icons-react";
import { Link } from "@void/react";
import { routeUrl } from "void/routes";
import { Arrow, CallText } from "../../src/components/cards";
import { StartDrill } from "../../src/components/drill/StartDrill";
import { Exercises } from "../../src/components/lessons/Exercises";
import { Prose } from "../../src/components/Prose";
import { Block, Page } from "../../src/components/ui";
import { shortDay } from "../../src/lib/format";
import type { Lesson, PlayLesson } from "../../src/lib/lessons/lessons";
import { drillOf } from "../../src/lib/lessons/lessons";
import { ENOUGH, LATEST, leftText } from "../../src/lib/lessons/progress";
import type { Props } from "./[id].server";

// Read at length, so lines break between phrases where the browser can tell them apart.
const PHRASES = { wordBreak: "auto-phrase" } as const;

const AGAINST = { nt: "NT", suit: "切り札あり" };

function Plays({ rows }: { rows: PlayLesson["table"] }) {
  return (
    <Table style={PHRASES}>
      <Table.Thead>
        <Table.Tr>
          <Table.Th pl={0}>場面</Table.Th>
          <Table.Th>すること</Table.Th>
          <Table.Th pr={0}>理由</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows.map((r) => (
          <Table.Tr key={"when" in r ? r.when : r.dummy + r.hand}>
            <Table.Td pl={0} lh={1.7} w="34%">
              {"when" in r ? (
                <Prose text={r.when} />
              ) : (
                [
                  ["ダミー", r.dummy],
                  ["手元", r.hand],
                ].map(([of, held]) => (
                  <Group key={of} gap={6} wrap="nowrap">
                    <Text span fz="xs" c="dimmed" w={38}>
                      {of}
                    </Text>
                    <Text span fw={500}>
                      {held}
                    </Text>
                  </Group>
                ))
              )}
            </Table.Td>
            <Table.Td lh={1.7}>
              {"led" in r && (
                <>
                  {r.led}
                  <Arrow label="には" />
                </>
              )}
              <Text span fz="sm" fw={700}>
                <Prose text={r.play} plain />
              </Text>
            </Table.Td>
            <Table.Td pr={0} lh={1.7}>
              <Prose text={r.text} />
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

function Glance({ lesson: l }: { lesson: Exclude<Lesson, { kind: "play" }> }) {
  return (
    <Table style={PHRASES}>
      <Table.Thead>
        <Table.Tr>
          <Table.Th pl={0}>
            {l.kind === "bid" ? (
              "コール"
            ) : (
              <>
                持ち札
                <Arrow label="と" />
                リード
              </>
            )}
          </Table.Th>
          <Table.Th pr={0}>{l.kind === "bid" ? "意味" : "約束"}</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {l.kind === "bid"
          ? l.table.map((r) => (
              <Table.Tr key={r.calls.join() + r.text}>
                <Table.Td pl={0} w="34%">
                  <Group gap={4}>
                    {r.calls.map((c) => (
                      <CallText key={c} text={c} />
                    ))}
                  </Group>
                </Table.Td>
                <Table.Td pr={0} lh={1.7}>
                  <Prose text={r.rule ? `${r.text} [${r.rule}]` : r.text} />
                </Table.Td>
              </Table.Tr>
            ))
          : l.table.map((r) => (
              <Table.Tr key={r.held}>
                <Table.Td pl={0} w="38%" style={{ whiteSpace: "nowrap" }}>
                  <Text span fw={500} style={{ letterSpacing: "0.04em" }}>
                    {r.held}
                  </Text>
                  <Arrow label="リードは" />
                  <Text span fw={700}>
                    {r.lead}
                  </Text>
                </Table.Td>
                <Table.Td pr={0} lh={1.7}>
                  <Prose
                    text={`${r.against ? `${AGAINST[r.against]}: ` : ""}${r.text} [${r.rule}]`}
                  />
                </Table.Td>
              </Table.Tr>
            ))}
      </Table.Tbody>
    </Table>
  );
}

export default function LessonPage({ lesson: l, progress, next }: Props) {
  const drill = drillOf(l);
  return (
    <Page
      size="sm"
      title={l.title}
      note={
        <>
          <Anchor component={Link} href="/lessons" fz="sm" c="dimmed">
            教材の一覧
          </Anchor>
          <br />
          {progress.passedOn ? `${shortDay(progress.passedOn)}に修了` : leftText(progress)}
        </>
      }
    >
      <Text lh={1.9} style={PHRASES}>
        <Prose text={l.lead} />
      </Text>
      <Block title="考える順番">
        <Stack gap="lg">
          {l.steps.map((s, i) => (
            <Group key={s.title} gap="sm" wrap="nowrap" align="flex-start">
              <ThemeIcon variant="light" radius="xl" size={26} fz="sm" fw={650}>
                {i + 1}
              </ThemeIcon>
              <div style={PHRASES}>
                <Text fw={600}>
                  <Prose text={s.title} />
                </Text>
                <Text lh={1.8} mt={2}>
                  <Prose text={s.text} />
                </Text>
              </div>
            </Group>
          ))}
        </Stack>
      </Block>
      <Block title="早見表">
        {l.kind === "play" ? <Plays rows={l.table} /> : <Glance lesson={l} />}
      </Block>
      <Block title="間違えやすいところ">
        <List
          spacing="sm"
          style={PHRASES}
          icon={
            <ThemeIcon variant="transparent" color="gray" size={22}>
              <IconAlertTriangle size={18} aria-hidden />
            </ThemeIcon>
          }
          styles={{ itemWrapper: { alignItems: "flex-start" }, itemLabel: { lineHeight: 1.8 } }}
        >
          {l.traps.map((t) => (
            <List.Item key={t}>
              <Prose text={t} />
            </List.Item>
          ))}
        </List>
      </Block>
      <Exercises key={l.id} lesson={l} solved={progress.solved} />
      {drill && (
        <Block
          title="この場面を練習する"
          note={`毎回違う手が配られます。直近${LATEST}問のうち${ENOUGH}問が疑問のない答えなら、練習は十分です。`}
        >
          <Group grow align="flex-end">
            <StartDrill spec={{ ...drill, unit: "imp" }}>IMPで練習</StartDrill>
            <StartDrill spec={{ ...drill, unit: "mp" }} variant="default">
              MPで練習
            </StartDrill>
          </Group>
        </Block>
      )}
      {next && (
        <Button
          component={Link}
          href={routeUrl("/lessons/[id]", { params: { id: next.id } })}
          variant="subtle"
          rightSection={<IconChevronRight size={16} aria-hidden />}
        >
          次の教材: {next.title}
        </Button>
      )}
    </Page>
  );
}
