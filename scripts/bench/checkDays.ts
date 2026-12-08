// Checks the quick local-day code against the exact one (new Date) for many times. Run in several time zones.
import { dayOf } from '@/lib/showroom/format';
const pad = (n: number) => String(n).padStart(2, '0');
const exact = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
let bad = 0;
let n = 0;
const start = Date.UTC(1995, 0, 1);
for (let t = start; t < Date.UTC(2045, 0, 1); t += 7 * 60000 + 13000 + Math.floor(Math.random() * 3600000)) {
  const z = new Date(t).toISOString();
  const forms = [z, z.replace('.000Z', 'Z'), z.replace('Z', '+00:00'), z.slice(0, 19) + '+00:00'];
  for (const iso of forms) {
    n++;
    if (dayOf(iso) !== exact(iso)) {
      if (bad++ < 5) console.error('MISMATCH', iso, dayOf(iso), exact(iso));
    }
  }
}
// Exactly on local midnights.
for (let y = 2020; y < 2030; y++) for (let m = 0; m < 12; m++) for (let d = 1; d < 29; d++) {
  for (const iso of [new Date(y, m, d).toISOString(), new Date(new Date(y, m, d).getTime() - 1).toISOString()]) {
    n++;
    if (dayOf(iso) !== exact(iso)) {
      if (bad++ < 5) console.error('MISMATCH', iso, dayOf(iso), exact(iso));
    }
  }
}
console.log(`${process.env.TZ || 'local'}: ${n} times, ${bad} wrong`);
if (bad) process.exit(1);
