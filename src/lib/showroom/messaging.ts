/**
 * WhatsApp / SMS. Automatic sending is switched on later (spec: placeholder now). Until then:
 * - WhatsApp opens a chat with the message ready (click-to-chat), and is logged as "opened";
 * - SMS is logged as "queued" so it can be sent once a provider is connected.
 */
import { waPhone } from './format';

/** Fills {name}, {amount} ... in a template. Pass money already formatted with rs(). */
export function fillTemplate(template: string, values: Record<string, string | number | undefined>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const v = values[key];
    return v === undefined || v === null ? '' : String(v);
  });
}

/** Opens WhatsApp (app or web) with the message typed in. */
export function openWhatsApp(phone: string | undefined, text: string): boolean {
  const to = waPhone(phone);
  if (!to) return false;
  window.open(`https://wa.me/${to}?text=${encodeURIComponent(text)}`, '_blank');
  return true;
}
