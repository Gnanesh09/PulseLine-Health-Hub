"use client";

import { useEffect, useMemo, useRef } from "react";
import { Camera, FileText, ImagePlus, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** One upload ("send") holds up to 10 photos or PDFs, each up to 20 MB. Mirrors the API limits. */
export const MAX_FILES = 10;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf";
const ALLOWED = ACCEPT.split(",");

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Adds picked files to `current`, skipping unsupported or oversized files and
 * anything past the `room` left in this send. Returns the new list and a
 * message describing what was skipped (or null).
 */
export function mergeFiles(current: File[], picked: FileList | File[], room: number): { files: File[]; skipped: string | null } {
  const next = [...current];
  const tooBig: string[] = [];
  const badType: string[] = [];
  let overLimit = 0;
  for (const f of Array.from(picked)) {
    const type = f.type || (/\.hei[cf]$/i.test(f.name) ? "image/heic" : "");
    if (!ALLOWED.includes(type)) { badType.push(f.name); continue; }
    if (f.size > MAX_FILE_BYTES) { tooBig.push(f.name); continue; }
    if (next.length >= room) { overLimit++; continue; }
    next.push(f);
  }
  const parts: string[] = [];
  if (tooBig.length) parts.push(`${tooBig.length} over 20 MB`);
  if (badType.length) parts.push(`${badType.length} not a photo or PDF`);
  if (overLimit) parts.push(`${overLimit} over the ${MAX_FILES}-file limit`);
  return { files: next, skipped: parts.length ? `Skipped ${parts.join(", ")}.` : null };
}

/** Hidden inputs for the gallery/file picker (multi-select) and the camera. */
export function useFilePickers(onPick: (files: FileList) => void) {
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const handle = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) onPick(e.target.files);
    e.target.value = "";
  };
  const inputs = (
    <>
      <input ref={galleryRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={handle} data-testid="input-file" />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handle} data-testid="input-camera" />
    </>
  );
  return { inputs, openGallery: () => galleryRef.current?.click(), openCamera: () => cameraRef.current?.click() };
}

function Preview({ file }: { file: File }) {
  const url = useMemo(() => (file.type.startsWith("image/") && !/hei[cf]/i.test(file.type) ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (url) return <img src={url} alt="" className="h-full w-full object-cover" />;
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center">
      <FileText className="h-6 w-6 text-ink-3" />
      <span className="line-clamp-2 break-all text-[11px] leading-tight text-ink-3">{file.name}</span>
    </div>
  );
}

/** Grid of files chosen for one send, with remove buttons and add tiles. */
export function SelectedFilesGrid({
  files,
  onRemove,
  onAddFiles,
  onCamera,
  room = MAX_FILES,
}: {
  files: File[];
  onRemove: (index: number) => void;
  onAddFiles: () => void;
  onCamera: () => void;
  room?: number;
}) {
  const total = files.reduce((n, f) => n + f.size, 0);
  const canAdd = files.length < room;
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between text-[13px] text-ink-3">
        <span data-testid="text-file-count">{files.length} of {room} files</span>
        <span>{formatBytes(total)} · max 20 MB each</span>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {files.map((f, i) => (
          <div key={`${f.name}-${f.size}-${f.lastModified}-${i}`} className="relative aspect-square overflow-hidden rounded-xl border border-line bg-subtle" data-testid={`tile-file-${i}`}>
            <Preview file={f} />
            <span className="absolute bottom-1 left-1 rounded-md bg-ink/70 px-1.5 py-0.5 text-[10px] font-medium text-white">{formatBytes(f.size)}</span>
            <button
              type="button"
              onClick={() => onRemove(i)}
              aria-label={`Remove ${f.name}`}
              className="tap absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-ink/70 text-white"
              data-testid={`button-remove-file-${i}`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
        {canAdd && (
          <>
            <button type="button" onClick={onCamera} className={cn("tap flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-[12px] font-medium text-ink-2 hover:bg-subtle/60")} data-testid="button-add-camera">
              <Camera className="h-5 w-5" /> Camera
            </button>
            <button type="button" onClick={onAddFiles} className="tap flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line text-[12px] font-medium text-ink-2 hover:bg-subtle/60" data-testid="button-add-files">
              <ImagePlus className="h-5 w-5" /> Add files
            </button>
          </>
        )}
      </div>
    </div>
  );
}
