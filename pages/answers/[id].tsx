import { ActionIcon, Button, Paper, Text } from "@mantine/core";
import { IconChevronLeft } from "@tabler/icons-react";
import { Link } from "@void/react";
import { useState } from "react";
import { routeUrl } from "void/routes";
import { Answered } from "../../src/components/drill/Answer";
import classes from "../../src/components/drill/Drill.module.css";
import { Spot } from "../../src/components/drill/Spot";
import { lookedQuery } from "../../src/lib/drill/looked";
import { nameOf } from "../../src/lib/drill/spec";
import { shortDay } from "../../src/lib/format";
import type { Props } from "./[id].server";

export default function AnswerPage({ id, looked, answer: a }: Props) {
  // Kept from one answer to the next.
  const [open, setOpen] = useState(false);
  const query = lookedQuery(looked);
  const to = (label: string, other: number | null) =>
    other === null ? (
      <Button size="md" variant="default" disabled>
        {label}
      </Button>
    ) : (
      <Button
        size="md"
        variant="default"
        component={Link}
        href={routeUrl("/answers/[id]", { params: { id: String(other) }, query })}
      >
        {label}
      </Button>
    );
  return (
    <div className={classes.drill}>
      <div className={classes.bar}>
        <ActionIcon
          component={Link}
          href={routeUrl("/answers", { query })}
          variant="subtle"
          color="gray"
          size={44}
          aria-label="練習の記録へ戻る"
        >
          <IconChevronLeft size={20} />
        </ActionIcon>
        <Text component="h1" fz="sm" fw={650} truncate>
          {nameOf(a.spec)}
        </Text>
        <Text span fz="sm" c="dimmed">
          {shortDay(a.day)}
        </Text>
      </div>
      <Spot question={a.question} choice={a.choice} open={open} />
      <Paper>
        <Answered
          key={id}
          question={a.question}
          choice={a.choice}
          spec={a.spec}
          open={open}
          onOpen={setOpen}
        />
      </Paper>
      <div className={classes.foot}>
        <div>
          {to("新しい問題", a.newer)}
          {to("前の問題", a.older)}
        </div>
      </div>
    </div>
  );
}
