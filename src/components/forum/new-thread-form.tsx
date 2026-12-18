"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";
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
import { POST_BODY_MAX, THREAD_TITLE_MAX, THREAD_TITLE_MIN, forumErrorMessage } from "./format";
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

  const items = useMemo(() => categories.map((c) => ({ value: c.slug, label: c.name })), [categories]);
  const selected = categories.find((c) => c.slug === category);
  const titleCount = title.trim().length;
  const bodyCount = body.trim().length;

  async function submit() {
    if (busy) return;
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
      toast.error(forumErrorMessage(error, "thread"));
      return;
    }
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
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
            Post thread
          </Button>
        </div>
      </div>
    </form>
  );
}
