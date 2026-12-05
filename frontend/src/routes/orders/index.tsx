
import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileUp,
  Package,
  ReceiptText,
  RotateCcw,
  Search,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { ExportMenu } from "@/components/app/export-menu";
import { SearchInput } from "@/components/app/search-input";
import { DateRangeFilter } from "@/components/app/date-range-filter";
import { ComboboxFilter } from "@/components/app/combobox-filter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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

import { deleteOrder, getOrders } from "@/services/orders";
import { apiPostForm, postFilesInBatches, humanizeError } from "@/services/api";
import { getCustomers } from "@/services/customers";
import { formatCurrency, formatDate } from "@/lib/format";
import type { Order } from "@/types";

export const Route = createFileRoute("/orders/")({
  component: OrdersPage,
});

const PAGE_SIZE = 6;

function getStatusConfig(status?: string) {
  switch (status) {
    case "EVASO":
      return {
        label: "Evaso",
        className: "border-emerald-200 bg-emerald-50 text-emerald-700",
        dot: "bg-emerald-500",
      };
    case "PARZIALE":
      return {
        label: "Parzialmente evaso",
        className: "border-amber-200 bg-amber-50 text-amber-700",
        dot: "bg-amber-500",
      };
    default:
      return {
        label: "Da evadere",
        className: "border-rose-200 bg-rose-50 text-rose-700",
        dot: "bg-rose-500",
      };
  }
}

function OrdersPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [customerId, setCustomerId] = useState<string | undefined>();
  const [range, setRange] = useState<{ from?: string; to?: string }>({});
  const [activeTab, setActiveTab] = useState<"all" | "open" | "closed">("all");
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importMessage, setImportMessage] = useState("");
  const [importError, setImportError] = useState("");

  const customers = useQuery({
    queryKey: ["customers"],
    queryFn: () => getCustomers(),
    staleTime: 60_000,
  });

  const query = useQuery({
    queryKey: ["orders", search, customerId, range.from, range.to],
    queryFn: () =>
      getOrders({
        search,
        customerId,
        from: range.from,
        to: range.to,
      }),
    retry: false,
  });

  const remove = useMutation({
    mutationFn: (id: number) => deleteOrder(id),
    onSuccess: async () => {
      setDeleteTarget(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["customers"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]);
    },
  });

  async function handleOrderFiles(files: File[]) {
    if (!files.length) return;

    setImportBusy(true);
    setImportError("");
    setImportMessage("");

    try {
      if (
        files.length === 1 &&
        files[0].name.toLowerCase().endsWith(".xml")
      ) {
        const fd = new FormData();
        fd.append("file", files[0]);

        const result = await apiPostForm<{ order_number: string }>(
          "/api/imports/upload",
          fd,
        );

        setImportMessage(
          `Ordine ${result.order_number} importato correttamente.`,
        );
      } else {
        const result = await postFilesInBatches(
          "/api/imports/upload-multiple",
          files,
        );

        setImportMessage(result.message);
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["customers"] }),
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]);
    } catch (error) {
      setImportError(humanizeError(error));
    } finally {
      setImportBusy(false);
    }
  }

  const orders = query.data ?? [];

  const statistics = useMemo(() => {
    const total = orders.reduce(
      (sum, order) => sum + (order.total_amount ?? 0),
      0,
    );

    const openOrders = orders.filter((order) => order.status !== "EVASO");
    const closedOrders = orders.filter((order) => order.status === "EVASO");

    const openTotal = openOrders.reduce(
      (sum, order) => sum + (order.total_amount ?? 0),
      0,
    );

    const closedTotal = closedOrders.reduce(
      (sum, order) => sum + (order.total_amount ?? 0),
      0,
    );

    return {
      total,
      count: orders.length,
      openCount: openOrders.length,
      openTotal,
      closedCount: closedOrders.length,
      closedTotal,
      average: orders.length ? total / orders.length : 0,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    if (activeTab === "open") {
      return orders.filter((order) => order.status !== "EVASO");
    }

    if (activeTab === "closed") {
      return orders.filter((order) => order.status === "EVASO");
    }

    return orders;
  }, [orders, activeTab]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  const visibleOrders = filteredOrders.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const hasFilters = Boolean(
    search || customerId || range.from || range.to,
  );

  function resetFilters() {
    setSearch("");
    setCustomerId(undefined);
    setRange({});
    setActiveTab("all");
    setPage(1);
  }

  function changeTab(tab: "all" | "open" | "closed") {
    setActiveTab(tab);
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ordini Clienti"
        subtitle="Consulta, filtra e trasforma in DDT o fattura gli ordini Peppol importati."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportMenu
              path="/api/exports/orders"
              params={{
                search,
                customer_id: customerId,
                date_from: range.from,
                date_to: range.to,
              }}
            />

            <Button
              disabled={importBusy}
              onClick={() =>
                document.getElementById("orders-import-input")?.click()
              }
              className="gap-2"
            >
              <FileUp className="size-4" />
              {importBusy ? "Importazione…" : "Importa XML / ZIP"}
            </Button>
          </div>
        }
      />

      <input
        id="orders-import-input"
        type="file"
        accept=".xml,.zip,application/zip,application/xml,text/xml"
        multiple
        className="hidden"
        disabled={importBusy}
        onChange={(event) => {
          void handleOrderFiles(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />

      {importMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <span>{importMessage}</span>
          <button
            type="button"
            onClick={() => setImportMessage("")}
            aria-label="Chiudi messaggio"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {importError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <span>{importError}</span>
          <button
            type="button"
            onClick={() => setImportError("")}
            aria-label="Chiudi messaggio"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="rounded-md shadow-none">
          <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-muted-foreground">
                Totale ordini
              </span>
              <ReceiptText className="size-5 text-muted-foreground" />
            </div>

            <div>
              <div className="text-2xl font-semibold tracking-tight">
                {formatCurrency(statistics.total)}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {statistics.count}{" "}
                {statistics.count === 1 ? "ordine" : "ordini"} secondo i filtri
                attivi
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-md shadow-none">
          <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-muted-foreground">
                Da evadere
              </span>
              <Clock3 className="size-5 text-amber-600" />
            </div>

            <div>
              <div className="text-2xl font-semibold tracking-tight">
                {statistics.openCount}{" "}
                {statistics.openCount === 1 ? "ordine" : "ordini"}
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-sm font-medium">
                  {formatCurrency(statistics.openTotal)}
                </span>
                <span className="text-xs text-muted-foreground">
                  {statistics.total > 0
                    ? `${((statistics.openTotal / statistics.total) * 100).toFixed(1).replace(".", ",")}% del valore`
                    : "0% del valore"}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-md shadow-none">
          <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-muted-foreground">
                Ordini evasi
              </span>
              <CheckCircle2 className="size-5 text-emerald-600" />
            </div>

            <div>
              <div className="text-2xl font-semibold tracking-tight">
                {statistics.closedCount}{" "}
                {statistics.closedCount === 1 ? "ordine" : "ordini"}
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                {formatCurrency(statistics.closedTotal)}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-md shadow-none">
          <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-muted-foreground">
                Valore medio
              </span>
              <TrendingUp className="size-5 text-muted-foreground" />
            </div>

            <div>
              <div className="text-2xl font-semibold tracking-tight">
                {formatCurrency(statistics.average)}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Valore medio per ordine visualizzato
              </p>
            </div>
          </CardContent>
        </Card>
      </section>

      <Card className="overflow-hidden rounded-md shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => changeTab("all")}
              className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                activeTab === "all"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              Tutti ({orders.length})
            </button>

            <button
              type="button"
              onClick={() => changeTab("open")}
              className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                activeTab === "open"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              Da evadere ({statistics.openCount})
            </button>

            <button
              type="button"
              onClick={() => changeTab("closed")}
              className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                activeTab === "closed"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              Evasi ({statistics.closedCount})
            </button>
          </div>

          <div className="text-xs text-muted-foreground">
            {filteredOrders.length}{" "}
            {filteredOrders.length === 1 ? "ordine" : "ordini"} trovati
          </div>
        </div>

        <div className="border-b p-4">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(220px,1fr)_minmax(190px,240px)_minmax(260px,auto)_auto] lg:items-end">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                Cerca ordine
              </label>
              <SearchInput
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  setPage(1);
                }}
                placeholder="Numero ordine, cliente o P.IVA…"
              />
            </div>

            <div className="space-y-1.5">
              <ComboboxFilter
                label="Cliente"
                placeholder="Tutti i clienti"
                searchPlaceholder="Cerca cliente…"
                value={customerId}
                onChange={(value) => {
                  setCustomerId(value);
                  setPage(1);
                }}
                options={(customers.data ?? []).map((customer) => ({
                  value: String(customer.id),
                  label: customer.name,
                  hint: customer.vat_number ?? undefined,
                }))}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <CalendarDays className="size-3.5" />
                Periodo
              </div>
              <DateRangeFilter
                from={range.from}
                to={range.to}
                onChange={(value) => {
                  setRange(value);
                  setPage(1);
                }}
                idPrefix="orders"
              />
            </div>

            {hasFilters && (
              <Button
                variant="ghost"
                size="sm"
                className="gap-2"
                onClick={resetFilters}
              >
                <RotateCcw className="size-4" />
                Reset
              </Button>
            )}
          </div>
        </div>

        <CardContent className="p-0">
          {query.isLoading ? (
            <div className="px-5 py-16 text-center text-sm text-muted-foreground">
              Caricamento ordini…
            </div>
          ) : query.isError ? (
            <div className="flex flex-col items-center gap-3 px-5 py-16 text-center">
              <p className="text-sm text-destructive">
                Impossibile caricare gli ordini.
              </p>
              <Button variant="outline" size="sm" onClick={() => query.refetch()}>
                Riprova
              </Button>
            </div>
          ) : visibleOrders.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-5 py-16 text-center">
              <Package className="size-8 text-muted-foreground/50" />
              <p className="font-medium">Nessun ordine trovato</p>
              <p className="text-sm text-muted-foreground">
                Prova a modificare i filtri di ricerca.
              </p>
              {hasFilters && (
                <Button variant="outline" size="sm" onClick={resetFilters}>
                  Azzera filtri
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] border-collapse text-left text-sm">
                <thead className="bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3 font-medium">Numero ordine</th>
                    <th className="px-4 py-3 font-medium">Data</th>
                    <th className="px-4 py-3 font-medium">Cliente</th>
                    <th className="px-4 py-3 text-right font-medium">
                      Imponibile
                    </th>
                    <th className="px-4 py-3 text-right font-medium">IVA</th>
                    <th className="px-4 py-3 text-right font-medium">Totale</th>
                    <th className="px-4 py-3 font-medium">Stato</th>
                    <th className="px-5 py-3 text-right font-medium">Azioni</th>
                  </tr>
                </thead>

                <tbody>
                  {visibleOrders.map((order) => {
                    const status = getStatusConfig(order.status);

                    return (
                      <tr
                        key={order.id}
                        onClick={() =>
                          navigate({
                            to: "/orders/$id",
                            params: { id: String(order.id) },
                          })
                        }
                        className="cursor-pointer border-t transition-colors hover:bg-muted/30"
                      >
                        <td className="px-5 py-4">
                          <span className="font-semibold text-foreground">
                            {order.order_number}
                          </span>
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-muted-foreground">
                          {formatDate(order.order_date)}
                        </td>

                        <td className="max-w-[260px] px-4 py-4">
                          <div className="truncate font-medium">
                            {order.customer_name ?? "—"}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-right tabular-nums">
                          {formatCurrency(order.net_amount)}
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-right tabular-nums text-muted-foreground">
                          {formatCurrency(order.vat_amount)}
                        </td>

                        <td className="whitespace-nowrap px-4 py-4 text-right font-semibold tabular-nums">
                          {formatCurrency(order.total_amount)}
                        </td>

                        <td className="px-4 py-4">
                          <span
                            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${status.className}`}
                          >
                            <span
                              className={`size-1.5 rounded-full ${status.dot}`}
                            />
                            {status.label}
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          <div
                            className="flex items-center justify-end gap-1"
                            onClick={(event) => event.stopPropagation()}
                          >
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Apri dettaglio ordine"
                              onClick={() =>
                                navigate({
                                  to: "/orders/$id",
                                  params: { id: String(order.id) },
                                })
                              }
                            >
                              <ArrowUpRight className="size-4" />
                            </Button>

                            <Button
                              variant="ghost"
                              size="icon"
                              title="Elimina ordine"
                              className="text-destructive hover:text-destructive"
                              onClick={() => setDeleteTarget(order)}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {!query.isLoading && !query.isError && filteredOrders.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4">
              <p className="text-xs text-muted-foreground">
                Visualizzati{" "}
                {Math.min((currentPage - 1) * PAGE_SIZE + 1, filteredOrders.length)}
                –
                {Math.min(currentPage * PAGE_SIZE, filteredOrders.length)} di{" "}
                {filteredOrders.length} ordini
              </p>

              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  <ChevronLeft className="size-4" />
                  Precedente
                </Button>

                <span className="min-w-9 px-2 text-center text-sm font-medium tabular-nums">
                  {currentPage} / {totalPages}
                </span>

                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= totalPages}
                  onClick={() =>
                    setPage((value) => Math.min(totalPages, value + 1))
                  }
                >
                  Successiva
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminare questo ordine?</AlertDialogTitle>
            <AlertDialogDescription>
              L&apos;ordine{" "}
              <strong>{deleteTarget?.order_number}</strong> verrà eliminato dal
              database e non comparirà più nelle analisi. L&apos;XML originale
              non viene modificato.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {remove.isError && (
            <p className="text-sm text-destructive">
              {humanizeError(remove.error)}
            </p>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteTarget && remove.mutate(deleteTarget.id)}
            >
              {remove.isPending ? "Eliminazione…" : "Elimina ordine"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
