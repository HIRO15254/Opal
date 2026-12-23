// The conditions of a drill: what is to be decided, the auction or contract it starts from, and
// what the user holds.
import {
  Alert,
  Button,
  Checkbox,
  Chip,
  Drawer,
  Group,
  NativeSelect,
  RangeSlider,
  SegmentedControl,
  Stack,
  Text,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { useRouter } from "@void/react";
import type { ReactNode } from "react";
import { useState } from "react";
import { fetch } from "void/client";
import { routeUrl } from "void/routes";
import type { Suit } from "../../lib/bridge";
import { SUITS } from "../../lib/bridge";
import type { HandSpec, Spec } from "../../lib/drill/spec";
import {
  CONTRACT_LABEL,
  CONTRACTS,
  isWhole,
  PARTNER,
  PRESETS,
  situationOf,
  VULNERABLE,
  VULNERABLE_LABEL,
} from "../../lib/drill/spec";
import { errorText } from "../../lib/fetch-error";
import { ActionButton } from "../ActionButton";
import { SUIT_NAME, SuitIcon } from "../cards";
import { AuctionEdit, CourseText } from "./AuctionEdit";

type Range = [number, number];

const PARTNER_LABEL: Record<(typeof PARTNER)[number], string> = {
  any: "どちらでも",
  bid: "ビッドした",
  silent: "ビッドしていない",
};

const pick = <T extends string>(all: ReadonlyArray<T>, v: string, otherwise: T): T =>
  all.find((x) => x === v) ?? otherwise;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <Text fz="sm" fw={600} mb={6}>
        {label}
      </Text>
      {children}
    </div>
  );
}

/** A range from nothing to everything; the slider's end stands for no upper limit. */
function Between({
  label,
  name,
  unit,
  end,
  most,
  value,
  onChange,
}: {
  label: ReactNode;
  name: string;
  unit: string;
  /** Where the slider ends, and what that stands for. */
  end: number;
  most: number;
  value: Range | undefined;
  onChange: (value: Range | undefined) => void;
}) {
  const [lo, hi] = value ?? [0, most];
  const text =
    lo === 0 && hi >= most
      ? "指定なし"
      : lo === hi
        ? `${lo}${unit}`
        : hi >= most
          ? `${lo}${unit}以上`
          : lo === 0
            ? `${hi}${unit}以下`
            : `${lo}〜${hi}${unit}`;
  return (
    <Group gap="md" wrap="nowrap">
      <Text span fz="sm" w={30}>
        {label}
      </Text>
      <RangeSlider
        flex={1}
        min={0}
        max={end}
        minRange={0}
        label={null}
        thumbSize={22}
        thumbFromLabel={`${name}の最小`}
        thumbToLabel={`${name}の最大`}
        value={[Math.min(lo, end), hi >= most ? end : hi]}
        onChange={([a, b]) =>
          onChange(a === 0 && b === end ? undefined : [a, b === end ? most : b])
        }
      />
      <Text span fz="sm" w={74} ta="right" c={value ? undefined : "dimmed"}>
        {text}
      </Text>
    </Group>
  );
}

function HandFields({ hand, onChange }: { hand: HandSpec; onChange: (hand: HandSpec) => void }) {
  const setLength = (u: Suit, r: Range | undefined) => {
    const length = { ...hand.length, [u]: r };
    if (!r) {
      delete length[u];
    }
    onChange({ ...hand, length: Object.keys(length).length > 0 ? length : undefined });
  };
  return (
    <Stack gap={10}>
      <Between
        label="HCP"
        name="HCP"
        unit=""
        end={25}
        most={37}
        value={hand.hcp}
        onChange={(hcp) => onChange({ ...hand, hcp })}
      />
      {SUITS.map((u) => (
        <Between
          key={u}
          label={<SuitIcon suit={u} />}
          name={`${SUIT_NAME[u]}の枚数`}
          unit="枚"
          end={8}
          most={13}
          value={hand.length?.[u]}
          onChange={(r) => setLength(u, r)}
        />
      ))}
      <Checkbox
        label="バランス型だけ"
        checked={hand.balanced ?? false}
        onChange={(e) =>
          onChange({ ...hand, balanced: e.currentTarget.checked ? true : undefined })
        }
      />
    </Stack>
  );
}

