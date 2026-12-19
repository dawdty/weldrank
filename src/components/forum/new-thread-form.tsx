"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Hourglass, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "./category-icon";
import { CharCounter } from "./char-counter";
import { POST_BODY_MAX, THREAD_COOLDOWN_S, THREAD_TITLE_MAX, THREAD_TITLE_MIN, forumErrorMessage } from "./format";
import { newThreadSchema } from "./schemas";

type CategoryOption = { slug: string; name: string; description: string };
type FieldErrors = Partial<Record<"category" | "title" | "body", string>>;

export function NewThreadForm({
  categories,
  defaultCategory,
}: {
  categories: CategoryOption[];
  defaultCategory: string | null;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const id = useId();
  const [category, setCategory] = useState<string | null>(defaultCategory);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<"idle" | "posting" | "redirecting">("idle");
  const busy = status !== "idle";

  // Thread cooldown (enforced by the database): when it ends, from the user's newest thread.
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const cooldownLeft = cooldownUntil == null ? 0 : Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
  const coolingDown = cooldownLeft > 0;

  /** When the cooldown ends (ms), from the user's newest thread; `fallback` assumes a full one. */
  async function fetchCooldownUntil(fallback: boolean): Promise<number | null> {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    let until: number | null = fallback ? Date.now() + THREAD_COOLDOWN_S * 1000 : null;
    if (user) {
      const { data } = await supabase
        .from("forum_threads")
        .select("created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle<{ created_at: string }>();
      if (data) {
        const fromLast = new Date(data.created_at).getTime() + THREAD_COOLDOWN_S * 1000;
        if (fromLast > Date.now()) until = fromLast;
      }
    }
    return until;
  }

  // On open: if the user just posted a thread, show the remaining cooldown straight away.
  useEffect(() => {
    let alive = true;
    void fetchCooldownUntil(false).then((until) => {
      if (!alive) return;
      setNow(Date.now());
      setCooldownUntil(until);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tick once a second while cooling down.
  useEffect(() => {
    if (!coolingDown) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [coolingDown]);

  // Next.js keeps this page's state when you navigate away and back. After a successful post,
  // reset the form as it is hidden so returning shows an empty form, not "Posted! Opening…".
  const redirectingRef = useRef(false);
  useEffect(
    () => () => {
      if (redirectingRef.current) {
        redirectingRef.current = false;
        setStatus("idle");
        setTitle("");
        setBody("");
        setErrors({});
        setCooldownUntil(Date.now() + THREAD_COOLDOWN_S * 1000);
      }
    },
    [],
  );

  const items = useMemo(() => categories.map((c) => ({ value: c.slug, label: c.name })), [categories]);
  const selected = categories.find((c) => c.slug === category);
  const titleCount = title.trim().length;
  const bodyCount = body.trim().length;

  async function submit() {
    if (busy || coolingDown) return;
    const parsed = newThreadSchema.safeParse({ category: category ?? "", title, body });
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof FieldErrors;
        next[key] ??= issue.message;
      }
      setErrors(next);
      const firstKey = (["category", "title", "body"] as const).find((k) => next[k]);
      if (firstKey) document.getElementById(`${id}-${firstKey}`)?.focus();
      return;
    }
    setErrors({});
    setStatus("posting");
    const { data, error } = await supabase
      .from("forum_threads")
      .insert({ category_slug: parsed.data.category, title: parsed.data.title, body: parsed.data.body })
      .select("id")
      .single();
    if (error || !data) {
      setStatus("idle");
      if (/rate_limited/i.test(error?.message ?? "")) {
        const until = await fetchCooldownUntil(true);
        setNow(Date.now());
        setCooldownUntil(until);
        return;
      }
      toast.error(forumErrorMessage(error, "thread"));
      return;
    }
    redirectingRef.current = true;
    setStatus("redirecting");
    toast.success("Thread posted");
    router.push(`/discuss/t/${(data as { id: string }).id}`);
  }

  const describe = (field: keyof FieldErrors, extra?: string) =>
    cn(extra, errors[field] && `${id}-${field}-error`) || undefined;

  return (
    <form
      noValidate
      aria-busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="grid gap-5 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6"
    >
      <div className="grid gap-1.5">
        <Label id={`${id}-category-label`}>Category</Label>
        <Select
          items={items}
          value={category}
          onValueChange={(v) => {
            setCategory(typeof v === "string" ? v : null);
            setErrors((e) => ({ ...e, category: undefined }));
          }}
          disabled={busy}
        >
          <SelectTrigger
            id={`${id}-category`}
            aria-labelledby={`${id}-category-label ${id}-category`}
            aria-invalid={Boolean(errors.category) || undefined}
            aria-describedby={describe("category")}
            className="w-full sm:w-80"
          >
            <SelectValue placeholder="Pick a category" />
          </SelectTrigger>
          <SelectContent>
            {categories.map((c) => (
              <SelectItem key={c.slug} value={c.slug}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.category ? (
          <p id={`${id}-category-error`} role="alert" className="text-xs text-destructive">
            {errors.category}
          </p>
        ) : selected ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <CategoryIcon slug={selected.slug} className="size-5 rounded-md [&_svg]:size-3" />
            {selected.description}
          </p>
        ) : null}
      </div>

      <div className="grid gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={`${id}-title`}>Title</Label>
          <CharCounter id={`${id}-title-count`} count={titleCount} max={THREAD_TITLE_MAX} min={THREAD_TITLE_MIN} />
        </div>
        <Input
          id={`${id}-title`}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (errors.title) setErrors((er) => ({ ...er, title: undefined }));
          }}
          placeholder="e.g. Porosity on 6011 root pass — what am I doing wrong?"
          maxLength={THREAD_TITLE_MAX + 20}
          autoComplete="off"
          required
          disabled={busy}
          aria-invalid={Boolean(errors.title) || titleCount > THREAD_TITLE_MAX || undefined}
          aria-describedby={describe("title", `${id}-title-count`)}
          className="h-10 text-base md:text-base"
        />
        {errors.title && (
          <p id={`${id}-title-error`} role="alert" className="text-xs text-destructive">
            {errors.title}
          </p>
        )}
      </div>

      <div className="grid gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={`${id}-body`}>Post</Label>
          <CharCounter id={`${id}-body-count`} count={bodyCount} max={POST_BODY_MAX} />
        </div>
        <Textarea
          id={`${id}-body`}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            if (errors.body) setErrors((er) => ({ ...er, body: undefined }));
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void submit();
            }
          }}
          placeholder="Give the details: process, material, thickness, machine settings, what you've tried…"
          rows={10}
          maxLength={POST_BODY_MAX + 500}
          required
          disabled={busy}
          aria-invalid={Boolean(errors.body) || bodyCount > POST_BODY_MAX || undefined}
          aria-describedby={describe("body", `${id}-body-count ${id}-body-hint`)}
          className="max-h-[60vh] min-h-48 bg-background/60"
        />
        {errors.body ? (
          <p id={`${id}-body-error`} role="alert" className="text-xs text-destructive">
            {errors.body}
          </p>
        ) : null}
        <p id={`${id}-body-hint`} className="text-xs text-muted-foreground">
          Plain text only — line breaks are kept and http(s) links become clickable. No HTML or markdown.
        </p>
      </div>

      {coolingDown && (
        <div
          role="status"
          className="relative flex items-center gap-3 overflow-hidden rounded-lg bg-primary/10 px-3.5 py-2.5 text-sm ring-1 ring-primary/30"
        >
          <Hourglass className="size-4 shrink-0 text-primary" aria-hidden />
          <p className="flex-1">
            <span className="font-medium">Cooldown.</span>{" "}
            <span className="text-muted-foreground">
              You can start a new thread every {THREAD_COOLDOWN_S} seconds. Your draft is kept.
            </span>
          </p>
          <span className="font-mono text-base font-semibold text-primary tabular-nums">{cooldownLeft}s</span>
          <span
            aria-hidden
            className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-primary/60 transition-transform duration-1000 ease-linear"
            style={{ transform: `scaleX(${cooldownLeft / THREAD_COOLDOWN_S})` }}
          />
        </div>
      )}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {status === "posting" ? "Posting your thread…" : status === "redirecting" ? "Posted! Opening your thread…" : ""}
        </p>
        <div className="flex items-center gap-2 sm:ml-auto">
          <Link
            href={category ? `/discuss/${category}` : "/discuss"}
            className={buttonVariants({ variant: "ghost", size: "lg" })}
          >
            Cancel
          </Link>
          <Button type="submit" size="lg" disabled={busy || coolingDown}>
            {busy ? (
              <Loader2 className="animate-spin" aria-hidden />
            ) : coolingDown ? (
              <Hourglass aria-hidden />
            ) : (
              <Send aria-hidden />
            )}
            {coolingDown ? `Wait ${cooldownLeft}s` : "Post thread"}
          </Button>
        </div>
      </div>
    </form>
  );
}
