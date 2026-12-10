import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, MessageCircle, Pencil, Plus, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useTenant } from "@/context/TenantContext";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Field } from "@/components/Field";
import { fmtDate, pkr, todayIso, waLink } from "@/lib/format";
import { cn } from "@/lib/utils";
import { downloadQuotationPdf, lineTotal, quoteSubtotal, quoteTotal } from "@/lib/quotation-pdf";
import type { Quotation, QuotationItem, QuotationStatus, Tenant } from "@/lib/types";

const STATUS: Record<QuotationStatus, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-slate-100 text-slate-700 border-slate-200" },
  sent: { label: "Sent", cls: "bg-blue-100 text-blue-800 border-blue-200" },
  accepted: { label: "Accepted", cls: "bg-green-100 text-green-800 border-green-200" },
  declined: { label: "Declined", cls: "bg-red-100 text-red-800 border-red-200" },
  expired: { label: "Expired", cls: "bg-slate-100 text-slate-500 border-slate-200" },
};

const FILTERS: { v: string; l: string }[] = [
  { v: "", l: "All" },
  { v: "draft", l: "Draft" },
  { v: "sent", l: "Sent" },
  { v: "accepted", l: "Accepted" },
  { v: "declined", l: "Declined" },
];

const DEFAULT_TERMS = [
  "Monthly fees are payable in advance by the due date on each invoice.",
  "The security deposit is refundable on exit with one month's written notice, less any dues.",
  "Prices are in Pakistani Rupees and valid until the date shown on this quotation.",
].join("\n");

const plusDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const effectiveStatus = (q: Quotation): QuotationStatus =>
  (q.status === "draft" || q.status === "sent") && q.valid_until < todayIso() ? "expired" : q.status;

export default function Quotations() {
  const { tenant } = useTenant();
  const tenantId = tenant!.id;
  const qc = useQueryClient();
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState<Quotation | "new" | null>(null);

  const quotes = useQuery({
    queryKey: ["quotations", tenantId, filter],
    queryFn: async () => {
      let q = supabase.from("cw_quotations").select("*").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(200);
      if (filter) q = q.eq("status", filter);
      const { data, error } = await q;
      if (error) throw error;
      return data as Quotation[];
    },
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: QuotationStatus }) => {
      const { error } = await supabase.from("cw_quotations").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["quotations"] }),
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("cw_quotations").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Quotation deleted"); qc.invalidateQueries({ queryKey: ["quotations"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const download = async (q: Quotation) => {
    try {
      await downloadQuotationPdf(tenant!, q);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const shareText = (q: Quotation) =>
    `Assalam o Alaikum ${q.client_name}, please find quotation ${q.quote_no} from ${tenant!.name} for ${pkr(q.total)}, valid until ${fmtDate(q.valid_until)}. I am sharing the PDF here. Let me know if you have any questions.`;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-black">Quotations</h1>
        <Button size="sm" className="rounded-xl" onClick={() => setEditing("new")}><Plus className="h-4 w-4 mr-1" /> Quotation</Button>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button key={f.v} onClick={() => setFilter(f.v)} className={cn("shrink-0 rounded-full border px-3 py-1 text-xs font-semibold", filter === f.v ? "bg-primary text-white border-primary" : "bg-card")}>{f.l}</button>
        ))}
      </div>
      {quotes.error && <Card className="p-4 rounded-2xl text-sm text-red-700">{(quotes.error as Error).message}</Card>}
      {quotes.data?.length === 0 && <Card className="p-4 rounded-2xl text-sm text-muted-foreground">No quotations yet. Tap “+ Quotation” to create one.</Card>}
      {quotes.data?.map((q) => {
        const st = effectiveStatus(q);
        return (
          <Card key={q.id} className="p-4 rounded-2xl">
            <div className="flex items-center justify-between">
              <div className="min-w-0">
                <div className="font-semibold truncate">{q.client_name}{q.client_company ? ` · ${q.client_company}` : ""}</div>
                <div className="text-xs text-muted-foreground">{q.quote_no} · {fmtDate(q.issue_date)} · valid until {fmtDate(q.valid_until)}</div>
              </div>
              <div className="text-right shrink-0 ml-3">
                <div className="font-bold">{pkr(q.total)}</div>
                <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold", STATUS[st].cls)}>{STATUS[st].label}</span>
              </div>
            </div>
            <div className="flex gap-2 mt-3 flex-wrap">
              <Button size="sm" className="rounded-xl" onClick={() => download(q)}><Download className="h-4 w-4 mr-1" /> PDF</Button>
              <Button size="sm" variant="outline" className="rounded-xl" onClick={() => setEditing(q)}><Pencil className="h-4 w-4 mr-1" /> Edit</Button>
              {q.client_phone && (
                <Button size="sm" variant="outline" className="rounded-xl" asChild>
                  <a href={waLink(q.client_phone, shareText(q))} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4 mr-1" /> WhatsApp</a>
                </Button>
              )}
              <Select value={q.status} onValueChange={(v) => setStatus.mutate({ id: q.id, status: v as QuotationStatus })}>
                <SelectTrigger className="h-9 w-[130px] rounded-xl text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(STATUS) as QuotationStatus[]).filter((s) => s !== "expired").map((s) => (
                    <SelectItem key={s} value={s}>Mark {STATUS[s].label.toLowerCase()}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button size="sm" variant="ghost" className="rounded-xl text-muted-foreground" onClick={() => confirm(`Delete ${q.quote_no}?`) && remove.mutate(q.id)}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </Card>
        );
      })}
      {tenant && <QuotationSheet tenant={tenant} quote={editing} onClose={() => setEditing(null)} onSaved={download} />}
    </div>
  );
}

