
import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FileUp,
  Search,
  Truck,
  Download,
  Upload,
  X,
  Archive,
  Pencil,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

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

const statusLabel: Record<string, string> = {
  NON_COLLEGATO: "Non collegato",
  PARZIALMENTE_COLLEGATO: "Parzialmente collegato",
  COLLEGATO: "Collegato",
};

function DDTsPage() {
  const qc = useQueryClient();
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
  const [targetDdtId, setTargetDdtId] = useState<number | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<{
    id: number;
    ddt_number: string;
  } | null>(null);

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

  return (
    <div className="space-y-6">
      <PageHeader
        title="DDT"
        subtitle="Bolle di consegna collegate agli ordini cliente."
        actions={
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() =>
                apiDownload("/api/exports/ddts", { format: "xlsx" })
              }
            >
              <Download className="size-4" />
              Excel
            </Button>

            <Button
              variant="outline"
              size="icon"
              title="Importa DDT"
              aria-label="Importa DDT"
              onClick={() => setImportOpen(true)}
            >
              <Upload className="size-4" />
            </Button>

            <input
              ref={input}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];

                if (f) upload.mutate(f);

                e.currentTarget.value = "";
              }}
            />
          </div>
        }
      />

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
            className="absolute right-0 top-0 h-full w-full max-w-xl overflow-y-auto border-l bg-background p-5 shadow-xl"
          >
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">Importa DDT</h2>
                <p className="text-sm text-muted-foreground">
                  Carica un PDF oppure più PDF / un archivio ZIP.
                </p>
              </div>

              <button
                aria-label="Chiudi"
                onClick={() => setImportOpen(false)}
                className="rounded-md p-2 hover:bg-muted"
              >
                <X className="size-5" />
              </button>
            </div>

            {bulkError && (
              <p
                role="alert"
                className="mb-3 rounded-md border border-destructive/40 p-3 text-sm text-destructive"
              >
                {bulkError}
              </p>
            )}

            {bulkResult && (
              <div className="mb-3 rounded-lg border bg-card p-4">
                <div className="font-semibold">
                  Riepilogo importazione DDT
                </div>

                <p className="mt-1 text-sm">{bulkResult.message}</p>

                <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <strong>{bulkResult.success}</strong>
                    <div className="text-muted-foreground">Importati</div>
                  </div>

                  <div>
                    <strong>{bulkResult.duplicates}</strong>
                    <div className="text-muted-foreground">Duplicati</div>
                  </div>

                  <div>
                    <strong>{bulkResult.errors}</strong>
                    <div className="text-muted-foreground">Errori</div>
                  </div>
                </div>

                <div className="mt-3 space-y-2 border-t pt-3">
                  {bulkResult.items.map((x, i) => (
                    <div key={`${x.file}-${i}`} className="text-sm">
                      <div className="font-medium">
                        {x.file} · {x.status}
                        {x.ddt_number ? ` · DDT ${x.ddt_number}` : ""}
                      </div>

                      <div className="text-muted-foreground">
                        {x.message}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <details className="group rounded-xl border bg-card">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 font-semibold [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <FileUp className="size-4" />
                    Importa un singolo PDF
                  </span>

                  <span className="text-muted-foreground transition-transform group-open:rotate-180">
                    ▾
                  </span>
                </summary>

                <div className="space-y-3 border-t p-4">
                  <p className="text-sm text-muted-foreground">
                    Il PDF deve contenere testo selezionabile e i dati del
                    DDT riconoscibili.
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

              <details className="group rounded-xl border bg-card">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 font-semibold [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2">
                    <Archive className="size-4" />
                    Importazione multipla PDF / ZIP
                  </span>

                  <span className="text-muted-foreground transition-transform group-open:rotate-180">
                    ▾
                  </span>
                </summary>

                <div className="space-y-3 border-t p-4">
                  <p className="text-sm text-muted-foreground">
                    Seleziona più PDF insieme oppure un file ZIP contenente
                    i PDF dei DDT.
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

                  <p className="text-xs text-muted-foreground">
                    {bulkFiles.length
                      ? `${bulkFiles.length} file selezionati`
                      : "Nessun file selezionato"}
                  </p>

                  <Button
                    disabled={!bulkFiles.length || bulkBusy}
                    onClick={() => void importBulk()}
                  >
                    {bulkBusy
                      ? "Importazione in corso…"
                      : "Importa file selezionati"}
                  </Button>
                </div>
              </details>
            </div>
          </aside>
        </div>
      )}

      <Card>
        <CardContent className="grid gap-3 p-4 md:grid-cols-[1.5fr_1fr_1fr_1fr_auto]">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />

            <Input
              className="pl-9"
              placeholder="Cerca DDT, cliente o ordine..."
              value={draft.search ?? ""}
              onChange={(e) =>
                setDraft({ ...draft, search: e.target.value })
              }
            />
          </div>

          <select
            className="h-10 rounded-md border bg-background px-3 text-sm"
            value={draft.customerId ?? ""}
            onChange={(e) =>
              setDraft({
                ...draft,
                customerId: e.target.value || undefined,
              })
            }
          >
            <option value="">Tutti i clienti</option>

            {(customers.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2">
            <Input
              type="date"
              value={draft.from ?? ""}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  from: e.target.value || undefined,
                })
              }
            />

            <Input
              type="date"
              value={draft.to ?? ""}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  to: e.target.value || undefined,
                })
              }
            />
          </div>

          <select
            className="h-10 rounded-md border bg-background px-3 text-sm"
            value={draft.status ?? ""}
            onChange={(e) =>
              setDraft({
                ...draft,
                status: e.target.value || undefined,
              })
            }
          >
            <option value="">Tutti gli stati</option>
            <option value="NON_COLLEGATO">Non collegato</option>
            <option value="PARZIALMENTE_COLLEGATO">Parziale</option>
            <option value="COLLEGATO">Collegato</option>
          </select>

          <div className="flex gap-2">
            <Button onClick={() => setFilters(draft)}>Applica</Button>

            <Button
              variant="ghost"
              onClick={() => {
                setDraft({});
                setFilters({});
              }}
            >
              Reset
            </Button>
          </div>
        </CardContent>
      </Card>

      {q.isError ? (
        <Card>
          <CardContent className="py-10 text-center text-destructive">
            Impossibile caricare i DDT.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {q.isLoading ? (
            <p className="text-sm text-muted-foreground">Caricamento…</p>
          ) : (
            (q.data ?? []).map((d) => (
              <Card
                id={`ddt-row-${d.id}`}
                key={d.id}
                className={`transition-colors hover:bg-muted/20 ${
                  targetDdtId === d.id
                    ? "border-amber-500 bg-amber-50 ring-2 ring-amber-500"
                    : ""
                }`}
              >
                <CardContent className="flex flex-col gap-4 p-4 md:flex-row md:items-center">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <Truck className="size-5" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`/ddts/${d.id}`}
                        className="font-semibold hover:underline"
                      >
                        DDT {d.ddt_number}
                      </a>

                      <Badge variant="outline">
                        {statusLabel[d.status] ?? d.status}
                      </Badge>
                    </div>

                    <div className="mt-1 text-sm text-muted-foreground">
                      {formatDate(d.ddt_date)} ·{" "}
                      {d.customer_name ?? "Cliente non riconosciuto"}
                    </div>

                    <div className="mt-1 text-xs text-muted-foreground">
                      {d.order_number
                        ? `Ordine ${d.order_number}`
                        : d.order_reference
                          ? `Riferimento ${d.order_reference}`
                          : "Nessun ordine collegato"}{" "}
                      · {d.line_count} righe
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 md:justify-end">
                    <div className="text-right">
                      <div className="font-semibold">
                        {formatNumber(d.quantity)} PZ
                      </div>

                      <div className="text-xs text-muted-foreground">
                        quantità DDT
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title={`Modifica DDT ${d.ddt_number}`}
                        aria-label={`Modifica DDT ${d.ddt_number}`}
                        onClick={() => openEdit(d.id)}
                        className="text-[#434655] hover:bg-[#E7EEFF]"
                      >
                        <Pencil className="size-4" />
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title={`Elimina DDT ${d.ddt_number}`}
                        aria-label={`Elimina DDT ${d.ddt_number}`}
                        onClick={() =>
                          setDeleteTarget({
                            id: d.id,
                            ddt_number: d.ddt_number,
                          })
                        }
                        className="text-[#BA1A1A] hover:bg-[#FFDAD6]"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))
          )}

          {!q.isLoading && (q.data ?? []).length === 0 && (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                Nessun DDT trovato.
              </CardContent>
            </Card>
          )}
        </div>
      )}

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
              Il DDT{" "}
              <strong>{deleteTarget?.ddt_number}</strong> verrà eliminato
              definitivamente. Se è collegato a un ordine, le quantità
              consegnate verranno ricalcolate. L'operazione non può essere
              annullata.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {remove.isError && (
            <p className="text-sm text-destructive">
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
    </div>
  );
}
