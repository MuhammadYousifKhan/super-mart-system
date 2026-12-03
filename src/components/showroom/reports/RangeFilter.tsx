import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { DateRange } from '@/lib/showroom/reports';
import { PRESET_LABEL, presetRange, type Preset } from './range';

/** Period picker: presets plus custom from/to dates. */
export function RangeFilter({
  preset,
  range,
  onChange,
}: {
  preset: Preset;
  range: DateRange;
  onChange: (preset: Preset, range: DateRange) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={preset} onValueChange={(v) => onChange(v as Preset, v === 'custom' ? range : presetRange(v as Preset))}>
        <SelectTrigger className="w-40">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(PRESET_LABEL) as Preset[]).map((p) => (
            <SelectItem key={p} value={p}>
              {PRESET_LABEL[p]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        type="date"
        className="w-40"
        value={range.from || ''}
        onChange={(e) => onChange('custom', { ...range, from: e.target.value || undefined })}
        aria-label="From date"
      />
      <span className="text-sm text-muted-foreground">to</span>
      <Input
        type="date"
        className="w-40"
        value={range.to || ''}
        onChange={(e) => onChange('custom', { ...range, to: e.target.value || undefined })}
        aria-label="To date"
      />
    </div>
  );
}
