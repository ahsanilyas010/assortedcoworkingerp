// Builds an A4 quotation PDF in the browser with pdf-lib, styled like the invoice PDF the edge functions send.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Quotation, QuotationItem, Tenant } from "@/lib/types";
import logoUrl from "@/assets/brand-logo.png";

const BLUE = rgb(0.11, 0.27, 0.52);
const INK = rgb(0.06, 0.11, 0.24);
const MUTED = rgb(0.36, 0.4, 0.46);
const RULE = rgb(0.9, 0.91, 0.94);
const TINT = rgb(0.96, 0.97, 0.98);
const WHITE = rgb(1, 1, 1);
const PALE = rgb(0.85, 0.9, 0.97);
const ORANGE = rgb(0.953, 0.431, 0.169);
const GREEN = rgb(0.459, 0.686, 0.282);

let logoBytes: Promise<ArrayBuffer> | null = null;
const loadLogo = () => (logoBytes ??= fetch(logoUrl).then((r) => r.arrayBuffer()));

const W = 595.28;
const H = 841.89;
const M = 44;
const R = W - M;
const FOOTER_Y = 90;

// Standard PDF fonts only cover Latin-1 plus a few punctuation marks; anything else would throw.
const clean = (s: unknown) => String(s ?? "").replace(/[^\x20-\x7E\xA0-\xFF–—‘’“”•]/g, "?");
const money = (n: number | string) => "Rs " + Math.round(Number(n)).toLocaleString("en-US");
const day = (iso?: string | null) =>
  iso ? new Date(iso.slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";

export const lineTotal = (i: QuotationItem) => (Number(i.qty) || 0) * (Number(i.unit_price) || 0);
export const quoteSubtotal = (items: QuotationItem[]) => items.reduce((a, i) => a + lineTotal(i), 0);
/** Total payable on acceptance: items minus discount plus any refundable deposit. */
export const quoteTotal = (items: QuotationItem[], discount: number, deposit: number) =>
  Math.max(0, quoteSubtotal(items) - (Number(discount) || 0)) + (Number(deposit) || 0);

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of String(text ?? "").split(/\r?\n/)) {
    const words = clean(para).split(/\s+/).filter(Boolean);
    let cur = "";
    for (const w of words) {
      const next = cur ? cur + " " + w : w;
      if (font.widthOfTextAtSize(next, size) <= maxWidth || !cur) cur = next;
      else {
        out.push(cur);
        cur = w;
      }
    }
    out.push(cur);
  }
  return out.length ? out : [""];
}

