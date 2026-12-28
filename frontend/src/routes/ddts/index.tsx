import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FileUp,
  Search,
  Download,
  Upload,
  X,
  Archive,
  PencilLine,
  Trash2,
  Truck,
  ArrowUp,
  ArrowDown,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app/page-header";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import {
  getDDTs,
  uploadDDT,
  deleteDDT,
  type DDTFilters,
} from "@/services/ddts";

import {
  apiDownload,
  postFilesInBatches,
  humanizeError,
} from "@/services/api";

import { getCustomers } from "@/services/customers";
import { formatDate, formatNumber } from "@/lib/format";

export const Route = createFileRoute("/ddts/")({
  component: DDTsPage,
});

type SortKey =
  | "ddt_number"
  | "ddt_date"
  | "customer_name"
  | "order_number"
  | "line_count"
  | "quantity"
  | "status";

type StatusFilter =
  | "all"
  | "NON_COLLEGATO"
  | "PARZIALMENTE_COLLEGATO"
  | "COLLEGATO";

const statusLabel: Record<string, string> = {
  NON_COLLEGATO: "Non collegato",
  PARZIALMENTE_COLLEGATO: "Parzialmente collegato",
  COLLEGATO: "Collegato",
};

const inputClass =
  "h-10 w-full rounded-md border border-[#D0D5E2] bg-white px-3 text-sm text-[#121C2C] outline-none transition focus:border-[#0037B0] focus:ring-2 focus:ring-[#0037B0]/10";

function DDTsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [bulkFiles, setBulkFiles] = useState<File[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [bulkResult, setBulkResult] = useState<{
    total: number;
    success: number;
    duplicates: number;
    errors: number;
    items: {
      file: string;
      status: string;
      ddt_number?: string;
      message: string;
    }[];
    message: string;
  } | null>(null);

  const [bulkError, setBulkError] = useState("");

  const [filters, setFilters] = useState<DDTFilters>({});
  const [draft, setDraft] = useState<DDTFilters>({});
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [sortKey, setSortKey] = useState<SortKey>("ddt_date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [targetDdtId, setTargetDdtId] = useState<number | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<{
    id: number;
    ddt_number: string;
  } | null>(null);

  // Selezione multipla DDT
  const [selectedDdtIds, setSelectedDdtIds] = useState<number[]>([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState("");

  const q = useQuery({
    queryKey: ["ddts", filters],
    queryFn: () => getDDTs(filters),
    retry: false,
  });

  const customers = useQuery({
    queryKey: ["customers", "ddt-filter"],
    queryFn: () => getCustomers(),
    retry: false,
  });

  useEffect(() => {
    const id = Number(
      new URLSearchParams(window.location.search).get("ddtId"),
    );

    if (Number.isFinite(id) && id > 0) {
      setTargetDdtId(id);
      setFilters({});
      setDraft({});
    }
  }, []);

  useEffect(() => {
    if (targetDdtId && q.data?.some((d) => d.id === targetDdtId)) {
      window.setTimeout(() => {
        document
          .getElementById(`ddt-row-${targetDdtId}`)
          ?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
      }, 250);
    }
  }, [q.data, targetDdtId]);

  const upload = useMutation({
    mutationFn: (f: File) => uploadDDT(f),
    onSuccess: (r) => {
      toast.success(
        `DDT ${r.ddt_number} importato: ${r.line_count} righe caricate`,
      );

      qc.invalidateQueries({ queryKey: ["ddts"] });
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) => toast.error(humanizeError(e)),
  });

  const remove = useMutation({
    mutationFn: (id: number) => deleteDDT(id),
    onSuccess: async () => {
      const deletedNumber = deleteTarget?.ddt_number;

      setDeleteTarget(null);
      setSelectedDdtIds((current) =>
        current.filter((id) => id !== deleteTarget?.id),
      );

      await Promise.all([
        qc.invalidateQueries({ queryKey: ["ddts"] }),
        qc.invalidateQueries({ queryKey: ["orders"] }),
        qc.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);

      toast.success(
        `DDT ${deletedNumber ?? ""} eliminato correttamente.`,
      );
    },
    onError: (e) => {
      toast.error(humanizeError(e));
    },
  });

  // Seleziona o deseleziona un singolo DDT
  function toggleDdtSelection(id: number) {
    setSelectedDdtIds((current) =>
      current.includes(id)
        ? current.filter((selectedId) => selectedId !== id)
        : [...current, id],
    );
  }

  // Seleziona o deseleziona tutti i DDT della pagina corrente
  function togglePageSelection(checked: boolean) {
    const pageIds = paginatedRows.map((d) => d.id);

    setSelectedDdtIds((current) => {
      if (checked) {
        return Array.from(new Set([...current, ...pageIds]));
      }

      return current.filter((id) => !pageIds.includes(id));
    });
  }

  // Cancella tutti i DDT selezionati
  async function deleteSelectedDdts() {
    if (!selectedDdtIds.length || bulkDeleting) return;

    const idsToDelete = [...selectedDdtIds];
    const failedIds: number[] = [];
    let deletedCount = 0;
    let firstError: unknown = null;

    setBulkDeleting(true);
    setBulkDeleteError("");

    try {
      for (const id of idsToDelete) {
        try {
          await deleteDDT(id);
          deletedCount++;
        } catch (error) {
          failedIds.push(id);

          if (!firstError) {
            firstError = error;
          }
        }
      }

      await Promise.all([
        qc.invalidateQueries({ queryKey: ["ddts"] }),
        qc.invalidateQueries({ queryKey: ["orders"] }),
        qc.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);

      setSelectedDdtIds(failedIds);

      if (failedIds.length > 0) {
        const errorMessage = firstError
          ? humanizeError(firstError)
          : "Errore durante l'eliminazione.";

        setBulkDeleteError(
          `${deletedCount} DDT eliminati correttamente. ${failedIds.length} DDT non sono stati eliminati. ${errorMessage}`,
        );

        toast.error(
          `${deletedCount} DDT eliminati. ${failedIds.length} non eliminati.`,
        );
      } else {
        setBulkDeleteOpen(false);
        setBulkDeleteError("");

        toast.success(
          deletedCount === 1
            ? "DDT eliminato correttamente."
            : `${deletedCount} DDT eliminati correttamente.`,
        );
      }
    } catch (error) {
      setBulkDeleteError(humanizeError(error));
      toast.error(humanizeError(error));
    } finally {
      setBulkDeleting(false);
    }
  }

  async function importBulk() {
    if (!bulkFiles.length) return;

    setBulkBusy(true);
    setBulkError("");
    setBulkResult(null);

    try {
      const r = await postFilesInBatches(
        "/api/ddts/upload-multiple",
        bulkFiles,
      );

      setBulkResult(r);
      setBulkFiles([]);

      qc.invalidateQueries({ queryKey: ["ddts"] });
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });

      if (r.errors) {
        toast.warning(r.message);
      } else {
        toast.success(r.message);
      }
    } catch (e) {
      setBulkError(humanizeError(e));
    } finally {
      setBulkBusy(false);
    }
  }

  function openEdit(ddtId: number) {
    window.location.assign(`/ddts/${ddtId}?edit=1`);
  }

  function openDetail(ddtId: number) {
    navigate({
      to: "/ddts/$id",
      params: { id: String(ddtId) },
    });
  }

  function applyFilters() {
    setFilters({ ...draft });
    setPage(1);
  }

  function resetFilters() {
    setDraft({});
    setFilters({});
    setSearch("");
    setStatusFilter("all");
    setPage(1);
  }

  function changeSort(key: SortKey) {
    if (sortKey === key) {
      setSortDirection((current) =>
        current === "asc" ? "desc" : "asc",
      );
    } else {
      setSortKey(key);
      setSortDirection(key === "ddt_date" ? "desc" : "asc");
    }
    setPage(1);
  }

  function sortHeader(key: SortKey, label: string) {
    const active = sortKey === key;

    return (
      <button
        type="button"
        onClick={() => changeSort(key)}
        className="inline-flex items-center gap-1 whitespace-nowrap font-semibold transition hover:text-[#0037B0]"
      >
        {label}
        {active ? (
          sortDirection === "asc" ? (
            <ArrowUp className="size-3.5" />
          ) : (
            <ArrowDown className="size-3.5" />
          )
        ) : (
          <span className="w-3.5" />
        )}
      </button>
    );
  }

  const rows = q.data ?? [];

  const filteredRows = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase("it");

    return rows.filter((d) => {
      if (
        normalizedSearch &&
        ![
          d.ddt_number,
          d.customer_name,
          d.order_number,
          d.order_reference,
          d.source_filename,
        ]
          .filter(Boolean)
          .some((value) =>
            String(value).toLocaleLowerCase("it").includes(normalizedSearch),
          )
      ) {
        return false;
      }

      if (
        statusFilter !== "all" &&
        d.status !== statusFilter
      ) {
        return false;
      }

      return true;
    });
  }, [rows, search, statusFilter]);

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

  const allPageSelected =
    paginatedRows.length > 0 &&
    paginatedRows.every((d) => selectedDdtIds.includes(d.id));

  const statusCounts = {
    all: rows.length,
    NON_COLLEGATO: rows.filter(
      (d) => d.status === "NON_COLLEGATO",
    ).length,
    PARZIALMENTE_COLLEGATO: rows.filter(
      (d) => d.status === "PARZIALMENTE_COLLEGATO",
    ).length,
    COLLEGATO: rows.filter(
      (d) => d.status === "COLLEGATO",
    ).length,
  };

  function statusBadge(status: string) {
    const styles: Record<string, string> = {
      NON_COLLEGATO: "border-[#D0D5E2] bg-[#F0F3FF] text-[#434655]",
      PARZIALMENTE_COLLEGATO:
        "border-[#F2C078] bg-[#FFF4E5] text-[#985900]",
      COLLEGATO: "border-[#99EFE5] bg-[#E4F7F4] text-[#006A63]",
    };

    return (
      <span
        className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold ${
          styles[status] ??
          "border-[#D0D5E2] bg-white text-[#434655]"
        }`}
      >
        {statusLabel[status] ?? status}
      </span>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[1600px] space-y-6 p-4 text-[#121C2C] md:p-6">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <PageHeader
          title="DDT"
          description="Gestisci i documenti di trasporto e monitora i collegamenti con gli ordini cliente."
        />

        <button
          type="button"
          onClick={() =>
            apiDownload("/api/exports/ddts", { format: "xlsx" })
          }
          className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-md border border-[#D0D5E2] bg-white px-4 text-sm font-semibold text-[#121C2C] transition hover:bg-[#F0F3FF]"
        >
          <Download className="size-4" />
          Esporta Excel
        </button>
      </div>
            <section className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            Archivio DDT
          </h2>
          <p className="mt-1 text-sm text-[#747686]">
            Elenco dei documenti di trasporto importati.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            id="ddt-single-file"
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload.mutate(f);
              e.currentTarget.value = "";
            }}
          />

          <button
            type="button"
            disabled={upload.isPending}
            onClick={() => input.current?.click()}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[#D0D5E2] bg-white px-3 text-sm font-medium transition hover:bg-[#F0F3FF] disabled:opacity-50"
          >
            <Upload className="size-4 text-[#0037B0]" />
            {upload.isPending ? "Importazione…" : "Importa DDT"}
          </button>

          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#0037B0] px-4 text-sm font-medium text-white transition hover:bg-[#002B8A]"
          >
            <Archive className="size-4" />
            Importazione multipla
          </button>
        </div>
      </section>

      {importOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40"
          onClick={() => setImportOpen(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Importazione DDT"
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 top-0 h-full w-full max-w-xl overflow-y-auto border-l bg-white p-5 shadow-xl"
          >
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">Importa DDT</h2>
                <p className="text-sm text-[#747686]">
                  Carica un PDF oppure più PDF o un archivio ZIP.
                </p>
              </div>

              <button
                type="button"
                aria-label="Chiudi"
                onClick={() => setImportOpen(false)}
                className="rounded-md p-2 hover:bg-[#F0F3FF]"
              >
                <X className="size-5" />
              </button>
            </div>

            {bulkError && (
              <p
                role="alert"
                className="mb-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              >
                {bulkError}
              </p>
            )}

            {bulkResult && (
              <div className="mb-3 rounded-lg border border-[#D0D5E2] p-4">
                <div className="font-semibold">
                  Riepilogo importazione DDT
                </div>

                <p className="mt-1 text-sm">{bulkResult.message}</p>

                <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <strong>{bulkResult.success}</strong>
                    <div className="text-[#747686]">Importati</div>
                  </div>
                  <div>
                    <strong>{bulkResult.duplicates}</strong>
                    <div className="text-[#747686]">Duplicati</div>
                  </div>
                  <div>
                    <strong>{bulkResult.errors}</strong>
                    <div className="text-[#747686]">Errori</div>
                  </div>
                </div>

                <div className="mt-3 space-y-2 border-t pt-3">
                  {bulkResult.items.map((x, i) => (
                    <div key={`${x.file}-${i}`} className="text-sm">
                      <div className="font-medium">
                        {x.file} · {x.status}
                        {x.ddt_number ? ` · DDT ${x.ddt_number}` : ""}
                      </div>
                      <div className="text-[#747686]">{x.message}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <details className="group rounded-xl border border-[#D0D5E2]">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 font-semibold [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <FileUp className="size-4" />
                    Importa un singolo PDF
                  </span>
                  <span className="text-[#747686] transition-transform group-open:rotate-180">
                    ▾
                  </span>
                </summary>

                <div className="space-y-3 border-t p-4">
                  <p className="text-sm text-[#747686]">
                    Il PDF deve contenere testo selezionabile e i dati del DDT riconoscibili.
                  </p>

                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    className="block w-full text-sm"
                    onChange={(e) => {
                      const f = e.target.files?.[0];

                      if (f) {
                        upload.mutate(f);
                        setImportOpen(false);
                      }

                      e.currentTarget.value = "";
                    }}
                  />
                </div>
              </details>

              <details className="group rounded-xl border border-[#D0D5E2]" open>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 font-semibold [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <Archive className="size-4" />
                    Importazione multipla PDF / ZIP
                  </span>
                  <span className="text-[#747686] transition-transform group-open:rotate-180">
                    ▾
                  </span>
                </summary>

                <div className="space-y-3 border-t p-4">
                  <p className="text-sm text-[#747686]">
                    Seleziona più PDF insieme oppure un file ZIP contenente i PDF dei DDT.
                  </p>

                  <input
                    type="file"
                    multiple
                    accept=".pdf,.zip,application/pdf,application/zip"
                    onChange={(e) =>
                      setBulkFiles(Array.from(e.target.files ?? []))
                    }
                    className="block w-full text-sm"
                  />

                  <p className="text-xs text-[#747686]">
                    {bulkFiles.length
                      ? `${bulkFiles.length} file selezionati`
                      : "Nessun file selezionato"}
                  </p>

                  <button
                    type="button"
                    disabled={!bulkFiles.length || bulkBusy}
                    onClick={() => void importBulk()}
                    className="inline-flex h-10 items-center justify-center rounded-md bg-[#0037B0] px-4 text-sm font-semibold text-white transition hover:bg-[#002B8A] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {bulkBusy
                      ? "Importazione in corso…"
                      : "Importa file selezionati"}
                  </button>
                </div>
              </details>
            </div>
          </aside>
        </div>
      )}

      <section className="flex flex-col rounded-md border border-[#D0D5E2] bg-white">
        <div className="space-y-4 border-b border-[#D0D5E2] p-4">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Filtra DDT per stato"
            >
              {(
                [
                  ["all", "Tutti"],
                  ["NON_COLLEGATO", "Non collegati"],
                  ["PARZIALMENTE_COLLEGATO", "Parziali"],
                  ["COLLEGATO", "Collegati"],
                ] as [StatusFilter, string][]
              ).map(([key, label]) => {
                const active = statusFilter === key;

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setStatusFilter(key);
                      setPage(1);
                    }}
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
              onClick={() => void q.refetch()}
              className="inline-flex h-9 items-center justify-center gap-2 self-start rounded-md border border-[#D0D5E2] px-3 text-sm font-medium hover:bg-[#F0F3FF] lg:self-auto"
            >
              <RefreshCw className="size-4" />
              Aggiorna elenco
            </button>
          </div>

          <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-2 xl:grid-cols-12">
            <label className="space-y-1 xl:col-span-5">
              <span className="text-xs font-semibold text-[#747686]">
                Cerca DDT
              </span>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#747686]" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Numero DDT, cliente o ordine..."
                  className={`${inputClass} pl-9`}
                />
              </div>
            </label>

            <label className="space-y-1 xl:col-span-3">
              <span className="text-xs font-semibold text-[#747686]">
                Cliente
              </span>
              <select
                value={draft.customerId ?? ""}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    customerId: event.target.value || undefined,
                  })
                }
                className={inputClass}
              >
                <option value="">Tutti i clienti</option>
                {(customers.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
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
                value={draft.from ?? ""}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    from: event.target.value || undefined,
                  })
                }
                className={inputClass}
              />
            </label>

            <label className="space-y-1 xl:col-span-2">
              <span className="text-xs font-semibold text-[#747686]">
                Al
              </span>
              <input
                type="date"
                value={draft.to ?? ""}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    to: event.target.value || undefined,
                  })
                }
                className={inputClass}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={applyFilters}
              className="inline-flex h-9 items-center justify-center rounded-md bg-[#0037B0] px-4 text-sm font-semibold text-white transition hover:bg-[#002B8A]"
            >
              Applica filtri
            </button>

            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex h-9 items-center justify-center rounded-md border border-[#D0D5E2] bg-white px-4 text-sm font-medium text-[#434655] transition hover:bg-[#F0F3FF]"
            >
              Reset
            </button>
          </div>
        </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D0D5E2] px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-[#747686]">
              {filteredRows.length === 0
                ? "Nessun DDT"
                : `${filteredRows.length} DDT trovati`}
            </span>

            {selectedDdtIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setBulkDeleteError("");
                  setBulkDeleteOpen(true);
                }}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-[#BA1A1A] px-4 text-sm font-semibold text-white transition hover:bg-[#93000A]"
              >
                <Trash2 className="size-4" />
                Cancella {selectedDdtIds.length}
              </button>
            )}
          </div>

          <span className="text-xs text-[#747686]">
            Pagina {page} di {totalPages}
          </span>
        </div>

        {q.isError ? (
          <div className="px-4 py-14 text-center text-sm text-red-700">
            Impossibile caricare i DDT. Riprova ad aggiornare l'elenco.
          </div>
        ) : q.isLoading ? (
          <div className="px-4 py-14 text-center text-sm text-[#747686]">
            Caricamento DDT…
          </div>
        ) : (
          <>
            <div className="w-full overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="border-b border-[#D0D5E2] bg-[#F0F3FF]">
                  <tr>
                    <th className="w-10 px-3 py-3 text-center">
                      <input
                        type="checkbox"
                        aria-label="Seleziona tutti i DDT della pagina"
                        checked={allPageSelected}
                        disabled={paginatedRows.length === 0}
                        onChange={(event) =>
                          togglePageSelection(event.target.checked)
                        }
                        className="size-4 cursor-pointer accent-[#0037B0] disabled:cursor-not-allowed"
                      />
                    </th>

                    <th className="whitespace-nowrap px-4 py-3 text-xs text-[#434655]">
                      {sortHeader("ddt_number", "Numero DDT")}
                    </th>
                    <th className="whitespace-nowrap px-2.5 py-3 text-xs text-[#434655]">
                      {sortHeader("ddt_date", "Data")}
                    </th>
                    <th className="whitespace-nowrap px-2.5 py-3 text-xs text-[#434655]">
                      {sortHeader("customer_name", "Cliente")}
                    </th>
                    <th className="whitespace-nowrap px-2.5 py-3 text-xs text-[#434655]">
                      {sortHeader("order_number", "Ordine / Riferimento")}
                    </th>
                    <th className="whitespace-nowrap px-2.5 py-3 text-right text-xs text-[#434655]">
                      {sortHeader("line_count", "Righe")}
                    </th>
                    <th className="whitespace-nowrap px-2.5 py-3 text-right text-xs text-[#434655]">
                      {sortHeader("quantity", "Quantità")}
                    </th>
                    <th className="whitespace-nowrap px-2.5 py-3 text-xs text-[#434655]">
                      {sortHeader("status", "Stato")}
                    </th>
                    <th className="whitespace-nowrap py-3 pl-2.5 pr-4 text-right text-xs text-[#434655]">
                      Azioni
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[#D0D5E2]">
                  {paginatedRows.map((d) => (
                    <tr
                      id={`ddt-row-${d.id}`}
                      key={d.id}
                      onClick={() => openDetail(d.id)}
                      className={`cursor-pointer transition-colors duration-150 hover:bg-[#F0F3FF] ${
                        targetDdtId === d.id
                          ? "bg-amber-50 ring-1 ring-inset ring-amber-400"
                          : ""
                      } ${
                        selectedDdtIds.includes(d.id)
                          ? "bg-[#F0F3FF]"
                          : ""
                      }`}
                    >
                      <td
                        className="w-10 px-3 py-3.5 text-center"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Seleziona DDT ${d.ddt_number}`}
                          checked={selectedDdtIds.includes(d.id)}
                          onChange={() => toggleDdtSelection(d.id)}
                          className="size-4 cursor-pointer accent-[#0037B0]"
                        />
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span className="font-semibold text-[#0037B0]">
                          DDT {d.ddt_number}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5 text-sm text-[#434655]">
                        {formatDate(d.ddt_date)}
                      </td>

                      <td className="min-w-[180px] px-2.5 py-3.5 text-sm">
                        <span className="font-medium text-[#121C2C]">
                          {d.customer_name ?? "Cliente non riconosciuto"}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5 text-sm text-[#434655]">
                        {d.order_number
                          ? `Ordine ${d.order_number}`
                          : d.order_reference
                            ? d.order_reference
                            : "—"}
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5 text-right text-sm tabular-nums text-[#434655]">
                        {d.line_count}
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5 text-right text-sm font-medium tabular-nums text-[#121C2C]">
                        {formatNumber(d.quantity)}
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5">
                        {statusBadge(d.status)}
                      </td>

                      <td
                        className="whitespace-nowrap py-3.5 pl-2.5 pr-4"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            title={`Modifica DDT ${d.ddt_number}`}
                            aria-label={`Modifica DDT ${d.ddt_number}`}
                            onClick={() => openEdit(d.id)}
                            className="inline-flex size-8 items-center justify-center rounded text-[#0037B0] transition hover:bg-[#DCE1FF]"
                          >
                            <PencilLine className="size-5" />
                          </button>

                          <button
                            type="button"
                            title={`Elimina DDT ${d.ddt_number}`}
                            aria-label={`Elimina DDT ${d.ddt_number}`}
                            disabled={remove.isPending || bulkDeleting}
                            onClick={() =>
                              setDeleteTarget({
                                id: d.id,
                                ddt_number: d.ddt_number,
                              })
                            }
                            className="inline-flex size-8 items-center justify-center rounded text-[#BA1A1A] transition hover:bg-[#FFDAD6] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Trash2 className="size-5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}

                  {paginatedRows.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-14 text-center">
                        <div className="mx-auto flex max-w-sm flex-col items-center gap-2">
                          <Truck className="size-9 text-[#A1ABC0]" />
                          <p className="font-semibold text-[#121C2C]">
                            Nessun DDT trovato
                          </p>
                          <p className="text-sm text-[#747686]">
                            Modifica i filtri di ricerca oppure importa un nuovo DDT.
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D0D5E2] px-4 py-3">
              <span className="text-xs text-[#747686]">
                Visualizzati {paginatedRows.length} di {filteredRows.length} DDT
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  className="inline-flex h-8 items-center justify-center rounded-md border border-[#D0D5E2] px-3 text-xs font-medium transition hover:bg-[#F0F3FF] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Precedente
                </button>

                <span className="min-w-16 text-center text-xs tabular-nums text-[#434655]">
                  {page} / {totalPages}
                </span>

                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() =>
                    setPage((current) => Math.min(totalPages, current + 1))
                  }
                  className="inline-flex h-8 items-center justify-center rounded-md border border-[#D0D5E2] px-3 text-xs font-medium transition hover:bg-[#F0F3FF] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Successiva
                </button>
              </div>
            </div>
          </>
        )}
      </section>
            <AlertDialog
        open={bulkDeleteOpen}
        onOpenChange={(open) => {
          if (!bulkDeleting) {
            setBulkDeleteOpen(open);

            if (!open) {
              setBulkDeleteError("");
            }
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Eliminare i DDT selezionati?
            </AlertDialogTitle>

            <AlertDialogDescription>
              Stai per eliminare definitivamente{" "}
              <strong>{selectedDdtIds.length} DDT</strong>.
              Se i documenti sono collegati a degli ordini, le quantità
              consegnate verranno ricalcolate.
              L'operazione non può essere annullata.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {bulkDeleteError && (
            <p
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {bulkDeleteError}
            </p>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDeleting}>
              Annulla
            </AlertDialogCancel>

            <AlertDialogAction
              className="bg-[#BA1A1A] text-white hover:bg-[#93000A]"
              disabled={bulkDeleting || selectedDdtIds.length === 0}
              onClick={(event) => {
                event.preventDefault();
                void deleteSelectedDdts();
              }}
            >
              {bulkDeleting
                ? "Eliminazione in corso…"
                : `Elimina ${selectedDdtIds.length} DDT`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) {
            setDeleteTarget(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Eliminare questo DDT?
            </AlertDialogTitle>

            <AlertDialogDescription>
              Il DDT <strong>{deleteTarget?.ddt_number}</strong> verrà eliminato
              definitivamente. Se è collegato a un ordine, le quantità
              consegnate verranno ricalcolate. L'operazione non può essere
              annullata.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {remove.isError && (
            <p className="text-sm text-red-700">
              {humanizeError(remove.error)}
            </p>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              Annulla
            </AlertDialogCancel>

            <AlertDialogAction
              className="bg-[#BA1A1A] text-white hover:bg-[#93000A]"
              disabled={remove.isPending}
              onClick={() => {
                if (deleteTarget) {
                  remove.mutate(deleteTarget.id);
                }
              }}
            >
              {remove.isPending ? "Eliminazione…" : "Elimina DDT"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
