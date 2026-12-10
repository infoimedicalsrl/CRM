import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  RefreshCw,
  Search,
  Link2,
  PencilLine,
  X,
  Unlink,
  Save,
  Upload,
  FileText,
  Plus,
  ArrowUp,
  ArrowDown,
  Download,
  ReceiptText,
  Trash2,
  Wallet,
  Clock3,
} from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import {
  apiGet,
  apiPost,
  apiPostForm,
  apiPatch,
  apiDelete,
  humanizeError,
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

type StatusFilter = "all" | "sent" | "paid" | "expired";

const eur = (value: number) =>
  new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
  }).format(Number.isFinite(value) ? value : 0);

const inputClass =
  "block h-10 w-full rounded-md border border-[#D0D5E2] bg-white px-3 text-sm text-[#121C2C] outline-none transition focus:border-[#0037B0] focus:ring-2 focus:ring-[#0037B0]/10";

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
  return (
    statusLabels[status] ??
    status.replaceAll("_", " ").toLowerCase()
  );
}


function getStatusStyle(status: string) {
  if (status === "INCASSATA") {
    return "bg-[#99EFE5] text-[#00201D]";
  }

  if (status === "INCASSO_PARZIALE") {
    return "bg-[#FFDCC3] text-[#2F1500]";
  }

  if (status === "SCADUTA" || status === "ERRORE") {
    return "bg-[#FFDAD6] text-[#93000A]";
  }

  if (
    status === "INVIATA" ||
    status === "INVIATA_SDI" ||
    status === "TRASMESSA" ||
    status === "CONSEGNATA"
  ) {
    return "bg-[#DCE1FF] text-[#001551]";
  }

  return "bg-[#F0F3FF] text-[#434655]";
}


function isSent(status: string) {
  return [
    "INVIATA",
    "INVIATA_SDI",
    "TRASMESSA",
    "CONSEGNATA",
  ].includes(status);
}

function getPaidAmount(invoice: Invoice) {
  return invoice.linked_movements.reduce(
    (total, movement) => total + Math.abs(Number(movement.amount) || 0),
    0,
  );
}

function getOutstandingAmount(invoice: Invoice) {
  if (invoice.status === "INCASSATA") return 0;

  return Math.max(
    0,
    invoice.gross_amount - getPaidAmount(invoice),
  );
}