export async function buildQuotationPdf(tenant: Tenant, q: Quotation): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Quotation ${q.quote_no}`);
  pdf.setAuthor(clean(tenant.name));
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page: PDFPage = pdf.addPage([W, H]);
  const text = (s: string, x: number, y: number, size = 10, font = regular, color = INK) =>
    page.drawText(clean(s), { x, y, size, font, color });
  const right = (s: string, xr: number, y: number, size = 10, font = regular, color = INK) =>
    page.drawText(clean(s), { x: xr - font.widthOfTextAtSize(clean(s), size), y, size, font, color });

  const footer = () => {
    page.drawLine({ start: { x: M, y: 70 }, end: { x: R, y: 70 }, thickness: 0.5, color: RULE });
    text([tenant.name, tenant.address, tenant.phone, tenant.email].filter(Boolean).join("  |  "), M, 54, 8, regular, MUTED);
    text(`Quotation ${q.quote_no} - valid until ${day(q.valid_until)}. Prices in Pakistani Rupees.`, M, 42, 8, regular, MUTED);
  };
  const tableHeader = (y: number) => {
    page.drawRectangle({ x: M, y: y - 6, width: R - M, height: 24, color: TINT });
    text("DESCRIPTION", M + 10, y + 3, 8, bold, MUTED);
    right("QTY", 352, y + 3, 8, bold, MUTED);
    right("UNIT PRICE", 440, y + 3, 8, bold, MUTED);
    right("AMOUNT", R - 10, y + 3, 8, bold, MUTED);
    return y - 26;
  };
  /** Starts a new page when fewer than `need` points remain above the footer. */
  const ensure = (y: number, need: number, withTable = false) => {
    if (y - need >= FOOTER_Y) return y;
    footer();
    page = pdf.addPage([W, H]);
    const top = H - 50;
    text(`${tenant.name} - Quotation ${q.quote_no} (continued)`, M, top, 9, bold, MUTED);
    return withTable ? tableHeader(top - 30) : top - 30;
  };

  // Header: logo on white, document title on the right, brand colour strip underneath
  const logo = await pdf.embedPng(await loadLogo());
  const logoH = 52;
  const logoW = (logo.width / logo.height) * logoH;
  page.drawImage(logo, { x: M, y: H - 28 - logoH, width: logoW, height: logoH });
  right("QUOTATION", R, H - 62, 24, bold, BLUE);
  const addr = [tenant.address, tenant.phone].filter(Boolean).join("  |  ");
  if (addr) right(addr, R, H - 78, 8.5, regular, MUTED);
  const third = (R - M) / 3;
  [ORANGE, BLUE, GREEN].forEach((c, i) => page.drawRectangle({ x: M + i * third, y: H - 98, width: third, height: 3, color: c }));

  // Prepared for (left) and meta (right)
  let y = H - 130;
  text("PREPARED FOR", M, y, 8, bold, MUTED);
  text(q.client_name, M, y - 16, 13, bold);
  let by = y - 32;
  for (const l of [q.client_company, q.client_phone, q.client_email, q.client_address]) {
    if (!l) continue;
    for (const w of wrap(l, regular, 9.5, 270)) {
      text(w, M, by, 9.5, regular, MUTED);
      by -= 13;
    }
  }
  let my = y;
  for (const [k, v] of [
    ["Quotation no.", q.quote_no],
    ["Date", day(q.issue_date)],
    ["Valid until", day(q.valid_until)],
  ] as const) {
    text(k, 360, my, 9, regular, MUTED);
    right(v, R, my, 10, bold);
    my -= 17;
  }

  // Line items
  y = tableHeader(Math.min(by, my) - 28);
  for (const it of q.items) {
    const parts = wrap(it.description, regular, 10.5, 250);
    const det = it.detail ? wrap(it.detail, regular, 8.5, 250) : [];
    const h = parts.length * 14 + det.length * 11 + 10;
    y = ensure(y, h + 4, true);
    parts.forEach((p, i) => text(p, M + 10, y - i * 14, 10.5));
    det.forEach((p, i) => text(p, M + 10, y - parts.length * 14 - i * 11 + 2, 8.5, regular, MUTED));
    right(String(it.qty), 352, y, 10.5);
    right(money(it.unit_price), 440, y, 10.5);
    right(money(lineTotal(it)), R - 10, y, 10.5);
    y -= h;
    page.drawLine({ start: { x: M, y: y + 14 }, end: { x: R, y: y + 14 }, thickness: 0.5, color: RULE });
  }

  // Totals
  const subtotal = quoteSubtotal(q.items);
  const rows: [string, string][] = [["Subtotal", money(subtotal)]];
  if (Number(q.discount) > 0) rows.push(["Discount", "- " + money(q.discount)]);
  if (Number(q.deposit) > 0) rows.push(["Refundable security deposit", money(q.deposit)]);
  y = ensure(y - 6, rows.length * 17 + 60);
  for (const [k, v] of rows) {
    text(k, 330, y, 9.5, regular, MUTED);
    right(v, R - 14, y, 10.5);
    y -= 17;
  }
  y -= 20;
  page.drawRectangle({ x: 330, y: y - 14, width: R - 330, height: 40, color: BLUE });
  text("TOTAL", 344, y + 4, 9, bold, PALE);
  right(money(q.total), R - 14, y - 2, 16, bold, WHITE);
  y -= 50;

  // Notes and terms
  const block = (title: string, body: string | null) => {
    if (!body?.trim()) return;
    const lines = wrap(body, regular, 9, R - M - 28);
    y = ensure(y, 40 + lines.length * 12);
    const boxH = 36 + lines.length * 12;
    page.drawRectangle({ x: M, y: y - boxH + 16, width: R - M, height: boxH, color: TINT, borderColor: RULE, borderWidth: 0.7 });
    text(title, M + 14, y - 6, 9, bold, BLUE);
    lines.forEach((l, i) => text(l, M + 14, y - 22 - i * 12, 9, regular, INK));
    y -= boxH + 12;
  };
  block("NOTES", q.notes);
  block("TERMS & CONDITIONS", q.terms);

  footer();
  return await pdf.save();
}

export async function downloadQuotationPdf(tenant: Tenant, q: Quotation): Promise<void> {
  const bytes = await buildQuotationPdf(tenant, q);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${q.quote_no} ${q.client_name}.pdf`.replace(/[^\w .-]+/g, "");
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
