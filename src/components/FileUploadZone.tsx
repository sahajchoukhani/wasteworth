'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  RefreshCw,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { UploadFolder } from '@/lib/validation';

export interface ManagedUploadItem {
  id: string;
  file?: File;
  name: string;
  size: number;
  previewUrl?: string;
  storagePath?: string;
  publicUrl?: string;
  progress: number;
  status: 'uploading' | 'verified' | 'error';
  error?: string;
}

interface FileUploadZoneProps {
  folder: UploadFolder;
  label: string;
  helperText?: string;
  multiple?: boolean;
  maxFiles?: number;
  maxSizeMB?: number;
  items: ManagedUploadItem[];
  onChange: (nextItems: ManagedUploadItem[]) => void;
  variant?: 'ivory' | 'compact';
}

const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function validateFileClient(
  file: File,
  maxBytes: number
): string | null {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.svg') || file.type.toLowerCase().includes('svg')) {
    return 'SVG files are blocked for security. Please choose a JPG, PNG, or WEBP image.';
  }
  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasAllowedExt || !ALLOWED_TYPES.includes(file.type)) {
    return `"${file.name}" is not a supported image. Use JPG, PNG, or WEBP.`;
  }
  if (file.size === 0) {
    return `"${file.name}" is empty.`;
  }
  if (file.size > maxBytes) {
    return `"${file.name}" exceeds the ${Math.round(
      maxBytes / (1024 * 1024)
    )} MB limit.`;
  }
  return null;
}

