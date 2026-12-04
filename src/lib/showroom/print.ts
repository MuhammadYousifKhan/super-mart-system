/**
 * Printouts: sale invoice, booking receipt, payment receipt/voucher, delivery note, warranty card,
 * installment schedule card, paid-in-full certificate, purchase invoice and QR stickers.
 * Each prints on A4 or 80 mm thermal paper, with English or Urdu labels.
 *
 * Printing goes through a hidden frame and the system print dialog, so it works with any printer
 * driver (thermal printers included) in the browser and in the desktop app.
 */
import QRCode from 'qrcode';
import type {
  Installment,
  Payment,
  PrintLanguage,
  PrintPaper,
  PurchaseInvoice,
  Sale,
  ScooterModel,
  ScooterUnit,
  ShowroomData,
  ShowroomSettings,
  WarrantyClaim,
} from '@/types/showroom';
import { CLAIM_STATUS_LABEL } from './warranty';
import { revenueDate, type Derived } from './derive';
import { addPeriods } from './installments';
import { dayOf, fmtDate, fmtDateTime, num, rs } from './format';
import { label as L, methodLabel, modeLabel, type LabelKey } from './printLabels';
import { EscPosBuilder, type PaperColumns } from '@/lib/escposReceipt';
import { getThermalPrinterConfig, isDirectPrintReady, printBytesDirect } from '@/lib/thermalPrinter';

export interface PrintCtx {
  data: ShowroomData;
  derived: Derived;
  settings: ShowroomSettings;
  paper?: PrintPaper;
  lang?: PrintLanguage;
}

export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Numbers, serials and money stay left-to-right inside Urdu text. */
const ltr = (v: unknown) => `<span class="ltr">${esc(v)}</span>`;
const money = (n: number) => ltr(rs(n));

