import { useState } from 'react';
import { QrCode } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useShowroom } from '@/contexts/useShowroom';
import { printQrStickers, type StickerLayout } from '@/lib/showroom/print';
import type { ScooterUnit } from '@/types/showroom';

const LAYOUT_KEY = 'showroom.stickerLayout';

/** Choose the sticker layout and print one QR sticker (chassis number) per scooter. */
export function QrStickerDialog({ units, open, onOpenChange }: { units: ScooterUnit[]; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { settings, fresh } = useShowroom();
  const [layout, setLayout] = useState<StickerLayout>(() => (localStorage.getItem(LAYOUT_KEY) as StickerLayout) || 'a4-sheet');
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setBusy(true);
    try {
      localStorage.setItem(LAYOUT_KEY, layout);
      await printQrStickers({ ...fresh(), settings }, units, layout);
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Print QR stickers</DialogTitle>
          <DialogDescription>
            {units.length} sticker{units.length === 1 ? '' : 's'}. Each QR holds the chassis number: scan it on the sale screen to pick the scooter.
          </DialogDescription>
        </DialogHeader>
        <RadioGroup value={layout} onValueChange={(v) => setLayout(v as StickerLayout)} className="space-y-2">
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3">
            <RadioGroupItem value="a4-sheet" className="mt-0.5" />
            <div>
              <Label className="cursor-pointer">A4 sheet</Label>
              <p className="text-xs text-muted-foreground">3 stickers per row (24 per page) on any office printer.</p>
            </div>
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3">
            <RadioGroupItem value="label-50x30" className="mt-0.5" />
            <div>
              <Label className="cursor-pointer">Label printer, 50 × 30 mm</Label>
              <p className="text-xs text-muted-foreground">One sticker per label on a barcode / label printer.</p>
            </div>
          </label>
        </RadioGroup>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void go()} disabled={busy || units.length === 0}>
            <QrCode className="mr-1.5 h-4 w-4" /> Print {units.length}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
