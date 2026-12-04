import type { ReactNode } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useShowroom } from '@/contexts/useShowroom';
import { cn } from '@/lib/utils';
import { downloadXlsx, type Cell } from '@/lib/showroom/excel';
import {
  downloadCsv,
  formatCell,
  isNumericFormat,
  printReport,
  type ReportColumn,
} from '@/lib/reportExport';
import { useShowMore } from '@/components/showroom/showMore';

interface ReportTableProps<T> {
  title: string;
  description?: ReactNode;
  /** Shown under the title when printed, e.g. the period. */
  subtitle?: string;
  columns: ReportColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** One entry per column; numbers are formatted like the column. */
  footer?: (string | number | null)[];
  /** Key figures printed above the table (and shown on screen when `showSummary`). */
  summary?: [string, string][];
  /** Also show the summary figures on screen, above the table. */
  showSummary?: boolean;
  fileName: string;
  emptyText?: string;
  /** Extra controls next to the export buttons (filters etc.). */
  toolbar?: ReactNode;
  /** Highlight a row (e.g. overdue, low stock). */
  rowClassName?: (row: T) => string | undefined;
  /** Click a row (e.g. open the record). */
  onRowClick?: (row: T) => void;
  /** Tailwind max-height class for the scroll area. */
  maxHeightClass?: string;
}

/** A report table with Excel (.xlsx), CSV and print (or Save as PDF) buttons. */
export function ReportTable<T>({
  title,
  description,
  subtitle,
  columns,
  rows,
  rowKey,
  footer,
  summary,
  showSummary,
  fileName,
  emptyText = 'No data for this period',
  toolbar,
  rowClassName,
  onRowClick,
  maxHeightClass = 'max-h-[560px]',
}: ReportTableProps<T>) {
  const { settings } = useShowroom();
  const numeric = (c: ReportColumn<T>) => isNumericFormat(c.format);
  // Only what is drawn is limited: Excel, CSV, print and the totals row use every row.
  const { visible, more } = useShowMore(rows);

  const exportXlsx = async () => {
    const sheet: Cell[][] = [columns.map((c) => c.header)];
    for (const r of rows) sheet.push(columns.map((c) => c.value(r) ?? null));
    if (footer) sheet.push(footer.map((v) => v ?? null));
    const meta: Cell[][] = [[settings.storeName], [title], ...(subtitle ? [[subtitle]] : []), ...(summary || []).map(([k, v]) => [k, v])];
    try {
      await downloadXlsx(fileName, [
        { name: title, rows: sheet, widths: columns.map((c) => (isNumericFormat(c.format) ? 14 : Math.min(40, Math.max(12, c.header.length + 4)))) },
        ...(meta.length > 2 ? [{ name: 'Summary', rows: meta, widths: [32, 24] }] : []),
      ]);
    } catch (err) {
      toast.error(`Could not create the Excel file: ${(err as Error).message}`);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="space-y-1">
          <CardTitle className="text-lg">{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {toolbar}
          <Button variant="outline" size="sm" disabled={rows.length === 0} onClick={() => void exportXlsx()}>
            <FileSpreadsheet className="mr-1.5 h-4 w-4" />
            Excel
          </Button>
          <Button variant="outline" size="sm" disabled={rows.length === 0} onClick={() => downloadCsv(fileName, columns, rows, footer)}>
            <Download className="mr-1.5 h-4 w-4" />
            CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={rows.length === 0}
            title="Print, or choose 'Save as PDF' in the print dialog"
            onClick={() => printReport({ title, storeName: settings.storeName, subtitle, summary, columns, rows, footer })}
          >
            <Printer className="mr-1.5 h-4 w-4" />
            Print / PDF
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {showSummary && summary && summary.length > 0 && (
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {summary.map(([k, v]) => (
              <div key={k} className="rounded-lg border bg-muted/30 px-3 py-2">
                <div className="text-xs uppercase tracking-wide text-muted-foreground">{k}</div>
                <div className="font-semibold tabular-nums">{v}</div>
              </div>
            ))}
          </div>
        )}
        <div className={cn('overflow-auto rounded-md border', maxHeightClass)}>
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-muted">
              <TableRow>
                {columns.map((c) => (
                  <TableHead key={c.header} className={cn('whitespace-nowrap px-3', numeric(c) && 'text-right')}>
                    {c.header}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="py-10 text-center text-muted-foreground">
                    {emptyText}
                  </TableCell>
                </TableRow>
              ) : (
                visible.map((row) => (
                  <TableRow
                    key={rowKey(row)}
                    className={cn(onRowClick && 'cursor-pointer', rowClassName?.(row))}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                  >
                    {columns.map((c) => (
                      <TableCell key={c.header} className={cn('px-3', numeric(c) && 'whitespace-nowrap text-right tabular-nums')}>
                        {c.render ? c.render(row) : formatCell(c.format, c.value(row))}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
            {footer && rows.length > 0 && (
              <TableFooter className="sticky bottom-0 bg-muted">
                <TableRow>
                  {columns.map((c, i) => (
                    <TableCell key={c.header} className={cn('px-3 font-bold', numeric(c) && 'whitespace-nowrap text-right tabular-nums')}>
                      {typeof footer[i] === 'number' ? formatCell(c.format, footer[i]) : footer[i]}
                    </TableCell>
                  ))}
                </TableRow>
              </TableFooter>
            )}
          </Table>
          {more}
        </div>
      </CardContent>
    </Card>
  );
}

export function StatCard({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'good' | 'bad' }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn('mt-1 text-xl font-bold', tone === 'good' && 'text-success', tone === 'bad' && 'text-destructive')}>{value}</p>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}
