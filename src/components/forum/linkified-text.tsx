import { Fragment } from "react";
import { cn } from "@/lib/utils";

// http(s) URLs only. Anything else (javascript:, data:, bare domains) stays plain text.
const URL_RE = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING_PUNCT = /[.,;:!?'"\]}>]+$/;

function trimUrl(raw: string) {
  let url = raw.replace(TRAILING_PUNCT, "");
  // Drop an unbalanced trailing ")" — "(see https://x.com/a)" shouldn't swallow the paren.
  while (url.endsWith(")") && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0)) {
    url = url.slice(0, -1).replace(TRAILING_PUNCT, "");
  }
  return url;
}

function safeHref(candidate: string) {
  try {
    const u = new URL(candidate);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * Renders user text as plain text (whitespace preserved) with http(s) URLs
 * turned into links. No markdown, no HTML — React escapes everything else.
 */
export function LinkifiedText({ text, className }: { text: string; className?: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_RE)) {
    const start = match.index ?? 0;
    const url = trimUrl(match[0]);
    const href = url.length > "https://".length ? safeHref(url) : null;
    if (!href) continue;
    if (start > last) parts.push(text.slice(last, start));
    parts.push(
      <a
        key={start}
        href={href}
        target="_blank"
        rel="nofollow ugc noopener"
        className="break-all text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
      >
        {url}
      </a>,
    );
    last = start + url.length;
  }
  if (last < text.length) parts.push(text.slice(last));

  return (
    <div className={cn("text-sm leading-relaxed break-words whitespace-pre-wrap", className)}>
      {parts.map((p, i) => (
        <Fragment key={i}>{p}</Fragment>
      ))}
    </div>
  );
}