const BASE_CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000; }
  body { font-family: 'Segoe UI', Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body.ur { font-family: 'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', 'Urdu Typesetting', 'Noto Naskh Arabic', 'Segoe UI', serif; line-height: 1.9; }
  .ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; font-family: 'Segoe UI', Arial, sans-serif; }
  h1, h2, h3, p { margin: 0; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: start; vertical-align: top; }
  .num { text-align: end; white-space: nowrap; }
  .muted { color: #444; }
  .bold { font-weight: 700; }
  .center { text-align: center; }
  .stamp { display: inline-block; border: 2px solid #b00; color: #b00; padding: 2px 10px; font-weight: 800; letter-spacing: 2px; transform: rotate(-4deg); }
  .page-break { page-break-after: always; }
`;

const A4_CSS = `
  @page { size: A4; margin: 12mm; }
  body { font-size: 12px; }
  .doc { max-width: 186mm; margin: 0 auto; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 3px solid #000; padding-bottom: 10px; margin-bottom: 12px; }
  .brand { display: flex; gap: 12px; align-items: center; }
  .brand img { width: 64px; height: 64px; object-fit: contain; }
  .brand h1 { font-size: 22px; letter-spacing: .5px; }
  .brand .tag { font-size: 12px; color: #333; }
  .brand .contact { font-size: 11px; color: #333; margin-top: 2px; }
  .title { text-align: end; }
  .title h2 { font-size: 18px; text-transform: uppercase; letter-spacing: 1px; }
  .title div { font-size: 12px; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
  .box { border: 1px solid #999; border-radius: 6px; padding: 8px 10px; }
  .box h3 { font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #333; margin-bottom: 4px; border-bottom: 1px solid #ddd; padding-bottom: 3px; }
  .kv { display: grid; grid-template-columns: auto 1fr; column-gap: 10px; row-gap: 2px; }
  .kv .k { color: #444; white-space: nowrap; }
  .kv .v { font-weight: 600; word-break: break-word; }
  table.lines th { background: #eee; border-bottom: 2px solid #000; padding: 6px; font-size: 11px; text-transform: uppercase; }
  table.lines td { border-bottom: 1px solid #ddd; padding: 6px; }
  .totals { display: flex; justify-content: flex-end; margin-top: 8px; }
  .totals table { width: 300px; }
  .totals td { padding: 3px 6px; }
  .totals tr.grand td { font-size: 15px; font-weight: 800; border-top: 2px solid #000; border-bottom: 2px solid #000; }
  .totals tr.due td { font-size: 14px; font-weight: 800; }
  .section { margin-top: 12px; }
  .section h3 { font-size: 12px; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px; }
  .terms { font-size: 10.5px; color: #222; white-space: pre-line; }
  .sign { display: flex; justify-content: space-between; gap: 40px; margin-top: 46px; }
  .sign div { flex: 1; border-top: 1px solid #000; padding-top: 4px; text-align: center; font-size: 11px; }
  .footer { margin-top: 14px; text-align: center; font-size: 11px; color: #333; border-top: 1px dashed #999; padding-top: 6px; }
  .big { font-size: 26px; font-weight: 800; }
  .cert { border: 6px double #000; padding: 30px; margin-top: 10px; text-align: center; }
  .cert h2 { font-size: 26px; margin-bottom: 18px; letter-spacing: 2px; }
  .cert p { font-size: 15px; line-height: 1.8; }
`;

/** A5 (148 x 210 mm): the A4 layout, scaled down. */
const A5_CSS = `
  @page { size: A5; margin: 8mm; }
  body { font-size: 10px; }
  .doc { max-width: 132mm; }
  .head { gap: 10px; padding-bottom: 6px; margin-bottom: 8px; border-bottom-width: 2px; }
  .brand { gap: 8px; }
  .brand img { width: 44px; height: 44px; }
  .brand h1 { font-size: 16px; }
  .brand .tag, .brand .contact { font-size: 9px; }
  .title h2 { font-size: 14px; }
  .title div { font-size: 10px; }
  .grid2 { gap: 8px; margin-bottom: 8px; }
  .box { padding: 5px 7px; }
  .box h3 { font-size: 9px; }
  table.lines th { padding: 4px; font-size: 9px; }
  table.lines td { padding: 4px; }
  .totals table { width: 230px; }
  .totals tr.grand td { font-size: 12px; }
  .totals tr.due td { font-size: 11px; }
  .section { margin-top: 8px; }
  .section h3 { font-size: 10px; }
  .terms { font-size: 8.5px; }
  .sign { margin-top: 28px; gap: 24px; }
  .sign div { font-size: 9px; }
  .footer { margin-top: 8px; font-size: 9px; }
  .big { font-size: 20px; }
  .cert { padding: 16px; border-width: 4px; }
  .cert h2 { font-size: 20px; margin-bottom: 10px; }
  .cert p { font-size: 12px; }
`;

const THERMAL_CSS = `
  @page { size: 80mm auto; margin: 2mm 3mm; }
  body { font-size: 11px; font-weight: 500; width: 72mm; margin: 0 auto; }
  body.ur { font-size: 12px; }
  .doc { width: 72mm; }
  .head { text-align: center; border-bottom: 1px dashed #000; padding-bottom: 6px; margin-bottom: 6px; }
  .brand img { width: 38px; height: 38px; object-fit: contain; display: block; margin: 0 auto 3px; }
  .brand h1 { font-size: 16px; }
  .brand .tag, .brand .contact { font-size: 10px; }
  .title { margin-top: 5px; }
  .title h2 { font-size: 13px; text-transform: uppercase; border-top: 1px solid #000; border-bottom: 1px solid #000; padding: 2px 0; margin-bottom: 3px; }
  .grid2 { display: block; }
  .box { border-bottom: 1px dashed #000; padding: 4px 0; }
  .box h3 { font-size: 10px; text-transform: uppercase; margin-bottom: 2px; }
  .kv { display: grid; grid-template-columns: auto 1fr; column-gap: 6px; }
  .kv .k { color: #000; white-space: nowrap; }
  .kv .v { font-weight: 700; word-break: break-all; }
  table.lines th { border-bottom: 1px solid #000; font-size: 10px; padding: 2px 0; }
  table.lines td { padding: 2px 0; border-bottom: 1px dotted #999; }
  .hide-thermal { display: none; }
  .totals td { padding: 1px 0; }
  .totals tr.grand td { font-size: 13px; font-weight: 800; border-top: 1px solid #000; border-bottom: 1px solid #000; }
  .totals tr.due td { font-weight: 800; }
  .section { margin-top: 6px; }
  .section h3 { font-size: 10px; text-transform: uppercase; border-bottom: 1px solid #000; }
  .terms { font-size: 9px; white-space: pre-line; }
  .sign { margin-top: 26px; }
  .sign div { border-top: 1px solid #000; text-align: center; font-size: 10px; margin-top: 22px; padding-top: 2px; }
  .footer { margin-top: 8px; text-align: center; font-size: 10px; border-top: 1px dashed #000; padding-top: 4px; }
  .big { font-size: 18px; font-weight: 800; }
  .cert { border: 2px solid #000; padding: 8px; text-align: center; }
  .cert h2 { font-size: 15px; margin-bottom: 6px; }
`;

/** Prints HTML through a hidden frame (nothing left open for the salesperson to close). */
export function printHtml(args: { title: string; body: string; paper: PrintPaper; lang: PrintLanguage; css?: string }) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:1200px;border:0;';
  document.body.appendChild(frame);
  const win = frame.contentWindow;
  if (!win) {
    frame.remove();
    return;
  }
  const rtl = args.lang === 'ur';
  win.document.write(`<!doctype html><html lang="${rtl ? 'ur' : 'en'}" dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<title>${esc(args.title)}</title>
${rtl ? `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;700&display=swap">` : ''}
<style>${BASE_CSS}${args.paper === 'thermal80' ? THERMAL_CSS : args.paper === 'a5' ? A4_CSS + A5_CSS : A4_CSS}${args.css || ''}</style></head>
<body class="${rtl ? 'ur' : 'en'} ${args.paper}">${args.body}</body></html>`);
  win.document.close();
  const cleanup = () => frame.remove();
  win.addEventListener('afterprint', cleanup);
  setTimeout(cleanup, 180000);
  const go = () => {
    win.focus();
    win.print();
  };
  // Wait for the logo and (for Urdu) the font, but never more than 2.5 s.
  const fonts = (win.document as Document & { fonts?: { ready: Promise<unknown> } }).fonts;
  const timer = setTimeout(go, 2500);
  Promise.all([
    fonts?.ready ?? Promise.resolve(),
    ...Array.from(win.document.images).map((img) => (img.complete ? Promise.resolve() : new Promise((r) => (img.onload = img.onerror = r)))),
  ]).then(() => {
    clearTimeout(timer);
    setTimeout(go, 150);
  });
}

// ------------------------------------------------------------------
// Building blocks
// ------------------------------------------------------------------

function opts(ctx: PrintCtx) {
  return { paper: ctx.paper || ctx.settings.printPaper || 'a4', lang: ctx.lang || ctx.settings.printLanguage || 'en' };
}

function header(ctx: PrintCtx, titleKey: LabelKey, meta: Array<[LabelKey, string]>, extraTitle = '') {
  const { lang } = opts(ctx);
  const s = ctx.settings;
  const contact = [s.address, s.phone ? `${lang === 'ur' ? 'فون' : 'Ph'}: ${s.phone}` : '', s.email].filter(Boolean).map(esc).join(' &nbsp;|&nbsp; ');
  return `<div class="head">
    <div class="brand">
      ${s.logo ? `<img src="${esc(s.logo)}" alt="">` : ''}
      <div>
        <h1>${esc(s.storeName)}</h1>
        ${s.tagline ? `<div class="tag">${esc(s.tagline)}</div>` : ''}
        ${contact ? `<div class="contact">${contact}</div>` : ''}
        ${s.ntn ? `<div class="contact">NTN: ${ltr(s.ntn)}</div>` : ''}
      </div>
    </div>
    <div class="title">
      <h2>${esc(L(titleKey, lang))}${extraTitle}</h2>
      ${meta.map(([k, v]) => `<div>${esc(L(k, lang))}: <b>${v}</b></div>`).join('')}
    </div>
  </div>`;
}

function kv(rows: Array<[string, string | undefined | null]>): string {
  return `<div class="kv">${rows
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `<div class="k">${esc(k)}</div><div class="v">${v}</div>`)
    .join('')}</div>`;
}

function customerBox(ctx: PrintCtx, customerId: string, extra: Array<[string, string]> = []) {
  const { lang } = opts(ctx);
  const c = ctx.derived.customerById.get(customerId);
  return `<div class="box"><h3>${esc(L('customer', lang))}</h3>${kv([
    [L('customer', lang), c ? esc(c.name) : '-'],
    [L('fatherName', lang), c?.fatherName ? esc(c.fatherName) : undefined],
    [L('cnic', lang), c?.cnic ? ltr(c.cnic) : undefined],
    [L('phone', lang), c?.phone ? ltr(c.phone) : undefined],
    [L('address', lang), c?.address ? esc(c.address) : undefined],
    ...extra,
  ])}</div>`;
}

function modelSpecs(m: ScooterModel | undefined): string {
  if (!m) return '';
  const bits = [
    m.motorPowerW ? `${num(m.motorPowerW)}W` : '',
    m.batteryVoltageV && m.batteryCapacityAh ? `${m.batteryVoltageV}V ${m.batteryCapacityAh}Ah` : '',
    m.batteryChemistry || '',
    m.batteriesPerScooter > 1 ? `x${m.batteriesPerScooter}` : '',
    m.rangeKm ? `${m.rangeKm} km` : '',
    m.topSpeedKmh ? `${m.topSpeedKmh} km/h` : '',
  ].filter(Boolean);
  return bits.join(' · ');
}

function unitBox(ctx: PrintCtx, unit: ScooterUnit | undefined, modelId?: string, color?: string) {
  const { lang } = opts(ctx);
  const m = ctx.derived.modelById.get(unit?.modelId || modelId || '');
  if (!unit && !m) return '';
  return `<div class="box"><h3>${esc(L('scooter', lang))}</h3>${kv([
    [L('model', lang), m ? esc(`${m.brand} ${m.name}`) : '-'],
    [L('specs', lang), m ? esc(modelSpecs(m)) : undefined],
    [L('color', lang), esc(unit?.color || color || '')],
    [L('motorNo', lang), unit ? ltr(unit.motorNo) : undefined],
    [L('chassisNo', lang), unit ? ltr(unit.chassisNo) : undefined],
    [L('batterySerial', lang), unit?.batterySerials?.length ? ltr(unit.batterySerials.join(', ')) : undefined],
    [L('controllerSerial', lang), unit?.controllerSerial ? ltr(unit.controllerSerial) : undefined],
    [L('chargerSerial', lang), unit?.chargerSerial ? ltr(unit.chargerSerial) : undefined],
    [L('keyNo', lang), unit?.keyNo ? ltr(unit.keyNo) : undefined],
    [L('year', lang), unit?.year ? ltr(unit.year) : undefined],
    [L('condition', lang), unit?.condition === 'used' ? esc(L('used', lang)) : undefined],
  ])}</div>`;
}

function signatures(ctx: PrintCtx, left: LabelKey = 'customerSignature', right: LabelKey = 'authorizedSignature') {
  const { lang } = opts(ctx);
  return `<div class="sign"><div>${esc(L(left, lang))}</div><div>${esc(L(right, lang))}</div></div>`;
}

function footer(ctx: PrintCtx, withTerms = true) {
  const { lang } = opts(ctx);
  const s = ctx.settings;
  return `${withTerms && s.invoiceTerms ? `<div class="section"><h3>${esc(L('terms', lang))}</h3><div class="terms">${esc(s.invoiceTerms)}</div></div>` : ''}
  <div class="footer">${s.invoiceFooter ? `${esc(s.invoiceFooter)}<br>` : ''}<span class="muted">${esc(L('printed', lang))}: ${ltr(fmtDateTime(new Date().toISOString()))}</span></div>`;
}

function saleUnit(ctx: PrintCtx, sale: Sale): ScooterUnit | undefined {
  const id = sale.lines.find((l) => l.kind === 'unit')?.unitId;
  return id ? ctx.derived.unitById.get(id) : undefined;
}

function salePayments(ctx: PrintCtx, saleId: string): Payment[] {
  return (ctx.derived.paymentsBySale.get(saleId) || []).filter((p) => p.direction === 'in' && p.partyType === 'customer');
}

// ------------------------------------------------------------------
// Documents
// ------------------------------------------------------------------

export function saleInvoiceHtml(ctx: PrintCtx, sale: Sale): string {
  const { lang } = opts(ctx);
  const d = ctx.derived;
  const fin = d.saleFin.get(sale.id);
  const unit = saleUnit(ctx, sale);
  const isBooking = sale.status === 'booked';
  const unitLine = sale.lines.find((l) => l.kind === 'unit');

  const rows = sale.lines
    .map((l) => {
      const name =
        l.kind === 'free'
          ? `${esc(l.description.replace(/ \(free\)$/, ''))} <span class="muted">(${esc(L('free', lang))})</span>`
          : l.kind === 'charge' && l.chargeType === 'registration'
            ? esc(L('registration', lang))
            : l.kind === 'charge' && l.chargeType === 'plate'
              ? esc(L('plate', lang))
              : esc(l.description);
      return `<tr><td>${name}</td><td class="num">${ltr(l.qty)}</td><td class="num">${l.kind === 'free' ? '-' : money(l.price)}</td><td class="num">${l.kind === 'free' ? esc(L('free', lang)) : money(l.price * l.qty - (l.discount || 0))}</td></tr>`;
    })
    .join('');

  const tradeIn = sale.tradeInId ? ctx.data.trade_ins.find((t) => t.id === sale.tradeInId) : undefined;
  const pays = salePayments(ctx, sale.id).filter((p) => !p.reversalOfId && !d.reversedIds.has(p.id));
  const credit = pays.filter((p) => p.kind === 'credit_applied').reduce((t, p) => t + p.amount, 0);
  const cashPaid = pays
    .filter((p) => p.kind !== 'trade_in' && p.kind !== 'credit_applied')
    .reduce((t, p) => t + (p.allocations || []).filter((a) => a.saleId === sale.id).reduce((x, a) => x + a.amount, 0), 0);
  const subtotalAll = sale.subtotal + sale.chargesTotal;

  const totalRows: string[] = [
    `<tr><td>${esc(L('subtotal', lang))}</td><td class="num">${money(subtotalAll)}</td></tr>`,
  ];
  if (sale.discount) totalRows.push(`<tr><td>${esc(L('discount', lang))}</td><td class="num">- ${money(sale.discount)}</td></tr>`);
  if (sale.markupAmount) totalRows.push(`<tr><td>${esc(L('markup', lang))} (${ltr(`${sale.plan?.markupPct || 0}%`)})</td><td class="num">${money(sale.markupAmount)}</td></tr>`);
  totalRows.push(`<tr class="grand"><td>${esc(L('total', lang))}</td><td class="num">${money(sale.total)}</td></tr>`);
  if (tradeIn) totalRows.push(`<tr><td>${esc(L('tradeIn', lang))}</td><td class="num">- ${money(tradeIn.agreedValue)}</td></tr>`);
  if (credit) totalRows.push(`<tr><td>${esc(L('creditUsed', lang))}</td><td class="num">- ${money(credit)}</td></tr>`);
  totalRows.push(`<tr><td>${esc(L('paid', lang))}</td><td class="num">${money(cashPaid)}</td></tr>`);
  if (fin?.lateFees) totalRows.push(`<tr><td>${esc(L('lateFee', lang))}</td><td class="num">${money(fin.lateFees)}</td></tr>`);
  totalRows.push(`<tr class="due"><td>${esc(L('balance', lang))}</td><td class="num">${money(fin?.balance ?? 0)}</td></tr>`);

  const plan = sale.plan;
  const planHtml = plan
    ? `<div class="section"><h3>${esc(L('installmentSale', lang))}</h3>${kv([
        [L('downPayment', lang), money(plan.downPayment)],
        [L('installments', lang), `${ltr(plan.count)} × ${money(plan.installmentAmount)} (${esc(L(plan.frequency, lang))})`],
        [L('dueDate', lang), `${ltr(fmtDate(plan.firstDueDate))} – ${ltr(fmtDate(addPeriods(plan.firstDueDate, plan.count - 1, plan.frequency)))}`],
        [L('guarantor', lang), plan.guarantor ? esc(`${plan.guarantor.name}${plan.guarantor.cnic ? ` (${plan.guarantor.cnic})` : ''}`) : undefined],
      ])}</div>`
    : '';

  const body = `<div class="doc">
    ${header(ctx, isBooking ? 'bookingReceipt' : 'saleInvoice', [
      ['invoiceNo', ltr(sale.number)],
      ['date', ltr(fmtDate(isBooking ? sale.date : revenueDate(sale)))],
      ['paymentMode', esc(modeLabel(sale.paymentMode, lang))],
    ])}
    <div class="grid2">
      ${customerBox(ctx, sale.customerId, [[L('salesperson', lang), esc(sale.salespersonName)]])}
      ${unitLine ? unitBox(ctx, unit, unitLine.modelId || sale.bookingModelId, sale.bookingColor) : ''}
    </div>
    <table class="lines"><thead><tr><th>${esc(L('item', lang))}</th><th class="num">${esc(L('qty', lang))}</th><th class="num">${esc(L('price', lang))}</th><th class="num">${esc(L('amount', lang))}</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="totals"><table>${totalRows.join('')}</table></div>
    ${tradeIn ? `<div class="section"><h3>${esc(L('tradeIn', lang))}</h3>${kv([
      [L('model', lang), esc(modelLabel(ctx, tradeIn.modelId))],
      [L('motorNo', lang), ltr(tradeIn.motorNo)],
      [L('chassisNo', lang), ltr(tradeIn.chassisNo)],
      [L('color', lang), esc(tradeIn.color)],
      [L('amount', lang), money(tradeIn.agreedValue)],
    ])}</div>` : ''}
    ${planHtml}
    ${sale.promisedDate && (fin?.balance || 0) > 0 ? `<div class="section">${kv([[L('promisedDate', lang), ltr(fmtDate(sale.promisedDate))]])}</div>` : ''}
    ${isBooking ? `<div class="section bold">${esc(L('bookingNote', lang))}</div>` : ''}
    ${sale.status === 'returned' ? `<div class="section center"><span class="stamp">RETURNED</span></div>` : ''}
    ${sale.status === 'cancelled' ? `<div class="section center"><span class="stamp">CANCELLED</span></div>` : ''}
    ${signatures(ctx)}
    ${footer(ctx)}
  </div>`;
  return body;
}

function modelLabel(ctx: PrintCtx, modelId: string | undefined) {
  const m = modelId ? ctx.derived.modelById.get(modelId) : undefined;
  return m ? `${m.brand} ${m.name}` : '-';
}

/** Customer balance right after a receipt (from the ledger, in order). */
function balanceAfter(ctx: PrintCtx, p: Payment): number | undefined {
  if (p.partyType !== 'customer') return undefined;
  const entries = ctx.derived.ledger.filter((e) => e.book === 'customer' && e.ownerId === p.partyId);
  let bal = 0;
  let found: number | undefined;
  for (const e of entries) {
    bal += e.debit - e.credit;
    if (e.sourceId === p.id) found = bal;
  }
  return found ?? bal;
}

export function receiptHtml(ctx: PrintCtx, p: Payment): string {
  const { lang } = opts(ctx);
  const d = ctx.derived;
  const isOut = p.direction === 'out';
  const party = p.partyType === 'customer' ? d.customerById.get(p.partyId) : d.supplierById.get(p.partyId);
  const reversed = d.reversedIds.has(p.id);
  const original = p.reversalOfId ? d.paymentById.get(p.reversalOfId) : undefined;

  const methods = p.splits.length
    ? p.splits
        .map((s) => {
          const acc = d.accountById.get(s.accountId);
          return `<tr><td>${esc(methodLabel(s.method, lang))}${acc ? ` <span class="muted">(${esc(acc.name)})</span>` : ''}${s.reference ? ` <span class="muted">${esc(L('reference', lang))} ${ltr(s.reference)}</span>` : ''}</td><td class="num">${money(s.amount)}</td></tr>`;
        })
        .join('')
    : `<tr><td>${esc(methodLabel(p.kind === 'trade_in' ? 'trade_in' : 'credit', lang))}</td><td class="num">${money(p.amount)}</td></tr>`;

  const applied = (p.allocations || [])
    .map((a) => {
      const s = d.saleById.get(a.saleId);
      const inst = a.installmentId ? ctx.data.installments.find((i) => i.id === a.installmentId) : undefined;
      const what = inst
        ? `${s?.number || ''} · ${esc(L('installmentNo', lang))} ${ltr(inst.seq)} (${ltr(fmtDate(inst.dueDate))})`
        : `${s?.number || ''}`;
      return `<tr><td>${what}</td><td class="num">${money(a.amount)}</td></tr>`;
    })
    .join('');
  const bal = balanceAfter(ctx, p);
  const titleKey: LabelKey = isOut ? 'paymentVoucher' : 'paymentReceipt';

  return `<div class="doc">
    ${header(ctx, titleKey, [
      ['receiptNo', ltr(p.receiptNo)],
      ['date', ltr(fmtDateTime(p.date))],
    ])}
    ${original ? `<div class="section center"><span class="stamp">${esc(L('reversalOf', lang))} ${ltr(original.receiptNo)}</span></div>` : ''}
    ${reversed ? `<div class="section center"><span class="stamp">${esc(L('reversed', lang))}</span></div>` : ''}
    <div class="box">${kv([
      [p.partyType === 'customer' ? L('customer', lang) : L('supplier', lang), esc(party?.name || '-')],
      [L('phone', lang), party?.phone ? ltr(party.phone) : undefined],
      [L('cnic', lang), (party as { cnic?: string })?.cnic ? ltr((party as { cnic?: string }).cnic) : undefined],
    ])}</div>
    <div class="section center">
      <div class="muted">${esc(L(isOut ? 'paidOut' : 'received', lang))}</div>
      <div class="big">${money(p.amount)}</div>
    </div>
    <div class="section"><h3>${esc(L('method', lang))}</h3><table class="lines"><tbody>${methods}</tbody></table></div>
    ${applied ? `<div class="section"><h3>${esc(L('appliedTo', lang))}</h3><table class="lines"><tbody>${applied}</tbody></table></div>` : ''}
    ${p.note ? `<div class="section muted">${esc(p.note)}</div>` : ''}
    ${bal !== undefined ? `<div class="section">${kv([[bal < 0 ? L('creditAfter', lang) : L('balanceAfter', lang), `<span class="bold">${money(Math.abs(bal))}</span>`]])}</div>` : ''}
    ${signatures(ctx, isOut ? 'customerSignature' : 'customerSignature', 'receivedBy')}
    <div class="center muted" style="margin-top:4px">${esc(p.userName)}</div>
    ${footer(ctx, false)}
  </div>`;
}

export function deliveryNoteHtml(ctx: PrintCtx, sale: Sale): string {
  const { lang } = opts(ctx);
  const unit = saleUnit(ctx, sale);
  const items = sale.lines
    .filter((l) => l.kind === 'part' || l.kind === 'free' || l.kind === 'unit')
    .map((l) => `<tr><td>${esc(l.description)}</td><td class="num">${ltr(l.qty)}</td></tr>`)
    .join('');
  return `<div class="doc">
    ${header(ctx, 'deliveryNote', [
      ['invoiceNo', ltr(sale.number)],
      ['deliveredOn', ltr(fmtDate(sale.deliveredAt || sale.date))],
    ])}
    <div class="grid2">${customerBox(ctx, sale.customerId)}${unitBox(ctx, unit)}</div>
    <div class="section"><h3>${esc(L('itemsDelivered', lang))}</h3>
      <table class="lines"><thead><tr><th>${esc(L('item', lang))}</th><th class="num">${esc(L('qty', lang))}</th></tr></thead><tbody>${items}</tbody></table>
    </div>
    <div class="section bold">${esc(L('deliveryConfirm', lang))}</div>
    ${signatures(ctx)}
    ${footer(ctx, false)}
  </div>`;
}

export function warrantyCardHtml(ctx: PrintCtx, sale: Sale): string {
  const { lang } = opts(ctx);
  const unit = saleUnit(ctx, sale);
  const model = ctx.derived.modelById.get(unit?.modelId || '');
  const start = dayOf(sale.deliveredAt || sale.date);
  const rows = (model?.warranty || [])
    .map((w) => {
      const months = (w.months || 0) + (w.extraMonths || 0);
      const end = months ? addPeriods(start, months, 'monthly') : '';
      const period = `${ltr(w.months)}${w.extraMonths ? ` + ${ltr(w.extraMonths)}` : ''} ${esc(L('months', lang))}`;
      return `<tr><td class="bold">${esc(w.part)}</td><td>${period}</td><td>${w.km ? ltr(`${num(w.km)} km`) : '-'}</td><td>${ltr(fmtDate(start))}</td><td>${end ? ltr(fmtDate(end)) : '-'}</td></tr>`;
    })
    .join('');
  return `<div class="doc">
    ${header(ctx, 'warrantyCard', [
      ['invoiceNo', ltr(sale.number)],
      ['startDate', ltr(fmtDate(start))],
    ])}
    <div class="grid2">${customerBox(ctx, sale.customerId)}${unitBox(ctx, unit)}</div>
    <table class="lines"><thead><tr><th>${esc(L('part', lang))}</th><th>${esc(L('warranty', lang))}</th><th>${esc(L('kmLimit', lang))}</th><th>${esc(L('startDate', lang))}</th><th>${esc(L('endDate', lang))}</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="5" class="muted">-</td></tr>`}</tbody></table>
    ${signatures(ctx)}
    ${footer(ctx)}
  </div>`;
}

export function warrantyClaimHtml(ctx: PrintCtx, claim: WarrantyClaim): string {
  const { lang } = opts(ctx);
  const unit = claim.unitId ? ctx.derived.unitById.get(claim.unitId) : undefined;
  const sale = ctx.derived.saleById.get(claim.saleId);
  const outcome = claim.status === 'rejected' ? 'Rejected' : claim.resolution === 'replaced' ? 'Replaced' : claim.resolution === 'repaired' ? 'Repaired' : '';
  return `<div class="doc">
    ${header(ctx, 'warrantyClaim', [
      ['claimNo', ltr(claim.number)],
      ['date', ltr(fmtDate(claim.date))],
    ])}
    <div class="grid2">${customerBox(ctx, claim.customerId)}${unitBox(ctx, unit)}</div>
    <div class="section">${kv([
      [L('claimPart', lang), esc(claim.part)],
      [L('qty', lang), claim.partId && claim.qty ? ltr(claim.qty) : undefined],
      [L('claimIssue', lang), esc(claim.issue)],
      [L('claimOdometer', lang), claim.odometerKm !== undefined ? ltr(num(claim.odometerKm)) : undefined],
      [L('invoiceNo', lang), sale ? ltr(sale.number) : undefined],
      [L('claimCoverage', lang), esc(claim.coverageNote || '')],
      [L('claimResolution', lang), outcome ? esc(outcome) : undefined],
      [L('claimStatus', lang), esc(CLAIM_STATUS_LABEL[claim.status])],
    ])}</div>
    <div class="section bold">${esc(L('claimReceivedConfirm', lang))}</div>
    ${signatures(ctx)}
    ${footer(ctx, false)}
  </div>`;
}

export function printWarrantyClaim(ctx: PrintCtx, claim: WarrantyClaim) {
  printHtml({ title: claim.number, body: warrantyClaimHtml(ctx, claim), ...opts(ctx) });
}

export function scheduleCardHtml(ctx: PrintCtx, sale: Sale): string {
  const { lang } = opts(ctx);
  const d = ctx.derived;
  const plan = sale.plan;
  const unit = saleUnit(ctx, sale);
  const fin = d.saleFin.get(sale.id);
  const insts: Installment[] = d.installmentsBySale.get(sale.id) || [];
  const rows = insts
    .map((i) => {
      const f = d.instFin.get(i.id);
      const state = !f
        ? ''
        : f.state === 'paid'
          ? L('paidStatus', lang)
          : f.isPartial
            ? L('partPaid', lang)
            : f.state === 'overdue'
              ? L('overdue', lang)
              : L('pending', lang);
      return `<tr><td>${ltr(i.seq)}</td><td>${ltr(fmtDate(i.dueDate))}</td><td class="num">${money(i.amount)}</td><td class="num">${i.lateFee ? money(i.lateFee) : '-'}</td><td class="num">${money(f?.paid || 0)}</td><td class="num">${money(f?.remaining || 0)}</td><td>${esc(state)}</td><td class="hide-thermal" style="width:22%"></td></tr>`;
    })
    .join('');
  const g = plan?.guarantor;
  return `<div class="doc">
    ${header(ctx, 'scheduleCard', [
      ['invoiceNo', ltr(sale.number)],
      ['date', ltr(fmtDate(revenueDate(sale)))],
    ])}
    <div class="grid2">${customerBox(ctx, sale.customerId)}${unitBox(ctx, unit)}</div>
    ${plan ? `<div class="box">${kv([
      [L('total', lang), money(sale.total)],
      [L('downPayment', lang), money(plan.downPayment)],
      [L('installments', lang), `${ltr(plan.count)} × ${money(plan.installmentAmount)} (${esc(L(plan.frequency, lang))})`],
      [L('markup', lang), plan.markupPct ? `${ltr(`${plan.markupPct}%`)} = ${money(plan.markupAmount)}` : undefined],
      [L('lateFee', lang), plan.lateFeeEnabled ? (plan.lateFeeType === 'percent' ? ltr(`${plan.lateFeeValue}%`) : money(plan.lateFeeValue)) : undefined],
      [L('balance', lang), `<span class="bold">${money(fin?.balance || 0)}</span>`],
    ])}</div>` : ''}
    ${g ? `<div class="box"><h3>${esc(L('guarantor', lang))}</h3>${kv([
      [L('guarantor', lang), esc(g.name)],
      [L('cnic', lang), g.cnic ? ltr(g.cnic) : undefined],
      [L('phone', lang), g.phone ? ltr(g.phone) : undefined],
      [L('relation', lang), g.relation ? esc(g.relation) : undefined],
      [L('address', lang), g.address ? esc(g.address) : undefined],
      [L('cheques', lang), plan?.chequeNumbers?.length ? ltr(plan.chequeNumbers.join(', ')) : undefined],
    ])}</div>` : ''}
    <div class="section">
      <table class="lines"><thead><tr><th>${esc(L('installmentNo', lang))}</th><th>${esc(L('dueDate', lang))}</th><th class="num">${esc(L('amount', lang))}</th><th class="num">${esc(L('lateFee', lang))}</th><th class="num">${esc(L('paid', lang))}</th><th class="num">${esc(L('remaining', lang))}</th><th>${esc(L('status', lang))}</th><th class="hide-thermal">${esc(L('signature', lang))}</th></tr></thead>
      <tbody>${rows}</tbody></table>
    </div>
    ${signatures(ctx)}
    ${footer(ctx, false)}
  </div>`;
}

export function paidCertificateHtml(ctx: PrintCtx, sale: Sale): string {
  const { lang } = opts(ctx);
  const c = ctx.derived.customerById.get(sale.customerId);
  const unit = saleUnit(ctx, sale);
  const pays = salePayments(ctx, sale.id).filter((p) => !p.reversalOfId && !ctx.derived.reversedIds.has(p.id));
  const last = pays[pays.length - 1];
  const text = esc(L('certificateText', lang)).replace('{name}', `<b>${esc(c?.name || '')}</b>`);
  return `<div class="doc">
    ${header(ctx, 'certificate', [['invoiceNo', ltr(sale.number)]])}
    <div class="cert">
      <h2>${esc(L('certificate', lang))}</h2>
      <p>${text}</p>
      <div style="margin-top:14px">${unitBox(ctx, unit)}</div>
      <p style="margin-top:12px">${esc(L('total', lang))}: <b>${money(sale.total)}</b> &nbsp; | &nbsp; ${esc(L('closedOn', lang))}: <b>${ltr(fmtDate(last?.date || sale.updatedAt))}</b></p>
    </div>
    ${signatures(ctx, 'customerSignature', 'authorizedSignature')}
    ${footer(ctx, false)}
  </div>`;
}

export function purchaseInvoiceHtml(ctx: PrintCtx, inv: PurchaseInvoice): string {
  const { lang } = opts(ctx);
  const d = ctx.derived;
  const sup = d.supplierById.get(inv.supplierId);
  const rows = inv.lines
    .map((l) => {
      const units = (l.unitIds || []).map((id) => d.unitById.get(id) || ctx.data.units.find((u) => u.id === id)).filter(Boolean) as ScooterUnit[];
      const unitRows = units
        .map((u) => `<div class="muted" style="font-size:10.5px">${ltr(`${u.chassisNo} / ${u.motorNo}`)} · ${esc(u.color)} · ${ltr(u.batterySerials.join(', '))}</div>`)
        .join('');
      return `<tr><td>${esc(l.description)}${unitRows}</td><td class="num">${ltr(l.qty)}</td><td class="num">${money(l.unitCost)}</td><td class="num">${money(l.qty * l.unitCost)}</td></tr>`;
    })
    .join('');
  return `<div class="doc">
    ${header(ctx, 'purchaseInvoice', [
      ['invoiceNo', ltr(inv.number)],
      ['date', ltr(fmtDate(inv.date))],
      ['supplierInvoice', ltr(inv.supplierInvoiceNo || '-')],
    ])}
    <div class="box">${kv([
      [L('supplier', lang), esc(sup?.name || '-')],
      [L('phone', lang), sup?.phone ? ltr(sup.phone) : undefined],
      [L('address', lang), sup?.address ? esc(sup.address) : undefined],
    ])}</div>
    <div class="section"><table class="lines"><thead><tr><th>${esc(L('item', lang))}</th><th class="num">${esc(L('qty', lang))}</th><th class="num">${esc(L('unitCost', lang))}</th><th class="num">${esc(L('amount', lang))}</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="totals"><table>
      <tr><td>${esc(L('subtotal', lang))}</td><td class="num">${money(inv.subtotal)}</td></tr>
      ${inv.extraCostTotal ? `<tr><td>${esc(L('extraCosts', lang))} (${esc(inv.extraCosts.map((x) => x.label).join(', '))})</td><td class="num">${money(inv.extraCostTotal)}</td></tr>` : ''}
      <tr class="grand"><td>${esc(L('total', lang))}</td><td class="num">${money(inv.total)}</td></tr>
    </table></div>
    ${inv.status === 'cancelled' ? `<div class="section center"><span class="stamp">CANCELLED</span></div>` : ''}
    ${signatures(ctx, 'preparedBy', 'authorizedSignature')}
    ${footer(ctx, false)}
  </div>`;
}

// ------------------------------------------------------------------
// Print entry points
// ------------------------------------------------------------------

export type SaleDoc = 'invoice' | 'delivery' | 'warranty' | 'schedule' | 'certificate';

export function printSaleDoc(ctx: PrintCtx, sale: Sale, doc: SaleDoc) {
  const o = opts(ctx);
  const body =
    doc === 'invoice'
      ? saleInvoiceHtml(ctx, sale)
      : doc === 'delivery'
        ? deliveryNoteHtml(ctx, sale)
        : doc === 'warranty'
          ? warrantyCardHtml(ctx, sale)
          : doc === 'schedule'
            ? scheduleCardHtml(ctx, sale)
            : paidCertificateHtml(ctx, sale);
  printHtml({ title: `${sale.number} ${doc}`, body, ...o });
}

/** Plain-text receipt for a thermal printer (English only: printers have no Urdu characters). */
function receiptEscPos(ctx: PrintCtx, p: Payment, cols: PaperColumns): Uint8Array {
  const d = ctx.derived;
  const s = ctx.settings;
  const b = new EscPosBuilder(cols);
  const party = p.partyType === 'customer' ? d.customerById.get(p.partyId) : d.supplierById.get(p.partyId);
  b.init().align('center').bold(true).size(2).wrapped(s.storeName, Math.floor(cols / 2)).size(1).bold(false);
  if (s.address) b.wrapped(s.address);
  if (s.phone) b.line(`Ph: ${s.phone}`);
  b.rule('=').bold(true).line(p.direction === 'out' ? 'PAYMENT VOUCHER' : 'PAYMENT RECEIPT').bold(false);
  if (p.reversalOfId) b.line(`REVERSAL OF ${d.paymentById.get(p.reversalOfId)?.receiptNo || ''}`);
  if (d.reversedIds.has(p.id)) b.line('*** REVERSED ***');
  b.align('left').rule('-');
  b.row('Receipt:', p.receiptNo).row('Date:', fmtDateTime(p.date));
  b.row(p.partyType === 'customer' ? 'Customer:' : 'Supplier:', party?.name || '-');
  if (party?.phone) b.row('Phone:', party.phone);
  b.rule('-').align('center').bold(true).size(2).line(rs(p.amount)).size(1).bold(false).align('left').rule('-');
  for (const sp of p.splits) b.row(`${methodLabel(sp.method, 'en')}${sp.reference ? ` ${sp.reference}` : ''}`, rs(sp.amount));
  if (!p.splits.length) b.row(methodLabel(p.kind === 'trade_in' ? 'trade_in' : 'credit', 'en'), rs(p.amount));
  if (p.allocations?.length) {
    b.rule('-').line('Applied to:');
    for (const a of p.allocations) {
      const sale = d.saleById.get(a.saleId);
      const inst = a.installmentId ? ctx.data.installments.find((i) => i.id === a.installmentId) : undefined;
      b.row(`${sale?.number || ''}${inst ? ` inst. ${inst.seq}` : ''}`, rs(a.amount));
    }
  }
  const bal = balanceAfter(ctx, p);
  if (bal !== undefined) b.rule('-').bold(true).row(bal < 0 ? 'Credit after:' : 'Balance after:', rs(Math.abs(bal))).bold(false);
  if (p.note) b.wrapped(p.note);
  b.rule('-').line(`By: ${p.userName}`);
  if (s.invoiceFooter) b.align('center').wrapped(s.invoiceFooter).align('left');
  b.feed(3).cut();
  return b.build();
}

/**
 * Prints a receipt. On the desktop app with a thermal printer set up (80 mm, English), it goes
 * straight to the printer with no dialog; otherwise through the print dialog.
 */
export function printReceipt(ctx: PrintCtx, p: Payment) {
  const o = opts(ctx);
  if (o.paper === 'thermal80' && o.lang === 'en' && isDirectPrintReady()) {
    printBytesDirect(receiptEscPos(ctx, p, getThermalPrinterConfig().columns)).catch(() =>
      printHtml({ title: p.receiptNo, body: receiptHtml(ctx, p), ...o })
    );
    return;
  }
  printHtml({ title: p.receiptNo, body: receiptHtml(ctx, p), ...o });
}

export function printPurchaseInvoice(ctx: PrintCtx, inv: PurchaseInvoice) {
  printHtml({ title: inv.number, body: purchaseInvoiceHtml(ctx, inv), ...opts(ctx) });
}

export type StickerLayout = 'a4-sheet' | 'label-50x30';

/** QR sticker per scooter: the QR holds the chassis number, so scanning it at sale finds the scooter. */
export async function printQrStickers(ctx: PrintCtx, units: ScooterUnit[], layout: StickerLayout) {
  const stickers = await Promise.all(
    units.map(async (u) => {
      const svg = await QRCode.toString(u.chassisNo, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
      const m = ctx.derived.modelById.get(u.modelId);
      return `<div class="sticker">
        <div class="qr">${svg}</div>
        <div class="info">
          <div class="store">${esc(ctx.settings.storeName)}</div>
          <div class="model">${esc(m ? `${m.brand} ${m.name}` : '')}</div>
          <div class="row"><span>CH:</span> <b>${esc(u.chassisNo)}</b></div>
          <div class="row"><span>MT:</span> ${esc(u.motorNo)}</div>
          <div class="row">${esc(u.color)} · ${esc(u.year)}${u.condition === 'used' ? ' · USED' : ''}</div>
        </div>
      </div>`;
    })
  );
  const css =
    layout === 'a4-sheet'
      ? `@page { size: A4; margin: 8mm; }
         body { font-family: 'Segoe UI', Arial, sans-serif; }
         .sheet { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm; }
         .sticker { border: 1px dashed #999; height: 33mm; padding: 2mm; display: flex; gap: 2mm; align-items: center; page-break-inside: avoid; overflow: hidden; }`
      : `@page { size: 50mm 30mm; margin: 0; }
         body { font-family: 'Segoe UI', Arial, sans-serif; }
         .sheet { display: block; }
         .sticker { width: 50mm; height: 30mm; padding: 1.5mm; display: flex; gap: 1.5mm; align-items: center; page-break-after: always; overflow: hidden; }`;
  const shared = `
    .qr { width: 24mm; height: 24mm; flex: none; }
    .qr svg { width: 100%; height: 100%; }
    .info { font-size: 7.5pt; line-height: 1.25; min-width: 0; }
    .info .store { font-weight: 800; font-size: 7pt; text-transform: uppercase; }
    .info .model { font-weight: 700; }
    .info .row { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .info b { font-size: 8pt; }`;
  printHtml({
    title: 'QR stickers',
    body: `<div class="sheet">${stickers.join('')}</div>`,
    paper: 'a4',
    lang: 'en',
    css: `${css}${shared}`,
  });
}
