"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, Trash2, ZoomIn, ZoomOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { UserAvatar } from "@/components/profile/user-avatar";
import { AVATAR_SIZE } from "@/lib/types";
import { BANNED_MESSAGE } from "@/lib/banned";

/** On-screen crop viewport, CSS px (square). */
const VIEWPORT = 256;
const MAX_ZOOM = 4;
const NUDGE_PX = 10;
const EXPORT_QUALITY = 0.9;

type Source = { url: string; image: HTMLImageElement; width: number; height: number };
/** Image point (natural px) shown at the viewport centre, plus zoom ≥ 1 (1 = cover). */
type View = { cx: number; cy: number; zoom: number };

function clampView(v: View, src: Source): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom));
  const scale = (VIEWPORT / Math.min(src.width, src.height)) * zoom;
  const half = VIEWPORT / 2 / scale; // half the viewport in natural px
  return {
    zoom,
    cx: Math.min(src.width - half, Math.max(half, v.cx)),
    cy: Math.min(src.height - half, Math.max(half, v.cy)),
  };
}

function errorMessage(status: number, fallback?: string) {
  switch (status) {
    case 401:
      return "Your session expired. Sign in again to change your photo.";
    case 403:
      return fallback === "banned" ? BANNED_MESSAGE : (fallback ?? "You can't change your photo right now.");
    case 422:
      return "That photo didn't pass our content check (no nudity, sexual content or gore). Pick a different photo.";
    case 429:
      return "You just changed your photo. Wait 10 seconds and try again.";
    case 503:
      return "The photo checker is offline right now, so we can't accept new photos. Try again in a few minutes.";
    default:
      return fallback ?? "Couldn't update your photo. Try again.";
  }
}