function xhrPutFile(
  url: string,
  file: File,
  onProgress: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url, true);
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onProgress(Math.round((ev.loaded / ev.total) * 90));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Direct storage upload failed (HTTP ${xhr.status}).`));
      }
    };
    xhr.onerror = () =>
      reject(new Error('Network interrupted during upload. Please retry.'));
    xhr.send(file);
  });
}

function xhrMultipartUpload(
  file: File,
  folder: UploadFolder,
  onProgress: (pct: number) => void
): Promise<{ storagePath: string; publicUrl?: string }> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', folder);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/uploads', true);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onProgress(Math.round((ev.loaded / ev.total) * 95));
      }
    };
    xhr.onload = () => {
      let parsed: { error?: string; storagePath?: string; publicUrl?: string } = {};
      try {
        parsed = JSON.parse(xhr.responseText || '{}');
      } catch {
        // leave empty
      }
      if (xhr.status >= 200 && xhr.status < 300 && parsed.storagePath) {
        resolve({ storagePath: parsed.storagePath, publicUrl: parsed.publicUrl });
      } else {
        reject(
          new Error(
            parsed.error || `Upload failed with status HTTP ${xhr.status}.`
          )
        );
      }
    };
    xhr.onerror = () =>
      reject(new Error('Network interrupted during upload. Please retry.'));
    xhr.send(formData);
  });
}

export function FileUploadZone({
  folder,
  label,
  helperText,
  multiple = false,
  maxFiles = multiple ? 6 : 1,
  maxSizeMB = folder === 'products' ? 5 : 4,
  items,
  onChange,
  variant = 'ivory',
}: FileUploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef(items);
  const seqRef = useRef(0);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const [dragActive, setDragActive] = useState(false);
  const [zoneError, setZoneError] = useState<string | null>(null);

  const maxBytes = maxSizeMB * 1024 * 1024;

  const patchItem = (id: string, patch: Partial<ManagedUploadItem>) => {
    const next = itemsRef.current.map((item) =>
      item.id === id ? { ...item, ...patch } : item
    );
    itemsRef.current = next;
    onChange(next);
  };

  const runUpload = async (itemId: string, file: File) => {
    try {
      // 1. Prefer direct-to-storage signed upload URL (avoids serverless body limits)
      const signRes = await fetch('/api/uploads/sign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          folder,
        }),
      });

      if (signRes.ok) {
        const slot = (await signRes.json()) as {
          signedUrl: string;
          storagePath: string;
          bucket: string;
        };
        await xhrPutFile(slot.signedUrl, file, (pct) =>
          patchItem(itemId, { progress: pct })
        );

        // 2. Verify actual file magic bytes server-side
        patchItem(itemId, { progress: 94 });
        const verifyRes = await fetch('/api/uploads/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            storagePath: slot.storagePath,
            expectedMime: file.type,
            bucket: slot.bucket,
          }),
        });
        const verifyData = await verifyRes.json().catch(() => ({}));
        if (!verifyRes.ok) {
          throw new Error(
            verifyData.error || 'File failed server verification.'
          );
        }

        patchItem(itemId, {
          progress: 100,
          status: 'verified',
          storagePath: slot.storagePath,
          publicUrl: verifyData.publicUrl,
          error: undefined,
        });
        return;
      }

      const signErr = await signRes.json().catch(() => ({}));
      if (signRes.status === 400 || signRes.status === 401 || signRes.status === 503) {
        throw new Error(
          signErr.error || `Upload unavailable (HTTP ${signRes.status}).`
        );
      }

      // Fallback to server-side multipart upload (e.g., dev mode)
      const uploaded = await xhrMultipartUpload(file, folder, (pct) =>
        patchItem(itemId, { progress: pct })
      );
      patchItem(itemId, {
        progress: 100,
        status: 'verified',
        storagePath: uploaded.storagePath,
        publicUrl: uploaded.publicUrl,
        error: undefined,
      });
    } catch (err) {
      patchItem(itemId, {
        progress: 0,
        status: 'error',
        error:
          err instanceof Error
            ? err.message
            : 'Upload failed. Please check your connection and retry.',
      });
    }
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setZoneError(null);

    const incoming = Array.from(fileList);
    const baseItems = multiple ? itemsRef.current : [];
    const remainingSlots = Math.max(0, maxFiles - baseItems.length);

    if (remainingSlots === 0) {
      setZoneError(`Maximum of ${maxFiles} file(s) allowed.`);
      return;
    }

    const toQueue: ManagedUploadItem[] = [];
    for (const file of incoming.slice(0, remainingSlots)) {
      const validationError = validateFileClient(file, maxBytes);
      seqRef.current += 1;
      const id = `${folder}_${seqRef.current}`;
      if (validationError) {
        toQueue.push({
          id,
          file,
          name: file.name,
          size: file.size,
          progress: 0,
          status: 'error',
          error: validationError,
        });
      } else {
        toQueue.push({
          id,
          file,
          name: file.name,
          size: file.size,
          previewUrl: URL.createObjectURL(file),
          progress: 8,
          status: 'uploading',
        });
      }
    }

    const next = multiple ? [...itemsRef.current, ...toQueue] : toQueue;
    itemsRef.current = next;
    onChange(next);

    for (const entry of toQueue) {
      if (entry.status === 'uploading' && entry.file) {
        await runUpload(entry.id, entry.file);
      }
    }
  };

  const handleRemove = (id: string) => {
    const target = itemsRef.current.find((i) => i.id === id);
    if (target?.previewUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(target.previewUrl);
    }
    const next = itemsRef.current.filter((i) => i.id !== id);
    itemsRef.current = next;
    onChange(next);
  };

  const handleRetry = (item: ManagedUploadItem) => {
    if (!item.file) return;
    const validationError = validateFileClient(item.file, maxBytes);
    if (validationError) {
      patchItem(item.id, { status: 'error', error: validationError });
      return;
    }
    patchItem(item.id, { status: 'uploading', progress: 8, error: undefined });
    void runUpload(item.id, item.file);
  };

  const hasRoom = multiple ? items.length < maxFiles : items.length === 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep">
          {label}
        </span>
        <span className="font-mono text-[10px] text-slate">
          JPG, PNG, WEBP · No SVG · Max {maxSizeMB} MB
          {multiple ? ` · Up to ${maxFiles}` : ''}
        </span>
      </div>

      {hasRoom && (
        <div
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            void handleFiles(e.dataTransfer.files);
          }}
          className={`flex flex-col items-center justify-center border border-dashed text-center cursor-pointer transition-colors ${
            variant === 'compact' ? 'p-5' : 'p-7 sm:p-8'
          } ${
            dragActive
              ? 'border-gold bg-gold/10'
              : 'border-teal-deep/40 bg-ivory hover:bg-travertine/55'
          }`}
        >
          {variant === 'compact' ? (
            <Upload className="w-5 h-5 text-teal-deep mb-2" />
          ) : (
            <ImagePlus className="w-7 h-7 text-teal-deep mb-2.5" />
          )}
          <span className="font-serif text-lg text-teal-abyss">
            Drag &amp; drop or click to browse
          </span>
          {helperText && (
            <span className="text-xs text-slate mt-1 max-w-md">
              {helperText}
            </span>
          )}
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        multiple={multiple}
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {zoneError && (
        <div
          role="alert"
          className="flex items-center gap-2 border border-red-700/30 bg-red-50 px-3 py-2 text-xs text-red-900"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          {zoneError}
        </div>
      )}

      {items.length > 0 && (
        <div
          className={`grid gap-3 ${
            multiple ? 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3' : 'grid-cols-1'
          }`}
        >
          {items.map((item) => (
            <div
              key={item.id}
              className="border border-teal-deep/20 bg-ivory p-2.5 space-y-2"
            >
              <div className="flex items-center gap-3">
                {item.previewUrl || item.publicUrl ? (
                  <img
                    src={item.publicUrl || item.previewUrl}
                    alt={item.name}
                    className="w-14 h-14 object-cover border border-gold/30 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 bg-travertine border border-gold/30 flex items-center justify-center shrink-0">
                    <AlertCircle className="w-5 h-5 text-red-800" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-teal-abyss truncate">
                    {item.name}
                  </p>
                  <p className="font-mono text-[10px] text-slate">
                    {(item.size / 1024).toFixed(0)} KB
                  </p>
                  {item.status === 'verified' && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-800 mt-0.5">
                      <CheckCircle2 className="w-3 h-3" />
                      Uploaded &amp; verified
                    </span>
                  )}
                  {item.status === 'uploading' && (
                    <span className="text-[10px] font-mono text-gold-dark">
                      Uploading... {item.progress}%
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {!multiple && (
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      aria-label={`Replace ${item.name}`}
                      className="p-1.5 border border-teal-deep/25 text-teal-deep hover:bg-travertine"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemove(item.id)}
                    aria-label={`Remove ${item.name}`}
                    className="p-1.5 border border-teal-deep/25 text-teal-deep hover:bg-red-50 hover:text-red-900"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {item.status === 'uploading' && (
                <div className="h-1.5 w-full bg-travertine overflow-hidden">
                  <div
                    className="h-full bg-teal-deep transition-all duration-150"
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
              )}

              {item.status === 'error' && (
                <div className="flex flex-wrap items-center justify-between gap-2 border border-red-700/25 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-900">
                  <span>{item.error || 'Upload failed.'}</span>
                  {item.file && (
                    <button
                      type="button"
                      onClick={() => handleRetry(item)}
                      className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.12em] border border-red-800/40 px-2 py-0.5 hover:bg-red-100"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Retry
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