const emptyItem = (): QuotationItem => ({ description: "", detail: "", qty: 1, unit_price: 0 });

function QuotationSheet({ tenant, quote, onClose, onSaved }: { tenant: Tenant; quote: Quotation | "new" | null; onClose: () => void; onSaved: (q: Quotation) => void }) {
  const qc = useQueryClient();
  const [client, setClient] = useState({ client_name: "", client_company: "", client_phone: "", client_email: "", client_address: "" });
  const [issue, setIssue] = useState(todayIso());
  const [valid, setValid] = useState(plusDays(14));
  const [items, setItems] = useState<QuotationItem[]>([]);
  const [discount, setDiscount] = useState("0");
  const [deposit, setDeposit] = useState("0");
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState(DEFAULT_TERMS);

  useEffect(() => {
    if (!quote) return;
    if (quote === "new") {
      setClient({ client_name: "", client_company: "", client_phone: "", client_email: "", client_address: "" });
      setIssue(todayIso());
      setValid(plusDays(14));
      setItems([]);
      setDiscount("0");
      setDeposit("0");
      setNotes("");
      setTerms(DEFAULT_TERMS);
    } else {
      setClient({
        client_name: quote.client_name,
        client_company: quote.client_company ?? "",
        client_phone: quote.client_phone ?? "",
        client_email: quote.client_email ?? "",
        client_address: quote.client_address ?? "",
      });
      setIssue(quote.issue_date);
      setValid(quote.valid_until);
      setItems(quote.items.map((i) => ({ ...i, detail: i.detail ?? "" })));
      setDiscount(String(quote.discount ?? 0));
      setDeposit(String(quote.deposit ?? 0));
      setNotes(quote.notes ?? "");
      setTerms(quote.terms ?? "");
    }
  }, [quote]);

  const pricing = useMemo(() => tenant.pricing ?? [], [tenant.pricing]);
  const cleanItems = items.filter((i) => i.description.trim());
  const subtotal = quoteSubtotal(cleanItems);
  const total = quoteTotal(cleanItems, Number(discount), Number(deposit));

  /** Suggested deposit: per-seat deposit for every seat/room on a plan that takes one. */
  const suggestedDeposit = useMemo(() => {
    const seats = items.reduce((a, i) => {
      const p = pricing.find((x) => i.description.startsWith(x.name));
      return a + (p?.deposit ? Number(i.qty) || 0 : 0);
    }, 0);
    return seats * (Number(tenant.deposit_per_seat) || 0);
  }, [items, pricing, tenant.deposit_per_seat]);

  const addFromRateCard = (code: string) => {
    const p = pricing.find((x) => x.code === code);
    if (!p) return;
    const per = p.period === "day" ? "per day" : "per month";
    setItems((xs) => [...xs, { description: p.name, detail: [p.detail, per].filter(Boolean).join(" · "), qty: 1, unit_price: Number(p.price) }]);
  };
  const update = (idx: number, patch: Partial<QuotationItem>) => setItems((xs) => xs.map((x, i) => (i === idx ? { ...x, ...patch } : x)));

  const save = useMutation({
    mutationFn: async (andDownload: boolean) => {
      if (!client.client_name.trim()) throw new Error("Client name is required");
      if (!cleanItems.length) throw new Error("Add at least one item");
      if (valid < issue) throw new Error("“Valid until” must be on or after the date");
      const row = {
        tenant_id: tenant.id,
        client_name: client.client_name.trim(),
        client_company: client.client_company.trim() || null,
        client_phone: client.client_phone.trim() || null,
        client_email: client.client_email.trim() || null,
        client_address: client.client_address.trim() || null,
        issue_date: issue,
        valid_until: valid,
        items: cleanItems.map((i) => ({ description: i.description.trim(), detail: i.detail?.trim() || undefined, qty: Number(i.qty) || 0, unit_price: Number(i.unit_price) || 0 })),
        discount: Number(discount) || 0,
        deposit: Number(deposit) || 0,
        total,
        notes: notes.trim() || null,
        terms: terms.trim() || null,
      };
      const res = quote && quote !== "new"
        ? await supabase.from("cw_quotations").update(row).eq("id", quote.id).select().single()
        : await supabase.from("cw_quotations").insert(row).select().single();
      if (res.error) throw res.error;
      return { saved: res.data as Quotation, andDownload };
    },
    onSuccess: ({ saved, andDownload }) => {
      toast.success(`${saved.quote_no} saved`);
      qc.invalidateQueries({ queryKey: ["quotations"] });
      onClose();
      if (andDownload) onSaved(saved);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const isEdit = quote && quote !== "new";
  return (
    <Sheet open={!!quote} onOpenChange={(v) => !v && onClose()}>
      <SheetContent side="bottom" className="rounded-t-3xl max-h-[92vh] overflow-y-auto">
        <SheetHeader><SheetTitle>{isEdit ? `Edit ${quote.quote_no}` : "New quotation"}</SheetTitle></SheetHeader>
        <div className="space-y-4 py-4">
          <Field label="Client name"><Input className="h-12 rounded-xl" value={client.client_name} onChange={(e) => setClient({ ...client, client_name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Company"><Input className="h-12 rounded-xl" value={client.client_company} onChange={(e) => setClient({ ...client, client_company: e.target.value })} /></Field>
            <Field label="Phone / WhatsApp"><Input className="h-12 rounded-xl" inputMode="tel" placeholder="923001234567" value={client.client_phone} onChange={(e) => setClient({ ...client, client_phone: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Email"><Input className="h-12 rounded-xl" type="email" value={client.client_email} onChange={(e) => setClient({ ...client, client_email: e.target.value })} /></Field>
            <Field label="Address"><Input className="h-12 rounded-xl" value={client.client_address} onChange={(e) => setClient({ ...client, client_address: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date"><Input type="date" className="h-12 rounded-xl" value={issue} onChange={(e) => setIssue(e.target.value)} /></Field>
            <Field label="Valid until"><Input type="date" className="h-12 rounded-xl" value={valid} onChange={(e) => setValid(e.target.value)} /></Field>
          </div>

          <div className="space-y-2">
            <div className="text-sm font-semibold">Items</div>
            {items.map((it, idx) => (
              <Card key={idx} className="p-3 rounded-xl space-y-2">
                <div className="flex gap-2">
                  <Input className="rounded-xl" placeholder="Description" value={it.description} onChange={(e) => update(idx, { description: e.target.value })} />
                  <Button size="icon" variant="ghost" className="shrink-0" onClick={() => setItems((xs) => xs.filter((_, i) => i !== idx))}><X className="h-4 w-4" /></Button>
                </div>
                <Input className="rounded-xl text-xs" placeholder="Detail (optional)" value={it.detail ?? ""} onChange={(e) => update(idx, { detail: e.target.value })} />
                <div className="grid grid-cols-3 gap-2 items-center">
                  <Input type="number" min={0} className="rounded-xl" aria-label="Quantity" value={it.qty} onChange={(e) => update(idx, { qty: Number(e.target.value) })} />
                  <Input type="number" min={0} className="rounded-xl" aria-label="Unit price" value={it.unit_price} onChange={(e) => update(idx, { unit_price: Number(e.target.value) })} />
                  <div className="text-right text-sm font-semibold">{pkr(lineTotal(it))}</div>
                </div>
              </Card>
            ))}
            <div className="flex gap-2">
              <Select value="" onValueChange={addFromRateCard}>
                <SelectTrigger className="h-10 rounded-xl flex-1"><SelectValue placeholder="+ Add from rate card" /></SelectTrigger>
                <SelectContent>
                  {pricing.map((p) => <SelectItem key={p.code} value={p.code}>{p.name} · {pkr(p.price)}{p.period === "day" ? "/day" : "/mo"}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button variant="outline" className="h-10 rounded-xl" onClick={() => setItems((xs) => [...xs, emptyItem()])}><Plus className="h-4 w-4 mr-1" /> Custom</Button>
            </div>
            {items.length > 0 && <p className="text-xs text-muted-foreground">Columns: quantity · unit price · line total</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Discount (PKR)"><Input type="number" min={0} className="h-12 rounded-xl" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
            <Field label="Security deposit (PKR)" hint="Refundable, added to the total">
              <Input type="number" min={0} className="h-12 rounded-xl" value={deposit} onChange={(e) => setDeposit(e.target.value)} />
              {suggestedDeposit > 0 && Number(deposit) !== suggestedDeposit && (
                <button type="button" className="text-xs text-primary font-semibold" onClick={() => setDeposit(String(suggestedDeposit))}>Use {pkr(suggestedDeposit)}</button>
              )}
            </Field>
          </div>

          <Field label="Notes (shown on the PDF)"><Textarea rows={2} className="rounded-xl" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Includes high-speed internet, tea/coffee, printing…" /></Field>
          <Field label="Terms & conditions"><Textarea rows={4} className="rounded-xl text-xs" value={terms} onChange={(e) => setTerms(e.target.value)} /></Field>

          <Card className="p-3 rounded-xl text-sm space-y-1">
            <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{pkr(subtotal)}</span></div>
            {Number(discount) > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Discount</span><span>- {pkr(discount)}</span></div>}
            {Number(deposit) > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Deposit</span><span>{pkr(deposit)}</span></div>}
            <div className="flex justify-between font-bold text-base pt-1"><span>Total</span><span>{pkr(total)}</span></div>
          </Card>

          <div className="grid grid-cols-2 gap-3">
            <Button variant="outline" className="h-12 rounded-xl font-bold" disabled={save.isPending} onClick={() => save.mutate(false)}>Save</Button>
            <Button className="h-12 rounded-xl font-bold" disabled={save.isPending} onClick={() => save.mutate(true)}><Download className="h-4 w-4 mr-1" /> Save &amp; PDF</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
