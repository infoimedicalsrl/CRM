import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  RefreshCw, Search, Link2, PencilLine, X, Unlink, Save, Upload,
  FileText, Plus, ArrowUp, ArrowDown, Eye, ReceiptText, Wallet, Clock3,
} from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import {
  apiGet, apiPost, apiPostForm, apiPatch, apiDelete, humanizeError,
} from "@/services/api";

export const Route = createFileRoute("/sales-invoices")({
  component: SalesInvoicesPage,
});

type Movement = {
  id: number;
  booking_date: string;
  amount: number;
  counterparty: string | null;
  description: string;
};

type Invoice = {
  statement_reconciliations?: {
    date: string | null;
    order_number: string | null;
    document_number: string;
    paid: number | null;
    status: string | null;
  }[];
  id: number;
  invoice_number: string;
  issue_date: string;
  customer_name: string;
  customer_vat: string | null;
  customer_cf?: string | null;
  currency: string;
  net_amount: number;
  vat_amount: number;
  gross_amount: number;
  status: string;
  source_filename: string;
  source_format: string;
  warnings: string[];
  linked_movements: Movement[];
};

type Candidate = Movement & {
  amount_match: boolean;
  counterparty_match: boolean;
};

type StatusFilter = "all" | "sent" | "paid" | "unreconciled";

const eur = (value: number) =>
  new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
  }).format(Number.isFinite(value) ? value : 0);

const inputClass =
  "block h-10 w-full rounded-lg border border-[#DCE2EC] bg-white px-3 text-sm text-[#121C2C] outline-none transition placeholder:text-[#98A2B3] focus:border-[#0037B0] focus:ring-2 focus:ring-[#0037B0]/10";

const statusLabels: Record<string, string> = {
  IMPORTATA: "Importata",
  DA_RICONCILIARE: "Da riconciliare",
  INVIATA: "Inviata SDI",
  INVIATA_SDI: "Inviata SDI",
  TRASMESSA: "Trasmessa",
  CONSEGNATA: "Consegnata",
  INCASSO_PARZIALE: "Incasso parziale",
  INCASSATA: "Incassata",
  SCADUTA: "Scaduta",
  ERRORE: "Errore",
};

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function getStatusLabel(status: string) {
  return statusLabels[status] ?? status.replaceAll("_", " ").toLowerCase();
}

function getStatusStyle(status: string) {
  if (status === "INCASSATA") {
    return "border-[#A8E5D8] bg-[#E7F7F2] text-[#08745D]";
  }
  if (status === "INCASSO_PARZIALE") {
    return "border-[#F5D49A] bg-[#FFF7E8] text-[#A65B00]";
  }
  if (status === "SCADUTA" || status === "ERRORE") {
    return "border-[#F2C5C5] bg-[#FFF0F0] text-[#B42318]";
  }
  if (["INVIATA", "INVIATA_SDI", "TRASMESSA", "CONSEGNATA"].includes(status)) {
    return "border-[#C7D7FE] bg-[#EEF3FF] text-[#1646A0]";
  }
  return "border-[#DCE2EC] bg-[#F4F6FA] text-[#475467]";
}

function isSent(status: string) {
  return ["INVIATA", "INVIATA_SDI", "TRASMESSA", "CONSEGNATA"].includes(status);
}

function getPaidAmount(invoice: Invoice) {
  return invoice.linked_movements.reduce(
    (total, movement) => total + Math.abs(Number(movement.amount) || 0),
    0,
  );
}

function getOutstandingAmount(invoice: Invoice) {
  if (invoice.status === "INCASSATA") return 0;
  return Math.max(0, invoice.gross_amount - getPaidAmount(invoice));
}

