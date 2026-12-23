import { HTTPException } from "hono/http-exception";
import type { InferProps } from "void";
import { defineHandler, defineHead } from "void";
import { requireAuth } from "void/auth";
import { findLesson, LESSONS } from "../../src/lib/lessons/lessons";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler((c) => {
  requireAuth(c, { throwRedirect: "/login" });
  const lesson = findLesson(c.req.param("id") ?? "");
  if (!lesson) {
    throw new HTTPException(404, { message: "教材が見つかりません" });
  }
  const next = LESSONS.at(LESSONS.indexOf(lesson) + 1);
  return { lesson, next: next ? { id: next.id, title: next.title } : null };
});

export const head = defineHead<Props>((_c, props) => ({ title: props.lesson.title }));
