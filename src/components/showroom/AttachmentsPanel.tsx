import { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useShowroom } from '@/contexts/useShowroom';
import { fileToDataUrl } from '@/lib/showroom/images';
import type { Attachment, AttachmentKind, AttachmentOwner } from '@/types/showroom';

export const ATTACHMENT_KIND_LABEL: Record<AttachmentKind, string> = {
  photo: 'Photo',
  cnic_front: 'CNIC front',
  cnic_back: 'CNIC back',
  document: 'Document',
  receipt: 'Receipt',
};

/**
 * Photos and documents of one record (scooter photos, CNIC, receipts). Stored on this device and
 * synced to the cloud; loaded only when this panel is shown.
 */
export function AttachmentsPanel({
  ownerType,
  ownerId,
  kinds = ['photo'],
  readOnly,
  max = 10,
  title,
}: {
  ownerType: AttachmentOwner;
  ownerId: string;
  kinds?: AttachmentKind[];
  readOnly?: boolean;
  max?: number;
  title?: string;
}) {
  const { loadAttachments, addAttachment, removeAttachment } = useShowroom();
  const [items, setItems] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<Attachment | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const kindRef = useRef<AttachmentKind>(kinds[0]);

  /** The copy on this device: instant, and all that is needed after adding or removing here. */
  const reload = useCallback(async () => {
    setItems(await loadAttachments(ownerType, ownerId, { localOnly: true }));
  }, [loadAttachments, ownerType, ownerId]);

  // Photos saved on this device show at once; anything added on another device follows from the cloud.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      const local = await loadAttachments(ownerType, ownerId, { localOnly: true });
      if (cancelled) return;
      setItems(local);
      if (local.length) setLoading(false);
      const all = await loadAttachments(ownerType, ownerId);
      if (!cancelled) setItems(all);
    })()
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadAttachments, ownerType, ownerId]);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const file of Array.from(files).slice(0, Math.max(0, max - items.length))) {
        const { dataUrl, mimeType } = await fileToDataUrl(file);
        await addAttachment({ ownerType, ownerId, kind: kindRef.current, name: file.name, mimeType, dataUrl });
      }
      await reload();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const remove = async (a: Attachment) => {
    await removeAttachment(a.id);
    setView(null);
    await reload();
  };

  return (
    <div className="space-y-2">
      {title && <p className="text-sm font-medium">{title}</p>}
      <div className="flex flex-wrap gap-2">
        {loading ? (
          <div className="flex h-20 items-center text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading...
          </div>
        ) : (
          items.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setView(a)}
              className="group relative h-20 w-24 overflow-hidden rounded-lg border bg-muted text-left"
              title={`${ATTACHMENT_KIND_LABEL[a.kind]}: ${a.name}`}
            >
              {a.mimeType.startsWith('image/') ? (
                <img src={a.dataUrl} alt={a.name} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center p-1 text-[11px] text-muted-foreground">
                  <FileText className="mb-1 h-6 w-6" />
                  <span className="line-clamp-2 text-center">{a.name}</span>
                </div>
              )}
              <span className="absolute bottom-0 left-0 right-0 bg-black/60 px-1 text-[11px] text-white">{ATTACHMENT_KIND_LABEL[a.kind]}</span>
            </button>
          ))
        )}
        {!readOnly &&
          items.length < max &&
          kinds.map((k) => (
            <button
              key={k}
              type="button"
              disabled={busy}
              onClick={() => {
                kindRef.current = k;
                inputRef.current?.click();
              }}
              className="flex h-20 w-24 flex-col items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground transition hover:border-primary hover:text-primary"
            >
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
              <span className="mt-1">{ATTACHMENT_KIND_LABEL[k]}</span>
            </button>
          ))}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        capture={undefined}
        multiple
        className="hidden"
        onChange={(e) => void onFiles(e.target.files)}
      />
      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{view ? `${ATTACHMENT_KIND_LABEL[view.kind]}: ${view.name}` : ''}</DialogTitle>
          </DialogHeader>
          {view &&
            (view.mimeType.startsWith('image/') ? (
              <img src={view.dataUrl} alt={view.name} className="max-h-[70vh] w-full rounded-lg object-contain" />
            ) : (
              <a href={view.dataUrl} download={view.name} className="text-primary underline">
                Download {view.name}
              </a>
            ))}
          {view && !readOnly && (
            <div className="flex justify-end">
              <Button variant="destructive" size="sm" onClick={() => void remove(view)}>
                <Trash2 className="mr-1.5 h-4 w-4" /> Remove
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