function SalesInvoicesPage() {
  const navigate = useNavigate();

  const [rows, setRows] = useState<Invoice[]>([]);
  const [search, setSearch] = useState("");
  const [customerFilter, setCustomerFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [statusFilter, setStatusFilter] =
    useState<StatusFilter>("all");

  const [sortKey, setSortKey] = useState<
    | "issue_date"
    | "invoice_number"
    | "customer_name"
    | "gross_amount"
    | "status"
  >("issue_date");

  const [sortDirection, setSortDirection] =
    useState<"asc" | "desc">("desc");

  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [selected, setSelected] = useState<number | null>(null);
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<number[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [linking, setLinking] = useState<number | null>(null);

  const [manualOpen, setManualOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [editMovement, setEditMovement] =
    useState<Movement | null>(null);

  const [number, setNumber] = useState("");
  const [date, setDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [customer, setCustomer] = useState("");
  const [vat, setVat] = useState("");
  const [net, setNet] = useState("0.00");
  const [tax, setTax] = useState("0.00");
  const [gross, setGross] = useState("");

  async function load() {
    try {
      const result = await apiGet<Invoice[]>(
        "/api/sales-invoices",
        { search: search || undefined },
      );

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

    apiGet<Candidate[]>(
      `/api/sales-invoices/${selected}/candidates`,
    )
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
    () =>
      Array.from(
        new Set(rows.map((row) => row.customer_name).filter(Boolean)),
      ).sort((a, b) => a.localeCompare(b, "it")),
    [rows],
  );

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      if (
        customerFilter &&
        row.customer_name !== customerFilter
      ) {
        return false;
      }

      if (dateFrom && row.issue_date < dateFrom) return false;
      if (dateTo && row.issue_date > dateTo) return false;

      if (statusFilter === "sent" && !isSent(row.status)) {
        return false;
      }

      if (
        statusFilter === "paid" &&
        row.status !== "INCASSATA"
      ) {
        return false;
      }

      if (statusFilter === "expired" && row.status !== "SCADUTA") {
        return false;
      }

      return true;
    });
  }, [rows, customerFilter, dateFrom, dateTo, statusFilter]);

  const sortedRows = useMemo(() => {
    return [...filteredRows].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];

      const comparison =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av ?? "").localeCompare(
              String(bv ?? ""),
              "it",
              { numeric: true, sensitivity: "base" },
            );

      return sortDirection === "asc"
        ? comparison
        : -comparison;
    });
  }, [filteredRows, sortKey, sortDirection]);

  const totalPages = Math.max(
    1,
    Math.ceil(sortedRows.length / pageSize),
  );

  const paginatedRows = sortedRows.slice(
    (page - 1) * pageSize,
    page * pageSize,
  );

  const totalGross = rows.reduce(
    (sum, row) => sum + row.gross_amount,
    0,
  );
    const paidInvoices = rows.filter(
    (row) => row.status === "INCASSATA",
  );

  const unpaidInvoices = rows.filter(
    (row) => row.status !== "INCASSATA",
  );

  const overdueInvoices = rows.filter((row) => row.status === "SCADUTA");

  const paidTotal = paidInvoices.reduce(
    (sum, row) => sum + row.gross_amount,
    0,
  );

  const outstandingTotal = unpaidInvoices.reduce(
    (sum, row) => sum + getOutstandingAmount(row),
    0,
  );

  const selectedInvoice = rows.find(
    (row) => row.id === selected,
  );

  async function manualInvoice(e: FormEvent) {
    e.preventDefault();

    setBusy(true);
    setError("");
    setMessage("");

    try {
      const result = await apiPost<Invoice>(
        "/api/sales-invoices/manual",
        {
          invoice_number: number,
          issue_date: date,
          customer_name: customer,
          customer_vat: vat || null,
          net_amount: Number(net || 0),
          vat_amount: Number(tax || 0),
          gross_amount: Number(gross),
          currency: "EUR",
        },
      );

      setMessage(
        `Fattura ${result.invoice_number} inserita manualmente.`,
      );

      setNumber("");
      setCustomer("");
      setVat("");
      setNet("0.00");
      setTax("0.00");
      setGross("");
      setManualOpen(false);

      await load();
    } catch (e) {
      setError(humanizeError(e));
    } finally {
      setBusy(false);
    }
  }

  async function link(invoiceId: number, movementId: number) {
    setLinking(movementId);
    setError("");
    setMessage("");

    try {
      await apiPost(
        `/api/sales-invoices/${invoiceId}/link`,
        { movement_id: movementId },
      );

      setMessage("Movimento collegato alla fattura.");
      setSelected(null);

      await load();
    } catch (e) {
      setError(humanizeError(e));
    } finally {
      setLinking(null);
    }
  }

  async function unlink(
    invoiceId: number,
    movement: Movement,
  ) {
    if (
      !window.confirm(
        `Vuoi scollegare l'incasso del ${formatDate(
          movement.booking_date,
        )} di ${eur(movement.amount)} da questa fattura? Il movimento bancario non verrà cancellato.`,
      )
    ) {
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");

    try {
      await apiDelete(
        `/api/sales-invoices/${invoiceId}/link/${movement.id}`,
      );

      setMessage(
        "Collegamento rimosso. Il movimento bancario è rimasto in archivio.",
      );

      setSelected(null);
      await load();
    } catch (e) {
      setError(humanizeError(e));
    } finally {
      setBusy(false);
    }
  }
  async function deleteInvoice(invoice: Invoice) {
    const confirmed = window.confirm(
      `ATTENZIONE!\n\nVuoi eliminare definitivamente la fattura ${invoice.invoice_number} del cliente ${invoice.customer_name}?\n\nI movimenti bancari e le righe dell'estratto conto collegati resteranno nell'archivio, ma verranno scollegati dalla fattura.\n\nQuesta operazione non può essere annullata.`,
    );

    if (!confirmed) return;

    setBusy(true);
    setError("");
    setMessage("");

    try {
      await apiDelete(`/api/sales-invoices/${invoice.id}`);

      setSelected(null);
      setCandidates([]);
      setSelectedInvoiceIds((current) =>
        current.filter((id) => id !== invoice.id),
      );

      setMessage(
        `Fattura ${invoice.invoice_number} eliminata. I movimenti bancari e le righe dell'estratto conto sono rimasti nell'archivio.`,
      );

      await load();
    } catch (e) {
      setError(humanizeError(e));
    } finally {
      setBusy(false);
    }
  }
  
  async function deleteSelectedInvoices() {
    if (selectedInvoiceIds.length === 0) return;

    const count = selectedInvoiceIds.length;

    const confirmed = window.confirm(
      `ATTENZIONE!\n\nVuoi eliminare definitivamente ${count} fatture selezionate?\n\nI movimenti bancari e le righe dell'estratto conto collegati resteranno nell'archivio, ma verranno scollegati dalle fatture.\n\nQuesta operazione non può essere annullata.`,
    );

    if (!confirmed) return;

    setBusy(true);
    setError("");
    setMessage("");

    try {
      const result = await apiPost<{
        deleted_count: number;
      }>("/api/sales-invoices/bulk-delete", {
        invoice_ids: selectedInvoiceIds,
      });

      setSelected(null);
      setCandidates([]);
      setSelectedInvoiceIds([]);

      setMessage(
        `${result.deleted_count} fatture eliminate. I movimenti bancari e le righe dell'estratto conto sono rimasti nell'archivio.`,
      );

      await load();
    } catch (e) {
      setError(humanizeError(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveMovement(e: FormEvent) {
    e.preventDefault();

    if (!editMovement) return;

    setBusy(true);
    setError("");
    setMessage("");

    try {
      await apiPatch(
        `/api/bank/movements/${editMovement.id}`,
        {
          booking_date: editMovement.booking_date,
          amount: Number(editMovement.amount),
          counterparty: editMovement.counterparty || "",
          description: editMovement.description,
        },
      );

      setMessage("Incasso aggiornato.");
      setEditMovement(null);

      await load();
    } catch (e) {
      setError(humanizeError(e));
    } finally {
      setBusy(false);
    }
  }

  async function importSelectedFile(file: File | null) {
    if (!file) return;

    setImportBusy(true);
    setError("");
    setMessage("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const suffix =
        file.name.toLowerCase().split(".").pop() || "";

      if (["xls", "xlsx", "xlsm"].includes(suffix)) {
        const result = await apiPostForm<{ message: string }>(
          "/api/sales-invoices/import-excel",
          formData,
        );

        setMessage(result.message);
      } else if (["xml", "pdf"].includes(suffix)) {
        const result = await apiPostForm<{
          invoice_number: string;
        }>("/api/sales-invoices/import", formData);

        setMessage(
          `Fattura ${result.invoice_number} importata correttamente.`,
        );
      } else {
        throw new Error(
          "Formato non supportato. Seleziona un PDF, XML, XLS o XLSX.",
        );
      }

      await load();
    } catch (e) {
      setError(humanizeError(e));
    } finally {
      setImportBusy(false);

      const element = document.getElementById(
        "sales-invoice-unified-file",
      ) as HTMLInputElement | null;

      if (element) element.value = "";
    }
  }

  function toggleSort(
    key:
      | "issue_date"
      | "invoice_number"
      | "customer_name"
      | "gross_amount"
      | "status",
  ) {
    if (sortKey === key) {
      setSortDirection((value) =>
        value === "asc" ? "desc" : "asc",
      );
    } else {
      setSortKey(key);
      setSortDirection(
        key === "issue_date" ? "desc" : "asc",
      );
    }
  }

  function sortHeader(
    key:
      | "issue_date"
      | "invoice_number"
      | "customer_name"
      | "gross_amount"
      | "status",
    label: string,
  ) {
    return (
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className="inline-flex items-center gap-1 font-semibold text-[#434655] hover:text-[#0037B0]"
        title={`Ordina per ${label}`}
      >
        {label}

        {sortKey === key ? (
          sortDirection === "asc" ? (
            <ArrowUp className="size-3.5" />
          ) : (
            <ArrowDown className="size-3.5" />
          )
        ) : (
          <ArrowDown className="size-3 opacity-30" />
        )}
      </button>
    );
  }

  const allVisibleSelected = paginatedRows.length > 0 && paginatedRows.every((row) => selectedInvoiceIds.includes(row.id));

  function toggleInvoiceSelection(invoiceId: number) {
    setSelectedInvoiceIds((current) =>
      current.includes(invoiceId)
        ? current.filter((id) => id !== invoiceId)
        : [...current, invoiceId],
    );
  }

  function togglePageSelection() {
    const pageIds = paginatedRows.map((row) => row.id);

    setSelectedInvoiceIds((current) =>
      allVisibleSelected
        ? current.filter((id) => !pageIds.includes(id))
        : Array.from(new Set([...current, ...pageIds])),
    );
  }

  function exportInvoices() {
    const headers = [
      "Numero fattura",
      "Data",
      "Cliente",
      "Partita IVA",
      "Riferimento ordine/DDT",
      "Imponibile",
      "IVA",
      "Totale",
      "Stato",
    ];

    const csvRows = sortedRows.map((invoice) => [
      invoice.invoice_number,
      invoice.issue_date,
      invoice.customer_name,
      invoice.customer_vat ?? "",
      invoice.statement_reconciliations?.[0]?.document_number ?? "",
      invoice.net_amount,
      invoice.vat_amount,
      invoice.gross_amount,
      getStatusLabel(invoice.status),
    ]);

    const csv = [headers, ...csvRows]
      .map((row) =>
        row
          .map(
            (value) =>
              `"${String(value ?? "").replaceAll('"', '""')}"`,
          )
          .join(";"),
      )
      .join("\r\n");

    const blob = new Blob(["\uFEFF", csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "fatture-vendita.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const statusCounts = {
    all: rows.length,
    sent: rows.filter((row) => isSent(row.status)).length,
    paid: paidInvoices.length,
    expired: overdueInvoices.length,
  };

  return (
    <main className="mx-auto w-full max-w-[1600px] space-y-6 p-4 text-[#121C2C] md:p-6">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <PageHeader
          title="Fatture vendita"
          description="Emetti, trasmetti al Sistema di Interscambio (SDI) e monitora gli incassi delle fatture."
        />

        <button
          type="button"
          onClick={exportInvoices}
          className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-md border border-[#D0D5E2] bg-white px-4 text-sm font-semibold text-[#121C2C] transition hover:bg-[#F0F3FF]"
        >
          <Download className="size-4" />
          Esporta
        </button>
      </div>

      {/* Intestazione e azioni */}
      <section className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            Archivio fatture di vendita
          </h2>
          <p className="mt-1 text-sm text-[#747686]">
            Elenco delle fatture importate e inserite manualmente.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            id="sales-invoice-unified-file"
            type="file"
            accept=".pdf,.xml,.xls,.xlsx,.xlsm,application/pdf,application/xml,text/xml,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            disabled={importBusy}
            onChange={(event) =>
              void importSelectedFile(
                event.target.files?.[0] ?? null,
              )
            }
          />

          <button
            type="button"
            disabled={importBusy}
            onClick={() =>
              document
                .getElementById("sales-invoice-unified-file")
                ?.click()
            }
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[#D0D5E2] bg-white px-3 text-sm font-medium transition hover:bg-[#F0F3FF] disabled:opacity-50"
          >
            <Upload className="size-4 text-[#0037B0]" />
            {importBusy ? "Importazione…" : "Importa fattura"}
          </button>

          <button
            type="button"
            onClick={() => setManualOpen(true)}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#0037B0] px-4 text-sm font-medium text-white transition hover:bg-[#002B8A]"
          >
            <Plus className="size-4" />
            Nuova fattura
          </button>
        </div>
      </section>

      {/* Messaggi */}
      {message && (
        <div
          role="status"
          className="rounded-md border border-[#99EFE5] bg-[#99EFE5]/20 p-3 text-sm text-[#006A63]"
        >
          {message}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}
            {/* Indicatori economici */}
      <section className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="flex flex-col justify-between gap-4 rounded-xl border border-[#D0D5E2] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[#2151DA]">
              Fatturato emesso
            </span>
            <ReceiptText className="size-5 text-[#2151DA]" />
          </div>
          <div>
            <p className="text-2xl font-semibold tabular-nums">
              {eur(totalGross)}
            </p>
            <p className="mt-2 text-xs text-[#747686]">
              {rows.length} fatture nel periodo attivo
            </p>
          </div>
        </article>

        <article className="flex flex-col justify-between gap-4 rounded-xl border border-[#D0D5E2] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[#D97707]">
              Da incassare
            </span>
            <Clock3 className="size-5 text-[#D97707]" />
          </div>
          <div>
            <p className="text-2xl font-semibold tabular-nums">
              {eur(outstandingTotal)}
            </p>
            <p className="mt-2 text-xs text-[#747686]">
              {unpaidInvoices.length} fatture
            </p>
          </div>
        </article>

        <article className="flex flex-col justify-between gap-4 rounded-xl border border-[#D0D5E2] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[#006A63]">
              Incassate
            </span>
            <Wallet className="size-5 text-[#006A63]" />
          </div>
          <div>
            <p className="text-2xl font-semibold tabular-nums">
              {eur(paidTotal)}
            </p>
            <p className="mt-2 text-xs text-[#747686]">
              {paidInvoices.length} fatture saldate
            </p>
          </div>
        </article>

        <article className="flex flex-col justify-between gap-4 rounded-xl border border-[#D0D5E2] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-red-600">
              Scadute
            </span>
            <Clock3 className="size-5 text-red-600" />
          </div>
          <div>
            <p className="text-2xl font-semibold tabular-nums">
              {eur(
                overdueInvoices.reduce(
                  (sum, row) => sum + getOutstandingAmount(row),
                  0,
                ),
              )}
            </p>
            <p className="mt-2 text-xs text-[#747686]">
              {overdueInvoices.length} fatture scadute
            </p>
          </div>
        </article>
      </section>

      {/* Archivio e filtri */}
      <section className="flex flex-col rounded-md border border-[#D0D5E2] bg-white">
        <div className="space-y-4 border-b border-[#D0D5E2] p-4">
          {/* Filtri rapidi */}
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Filtra fatture per stato"
            >
              {(
                [
                  ["all", "Tutte"],
                  ["sent", "Inviate SDI"],
                  ["paid", "Incassate"],
                  ["expired", "Scadute"],
                ] as [StatusFilter, string][]
              ).map(([key, label]) => {
                const active = statusFilter === key;

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStatusFilter(key)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "border-[#0037B0] bg-[#0037B0] text-white"
                        : "border-[#D0D5E2] bg-[#F0F3FF] text-[#434655] hover:bg-[#E7EEFF]"
                    }`}
                  >
                    {label} ({statusCounts[key]})
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex h-9 items-center justify-center gap-2 self-start rounded-md border border-[#D0D5E2] px-3 text-sm font-medium hover:bg-[#F0F3FF] lg:self-auto"
            >
              <RefreshCw className="size-4" />
              Aggiorna elenco
            </button>
          </div>

          {/* Ricerca, cliente e date */}
          <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-2 xl:grid-cols-12">
            <label className="space-y-1 xl:col-span-5">
              <span className="text-xs font-semibold text-[#747686]">
                Cerca fattura
              </span>

              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#747686]" />

                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Numero fattura, cliente o P.IVA..."
                  className={`${inputClass} pl-9`}
                />
              </div>
            </label>

            <label className="space-y-1 xl:col-span-3">
              <span className="text-xs font-semibold text-[#747686]">
                Cliente
              </span>

              <select
                value={customerFilter}
                onChange={(event) =>
                  setCustomerFilter(event.target.value)
                }
                className={inputClass}
              >
                <option value="">Tutti i clienti</option>

                {customers.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 xl:col-span-2">
              <span className="text-xs font-semibold text-[#747686]">
                Dal
              </span>

              <input
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)}
                className={inputClass}
              />
            </label>

            <label className="space-y-1 xl:col-span-2">
              <span className="text-xs font-semibold text-[#747686]">
                Al
              </span>

              <input
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.target.value)}
                className={inputClass}
              />
            </label>
          </div>
        </div>

        {/* Tabella fatture */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D0D5E2] px-4 py-3">
          <span className="text-xs font-medium text-[#747686]">
            {selectedInvoiceIds.length === 0
              ? "Nessuna fattura selezionata"
              : `${selectedInvoiceIds.length} fatture selezionate`}
          </span>

         
          {selectedInvoiceIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void deleteSelectedInvoices()}
                className="inline-flex items-center gap-2 rounded-md bg-[#BA1A1A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#941515] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 className="size-4" />
                Cancella {selectedInvoiceIds.length} fatture
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => setSelectedInvoiceIds([])}
                className="text-xs font-semibold text-[#0037B0] hover:underline disabled:opacity-50"
              >
                Annulla selezione
              </button>
            </div>
          )}

        </div>

         
          
            
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead className="border-b border-[#D0D5E2] bg-[#F0F3FF]">
                <tr>
                  <th className="w-10 py-3 pl-4 pr-2">
                    <input
                      type="checkbox"
                      aria-label="Seleziona tutte le fatture della pagina"
                      checked={allVisibleSelected}
                      onChange={togglePageSelection}
                      className="size-4 rounded border-[#747686] text-[#0037B0] focus:ring-[#0037B0]"
                    />
                  </th>

                  <th className="whitespace-nowrap px-2.5 py-3 text-[#434655]">
                    {sortHeader("invoice_number", "Numero fattura")}
                  </th>

                  <th className="whitespace-nowrap px-2.5 py-3 text-[#434655]">
                    {sortHeader("issue_date", "Data")}
                  </th>

                  <th className="whitespace-nowrap px-2.5 py-3 text-[#434655]">
                    {sortHeader("customer_name", "Cliente")}
                  </th>

                  <th className="whitespace-nowrap px-2.5 py-3 text-[#434655]">
                    Rif. Ordine / DDT
                  </th>

                  <th className="whitespace-nowrap px-2.5 py-3 text-right text-[#434655]">
                    {sortHeader("gross_amount", "Totale")}
                  </th>

                  <th className="whitespace-nowrap px-2.5 py-3 text-[#434655]">
                    {sortHeader("status", "Stato SDI / Incasso")}
                  </th>

                  <th className="whitespace-nowrap py-3 pl-2.5 pr-4 text-right text-[#434655]">
                    Azioni
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#D0D5E2]">
                {paginatedRows.map((invoice) => {
                  const linked = invoice.linked_movements.length > 0;
                  const statementReference =
                    invoice.statement_reconciliations?.[0]?.document_number;

                  return (
                    <tr
                      key={invoice.id}
                      onClick={() =>
                        navigate({
                          to: "/sales-invoices/$id",
                          params: { id: String(invoice.id) },
                        })
                      }
                      className="cursor-pointer transition-colors duration-150 hover:bg-[#F0F3FF]"
                    >
                      <td
                        className="py-3.5 pl-4 pr-2"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Seleziona fattura ${invoice.invoice_number}`}
                          checked={selectedInvoiceIds.includes(invoice.id)}
                          onChange={() => toggleInvoiceSelection(invoice.id)}
                          className="size-4 rounded border-[#747686] text-[#0037B0] focus:ring-[#0037B0]"
                        />
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5">
                        <span className="font-mono text-sm text-[#121C2C]">
                          {invoice.invoice_number}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5">
                        <span className="text-sm tabular-nums text-[#434655]">
                          {formatDate(invoice.issue_date)}
                        </span>
                      </td>

                      <td className="px-2.5 py-3.5">
                        <span className="text-sm text-[#121C2C]">
                          {invoice.customer_name}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5">
                        <span className="font-mono text-sm text-[#434655]">
                          {statementReference || "—"}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5 text-right">
                        <span className="text-base font-semibold tabular-nums text-[#121C2C]">
                          {eur(invoice.gross_amount)}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5">
                        <span
                          role="status"
                          className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${getStatusStyle(invoice.status)}`}
                        >
                          {getStatusLabel(invoice.status)}
                        </span>
                      </td>

                      <td
                        className="py-3.5 pl-2.5 pr-4"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1">
                          {!linked && (
                            <button
                              type="button"
                              title="Trova incassi da collegare"
                              aria-label={`Riconcilia fattura ${invoice.invoice_number}`}
                              onClick={() =>
                                setSelected(
                                  selected === invoice.id ? null : invoice.id,
                                )
                              }
                              className="inline-flex size-8 items-center justify-center rounded text-[#006A63] transition hover:bg-[#99EFE5]"
                            >
                              <Link2 className="size-5" />
                            </button>
                          )}

                          {linked &&
                            invoice.linked_movements.map((movement) => (
                              <div
                                key={movement.id}
                                className="flex items-center gap-1"
                              >
                                <button
                                  type="button"
                                  title={`Modifica incasso del ${formatDate(movement.booking_date)} · ${eur(movement.amount)}`}
                                  aria-label="Modifica incasso"
                                  onClick={() =>
                                    setEditMovement({ ...movement })
                                  }
                                  className="inline-flex size-8 items-center justify-center rounded text-[#0037B0] transition hover:bg-[#DCE1FF]"
                                >
                                  <PencilLine className="size-5" />
                                </button>

                                <button
                                  type="button"
                                  title={`Scollega incasso del ${formatDate(movement.booking_date)} · ${eur(movement.amount)}`}
                                  aria-label="Scollega incasso"
                                  disabled={busy}
                                  onClick={() =>
                                    void unlink(invoice.id, movement)
                                  }
                                  className="inline-flex size-8 items-center justify-center rounded text-[#BA1A1A] transition hover:bg-[#FFDAD6] disabled:opacity-50"
                                >
                                  <Unlink className="size-5" />
                                </button>
                              </div>
                            ))}

                          <button
                            type="button"
                            title={`Elimina fattura ${invoice.invoice_number}`}
                            aria-label={`Elimina fattura ${invoice.invoice_number}`}
                            disabled={busy}
                            onClick={() => void deleteInvoice(invoice)}
                            className="inline-flex size-8 items-center justify-center rounded text-[#BA1A1A] transition hover:bg-[#FFDAD6] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Trash2 className="size-5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {paginatedRows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-14 text-center">
                      <div className="mx-auto flex max-w-sm flex-col items-center gap-2">
                        <FileText className="size-9 text-[#A1ABC0]" />

                        <p className="font-semibold text-[#121C2C]">
                          Nessuna fattura trovata
                        </p>

                        <p className="text-sm text-[#747686]">
                          Modifica i filtri di ricerca oppure importa una nuova fattura.
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

        {/* Paginazione */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D0D5E2] px-4 py-3">
          <span className="text-xs text-[#747686]">
            {sortedRows.length === 0
              ? "Nessuna fattura visualizzata"
              : `Visualizzate ${
                  (page - 1) * pageSize + 1
                }–${Math.min(
                  page * pageSize,
                  sortedRows.length,
                )} di ${sortedRows.length} fatture`}
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() =>
                setPage((value) => Math.max(1, value - 1))
              }
              className="rounded-md border border-[#D0D5E2] px-3 py-1.5 text-xs font-medium transition hover:bg-[#F0F3FF] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Precedente
            </button>

            {Array.from(
              { length: totalPages },
              (_, index) => index + 1,
            )
              .filter(
                (number) =>
                  number === 1 ||
                  number === totalPages ||
                  Math.abs(number - page) <= 1,
              )
              .map((number, index, visiblePages) => (
                <span key={number} className="contents">
                  {index > 0 &&
                    number - visiblePages[index - 1] > 1 && (
                      <span className="px-1 text-xs text-[#747686]">
                        …
                      </span>
                    )}

                  <button
                    type="button"
                    onClick={() => setPage(number)}
                    className={`min-w-8 rounded-md border px-2.5 py-1.5 text-xs font-semibold ${
                      page === number
                        ? "border-[#0037B0] bg-[#0037B0] text-white"
                        : "border-[#D0D5E2] bg-white text-[#434655] hover:bg-[#F0F3FF]"
                    }`}
                  >
                    {number}
                  </button>
                </span>
              ))}

            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() =>
                setPage((value) =>
                  Math.min(totalPages, value + 1),
                )
              }
              className="rounded-md border border-[#D0D5E2] px-3 py-1.5 text-xs font-medium transition hover:bg-[#F0F3FF] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Successiva
            </button>
          </div>
        </footer>
      </section>

      {/* Movimenti bancari candidati */}
      {selectedInvoice && (
        <section className="space-y-4 rounded-md border border-[#D0D5E2] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold">
                Movimenti bancari candidati
              </h3>

              <p className="mt-1 text-sm text-[#747686]">
                Fattura {selectedInvoice.invoice_number} ·{" "}
                {selectedInvoice.customer_name}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setSelected(null)}
              className="inline-flex items-center gap-1 rounded-md border border-[#D0D5E2] px-3 py-2 text-xs font-medium hover:bg-[#F0F3FF]"
            >
              <X className="size-3.5" />
              Chiudi proposte
            </button>
          </div>

          <p className="text-xs text-[#747686]">
            Le proposte sono suggerimenti basati su importo e controparte.
            Verifica i dati prima di collegare un incasso.
          </p>

          {candidates.length === 0 ? (
            <div className="rounded-md border border-dashed border-[#D0D5E2] p-6 text-center text-sm text-[#747686]">
              Nessun candidato individuato automaticamente.
            </div>
          ) : (
            <div className="divide-y divide-[#E7EAF1]">
              {candidates.map((candidate) => (
                <div
                  key={candidate.id}
                  className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {formatDate(candidate.booking_date)} ·{" "}
                      {eur(candidate.amount)}
                    </p>

                    <p className="mt-1 text-sm text-[#434655]">
                      {candidate.counterparty ||
                        "Controparte non rilevata"}
                    </p>

                    <p className="mt-1 truncate text-xs text-[#747686]">
                      {candidate.description}
                    </p>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {candidate.amount_match && (
                        <span className="rounded-full bg-[#99EFE5]/40 px-2.5 py-1 text-xs font-medium text-[#006A63]">
                          Importo corrispondente
                        </span>
                      )}

                      {candidate.counterparty_match && (
                        <span className="rounded-full bg-[#DCE1FF] px-2.5 py-1 text-xs font-medium text-[#0037B0]">
                          Controparte simile
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={linking === candidate.id}
                    onClick={() =>
                      void link(selectedInvoice.id, candidate.id)
                    }
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-[#0037B0] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#002B8A] disabled:opacity-50"
                  >
                    <Link2 className="size-4" />
                    {linking === candidate.id
                      ? "Collegamento…"
                      : "Collega incasso"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Inserimento manuale */}
      {manualOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#121C2C]/50"
          onClick={() => setManualOpen(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Inserimento manuale fattura"
            onClick={(event) => event.stopPropagation()}
            className="absolute right-0 top-0 h-full w-full max-w-xl overflow-y-auto border-l border-[#D0D5E2] bg-white p-6 shadow-xl"
          >
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-semibold">
                  Nuova fattura
                </h2>

                <p className="mt-1 text-sm text-[#747686]">
                  Inserimento manuale dei dati della fattura.
                </p>
              </div>

              <button
                type="button"
                aria-label="Chiudi"
                onClick={() => setManualOpen(false)}
                className="rounded-md p-2 hover:bg-[#F0F3FF]"
              >
                <X className="size-5" />
              </button>
            </div>

            <form onSubmit={manualInvoice} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                                <label className="space-y-1.5 text-sm">
                  <span className="font-medium">Numero fattura</span>

                  <input
                    required
                    value={number}
                    onChange={(event) =>
                      setNumber(event.target.value)
                    }
                    className={inputClass}
                  />
                </label>

                <label className="space-y-1.5 text-sm">
                  <span className="font-medium">Data fattura</span>

                  <input
                    required
                    type="date"
                    value={date}
                    onChange={(event) =>
                      setDate(event.target.value)
                    }
                    className={inputClass}
                  />
                </label>

                <label className="space-y-1.5 text-sm sm:col-span-2">
                  <span className="font-medium">
                    Cliente / destinatario
                  </span>

                  <input
                    required
                    value={customer}
                    onChange={(event) =>
                      setCustomer(event.target.value)
                    }
                    className={inputClass}
                  />
                </label>

                <label className="space-y-1.5 text-sm sm:col-span-2">
                  <span className="font-medium">
                    Partita IVA cliente
                  </span>

                  <input
                    value={vat}
                    onChange={(event) =>
                      setVat(event.target.value)
                    }
                    className={inputClass}
                  />
                </label>

                <label className="space-y-1.5 text-sm">
                  <span className="font-medium">Imponibile (€)</span>

                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={net}
                    onChange={(event) =>
                      setNet(event.target.value)
                    }
                    className={inputClass}
                  />
                </label>

                <label className="space-y-1.5 text-sm">
                  <span className="font-medium">IVA (€)</span>

                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={tax}
                    onChange={(event) =>
                      setTax(event.target.value)
                    }
                    className={inputClass}
                  />
                </label>

                <label className="space-y-1.5 text-sm sm:col-span-2">
                  <span className="font-medium">
                    Totale fattura (€)
                  </span>

                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={gross}
                    onChange={(event) =>
                      setGross(event.target.value)
                    }
                    className={inputClass}
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 border-t border-[#D0D5E2] pt-5">
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="rounded-md border border-[#D0D5E2] px-4 py-2 text-sm font-medium hover:bg-[#F0F3FF]"
                >
                  Annulla
                </button>

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-md bg-[#0037B0] px-4 py-2 text-sm font-medium text-white hover:bg-[#002B8A] disabled:opacity-50"
                >
                  <Save className="size-4" />
                  {busy ? "Salvataggio…" : "Salva fattura"}
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}

      {/* Modifica movimento bancario */}
      {editMovement && (
        <div
          className="fixed inset-0 z-50 bg-[#121C2C]/50"
          onClick={() => setEditMovement(null)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Modifica incasso"
            onClick={(event) => event.stopPropagation()}
            className="absolute right-0 top-0 h-full w-full max-w-lg overflow-y-auto border-l border-[#D0D5E2] bg-white p-6 shadow-xl"
          >
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-semibold">
                  Modifica incasso
                </h2>

                <p className="mt-1 text-sm text-[#747686]">
                  Modifica i dati del movimento bancario collegato.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setEditMovement(null)}
                className="rounded-md p-2 hover:bg-[#F0F3FF]"
              >
                <X className="size-5" />
              </button>
            </div>

            <form onSubmit={saveMovement} className="space-y-4">
              <label className="block space-y-1.5 text-sm">
                <span className="font-medium">Data contabile</span>

                <input
                  required
                  type="date"
                  value={editMovement.booking_date}
                  onChange={(event) =>
                    setEditMovement({
                      ...editMovement,
                      booking_date: event.target.value,
                    })
                  }
                  className={inputClass}
                />
              </label>

              <label className="block space-y-1.5 text-sm">
                <span className="font-medium">Importo (€)</span>

                <input
                  required
                  type="number"
                  step="0.01"
                  value={editMovement.amount}
                  onChange={(event) =>
                    setEditMovement({
                      ...editMovement,
                      amount: Number(event.target.value),
                    })
                  }
                  className={inputClass}
                />
              </label>

              <label className="block space-y-1.5 text-sm">
                <span className="font-medium">Controparte</span>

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
              </label>

              <label className="block space-y-1.5 text-sm">
                <span className="font-medium">
                  Causale / descrizione
                </span>

                <textarea
                  required
                  value={editMovement.description}
                  onChange={(event) =>
                    setEditMovement({
                      ...editMovement,
                      description: event.target.value,
                    })
                  }
                  className="block min-h-28 w-full rounded-md border border-[#D0D5E2] bg-white p-3 text-sm outline-none focus:border-[#0037B0] focus:ring-2 focus:ring-[#0037B0]/10"
                />
              </label>

              <p className="rounded-md bg-amber-50 p-3 text-xs text-amber-800">
                La modifica aggiorna il movimento nell'archivio bancario,
                non soltanto il collegamento alla fattura.
              </p>

              <div className="flex justify-end gap-2 border-t border-[#D0D5E2] pt-5">
                <button
                  type="button"
                  onClick={() => setEditMovement(null)}
                  className="rounded-md border border-[#D0D5E2] px-4 py-2 text-sm font-medium hover:bg-[#F0F3FF]"
                >
                  Annulla
                </button>

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-md bg-[#0037B0] px-4 py-2 text-sm font-medium text-white hover:bg-[#002B8A] disabled:opacity-50"
                >
                  <Save className="size-4" />
                  {busy ? "Salvataggio…" : "Salva modifiche"}
                </button>
              </div>
            </form>
          </aside>
        </div>
      )}
    </main>
  );
}
