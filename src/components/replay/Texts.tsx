// The review's texts in the parts they are written in. Reviews from before the parts were kept
// apart have one text each, which is shown as it is.
import { Text } from "@mantine/core";
import type { Lesson, Reasoning, Summary } from "../../lib/review/prompt";
import { Prose } from "../Prose";
import classes from "./Texts.module.css";

type Rules = ReadonlySet<string>;

function Parts({
  parts,
  rules,
}: {
  parts: Array<{ name: string; text: string; strong?: boolean }>;
  rules: Rules;
}) {
  return (
    <dl className={classes.parts}>
      {parts.flatMap((p) =>
        p.text
          ? [
              <dt key={p.name} data-strong={p.strong || undefined}>
                {p.name}
              </dt>,
              <dd key={`${p.name}:`} data-strong={p.strong || undefined}>
                <Prose text={p.text} rules={rules} />
              </dd>,
            ]
          : [],
      )}
    </dl>
  );
}

const Whole = ({ text, rules }: { text: string; rules: Rules }) => (
  <Text component="div" fz="sm" lh={1.85} style={{ whiteSpace: "pre-wrap" }}>
    <Prose text={text} rules={rules} />
  </Text>
);

export const ReasoningText = ({ of, rules }: { of: Reasoning | string; rules: Rules }) =>
  typeof of === "string" ? (
    <Whole text={of} rules={rules} />
  ) : (
    <Parts
      rules={rules}
      parts={[
        { name: "前提", text: of.known },
        { name: "判断", text: of.follows },
        { name: "問題点", text: of.conflict, strong: true },
      ]}
    />
  );

export const SummaryText = ({ of, rules }: { of: Summary | string; rules: Rules }) =>
  typeof of === "string" ? (
    <Whole text={of} rules={rules} />
  ) : (
    <Parts
      rules={rules}
      parts={[
        { name: "ビッド", text: of.bidding },
        { name: "プレイ", text: of.play },
      ]}
    />
  );

export const Lessons = ({ of, rules }: { of: Array<Lesson | string>; rules: Rules }) => (
  <ul className={classes.lessons}>
    {of.map((l) =>
      typeof l === "string" ? (
        <li key={l}>
          <Prose text={l} rules={rules} />
        </li>
      ) : (
        <li key={l.when + l.then}>
          <span>
            <Prose text={l.when} rules={rules} />
          </span>
          <b>
            <Prose text={l.then} rules={rules} />
          </b>
        </li>
      ),
    )}
  </ul>
);
