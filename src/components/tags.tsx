// The user's tags: how they look, which ones a tournament or a board carries, and the dialog that
// puts them on and makes new ones.
import { Alert, Button, Group, Modal, Stack, Text, TextInput } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import type { Icon } from "@tabler/icons-react";
import {
  IconAlertTriangleFilled,
  IconBoltFilled,
  IconBookFilled,
  IconBookmark,
  IconBookmarkFilled,
  IconBrain,
  IconBulbFilled,
  IconCheck,
  IconCrown,
  IconEyeFilled,
  IconFlagFilled,
  IconFlameFilled,
  IconGhostFilled,
  IconHeartFilled,
  IconLeaf,
  IconMessageFilled,
  IconMoodSmileFilled,
  IconPinFilled,
  IconPlus,
  IconPuzzleFilled,
  IconQuestionMark,
  IconRepeat,
  IconSchool,
  IconStarFilled,
  IconTargetArrow,
  IconTrophyFilled,
  IconUsers,
} from "@tabler/icons-react";
import { Link, useRouter } from "@void/react";
import type { CSSProperties, ReactNode } from "react";
import { createContext, useActionState, useContext, useState, useTransition } from "react";
import { fetch } from "void/client";
import { routeUrl } from "void/routes";
import { errorText } from "../lib/fetch-error";
import { formString } from "../lib/form-data";
import type { Tag, TagColor, Tagging, TagIcon } from "../lib/tag-looks";
import { TAG_COLORS, TAG_ICONS, TAG_NAME_MAX } from "../lib/tag-looks";
import { SubmitButton } from "./SubmitButton";
import classes from "./tags.module.css";

const ICON: Record<TagIcon, { icon: Icon; label: string }> = {
  bookmark: { icon: IconBookmarkFilled, label: "しおり" },
  star: { icon: IconStarFilled, label: "星" },
  heart: { icon: IconHeartFilled, label: "ハート" },
  flag: { icon: IconFlagFilled, label: "旗" },
  pin: { icon: IconPinFilled, label: "ピン" },
  bulb: { icon: IconBulbFilled, label: "電球" },
  brain: { icon: IconBrain, label: "頭脳" },
  book: { icon: IconBookFilled, label: "本" },
  school: { icon: IconSchool, label: "学帽" },
  target: { icon: IconTargetArrow, label: "的" },
  alert: { icon: IconAlertTriangleFilled, label: "注意" },
  question: { icon: IconQuestionMark, label: "疑問符" },
  flame: { icon: IconFlameFilled, label: "炎" },
  bolt: { icon: IconBoltFilled, label: "稲妻" },
  trophy: { icon: IconTrophyFilled, label: "トロフィー" },
  crown: { icon: IconCrown, label: "王冠" },
  eye: { icon: IconEyeFilled, label: "目" },
  repeat: { icon: IconRepeat, label: "くり返し" },
  users: { icon: IconUsers, label: "人" },
  message: { icon: IconMessageFilled, label: "吹き出し" },
  puzzle: { icon: IconPuzzleFilled, label: "パズル" },
  ghost: { icon: IconGhostFilled, label: "おばけ" },
  mood: { icon: IconMoodSmileFilled, label: "笑顔" },
  leaf: { icon: IconLeaf, label: "葉" },
};
const COLOR: Record<TagColor, string> = {
  gray: "グレー",
  red: "赤",
  orange: "オレンジ",
  yellow: "黄",
  green: "緑",
  cyan: "水色",
  blue: "青",
  violet: "紫",
  pink: "ピンク",
};
const vars = (v: Record<`--${string}`, string>): CSSProperties => v;

export function TagMark({
  tag,
  size = 18,
}: {
  tag: Pick<Tag, "name" | "icon" | "color">;
  size?: number;
}) {
  const I = ICON[tag.icon].icon;
  return (
    <span
      className={classes.mark}
      role="img"
      aria-label={tag.name}
      title={tag.name}
      style={vars({
        "--size": `${size}px`,
        "--tag": `var(--mantine-color-${tag.color}-filled)`,
        "--on": `var(--mantine-color-${tag.color}-contrast)`,
      })}
    >
      <I size={size * 0.68} aria-hidden />
    </span>
  );
}

const Tags = createContext<Tagging>({ tags: [], tournaments: {}, boards: {} });
/** Gives the tags of a page to what is on it. */
export const TagsOf = Tags.Provider;

export type On = { tournament: number } | { board: number };

function useTagsOn(on: On): Array<Tag> {
  const t = useContext(Tags);
  const ids = "board" in on ? t.boards[on.board] : t.tournaments[on.tournament];
  return ids ? t.tags.filter((x) => ids.includes(x.id)) : [];
}

/** The tags something carries, as their marks. */
export function TagMarks({ on, size }: { on: On; size?: number }) {
  const tags = useTagsOn(on);
  return tags.length > 0 ? (
    <span className={classes.marks}>
      {tags.map((t) => (
        <TagMark key={t.id} tag={t} size={size} />
      ))}
    </span>
  ) : null;
}

/** A tag leading to everything it is on. */
export const TagLink = ({ tag }: { tag: Tag }) => (
  <Link href={routeUrl("/tags/[id]", { params: { id: String(tag.id) } })} className={classes.chip}>
    <TagMark tag={tag} size={20} />
    {tag.name}
  </Link>
);

function Choice({
  label,
  on,
  onPick,
  children,
}: {
  label: string;
  on: boolean;
  onPick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={classes.choice}
      aria-label={label}
      title={label}
      aria-pressed={on}
      onClick={onPick}
    >
      {children}
    </button>
  );
}

