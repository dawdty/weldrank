"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { ImageUp } from "lucide-react";
import { ACCEPT_ATTR } from "@/lib/image-compression";
import { cn } from "@/lib/utils";

type DropzoneProps = {
  onFile: (file: File) => void;
  disabled?: boolean;
  /** Listen for Ctrl/Cmd+V image pastes anywhere on the page. */
  enablePaste?: boolean;
  className?: string;
  children?: React.ReactNode;
};

function isImage(file: File | null): file is File {
  return !!file && (file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name));
}

function firstImage(list: FileList | DataTransferItemList | null | undefined): File | null {
  if (!list) return null;
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const file = item instanceof File ? item : item.kind === "file" ? item.getAsFile() : null;
    if (isImage(file)) return file;
  }
  return null;
}

export function Dropzone({ onFile, disabled, enablePaste = true, className, children }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);

  useEffect(() => {
    if (!enablePaste || disabled) return;
    const onPaste = (e: ClipboardEvent) => {
      // Don't hijack pastes into text fields.
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable=true]")) return;
      const file = firstImage(e.clipboardData?.files) ?? firstImage(e.clipboardData?.items);
      if (file) {
        e.preventDefault();
        onFile(file);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [enablePaste, disabled, onFile]);

  const handleDrag = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    if (e.type === "dragenter") {
      depth.current += 1;
      setDragging(true);
    } else if (e.type === "dragleave") {
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setDragging(false);
    }
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    depth.current = 0;
    setDragging(false);
    if (disabled) return;
    const file = firstImage(e.dataTransfer.files);
    if (file) onFile(file);
  };

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        onDragEnter={handleDrag}
        onDragOver={handleDrag}
        onDragLeave={handleDrag}
        onDrop={handleDrop}
        data-dragging={dragging || undefined}
        aria-describedby={children ? undefined : "dropzone-hint"}
        className={cn(
          "group/dropzone relative flex w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-xl border-2 border-dashed border-border bg-card/40 p-8 text-center transition-colors outline-none",
          "hover:border-primary/60 hover:bg-card/70 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
          "data-dragging:border-primary data-dragging:bg-primary/10",
          "disabled:cursor-not-allowed disabled:opacity-60",
          className,
        )}
      >
        {children ?? (
          <>
            <span className="flex size-12 items-center justify-center rounded-full bg-primary/15 text-primary transition-transform group-hover/dropzone:scale-105 group-data-dragging/dropzone:scale-110">
              <ImageUp className="size-6" aria-hidden />
            </span>
            <span className="text-base font-medium">
              {dragging ? "Drop it like it's hot" : "Drop a weld photo, or click to choose"}
            </span>
            <span id="dropzone-hint" className="text-sm text-muted-foreground">
              JPEG, PNG, WebP or HEIC. You can also paste with{" "}
              <kbd className="rounded border bg-muted px-1 font-mono text-xs">Ctrl</kbd>/
              <kbd className="rounded border bg-muted px-1 font-mono text-xs">⌘</kbd>+
              <kbd className="rounded border bg-muted px-1 font-mono text-xs">V</kbd>
            </span>
          </>
        )}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTR}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // allow re-selecting the same file
          if (file) onFile(file);
        }}
      />
    </>
  );
}
