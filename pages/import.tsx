import {
  Alert,
  Anchor,
  Button,
  Card,
  FileButton,
  Group,
  Progress,
  Stack,
  Text,
} from "@mantine/core";
import { IconFileZip, IconUpload } from "@tabler/icons-react";
import { action, Link } from "@void/react";
import { useState } from "react";
import { ExportCard } from "../src/components/ExportCard";
import { PageHeader } from "../src/components/ui";
import type { ParsedTournament } from "../src/lib/pbn";
import { parsePbn } from "../src/lib/pbn";
import { readZip } from "../src/lib/zip";
import type { Props } from "./import.server";

type Stage =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "ready"; tournaments: Array<ParsedTournament>; files: number; skipped: Array<string> }
  | { kind: "sending"; done: number; total: number; failed: Array<string> }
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
    for (let i = 0; i < tournaments.length; i++) {
      setStage({ kind: "sending", done: i, total: tournaments.length, failed });
      const t = tournaments[i];
      const res = await action("/import?upload", { data: { payload: JSON.stringify(t) } });
      if (!res.ok) {
        failed.push(`${t.date} ${t.name}: ${res.error.message}`);
      }
    }
    setStage({ kind: "done", total: tournaments.length, failed });
  };

  return (
    <Stack gap="sm" p="md" pt={4} maw={720} mx="auto">
      <PageHeader title="Import" />
      <Card withBorder padding="md">
        <Stack gap="sm">
          <Text fw={600}>Funbridge History Exporter</Text>
          <Text fz="sm" c="dimmed">
            Choose the ZIP the exporter downloads, or one or more .pbn files. Tournaments you
            imported before are replaced with the new data.
          </Text>
          <FileButton onChange={(f) => void pick(f)} accept=".pbn,.zip,application/zip" multiple>
            {(props) => (
              <Button
                {...props}
                leftSection={<IconFileZip size={16} />}
                loading={stage.kind === "reading"}
                disabled={stage.kind === "sending"}
              >
                Choose files
              </Button>
            )}
          </FileButton>
          <Text fz="xs" c="dimmed">
            {tournamentCount} tournaments in Opal now. To skip the files, create an API token in{" "}
            <Anchor component={Link} href="/settings" fz="xs">
              Settings
            </Anchor>{" "}
            and turn on &quot;Also send to Opal&quot; in the exporter&apos;s settings.
          </Text>
        </Stack>
      </Card>

      {stage.kind === "ready" && (
        <Card withBorder padding="md">
          <Stack gap="sm">
            <Text>
              Found <b>{stage.tournaments.length}</b> tournaments in {stage.files} files
              {stage.tournaments.length > 0 && (
                <> ({stage.tournaments.reduce((n, t) => n + t.boards.length, 0)} boards)</>
              )}
              .
            </Text>
            {stage.skipped.length > 0 && (
              <Text fz="xs" c="dimmed">
                Skipped (no boards or not PBN): {stage.skipped.join(", ")}
              </Text>
            )}
            <Group>
              <Button
                leftSection={<IconUpload size={16} />}
                disabled={stage.tournaments.length === 0}
                onClick={() => void send(stage.tournaments)}
              >
                Import {stage.tournaments.length}
              </Button>
            </Group>
          </Stack>
        </Card>
      )}

      {stage.kind === "sending" && (
        <Card withBorder padding="md">
          <Stack gap="xs">
            <Text fz="sm">
              Importing {stage.done} / {stage.total}…
            </Text>
            <Progress value={(stage.done / Math.max(1, stage.total)) * 100} />
          </Stack>
        </Card>
      )}

      {stage.kind === "done" && (
        <Alert
          color={stage.failed.length ? "red" : "green"}
          variant="light"
          title={stage.failed.length ? "Some tournaments failed" : "Import finished"}
        >
          <Stack gap={4}>
            <Text fz="sm">
              {stage.total - stage.failed.length} of {stage.total} imported.
            </Text>
            {stage.failed.map((f) => (
              <Text key={f} fz="xs">
                {f}
              </Text>
            ))}
            <Group mt="xs">
              <Button component={Link} href="/tournaments" variant="light" size="xs">
                Open tournaments
              </Button>
            </Group>
          </Stack>
        </Alert>
      )}

      {exportRows.length > 0 && <ExportCard rows={exportRows} />}
    </Stack>
  );
}