/** Name, icon and colour of a tag, new or known. */
export function TagForm({
  tag,
  onSaved,
}: {
  /** Null for a new one. */
  tag: Tag | null;
  /** Given the new tag, or the changed one. */
  onSaved: (tag: Tag) => Promise<void>;
}) {
  const [icon, setIcon] = useState<TagIcon>(tag?.icon ?? "bookmark");
  const [color, setColor] = useState<TagColor>(tag?.color ?? "blue");
  const [name, setName] = useState(tag?.name ?? "");
  const [error, submit] = useActionState(async (_: string | null, form: FormData) => {
    const look = { name: formString(form, "name").trim(), icon, color };
    try {
      if (tag) {
        await fetch("/api/tags/[id]", {
          method: "PUT",
          params: { id: String(tag.id) },
          body: look,
        });
        await onSaved({ ...tag, ...look });
      } else {
        const made = await fetch("/api/tags", { method: "POST", body: look });
        await onSaved(made.tag);
      }
      return null;
    } catch (error_) {
      return errorText(error_);
    }
  }, null);
  return (
    <form action={submit}>
      <Stack gap="sm">
        <Group gap="sm" align="flex-end" wrap="nowrap">
          <TagMark tag={{ name: name || "新しいタグ", icon, color }} size={40} />
          <TextInput
            name="name"
            label="名前"
            placeholder="あとで見直す"
            required
            withAsterisk={false}
            maxLength={TAG_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            flex={1}
          />
        </Group>
        <div className={classes.choices}>
          {TAG_COLORS.map((c) => (
            <Choice key={c} label={COLOR[c]} on={c === color} onPick={() => setColor(c)}>
              <span
                className={classes.swatch}
                style={vars({ "--tag": `var(--mantine-color-${c}-filled)` })}
              />
            </Choice>
          ))}
        </div>
        <div className={classes.choices}>
          {TAG_ICONS.map((i) => {
            const I = ICON[i].icon;
            return (
              <Choice key={i} label={ICON[i].label} on={i === icon} onPick={() => setIcon(i)}>
                <I size={20} aria-hidden />
              </Choice>
            );
          })}
        </div>
        {error && <Alert color="red">{error}</Alert>}
        <SubmitButton>{tag ? "保存" : "作って付ける"}</SubmitButton>
      </Stack>
    </form>
  );
}

function Toggle({ tag, on, has }: { tag: Tag; on: On; has: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // While it is on its way, shown as it will be.
  const shown = has !== pending;
  return (
    <>
      <button
        type="button"
        className={classes.toggle}
        aria-pressed={shown}
        disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              await fetch("/api/tags/[id]", {
                method: "PATCH",
                params: { id: String(tag.id) },
                body: { what: on, on: !has },
              });
              setError(null);
              await router.refresh({ resolveOn: "data" });
            } catch (error_) {
              setError(errorText(error_));
            }
          })
        }
      >
        <TagMark tag={tag} size={26} />
        {tag.name}
        {shown && <IconCheck size={18} aria-hidden />}
      </button>
      {error && <Alert color="red">{error}</Alert>}
    </>
  );
}

/** Opens the tags of a tournament or a board, to put them on, take them off and make new ones. */
export function TagButton({
  on,
  name,
  compact = false,
}: {
  on: On;
  name: string;
  compact?: boolean;
}) {
  const { tags } = useContext(Tags);
  const has = useTagsOn(on);
  const router = useRouter();
  const [opened, { open, close }] = useDisclosure(false);
  const [making, setMaking] = useState(false);
  return (
    <>
      {compact ? (
        <Button
          variant="subtle"
          w={44}
          px={0}
          aria-label={`タグ${has.length > 0 ? `: ${has.map((t) => t.name).join("、")}` : "を付ける"}`}
          onClick={open}
        >
          {/* One width however many there are: the result beside it needs the room. */}
          {has.length > 0 ? <TagMark tag={has[0]} size={20} /> : <IconBookmark size={22} />}
          {has.length > 1 && (
            <Text span fz={11} ml={2}>
              +{has.length - 1}
            </Text>
          )}
        </Button>
      ) : (
        <Button
          variant="default"
          size="xs"
          leftSection={has.length > 0 ? <TagMarks on={on} /> : <IconBookmark size={15} />}
          onClick={open}
        >
          {has.length > 0 ? has.map((t) => t.name).join("、") : "タグを付ける"}
        </Button>
      )}
      <Modal opened={opened} onClose={close} title={`${name}のタグ`} centered radius="lg">
        <Stack gap={2}>
          {tags.map((t) => (
            <Toggle key={t.id} tag={t} on={on} has={has.some((h) => h.id === t.id)} />
          ))}
          {making || tags.length === 0 ? (
            <Stack gap="xs" pt="sm">
              {tags.length > 0 && (
                <Text fz="sm" fw={650}>
                  新しいタグ
                </Text>
              )}
              <TagForm
                tag={null}
                onSaved={async (made) => {
                  await fetch("/api/tags/[id]", {
                    method: "PATCH",
                    params: { id: String(made.id) },
                    body: { what: on, on: true },
                  });
                  await router.refresh({ resolveOn: "data" });
                  setMaking(false);
                }}
              />
            </Stack>
          ) : (
            <Button
              variant="subtle"
              justify="flex-start"
              px={10}
              leftSection={<IconPlus size={18} />}
              onClick={() => setMaking(true)}
            >
              新しいタグ
            </Button>
          )}
        </Stack>
      </Modal>
    </>
  );
}