export function DrillForm() {
  const router = useRouter();
  const [spec, setSpec] = useState<Spec>(PRESETS[0].spec);
  const [editing, { open, close }] = useDisclosure(false);
  const [error, setError] = useState<string | null>(null);
  const presets = PRESETS.filter((p) => p.spec.kind === spec.kind);
  const preset = presets.findIndex((p) => situationOf(p.spec) === situationOf(spec));

  /** Another situation; what is asked of the hand and the scoring stay. */
  const move = (to: Spec) => {
    setSpec({ ...to, hand: spec.hand, unit: spec.unit, vulnerable: spec.vulnerable });
    setError(null);
  };

  return (
    <Stack gap="lg">
      <SegmentedControl
        fullWidth
        data={[
          { value: "bid", label: "ビッド" },
          { value: "lead", label: "オープニングリード" },
        ]}
        value={spec.kind}
        onChange={(kind) => move((PRESETS.find((p) => p.spec.kind === kind) ?? PRESETS[0]).spec)}
      />
      <Field label="場面">
        <NativeSelect
          aria-label="場面"
          data={[
            ...presets.map((p, i) => ({ value: String(i), label: p.name })),
            ...(preset < 0 ? [{ value: "-1", label: "自分で決めた場面" }] : []),
          ]}
          value={String(preset)}
          onChange={(e) => {
            const to = presets.at(Number(e.currentTarget.value));
            if (to) {
              move(to.spec);
            }
          }}
        />
      </Field>
      {spec.kind === "bid" ? (
        <Field label="ここまでのオークション">
          <Group justify="space-between" wrap="nowrap">
            <CourseText course={spec} />
            <Button variant="default" size="xs" onClick={open} style={{ flexShrink: 0 }}>
              変更
            </Button>
          </Group>
          <Drawer
            opened={editing}
            onClose={close}
            position="bottom"
            size="auto"
            title="ここまでのオークション"
          >
            <AuctionEdit
              course={spec}
              onDone={(course) => {
                setSpec({ ...spec, ...course });
                setError(null);
                close();
              }}
            />
          </Drawer>
        </Field>
      ) : (
        <>
          <Field label="相手のコントラクト（いくつでも）">
            <Chip.Group
              multiple
              value={spec.contracts}
              onChange={(v) =>
                setSpec({ ...spec, contracts: CONTRACTS.filter((c) => v.includes(c)) })
              }
            >
              <Group gap={6}>
                {CONTRACTS.map((c) => (
                  <Chip key={c} value={c}>
                    {CONTRACT_LABEL[c]}
                  </Chip>
                ))}
              </Group>
            </Chip.Group>
          </Field>
          <Field label="パートナー">
            <SegmentedControl
              fullWidth
              data={PARTNER.map((p) => ({ value: p, label: PARTNER_LABEL[p] }))}
              value={spec.partner}
              onChange={(v) => setSpec({ ...spec, partner: pick(PARTNER, v, "any") })}
            />
          </Field>
        </>
      )}
      <Field label="あなたの手">
        <HandFields hand={spec.hand} onChange={(hand) => setSpec({ ...spec, hand })} />
      </Field>
      <Group grow align="flex-end">
        <Field label="スコア方式">
          <SegmentedControl
            fullWidth
            data={[
              { value: "imp", label: "IMP" },
              { value: "mp", label: "MP" },
            ]}
            value={spec.unit}
            onChange={(v) => setSpec({ ...spec, unit: v === "mp" ? "mp" : "imp" })}
          />
        </Field>
        <Field label="バル">
          <NativeSelect
            aria-label="バル"
            data={VULNERABLE.map((v) => ({ value: v, label: VULNERABLE_LABEL[v] }))}
            value={spec.vulnerable}
            onChange={(e) =>
              setSpec({ ...spec, vulnerable: pick(VULNERABLE, e.currentTarget.value, "any") })
            }
          />
        </Field>
      </Group>
      {error && <Alert color="red">{error}</Alert>}
      <ActionButton
        size="md"
        disabled={!isWhole(spec)}
        action={async () => {
          try {
            const { id } = await fetch("/api/drills", { method: "POST", body: { spec } });
            await router.visit(routeUrl("/drills/[id]", { params: { id: String(id) } }), {
              resolveOn: "data",
            });
          } catch (error_) {
            setError(errorText(error_));
          }
        }}
      >
        はじめる
      </ActionButton>
    </Stack>
  );
}