/** Own-profile avatar with "Change photo" (crop dialog) and "Remove photo". */
export function AvatarEditor({ username, avatarPath }: { username: string; avatarPath: string | null }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  // Optimistic path after upload/remove, until router.refresh() brings a new prop.
  const [override, setOverride] = useState<{ base: string | null; value: string | null } | null>(null);
  const current = override && override.base === avatarPath ? override.value : avatarPath;
  const [source, setSource] = useState<Source | null>(null);
  const [removing, setRemoving] = useState(false);

  // Revoke object URLs when replaced/closed.
  useEffect(() => {
    if (!source) return;
    return () => URL.revokeObjectURL(source.url);
  }, [source]);

  function pickFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Choose an image file.");
      return;
    }
    const url = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => {
      if (probe.naturalWidth < 16 || probe.naturalHeight < 16) {
        URL.revokeObjectURL(url);
        toast.error("That image is too small.");
        return;
      }
      setSource({ url, image: probe, width: probe.naturalWidth, height: probe.naturalHeight });
    };
    probe.onerror = () => {
      URL.revokeObjectURL(url);
      toast.error("Your browser can't open that image. Try a JPEG, PNG or WebP.");
    };
    probe.src = url;
  }

  async function remove() {
    setRemoving(true);
    try {
      const res = await fetch("/api/profile/avatar", { method: "DELETE" });
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(errorMessage(res.status, body?.error));
      setOverride({ base: avatarPath, value: null });
      toast.success("Photo removed.");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't remove your photo.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="group relative rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        aria-label="Change profile photo"
      >
        <UserAvatar username={username} avatarPath={current} size={96} className="ring-2 ring-primary/30" />
        <span
          aria-hidden
          className="absolute right-0.5 bottom-0.5 flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-card transition-transform group-hover:scale-110"
        >
          <Camera className="size-3.5" />
        </span>
      </button>
      <div className="flex flex-col items-center">
        <Button variant="link" size="xs" className="h-5" onClick={() => inputRef.current?.click()}>
          Change photo
        </Button>
        {current && (
          <Button
            variant="link"
            size="xs"
            className="h-5 text-muted-foreground hover:text-destructive"
            onClick={remove}
            disabled={removing}
          >
            {removing ? <Loader2 className="animate-spin" /> : <Trash2 />}
            Remove photo
          </Button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          pickFile(e.currentTarget.files?.[0]);
          e.currentTarget.value = ""; // allow re-picking the same file
        }}
      />
      {source && (
        <CropDialog
          key={source.url}
          source={source}
          onClose={() => setSource(null)}
          onUploaded={(path) => {
            setOverride({ base: avatarPath, value: path });
            setSource(null);
            toast.success("Profile photo updated.");
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function CropDialog({
  source,
  onClose,
  onUploaded,
}: {
  source: Source;
  onClose: () => void;
  onUploaded: (avatarPath: string) => void;
}) {
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [view, setView] = useState<View>(() =>
    clampView({ cx: source.width / 2, cy: source.height / 2, zoom: 1 }, source),
  );
  const [uploading, setUploading] = useState(false);

  const baseScale = VIEWPORT / Math.min(source.width, source.height);
  const scale = baseScale * view.zoom;

  const update = useCallback((fn: (v: View) => View) => setView((v) => clampView(fn(v), source)), [source]);
  const pan = (dxCss: number, dyCss: number) => update((v) => ({ ...v, cx: v.cx - dxCss / scale, cy: v.cy - dyCss / scale }));

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (drag.current || uploading) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    pan(e.clientX - d.x, e.clientY - d.y);
    drag.current = { id: d.id, x: e.clientX, y: e.clientY };
  }
  function onPointerEnd(e: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id === e.pointerId) drag.current = null;
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? NUDGE_PX * 5 : NUDGE_PX;
    // Arrow moves the photo in that direction (the crop window moves the opposite way).
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (moves[e.key]) {
      e.preventDefault();
      pan(...moves[e.key]);
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      update((v) => ({ ...v, zoom: v.zoom + 0.1 }));
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault();
      update((v) => ({ ...v, zoom: v.zoom - 0.1 }));
    }
  }

  async function save() {
    setUploading(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = AVATAR_SIZE;
      canvas.height = AVATAR_SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Your browser couldn't crop the image.");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      const side = VIEWPORT / scale; // crop square in natural px
      ctx.drawImage(source.image, view.cx - side / 2, view.cy - side / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", EXPORT_QUALITY));
      if (!blob) throw new Error("Your browser couldn't export the image.");
      // Browsers without WebP encoding fall back to PNG; the server re-encodes either way.
      const ext = blob.type === "image/webp" ? "webp" : "png";

      const form = new FormData();
      form.append("file", new File([blob], `avatar.${ext}`, { type: blob.type }));
      const res = await fetch("/api/profile/avatar", { method: "POST", body: form });
      const body = (await res.json().catch(() => null)) as { avatar_path?: string; error?: string } | null;
      if (!res.ok || !body?.avatar_path) throw new Error(errorMessage(res.status, body?.error));
      onUploaded(body.avatar_path);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update your photo.");
      setUploading(false);
    }
  }

  const displayW = source.width * scale;
  const displayH = source.height * scale;
  const left = VIEWPORT / 2 - view.cx * scale;
  const top = VIEWPORT / 2 - view.cy * scale;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !uploading) onClose();
      }}
    >
      <DialogContent className="sm:max-w-sm" showCloseButton={!uploading}>
        <DialogHeader>
          <DialogTitle>Crop your photo</DialogTitle>
          <DialogDescription>Drag to reposition, zoom with the slider. Arrow keys nudge.</DialogDescription>
        </DialogHeader>

        <div
          role="application"
          aria-label="Crop area. Drag or use arrow keys to move the photo, plus and minus to zoom."
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onKeyDown={onKeyDown}
          className="relative mx-auto cursor-grab touch-none overflow-hidden rounded-xl bg-muted outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing"
          style={{ width: VIEWPORT, height: VIEWPORT }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
          <img
            src={source.url}
            alt=""
            draggable={false}
            className="pointer-events-none absolute top-0 left-0 max-w-none origin-top-left"
            style={{ width: displayW, height: displayH, transform: `translate(${left}px, ${top}px)` }}
          />
          {/* Circle guide: what shows in round avatars. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_color-mix(in_oklch,var(--background)_55%,transparent)] ring-2 ring-primary/70"
          />
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Zoom out"
            onClick={() => update((v) => ({ ...v, zoom: v.zoom - 0.25 }))}
            disabled={uploading || view.zoom <= 1}
          >
            <ZoomOut />
          </Button>
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={view.zoom}
            onChange={(e) => {
              const zoom = Number(e.currentTarget.value);
              update((v) => ({ ...v, zoom }));
            }}
            disabled={uploading}
            aria-label="Zoom"
            className="h-1.5 flex-1 cursor-pointer accent-primary"
          />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Zoom in"
            onClick={() => update((v) => ({ ...v, zoom: v.zoom + 0.25 }))}
            disabled={uploading || view.zoom >= MAX_ZOOM}
          >
            <ZoomIn />
          </Button>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={uploading}>
            Cancel
          </Button>
          <Button onClick={save} disabled={uploading}>
            {uploading && <Loader2 className="animate-spin" />}
            {uploading ? "Checking photo…" : "Save photo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
