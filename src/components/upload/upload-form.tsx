"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, CircleAlert, Loader2, RefreshCw, ScanSearch, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  compressWeldImage,
  formatBytes,
  ImageCompressionError,
  type CompressedImage,
} from "@/lib/image-compression";
import type { WeldWithMeta } from "@/lib/types";
import { weldImageUrl } from "@/lib/welds";
import { cn } from "@/lib/utils";
import { Dropzone } from "./dropzone";

const TITLE_MAX = 80;

type Phase = "empty" | "compressing" | "ready" | "uploading" | "checking" | "success";
type Rejection = { message: string; confidence: number | null };

type UploadResponse =
  | { ok: true; weld: WeldWithMeta }
  | { ok: false; status: number; error: string; weld_confidence?: number };

/** XHR instead of fetch so we can report real upload progress. */
function postWeld(form: FormData, onProgress: (pct: number) => void, onSent: () => void) {
  return new Promise<UploadResponse>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/welds");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.upload.onload = onSent;
    xhr.onload = () => {
      const body = (xhr.response ?? {}) as { weld?: WeldWithMeta; error?: string; weld_confidence?: number };
      if (xhr.status === 201 && body.weld) resolve({ ok: true, weld: body.weld });
      else
        resolve({
          ok: false,
          status: xhr.status,
          error: body.error ?? `Upload failed (${xhr.status || "network error"}).`,
          weld_confidence: body.weld_confidence,
        });
    };
    xhr.onerror = () => resolve({ ok: false, status: 0, error: "Network error. Check your connection and try again." });
    xhr.ontimeout = () => resolve({ ok: false, status: 0, error: "The upload timed out. Try again." });
    xhr.timeout = 60_000;
    xhr.send(form);
  });
}