function SalesInvoicesPage() {
  const navigate = useNavigate();

  const [rows, setRows] = useState<Invoice[]>([]);
  const [search, setSearch] = useState("");
  const [customerFilter, setCustomerFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortKey, setSortKey] = useState<
    "issue_date" | "invoice_number" | "customer_name" | "gross_amount" | "status"
  >("issue_date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [linking, setLinking] = useState<number | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [editMovement, setEditMovement] = useState<Movement | null>(null);

  const [number, setNumber] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [customer, setCustomer] = useState("");
  const [vat, setVat] = useState("");
  const [net, setNet] = useState("0.00");
  const [tax, setTax] = useState("0.00");
  const [gross, setGross] = useState("");

  async function load() {
    try {
      const result = await apiGet<Invoice[]>("/api/sales-invoices", {
        search: search || undefined,
      });
      setRows(result);
      setError("");
    } catch (e) {
      setError(humanizeError(e));
    }
  }

  useEffect(() => {
    void load();
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [search, customerFilter, dateFrom, dateTo, statusFilter]);

  useEffect(() => {
    const invoice = rows.find((row) => row.id === selected);
    if (selected === null || invoice?.linked_movements.length) {
      setCandidates([]);
      return;
    }
    let active = true;
    apiGet<Candidate[]>(`/api/sales-invoices/${selected}/candidates`)
      .then((result) => {
        if (active) setCandidates(result);
      })
      .catch((e) => {
        if (active) setError(humanizeError(e));
      });
    return () => {
      active = false;
    };
  }, [selected, rows]);

  const customers = useMemo(
    () => Array.from(new Set(rows.map((row) => row.customer_name).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, "it")),
    [rows],
  );

  const filteredRows = useMemo(() => rows.filter((row) => {
    if (customerFilter && row.customer_name !== customerFilter) return false;
    if (dateFrom && row.issue_date < dateFrom) return false;
    if (dateTo && row.issue_date > dateTo) return false;
    if (statusFilter === "sent" && !isSent(row.status)) return false;
    if (statusFilter === "paid" && row.status !== "INCASSATA") return false;
    if (statusFilter === "unreconciled" && row.linked_movements.length > 0) return false;
    return true;
  }), [rows, customerFilter, dateFrom, dateTo, statusFilter]);

  const sortedRows = useMemo(() => [...filteredRows].sort((a, b) => {
    const av = a[sortKey];
    const bv = b[sortKey];
    const comparison =
      typeof av === "number" && typeof bv === "number"
        ? av - bv
        : String(av ?? "").localeCompare(String(bv ?? ""), "it", {
            numeric: true,
            sensitivity: "base",
          });
    return sortDirection === "asc" ? comparison : -comparison;
  }), [filteredRows, sortKey, sortDirection]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const paginatedRows = sortedRows.slice((page - 1) * pageSize, page * pageSize);

  const totalGross = rows.reduce((sum, row) => sum + row.gross_amount, 0);
  const paidInvoices = rows.filter((row) => row.status === "INCASSATA");
  const unpaidInvoices = rows.filter((row) => row.status !== "INCASSATA");
  const paidTotal = paidInvoices.reduce((sum, row) => sum + row.gross_amount, 0);
  const outstandingTotal = unpaidInvoices.reduce(
    (sum, row) => sum + getOutstandingAmount(row),
    0,
  );
  const selectedInvoice = rows.find((row) => row.id === selected);
  const statusCounts = {
    all: rows.length,
    sent: rows.filter((row) => isSent(row.status)).length,
    paid: paidInvoices.length,
    unreconciled: rows.filter((row) => row.linked_movements.length === 0).length,
  };
    return (
    <div className="min-h-full bg-[#F4F6FB] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1600px] space-y-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#121C2C]">
              Fatture vendita
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Gestisci le fatture emesse, monitora gli incassi e riconcilia i
              movimenti bancari.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50">
              <Upload className="h-4 w-4" />
              {importBusy ? "Importazione..." : "Importa fatture"}
              <input
                type="file"
                accept=".xml,.p7m,.pdf,.xls,.xlsx"
                className="hidden"
                disabled={importBusy}
                onChange={(event) => {
                  void importSelectedFile(event);
                }}
              />
            </label>

            <button
              type="button"
              onClick={() => setManualOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0037B0] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#002d91]"
            >
              <Plus className="h-4 w-4" />
              Nuova fattura
            </button>
          </div>
        </div>

        {message && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {message}
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">
                  Fatturato emesso
                </p>
                <p className="mt-2 text-2xl font-bold tracking-tight text-[#121C2C]">
                  {eur(totalGross)}
                </p>
              </div>
              <div className="rounded-lg bg-blue-50 p-2.5 text-[#0037B0]">
                <ReceiptText className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Totale fatture presenti in archivio
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">
                  Da incassare
                </p>
                <p className="mt-2 text-2xl font-bold tracking-tight text-[#D97707]">
                  {eur(outstandingTotal)}
                </p>
              </div>
              <div className="rounded-lg bg-orange-50 p-2.5 text-[#D97707]">
                <Clock3 className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Importo ancora da riscuotere
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">
                  Incassate
                </p>
                <p className="mt-2 text-2xl font-bold tracking-tight text-[#006A63]">
                  {eur(paidTotal)}
                </p>
              </div>
              <div className="rounded-lg bg-emerald-50 p-2.5 text-[#006A63]">
                <Wallet className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              {paidInvoices} fatture con incassi registrati
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">
                  Da riconciliare
                </p>
                <p className="mt-2 text-2xl font-bold tracking-tight text-[#121C2C]">
                  {unpaidInvoices}
                </p>
              </div>
              <div className="rounded-lg bg-violet-50 p-2.5 text-violet-700">
                <Link2 className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Fatture senza riconciliazione completa
            </p>
          </div>
        </div>

        <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-5 sm:px-6">
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
              <div>
                <h2 className="text-lg font-bold text-[#121C2C]">
                  Archivio fatture
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Elenco delle fatture di vendita e relativo stato di pagamento.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void load()}
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} />
                Aggiorna elenco
              </button>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              {[
                { value: "all", label: "Tutte", count: statusCounts.all },
                { value: "sent", label: "Inviate SDI", count: statusCounts.sent },
                { value: "paid", label: "Incassate", count: statusCounts.paid },
                {
                  value: "unreconciled",
                  label: "Da riconciliare",
                  count: statusCounts.unreconciled,
                },
              ].map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => {
                    setStatusFilter(tab.value as StatusFilter);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
                    statusFilter === tab.value
                      ? "bg-[#0037B0] text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {tab.label}
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-xs ${
                      statusFilter === tab.value
                        ? "bg-white/20 text-white"
                        : "bg-white text-slate-500"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-[#FAFBFD] p-5 md:grid-cols-2 xl:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cerca fattura, cliente..."
                className={`${inputClass} pl-9`}
              />
            </div>

            <select
              value={customerFilter}
              onChange={(event) => setCustomerFilter(event.target.value)}
              className={inputClass}
            >
              <option value="">Tutti i clienti</option>
              {customers.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              aria-label="Data iniziale"
              className={inputClass}
            />

            <input
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
              aria-label="Data finale"
              className={inputClass}
            />
          </div>
                    <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-[#F8FAFC] text-xs font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-4">
                    {sortHeader("invoice_number", "Numero fattura")}
                  </th>
                  <th className="px-5 py-4">
                    {sortHeader("issue_date", "Data emissione")}
                  </th>
                  <th className="px-5 py-4">
                    {sortHeader("customer_name", "Cliente")}
                  </th>
                  <th className="px-5 py-4">Riferimento documento</th>
                  <th className="px-5 py-4 text-right">
                    {sortHeader("gross_amount", "Importo")}
                  </th>
                  <th className="px-5 py-4">Stato</th>
                  <th className="px-5 py-4 text-right">Azioni</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {busy && rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-14 text-center">
                      <RefreshCw className="mx-auto h-6 w-6 animate-spin text-[#0037B0]" />
                      <p className="mt-3 text-sm text-slate-500">
                        Caricamento fatture...
                      </p>
                    </td>
                  </tr>
                ) : paginatedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-14 text-center">
                      <FileText className="mx-auto h-8 w-8 text-slate-300" />
                      <p className="mt-3 text-sm font-semibold text-slate-600">
                        Nessuna fattura trovata
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        Modifica i filtri oppure importa una nuova fattura.
                      </p>
                    </td>
                  </tr>
                ) : (
                  paginatedRows.map((invoice) => {
                    const paid = getPaidAmount(invoice);
                    const outstanding = getOutstandingAmount(invoice);
                    const isPaid = outstanding <= 0.01;
                    const sent = isSent(invoice);

                    return (
                      <tr
                        key={invoice.id}
                        onClick={() =>
                          navigate({
                            to: "/sales-invoices/$id",
                            params: { id: String(invoice.id) },
                          })
                        }
                        className="group cursor-pointer transition hover:bg-[#F6F8FC]"
                      >
                        <td className="px-5 py-4">
                          <div className="font-semibold text-[#0037B0] group-hover:underline">
                            {invoice.invoice_number}
                          </div>
                          <div className="mt-1 text-xs text-slate-400">
                            ID {invoice.id}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-5 py-4 text-sm text-slate-600">
                          {formatDate(invoice.issue_date)}
                        </td>

                        <td className="px-5 py-4">
                          <div className="max-w-[260px] truncate text-sm font-semibold text-[#121C2C]">
                            {invoice.customer_name}
                          </div>
                          <div className="mt-1 text-xs text-slate-400">
                            {invoice.customer_vat || invoice.customer_cf || "—"}
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          <div className="max-w-[220px] truncate text-sm text-slate-600">
                            {invoice.source_filename || "—"}
                          </div>
                          <div className="mt-1 text-xs uppercase text-slate-400">
                            {invoice.source_format || "Manuale"}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-5 py-4 text-right">
                          <div className="text-sm font-bold tabular-nums text-[#121C2C]">
                            {eur(invoice.gross_amount)}
                          </div>
                          {paid > 0 && !isPaid && (
                            <div className="mt-1 text-xs tabular-nums text-[#006A63]">
                              Incassato {eur(paid)}
                            </div>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          {isPaid ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              Incassata
                            </span>
                          ) : sent ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
                              Inviata SDI
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
                              Da riconciliare
                            </span>
                          )}
                          {outstanding > 0.01 && paid > 0 && (
                            <div className="mt-1 text-xs text-slate-400">
                              Residuo {eur(outstanding)}
                            </div>
                          )}
                        </td>

                        <td
                          className="px-5 py-4"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              title="Apri fattura"
                              onClick={() =>
                                navigate({
                                  to: "/sales-invoices/$id",
                                  params: { id: String(invoice.id) },
                                })
                              }
                              className="rounded-lg p-2 text-slate-500 transition hover:bg-blue-50 hover:text-[#0037B0]"
                            >
                              <Eye className="h-4 w-4" />
                            </button>

                            <button
                              type="button"
                              title="Riconcilia incasso"
                              onClick={() => {
                                setSelected(invoice.id);
                                setError("");
                              }}
                              className="rounded-lg p-2 text-slate-500 transition hover:bg-emerald-50 hover:text-[#006A63]"
                            >
                              <Link2 className="h-4 w-4" />
                            </button>

                            {invoice.linked_movements?.map((movement) => (
                              <button
                                key={movement.id}
                                type="button"
                                title={`Modifica movimento ${movement.id}`}
                                onClick={() => setEditMovement(movement)}
                                className="rounded-lg p-2 text-slate-500 transition hover:bg-orange-50 hover:text-orange-700"
                              >
                                <PencilLine className="h-4 w-4" />
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 px-5 py-4 sm:flex-row">
            <p className="text-sm text-slate-500">
              Visualizzate{" "}
              <span className="font-semibold text-slate-700">
                {sortedRows.length === 0 ? 0 : (page - 1) * pageSize + 1}
                {"–"}
                {Math.min(page * pageSize, sortedRows.length)}
              </span>{" "}
              di{" "}
              <span className="font-semibold text-slate-700">
                {sortedRows.length}
              </span>{" "}
              fatture
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Precedente
              </button>
              <span className="px-2 text-sm font-semibold tabular-nums text-slate-600">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() =>
                  setPage((current) => Math.min(totalPages, current + 1))
                }
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Successiva
              </button>
            </div>
          </div>
        </section>

        {selectedInvoice && (
          <section className="overflow-hidden rounded-xl border border-[#B8D7D2] bg-white shadow-sm">
            <div className="flex flex-col justify-between gap-3 border-b border-slate-100 bg-[#F3FAF8] px-5 py-4 sm:flex-row sm:items-center">
              <div>
                <h3 className="font-bold text-[#121C2C]">
                  Riconciliazione bancaria
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Fattura {selectedInvoice.invoice_number} ·{" "}
                  {selectedInvoice.customer_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="self-start rounded-lg p-2 text-slate-500 transition hover:bg-white hover:text-slate-800 sm:self-auto"
                aria-label="Chiudi riconciliazione"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5">
              <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Totale fattura</p>
                  <p className="mt-1 font-bold text-[#121C2C]">
                    {eur(selectedInvoice.gross_amount)}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Già incassato</p>
                  <p className="mt-1 font-bold text-[#006A63]">
                    {eur(getPaidAmount(selectedInvoice))}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Residuo</p>
                  <p className="mt-1 font-bold text-[#D97707]">
                    {eur(getOutstandingAmount(selectedInvoice))}
                  </p>
                </div>
              </div>

              <h4 className="mb-3 text-sm font-semibold text-slate-700">
                Movimenti bancari suggeriti
              </h4>

              {candidates.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
                  Nessun movimento bancario compatibile trovato.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {candidates.map((candidate) => (
                    <div
                      key={candidate.id}
                      className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#121C2C]">
                          {candidate.counterparty || "Controparte non indicata"}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatDate(candidate.booking_date)} ·{" "}
                          {candidate.description}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {candidate.amount_match && (
                            <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
                              Importo compatibile
                            </span>
                          )}
                          {candidate.counterparty_match && (
                            <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
                              Cliente compatibile
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-4 sm:justify-end">
                        <span className="whitespace-nowrap text-sm font-bold tabular-nums text-[#121C2C]">
                          {eur(candidate.amount)}
                        </span>
                        <button
                          type="button"
                          disabled={linking}
                          onClick={() => void link(candidate.id)}
                          className="rounded-lg bg-[#006A63] px-3 py-2 text-sm font-semibold text-white transition hover:bg-[#00564F] disabled:opacity-50"
                        >
                          Collega
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
                {manualOpen && (
          <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40">
            <button
              type="button"
              aria-label="Chiudi finestra"
              onClick={() => setManualOpen(false)}
              className="absolute inset-0 cursor-default"
            />

            <div className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
                <div>
                  <h2 className="text-lg font-bold text-[#121C2C]">
                    Nuova fattura
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Inserisci manualmente i dati della fattura di vendita.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100"
                  aria-label="Chiudi"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void manualInvoice();
                }}
                className="flex min-h-0 flex-1 flex-col"
              >
                <div className="flex-1 space-y-5 overflow-y-auto p-6">
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Numero fattura
                    </label>
                    <input
                      value={number}
                      onChange={(event) => setNumber(event.target.value)}
                      required
                      placeholder="Es. 2026/001"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Data emissione
                    </label>
                    <input
                      type="date"
                      value={date}
                      onChange={(event) => setDate(event.target.value)}
                      required
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Cliente
                    </label>
                    <input
                      value={customer}
                      onChange={(event) => setCustomer(event.target.value)}
                      required
                      placeholder="Nome o ragione sociale"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Partita IVA / Codice fiscale
                    </label>
                    <input
                      value={vat}
                      onChange={(event) => setVat(event.target.value)}
                      placeholder="Identificativo fiscale"
                      className={inputClass}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                        Imponibile (€)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={net}
                        onChange={(event) => setNet(event.target.value)}
                        required
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                        IVA (€)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={tax}
                        onChange={(event) => setTax(event.target.value)}
                        required
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Totale fattura (€)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={gross}
                      onChange={(event) => setGross(event.target.value)}
                      required
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-3 border-t border-slate-200 px-6 py-4">
                  <button
                    type="button"
                    onClick={() => setManualOpen(false)}
                    className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#0037B0] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#002d91] disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" />
                    Salva fattura
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {editMovement && (
          <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40">
            <button
              type="button"
              aria-label="Chiudi finestra"
              onClick={() => setEditMovement(null)}
              className="absolute inset-0 cursor-default"
            />

            <div className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
                <div>
                  <h2 className="text-lg font-bold text-[#121C2C]">
                    Modifica movimento bancario
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Aggiorna i dati del movimento collegato.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditMovement(null)}
                  className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100"
                  aria-label="Chiudi"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveMovement();
                }}
                className="flex min-h-0 flex-1 flex-col"
              >
                <div className="flex-1 space-y-5 overflow-y-auto p-6">
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Data movimento
                    </label>
                    <input
                      type="date"
                      value={editMovement.booking_date}
                      onChange={(event) =>
                        setEditMovement({
                          ...editMovement,
                          booking_date: event.target.value,
                        })
                      }
                      required
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Importo (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={editMovement.amount}
                      onChange={(event) =>
                        setEditMovement({
                          ...editMovement,
                          amount: Number(event.target.value),
                        })
                      }
                      required
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Controparte
                    </label>
                    <input
                      value={editMovement.counterparty || ""}
                      onChange={(event) =>
                        setEditMovement({
                          ...editMovement,
                          counterparty: event.target.value,
                        })
                      }
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Descrizione
                    </label>
                    <textarea
                      rows={4}
                      value={editMovement.description}
                      onChange={(event) =>
                        setEditMovement({
                          ...editMovement,
                          description: event.target.value,
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="flex justify-between gap-3 border-t border-slate-200 px-6 py-4">
                  <button
                    type="button"
                    onClick={() => {
                      void unlink(editMovement);
                      setEditMovement(null);
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50"
                  >
                    <Unlink className="h-4 w-4" />
                    Scollega
                  </button>

                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => setEditMovement(null)}
                      className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
                    >
                      Annulla
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#0037B0] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#002d91] disabled:opacity-50"
                    >
                      <Save className="h-4 w-4" />
                      Salva modifiche
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
