import { num } from '@/lib/showroom/format';
import type { ScooterModel } from '@/types/showroom';

/** One line of a model's key specs: 2,200W BLDC hub · 72V 38Ah · LFP ... */
export function modelSpecs(m: ScooterModel | undefined): string {
  if (!m) return '';
  return [
    m.motorPowerW ? `${num(m.motorPowerW)}W ${m.motorType || ''}`.trim() : '',
    m.batteryVoltageV && m.batteryCapacityAh ? `${m.batteryVoltageV}V ${m.batteryCapacityAh}Ah` : '',
    m.batteryChemistry || '',
    m.batteriesPerScooter > 1 ? `${m.batteriesPerScooter} batteries` : '',
    m.rangeKm ? `${m.rangeKm} km range` : '',
    m.topSpeedKmh ? `${m.topSpeedKmh} km/h` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