export function UploadForm() {
  const router = useRouter();
  const titleId = useId();
  const titleHintId = useId();

  const [phase, setPhase] = useState<Phase>("empty");
  const [original, setOriginal] = useState<File | null>(null);
  const [image, setImage] = useState<CompressedImage | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [uploadPct, setUploadPct] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [rejection, setRejection] = useState<Rejection | null>(null);
  const [weld, setWeld] = useState<WeldWithMeta | null>(null);
  const jobRef = useRef(0);

  // Revoke object URLs when the preview changes / on unmount.
  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const busy = phase === "compressing" || phase === "uploading" || phase === "checking";

  const handleFile = useCallback(
    async (file: File) => {
      if (busy) return;
      const job = ++jobRef.current;
      setOriginal(file);
      setImage(null);
      setPreviewUrl(null);
      setError(null);
      setRejection(null);
      setPhase("compressing");
      if (!title) {
        const guess = file.name
          .replace(/\.[^.]+$/, "")
          .replace(/[_-]+/g, " ")
          .trim();
        // Camera names like "IMG 2041" make bad titles.
        if (guess && !/^(img|dsc|pxl|photo|image|screenshot)\b/i.test(guess)) setTitle(guess.slice(0, TITLE_MAX));
      }
      try {
        const result = await compressWeldImage(file);
        if (job !== jobRef.current) return;
        setImage(result);
        setPreviewUrl(URL.createObjectURL(result.file));
        setPhase("ready");
      } catch (e) {
        if (job !== jobRef.current) return;
        setOriginal(null);
        setPhase("empty");
        setError(e instanceof ImageCompressionError ? e.message : "Something went wrong reading that image.");
      }
    },
    [busy, title],
  );

  const reset = () => {
    jobRef.current++;
    setPhase("empty");
    setOriginal(null);
    setImage(null);
    setPreviewUrl(null);
    setTitle("");
    setError(null);
    setRejection(null);
    setWeld(null);
    setUploadPct(0);
  };

  const trimmedTitle = title.trim();
  const titleValid = trimmedTitle.length >= 1 && trimmedTitle.length <= TITLE_MAX;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!image || !titleValid || busy) return;
    setError(null);
    setRejection(null);
    setUploadPct(0);
    setPhase("uploading");

    const form = new FormData();
    form.append("title", trimmedTitle);
    form.append("file", image.file);
    const res = await postWeld(form, setUploadPct, () => setPhase("checking"));

    if (res.ok) {
      setWeld(res.weld);
      setPhase("success");
      toast.success("Weld accepted. It's in the arena.");
      router.prefetch(`/weld/${res.weld.id}`);
      return;
    }
    setPhase("ready");
    if (res.status === 401) {
      router.push("/login?next=/upload");
      return;
    }
    if (res.status === 403) {
      router.refresh(); // server re-renders the locked state
    }
    if (res.status === 422) {
      setRejection({ message: res.error, confidence: res.weld_confidence ?? null });
      return;
    }
    setError(res.error);
  };

  if (phase === "success" && weld) {
    return <UploadSuccess weld={weld} onAnother={reset} />;
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate aria-busy={busy}>
      <AnimatePresence mode="wait" initial={false}>
        {!original ? (
          <motion.div
            key="drop"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
          >
            <Dropzone onFile={handleFile} disabled={busy} className="aspect-[4/3] sm:aspect-[16/9]" />
          </motion.div>
        ) : (
          <motion.div
            key="preview"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="space-y-3"
          >
            <Dropzone onFile={handleFile} disabled={busy} className="border-solid p-0">
              <span className="relative block aspect-[4/3] w-full bg-muted/40">
                {previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local blob: preview
                  <img
                    src={previewUrl}
                    alt={trimmedTitle ? `Preview of ${trimmedTitle}` : "Preview of your weld photo"}
                    className="absolute inset-0 size-full object-contain"
                  />
                ) : (
                  <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                    <Loader2 className="size-6 animate-spin text-primary" aria-hidden />
                    Compressing…
                  </span>
                )}
                {!busy && previewUrl && (
                  <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-background/80 px-2 py-1 text-xs backdrop-blur">
                    <RefreshCw className="size-3" aria-hidden />
                    Click, drop or paste to replace
                  </span>
                )}
              </span>
            </Dropzone>
            {image && <SizeReport image={image} />}
          </motion.div>
        )}
      </AnimatePresence>

      {error && (
        <Alert variant="destructive">
          <CircleAlert aria-hidden />
          <AlertTitle>Couldn&apos;t upload that</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {rejection && <Rejected rejection={rejection} onRetry={reset} />}

      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <Label htmlFor={titleId}>Title</Label>
          <span
            id={titleHintId}
            className={cn(
              "font-mono text-xs tabular-nums text-muted-foreground",
              title.length > TITLE_MAX && "text-destructive",
            )}
          >
            {title.length}/{TITLE_MAX}
          </span>
        </div>
        <Input
          id={titleId}
          name="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={TITLE_MAX}
          placeholder="e.g. 6 mm fillet, TIG on 304 stainless"
          autoComplete="off"
          required
          aria-describedby={titleHintId}
          disabled={phase === "uploading" || phase === "checking"}
          className="h-10"
        />
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <Stages phase={phase} uploadPct={uploadPct} />
        <div className="flex gap-2 sm:ml-auto">
          {original && !busy && (
            <Button type="button" variant="ghost" size="lg" onClick={reset}>
              <X data-icon="inline-start" />
              Clear
            </Button>
          )}
          <Button type="submit" size="lg" disabled={!image || !titleValid || busy} className="min-w-36">
            {busy ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : (
              <Upload data-icon="inline-start" />
            )}
            {phase === "uploading" ? "Uploading…" : phase === "checking" ? "Checking…" : "Submit weld"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function SizeReport({ image }: { image: CompressedImage }) {
  const saved = image.originalBytes > 0 ? 1 - image.bytes / image.originalBytes : 0;
  return (
    <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-card/60 p-3 font-mono text-xs sm:grid-cols-3">
      <div>
        <dt className="text-muted-foreground">Original</dt>
        <dd>
          {formatBytes(image.originalBytes)} · {image.originalWidth}×{image.originalHeight}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Compressed</dt>
        <dd className="text-primary">
          {formatBytes(image.bytes)} · {image.width}×{image.height}
        </dd>
      </div>
      <div className="col-span-2 sm:col-span-1">
        <dt className="text-muted-foreground">Format</dt>
        <dd>
          {image.mimeType === "image/webp" ? "WebP" : "JPEG"} q{Math.round(image.quality * 100)}
          {saved > 0.01 && <span className="text-muted-foreground"> · −{Math.round(saved * 100)}%</span>}
        </dd>
      </div>
    </dl>
  );
}

const STAGES = [
  { key: "compressing", label: "Compressing" },
  { key: "uploading", label: "Uploading" },
  { key: "checking", label: "Checking it's a weld" },
] as const;

function Stages({ phase, uploadPct }: { phase: Phase; uploadPct: number }) {
  const order: Phase[] = ["compressing", "uploading", "checking"];
  const current = order.indexOf(phase);
  const active = current >= 0;
  const statusText =
    phase === "compressing"
      ? "Compressing…"
      : phase === "uploading"
        ? `Uploading… ${uploadPct}%`
        : phase === "checking"
          ? "Checking it's a weld…"
          : "";

  return (
    <div className="min-h-5">
      <p className="sr-only" role="status" aria-live="polite">
        {statusText}
      </p>
      {active && (
        <ol className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" aria-hidden>
          {STAGES.map((s, i) => {
            const state = i < current ? "done" : i === current ? "active" : "todo";
            return (
              <li
                key={s.key}
                className={cn(
                  "flex items-center gap-1.5",
                  state === "todo" && "text-muted-foreground/60",
                  state === "active" && "text-foreground",
                  state === "done" && "text-muted-foreground",
                )}
              >
                {state === "done" ? (
                  <Check className="size-3.5 text-primary" />
                ) : state === "active" ? (
                  s.key === "checking" ? (
                    <ScanSearch className="size-3.5 animate-pulse text-primary" />
                  ) : (
                    <Loader2 className="size-3.5 animate-spin text-primary" />
                  )
                ) : (
                  <span className="size-1.5 rounded-full bg-current" />
                )}
                {s.label}
                {state === "active" && "…"}
                {state === "active" && s.key === "uploading" && (
                  <span className="font-mono tabular-nums">{uploadPct}%</span>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function Rejected({ rejection, onRetry }: { rejection: Rejection; onRetry: () => void }) {
  const pct = rejection.confidence != null ? Math.round(rejection.confidence * 100) : null;
  return (
    <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }}>
      <Alert variant="destructive">
        <ScanSearch aria-hidden />
        <AlertTitle>Not a weld?</AlertTitle>
        <AlertDescription>
          <p>{rejection.message}</p>
          {pct != null && (
            <div className="mt-3 space-y-1">
              <div className="flex justify-between font-mono text-xs">
                <span>Weld confidence</span>
                <span className="tabular-nums">{pct}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full bg-destructive" style={{ width: `${Math.max(2, pct)}%` }} />
              </div>
            </div>
          )}
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={onRetry}>
            <RefreshCw data-icon="inline-start" />
            Try another photo
          </Button>
        </AlertDescription>
      </Alert>
    </motion.div>
  );
}

function UploadSuccess({ weld, onAnother }: { weld: WeldWithMeta; onAnother: () => void }) {
  const pct = weld.weld_confidence != null ? Math.round(weld.weld_confidence * 100) : null;
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
    >
      <Card className="pt-0">
        <div className="relative aspect-[4/3] w-full bg-muted/40">
          {/* eslint-disable-next-line @next/next/no-img-element -- Supabase public URL, sized by the container */}
          <img src={weldImageUrl(weld.image_path)} alt={weld.title} className="absolute inset-0 size-full object-contain" />
        </div>
        <CardContent className="space-y-4">
          <div role="status" className="flex items-center gap-2 text-sm text-primary">
            <Check className="size-4" aria-hidden />
            Verified as a weld{pct != null && <span className="font-mono">({pct}% confidence)</span>}
          </div>
          <h2 className="text-xl font-semibold tracking-tight">{weld.title}</h2>
          {weld.tags.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5" aria-label="Detected tags">
              {weld.tags.map((t, i) => (
                <li key={t}>
                  <Badge variant={i === 0 ? "default" : "secondary"} className="font-mono">
                    {t}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No joint or process tags were confident enough to add.</p>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            <Link href={`/weld/${weld.id}`} className={buttonVariants({ size: "lg" })}>
              View your weld
              <ArrowRight data-icon="inline-end" />
            </Link>
            <Button type="button" variant="outline" size="lg" onClick={onAnother}>
              <Upload data-icon="inline-start" />
              Upload another
            </Button>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}
