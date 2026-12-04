import { Link } from 'react-router-dom';
import { Bike } from 'lucide-react';
import { useShowroom } from '@/contexts/useShowroom';
import { unitStatusOf } from '@/lib/showroom/derive';
import { rs } from '@/lib/showroom/format';
import { modelSpecs } from './scooterSpecs';
import type { ScooterUnit } from '@/types/showroom';
import { UnitStatusBadge } from '@/components/showroom/common';

/** A scooter's model, specs and numbers. */
export function ScooterCard({ unit, showCost, link = true, showStatus = true }: { unit: ScooterUnit; showCost?: boolean; link?: boolean; showStatus?: boolean }) {
  const { derived } = useShowroom();
  const m = derived.modelById.get(unit.modelId);
  const cost = derived.unitCost.get(unit.id);
  const title = (
    <span className="font-semibold">
      {m ? `${m.brand} ${m.name}` : 'Scooter'} · {unit.color}
      {unit.condition === 'used' && <span className="text-warning"> (used)</span>}
    </span>
  );
  return (
    <div className="flex gap-3 rounded-lg border bg-muted/30 p-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Bike className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {link ? (
            <Link to={`/stock/units/${unit.id}`} className="hover:underline">
              {title}
            </Link>
          ) : (
            title
          )}
          {showStatus && <UnitStatusBadge status={unitStatusOf(unit, derived)} />}
        </div>
        {m && <div className="text-xs text-muted-foreground">{modelSpecs(m)}</div>}
        <div className="grid grid-cols-1 gap-x-4 font-mono text-xs sm:grid-cols-2">
          <span>
            <span className="text-muted-foreground">Chassis</span> {unit.chassisNo}
          </span>
          <span>
            <span className="text-muted-foreground">Motor</span> {unit.motorNo}
          </span>
          {unit.batterySerials.length > 0 && (
            <span className="sm:col-span-2">
              <span className="text-muted-foreground">Battery</span> {unit.batterySerials.join(', ')}
            </span>
          )}
          {(unit.controllerSerial || unit.chargerSerial) && (
            <span className="sm:col-span-2">
              {unit.controllerSerial && (
                <>
                  <span className="text-muted-foreground">Controller</span> {unit.controllerSerial}{' '}
                </>
              )}
              {unit.chargerSerial && (
                <>
                  <span className="text-muted-foreground">Charger</span> {unit.chargerSerial}
                </>
              )}
            </span>
          )}
          <span>
            <span className="text-muted-foreground">Year</span> {unit.year}
            {unit.keyNo && (
              <>
                {' '}
                · <span className="text-muted-foreground">Key</span> {unit.keyNo}
              </>
            )}
          </span>
          {showCost && cost && (
            <span>
              <span className="text-muted-foreground">Cost</span> {rs(cost.total)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
