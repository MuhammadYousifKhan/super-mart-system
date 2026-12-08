import { forwardRef } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  /** Shown on the right while searching, e.g. "3 of 40". */
  resultCount?: { shown: number; total: number };
  autoFocus?: boolean;
}

/** A search box with a clear button. Filtering is done by the caller (see matchesSearch). */
export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  { value, onChange, placeholder = 'Search...', className, resultCount, autoFocus },
  ref
) {
  const searching = value.trim().length > 0;
  return (
    <div className={cn('relative', className)}>
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.stopPropagation();
            onChange('');
          }
        }}
        placeholder={placeholder}
        autoFocus={autoFocus}
        className={cn('pl-9 bg-muted/30', searching && (resultCount ? 'pr-24' : 'pr-9'))}
      />
      {searching && (
        <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
          {resultCount && (
            <span className="whitespace-nowrap text-xs text-muted-foreground">
              {resultCount.shown} of {resultCount.total}
            </span>
          )}
          <button
            type="button"
            onClick={() => onChange('')}
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Clear search"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
});
