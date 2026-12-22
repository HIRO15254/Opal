// Short facts told by an icon instead of a word.
import type { Icon } from "@tabler/icons-react";
import type { ReactNode } from "react";
import classes from "./Fact.module.css";

/** An icon with its meaning for screen readers and, with a pointer, on hover. */
export function Sign({
  icon: I,
  label,
  size = 15,
  color,
}: {
  icon: Icon;
  label: string;
  size?: number;
  color?: string;
}) {
  return (
    <span className={classes.sign} role="img" aria-label={label} title={label}>
      <I size={size} stroke={1.8} color={color} aria-hidden />
    </span>
  );
}

/** A value whose meaning the icon gives. */
export function Fact({
  icon: Bare,
  label,
  color,
  children,
}: {
  icon: Icon;
  /** Left out where the text says it already. */
  label?: string;
  color?: string;
  children: ReactNode;
}) {
  return (
    <span className={classes.fact}>
      {label ? (
        <Sign icon={Bare} label={label} size={14} color={color} />
      ) : (
        <Bare size={14} stroke={1.8} color={color} aria-hidden />
      )}
      {children}
    </span>
  );
}

export const Facts = ({ children }: { children: ReactNode }) => (
  <span className={classes.facts}>{children}</span>
);
