import {
  Alert,
  Anchor,
  Button,
  FileButton,
  Group,
  NativeSelect,
  Progress,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { action, Link } from "@void/react";
import { useState } from "react";
import { Block, Page } from "../src/components/ui";
import type { ExportFilter } from "../src/lib/export-filter";
import { matchesExport, readExportFilter } from "../src/lib/export-filter";
import { FILTERS } from "../src/lib/filters";
import type { ParsedTournament } from "../src/lib/pbn";
import { parsePbn } from "../src/lib/pbn";
import { readZip } from "../src/lib/zip";
import type { Props } from "./import.server";

type Stage =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "ready"; tournaments: Array<ParsedTournament>; files: number; skipped: Array<string> }
  | { kind: "sending"; done: number; total: number }
  | { kind: "done"; total: number; failed: Array<string> };

async function readFiles(files: Array<File>) {
  const texts: Array<{ name: string; text: string }> = [];
  const skipped: Array<string> = [];
  const decoder = new TextDecoder();
  for (const f of files) {
    const lower = f.name.toLowerCase();
    if (lower.endsWith(".zip")) {
      for (const e of readZip(await f.arrayBuffer())) {
        // macOS adds __MACOSX/ and "._" resource files to ZIPs it makes; skip them.
        const base = e.name.split("/").at(-1) ?? "";
        if (
          e.name.toLowerCase().endsWith(".pbn") &&
          !e.name.startsWith("__MACOSX/") &&
          !base.startsWith("._")
        ) {
          texts.push({ name: e.name, text: decoder.decode(await e.read()) });
        }
      }
    } else if (lower.endsWith(".pbn")) {
      texts.push({ name: f.name, text: await f.text() });
    } else {
      skipped.push(f.name);
    }
  }
  const tournaments: Array<ParsedTournament> = [];
  for (const t of texts) {
    const parsed = parsePbn(t.text);
    if (parsed.length === 0) {
      skipped.push(t.name);
    }
    tournaments.push(...parsed);
  }
  return { tournaments, files: texts.length, skipped };
}

export default function ImportPage({ tournamentCount, exportRows }: Props) {
  const [stage, setStage] = useState<Stage>({ kind: "idle" });

  const pick = async (files: Array<File>) => {
    if (files.length === 0) {
      return;
    }
    setStage({ kind: "reading" });
    try {
      const r = await readFiles(files);
      setStage({ kind: "ready", ...r });
    } catch (error) {
      setStage({
        kind: "done",
        total: 0,
        failed: [error instanceof Error ? error.message : String(error)],
      });
    }
  };

  // Sends one tournament per request and shows progress after each one. Plain state updates
  // (not a Transition) so the progress bar moves while the requests run.
  const send = async (tournaments: Array<ParsedTournament>) => {
    const failed: Array<string> = [];
    for (const [i, t] of tournaments.entries()) {
      setStage({ kind: "sending", done: i, total: tournaments.length });
      const res = await action("/import?upload", { data: { payload: JSON.stringify(t) } });
      if (!res.ok) {
        failed.push(`${t.date} ${t.name}: ${res.error.message}`);
      }
    }
    setStage({ kind: "done", total: tournaments.length, failed });
  };

  return (
    <Page size="xs" title="取り込み・書き出し" note={`今の記録は${tournamentCount}件です`}>
      <Block
        title="取り込む"
        note="Funbridge History ExporterのZIPかPBNを選びます。取り込み済みのものは新しい内容に置き換わり、レビューは残ります。"
      >
        <Stack>
          <Group>
            <FileButton onChange={(f) => void pick(f)} accept=".pbn,.zip,application/zip" multiple>
              {(props) => (
                <Button
                  {...props}
                  variant={stage.kind === "ready" ? "default" : "filled"}
                  loading={stage.kind === "reading"}
                  disabled={stage.kind === "sending"}
                >
                  ファイルを選ぶ
                </Button>
              )}
            </FileButton>
            {stage.kind === "ready" && stage.tournaments.length > 0 && (
              <Button onClick={() => void send(stage.tournaments)}>
                {stage.tournaments.length}件を取り込む
              </Button>
            )}
          </Group>
          {stage.kind === "ready" && (
            <Text fz="sm">
              {stage.files}ファイルに{stage.tournaments.length}件（
              {stage.tournaments.reduce((n, t) => n + t.boards.length, 0)}ボード）ありました。
              {stage.skipped.length > 0 && `読めなかったファイル: ${stage.skipped.join("、")}`}
            </Text>
          )}
          {stage.kind === "sending" && (
            <div>
              <Progress value={(stage.done / stage.total) * 100} size="sm" aria-label="進み具合" />
              <Text fz="sm" c="dimmed" mt={6}>
                取り込んでいます（{stage.done} / {stage.total}）
              </Text>
            </div>
          )}
          {stage.kind === "done" && (
            <Alert
              color={stage.failed.length > 0 ? "red" : "green"}
              title={
                stage.total > 0
                  ? `${stage.total - stage.failed.length}件を取り込みました`
                  : "ファイルを読めませんでした"
              }
            >
              {stage.failed.map((f) => (
                <Text key={f} fz="sm">
                  {f}
                </Text>
              ))}
              {stage.total > stage.failed.length && (
                <Anchor component={Link} href="/tournaments" fz="sm">
                  記録を見る
                </Anchor>
              )}
            </Alert>
          )}
          <Text fz="sm" c="dimmed">
            <Anchor component={Link} href="/settings" fz="sm">
              APIトークン
            </Anchor>
            を作ると、拡張機能から直接送れます。
          </Text>
        </Stack>
      </Block>

      {exportRows.length > 0 && <Export rows={exportRows} />}
    </Page>
  );
}

const EVERYTHING: ExportFilter = readExportFilter(() => undefined);

/**
 * Downloads tournaments as a ZIP of PBN files, in the format the import above reads.
 * A plain GET form to /api/export: the inputs are uncontrolled and the browser downloads the
 * file. Changes only update the count of matching tournaments.
 */
function Export({ rows }: { rows: Props["exportRows"] }) {
  const [filter, setFilter] = useState(EVERYTHING);
  const matching = rows.filter((r) => matchesExport(r, filter)).length;
  const first = rows.at(0)?.date;
  const last = rows.at(-1)?.date;

  return (
    <Block
      title="書き出す"
      note="1セッション1ファイルのPBNをZIPで保存します。取り込み直すと元に戻せます。"
    >
      <form
        method="get"
        action="/api/export"
        onChange={(e) => {
          const data = new FormData(e.currentTarget);
          setFilter(
            readExportFilter((k) => {
              const v = data.get(k);
              return typeof v === "string" && v !== "" ? v : undefined;
            }),
          );
        }}
      >
        <Stack>
          <SimpleGrid cols={2} spacing="sm">
            <TextInput name="from" label="この日から" type="date" min={first} max={last} />
            <TextInput name="to" label="この日まで" type="date" min={first} max={last} />
          </SimpleGrid>
          <SimpleGrid cols={3} spacing="sm">
            {FILTERS.map((f) => (
              <NativeSelect
                key={f.key}
                name={f.key}
                label={f.label}
                data={f.options.map((o) => ({ value: o.value, label: o.label }))}
              />
            ))}
          </SimpleGrid>
          <Group>
            <Button type="submit" variant="default" disabled={matching === 0}>
              {matching}件をZIPで保存
            </Button>
          </Group>
        </Stack>
      </form>
    </Block>
  );
}
