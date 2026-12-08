// Profiles opening the app (working out every balance) at 10 years of data: node --cpu-prof --expose-gc
import { generate } from './gen';
import { derive } from '@/lib/showroom/derive';
import type { ShowroomData } from '@/types/showroom';
const { audit_log: _a, ...rest } = generate({ years: 10, salesPerDay: 15, today: '2026-12-07' });
const data = rest as ShowroomData;
(globalThis as { gc?: () => void }).gc?.();
const before = process.memoryUsage().heapUsed;
const t = performance.now();
const d = derive(data, '2026-12-07');
console.log('derive', (performance.now() - t).toFixed(0), 'ms');
(globalThis as { gc?: () => void }).gc?.();
console.log('derived memory', ((process.memoryUsage().heapUsed - before) / 1048576).toFixed(0), 'MB', d.ledgers.account.size);
