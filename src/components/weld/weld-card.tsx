// STUB — owned by the card/comments agent. Props are a contract (see CONTRACT.md).
"use client";
import type { WeldWithMeta } from "@/lib/types";

export type WeldCardProps = {
  weld: WeldWithMeta;
  /** arena: clickable to vote; ranking: compact list tile; detail: full card */
  variant: "arena" | "ranking" | "detail";
  /** collapsible: comment button bottom-right expands section downward; expanded: shown immediately */
  commentsMode?: "collapsible" | "expanded" | "none";
  rank?: number;
  /** arena: called when the user picks this weld. ranking: called when the tile is clicked. */
  onSelect?: () => void;
  disabled?: boolean;
  /** arena result highlight after a vote */
  state?: "idle" | "won" | "lost";
  className?: string;
};

export function WeldCard(props: WeldCardProps) {
  return <div className={props.className}>{props.weld.title}</div>;
}
