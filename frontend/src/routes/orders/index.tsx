import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, FileUp, Pencil, RotateCcw, Trash2, Upload, X, ReceiptText, FileSpreadsheet } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { ExportMenu } from "@/components/app/export-menu";
import { SearchInput } from "@/components/app/search-input";
import { DateRangeFilter } from "@/components/app/date-range-filter";
import { ComboboxFilter } from "@/components/app/combobox-filter";
import { DataTable, type DataTableColumn } from "@/components/app/data-table";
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
import { apiPostForm, postFilesInBatches } from "@/services/api";
import { getCustomers } from "@/services/customers";
import { formatCurrency, formatDate } from "@/lib/format";
import { humanizeError } from "@/services/api";
import type { Order } from "@/types";

export const Route = createFileRoute("/orders/")({ component: OrdersPage });

function OrdersPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [customerId, setCustomerId] = useState<string | undefined>();
  const [range, setRange] = useState<{ from?: string; to?: string }>({});
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);
  const [editTarget, setEditTarget] = useState<Order | null>(null);

  // Stato eliminazione multipla
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState("");

  const [importBusy, setImportBusy] = useState(false);
  const [importMessage, setImportMessage] = useState("");
  const [importError, setImportError] = useState("");

  const customers = useQuery({
    queryKey: ["customers"],
    queryFn: () => getCustomers(),
    staleTime: 60_000,
  });

  const customers = useQuery({ queryKey: ["customers"], queryFn: () => getCustomers(), staleTime: 60_000 });
  const query = useQuery({
    queryKey: ["orders", search, customerId, range.from, range.to],
    queryFn: () => getOrders({ search, customerId, from: range.from, to: range.to }),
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

  // Eliminazione multipla degli ordini selezionati.
  // Se un ordine non viene eliminato, resta selezionato per consentire
  // un nuovo tentativo senza perdere la selezione degli altri ordini.
  async function deleteSelectedOrders() {
    if (selectedOrders.length === 0 || bulkDeleting) return;

    const idsToDelete = [...selectedOrders];

    setBulkDeleting(true);
    setBulkDeleteError("");

    const failedIds: number[] = [];
    let firstError: unknown = null;

    try {
      for (const id of idsToDelete) {
        try {
          await deleteOrder(id);
        } catch (error) {
          failedIds.push(id);

          if (!firstError) {
            firstError = error;
          }
        }
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["customers"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]);

      if (failedIds.length > 0) {
        setSelectedOrders(failedIds);
        setBulkDeleteError(
          `${idsToDelete.length - failedIds.length} ordini eliminati correttamente. ${failedIds.length} non sono stati eliminati. ${firstError ? humanizeError(firstError) : "Riprova."}`,
        );
      } else {
        setSelectedOrders([]);
        setBulkDeleteOpen(false);
        setBulkDeleteError("");
      }
    } catch (error) {
      setBulkDeleteError(humanizeError(error));
    } finally {
      setBulkDeleting(false);
    }
  }

  async function handleOrderFiles(files: File[]) {
    if (!files.length) return;

    setImportBusy(true);
    setImportError("");
    setImportMessage("");

  async function importBulk(){if(!bulkFiles.length)return;setImportBusy(true);setImportError("");setImportMessage("");try{const r=await postFilesInBatches("/api/imports/upload-multiple",bulkFiles);setImportMessage(r.message);setBulkFiles([]);await Promise.all([queryClient.invalidateQueries({queryKey:["orders"]}),queryClient.invalidateQueries({queryKey:["dashboard"]}),queryClient.invalidateQueries({queryKey:["customers"]}),queryClient.invalidateQueries({queryKey:["products"]}),queryClient.invalidateQueries({queryKey:["analytics"]})])}catch(e){setImportError(humanizeError(e))}finally{setImportBusy(false)}}

  function getStatusConfig(status?: string) {
    switch (status) {
      case "EVASO":
        return { label: "Evaso", color: "bg-emerald-500", text: "text-emerald-500" };
      case "PARZIALE":
        return { label: "Parziale", color: "bg-amber-500", text: "text-amber-500" };
      case "DA_EVADERE":
      default:
        return { label: "Da evadere", color: "bg-red-500", text: "text-red-500" };
    }
  }

  const orders = query.data ?? [];

  const statistics = useMemo(() => {
    const total = orders.reduce(
      (sum, order) => sum + (order.total_amount ?? 0),
      0,
    );

    const openOrders = orders.filter(
      (order) => order.status !== "EVASO",
    );

    const closedOrders = orders.filter(
      (order) => order.status === "EVASO",
    );

    const openTotal = openOrders.reduce(
      (sum, order) => sum + (order.total_amount ?? 0),
      0,
    );

    const closedTotal = closedOrders.reduce(
      (sum, order) => sum + (order.total_amount ?? 0),
      0,
    );

    const customerCount = new Set(
      orders
        .map((order) => order.customer_id)
        .filter((id): id is number => id != null),
    ).size;

    return {
      total,
      count: orders.length,
      openCount: openOrders.length,
      openTotal,
      closedCount: closedOrders.length,
      closedTotal,
      average: orders.length ? total / orders.length : 0,
      customerCount,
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

  const totalPages = Math.max(
    1,
    Math.ceil(filteredOrders.length / PAGE_SIZE),
  );

  const currentPage = Math.min(page, totalPages);

  const visibleOrders = filteredOrders.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const selectedVisibleCount = visibleOrders.filter((order) =>
    selectedOrders.includes(order.id),
  ).length;

  const allVisibleSelected =
    visibleOrders.length > 0 &&
    selectedVisibleCount === visibleOrders.length;

  const hasFilters = Boolean(
    search || customerId || dateFrom || dateTo,
  );

  const percentageOpen =
    statistics.total > 0
      ? ((statistics.openTotal / statistics.total) * 100)
          .toFixed(1)
          .replace(".", ",")
      : "0,0";

  function changeTab(tab: OrderTab) {
    setActiveTab(tab);
    setPage(1);
    setSelectedOrders([]);
  }

  function toggleOrder(id: number) {
    setSelectedOrders((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  }
    function toggleVisibleOrders() {
    if (allVisibleSelected) {
      const visibleIds = visibleOrders.map((order) => order.id);

      setSelectedOrders((current) =>
        current.filter((id) => !visibleIds.includes(id)),
      );
    } else {
      setSelectedOrders((current) => [
        ...new Set([
          ...current,
          ...visibleOrders.map((order) => order.id),
        ]),
      ]);
    }
  }

  function openOrder(order: Order) {
    navigate({
      to: "/orders/$id",
      params: { id: String(order.id) },
    });
  }

  function updateSearch(value: string) {
    setSearch(value);
    setPage(1);
    setSelectedOrders([]);
  }

  function updateCustomer(value: string) {
    setCustomerId(value);
    setPage(1);
    setSelectedOrders([]);
  }

  function updateDateFrom(value: string) {
    setDateFrom(value);
    setPage(1);
    setSelectedOrders([]);
  }

  function updateDateTo(value: string) {
    setDateTo(value);
    setPage(1);
    setSelectedOrders([]);
  }

  const hasFilters = Boolean(search || customerId || range.from || range.to);

  return (
    <div className="space-y-6">
      <PageHeader title="Ordini Clienti" subtitle="Consulta, filtra e gestisci gli ordini Peppol importati nel sistema." actions={<ExportMenu path="/api/exports/orders" params={{search,customer_id:customerId,date_from:range.from,date_to:range.to}}/>} />
      <input id="orders-card-file" type="file" accept=".xml,.zip,application/zip,application/xml,text/xml" multiple className="hidden" disabled={importBusy} onChange={e=>void handleOrderFiles(Array.from(e.target.files??[]))}/>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <article className="rounded-xl border bg-card p-5"><div className="flex items-center gap-2 text-sm font-medium text-muted-foreground"><ReceiptText className="size-4"/>Totale ordini</div><div className="mt-3 text-3xl font-semibold tracking-tight">{formatCurrency((query.data??[]).reduce((sum,o)=>sum+(o.total_amount??0),0))}</div><p className="mt-2 text-sm text-muted-foreground">Somma degli ordini secondo i filtri attivi</p></article>
        <article className="rounded-xl border bg-card p-5"><div className="flex items-center gap-2 text-sm font-medium text-muted-foreground"><FileSpreadsheet className="size-4"/>Ordini visualizzati</div><div className="mt-3 text-3xl font-semibold tracking-tight">{(query.data??[]).length}</div><p className="mt-2 text-sm text-muted-foreground">Numero di ordini mostrati</p></article>
        <article className="rounded-xl border bg-card p-5"><div className="text-sm font-medium text-muted-foreground">Importa un Ordine</div><button type="button" disabled={importBusy} onClick={()=>document.getElementById("orders-card-file")?.click()} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground disabled:opacity-50"><FileUp className="size-4"/>{importBusy?"Importazione…":"Scegli file"}</button><p className="mt-2 text-xs text-muted-foreground">Seleziona un singolo XML, più file XML oppure un archivio ZIP con più ordini.</p></article>
      </section>
      {importMessage&&<p role="status" className="rounded-md bg-muted p-3 text-sm">{importMessage}</p>}{importError&&<p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">{importError}</p>}

      {importOpen&&<div className="fixed inset-0 z-50 bg-black/40" onClick={()=>setImportOpen(false)}><aside role="dialog" aria-modal="true" aria-label="Importazione ordini" onClick={e=>e.stopPropagation()} className="absolute right-0 top-0 h-full w-full max-w-xl overflow-y-auto border-l bg-background p-5 shadow-xl"><div className="mb-5 flex items-center justify-between"><div><h2 className="text-lg font-semibold">Importa ordini</h2><p className="text-sm text-muted-foreground">Importazione singola XML oppure massiva XML/ZIP, con le funzioni già presenti nella sezione Importazioni.</p></div><button aria-label="Chiudi" onClick={()=>setImportOpen(false)} className="rounded-md p-2 hover:bg-muted"><X className="size-5"/></button></div>{importError&&<p role="alert" className="mb-3 rounded-md border border-destructive/40 p-3 text-sm text-destructive">{importError}</p>}{importMessage&&<p role="status" className="mb-3 rounded-md bg-muted p-3 text-sm">{importMessage}</p>}<div className="space-y-3"><section className="rounded-xl border bg-card p-4 space-y-3"><h3 className="flex items-center gap-2 font-semibold"><FileUp className="size-4"/>Singolo XML</h3><input type="file" accept=".xml,text/xml,application/xml" onChange={e=>setSingleFile(e.target.files?.[0]??null)} className="block w-full text-sm"/><Button disabled={!singleFile||importBusy} onClick={()=>void importSingle()}>{importBusy?"Importazione…":"Importa ordine"}</Button></section><section className="rounded-xl border bg-card p-4 space-y-3"><h3 className="flex items-center gap-2 font-semibold"><Archive className="size-4"/>Importazione massiva XML / ZIP</h3><p className="text-sm text-muted-foreground">Seleziona più XML oppure un archivio ZIP contenente gli ordini.</p><input type="file" multiple accept=".xml,.zip,application/zip,application/xml,text/xml" onChange={e=>setBulkFiles(Array.from(e.target.files??[]))} className="block w-full text-sm"/><p className="text-xs text-muted-foreground">{bulkFiles.length?`${bulkFiles.length} file selezionati`:"Nessun file selezionato"}</p><Button disabled={!bulkFiles.length||importBusy} onClick={()=>void importBulk()}>{importBusy?"Importazione in corso…":"Importa file selezionati"}</Button></section></div></aside></div>}
      <Card>
        <CardContent className="flex flex-wrap items-end gap-4 py-4">
          <div className="min-w-[260px] flex-1">
            <SearchInput value={search} onChange={setSearch} placeholder="Cerca numero ordine, cliente o P.IVA…" />
          </div>
          <ComboboxFilter
            label="Cliente"
            placeholder="Tutti i clienti"
            searchPlaceholder="Cerca cliente…"
            value={customerId}
            onChange={setCustomerId}
            options={(customers.data ?? []).map((customer) => ({
              value: String(customer.id),
              label: customer.name,
              hint: customer.vat_number ?? undefined,
            }))}
          />
          <DateRangeFilter from={range.from} to={range.to} onChange={setRange} idPrefix="orders" />
          {hasFilters && (
            <Button
              variant="ghost"
              onClick={() => {
                setSearch("");
                setCustomerId(undefined);
                setRange({});
              }}
            >
              <RotateCcw className="size-4" /> Reset
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <DataTable
          columns={columns}
          rows={query.data}
          isLoading={query.isLoading}
          isError={query.isError}
          onRetry={() => query.refetch()}
          onRowClick={(o) => navigate({ to: "/orders/$id", params: { id: String(o.id) } })}
          emptyTitle="Nessun ordine trovato"
          getRowId={(o) => String(o.id)}
          defaultSortKey="date"
        />

        {importMessage && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded border border-[#99EFE5] bg-[#E4FAF6] px-4 py-3 text-sm text-[#00201D]"
          >
            <span>{importMessage}</span>
            <button
              type="button"
              onClick={() => setImportMessage("")}
              aria-label="Chiudi messaggio"
              className="rounded p-1 hover:bg-[#99EFE5]"
            >
              <MaterialIcon name="close" className="text-[18px]" />
            </button>
          </div>
        )}

        {importError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded border border-[#FFDAD6] bg-[#FFF0EE] px-4 py-3 text-sm text-[#93000A]"
          >
            <span>{importError}</span>
            <button
              type="button"
              onClick={() => setImportError("")}
              aria-label="Chiudi messaggio"
              className="rounded p-1 hover:bg-[#FFDAD6]"
            >
              <MaterialIcon name="close" className="text-[18px]" />
            </button>
          </div>
        )}

        {/* Quattro KPI */}

        <section
          aria-label="Riepilogo ordini clienti"
          className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <article className="flex h-full flex-col justify-between gap-4 rounded-md border border-[#D0D5E2] bg-white p-4">
            <header className="flex items-center justify-between gap-2">
              <span className="whitespace-nowrap text-[13px] font-semibold leading-[18px] tracking-[0.1px] text-[#0037B0]">
                Totale ordini
              </span>

              <MaterialIcon
                name="receipt_long"
                className="shrink-0 text-[22px] text-[#0037B0]"
              />
            </header>

            <div className="flex flex-col gap-1">
              <p className="text-[22px] font-semibold leading-7 tracking-[-0.2px] tabular-nums text-[#121C2C]">
                {formatCurrency(statistics.total)}
              </p>

              <p className="text-xs leading-4 tracking-[0.1px] tabular-nums text-[#434655]">
                {statistics.count}{" "}
                {statistics.count === 1 ? "ordine" : "ordini"} secondo i filtri
                attivi
              </p>
            </div>
          </article>

          <article className="flex h-full flex-col justify-between gap-4 rounded-md border border-[#D0D5E2] bg-white p-4">
            <header className="flex items-center justify-between gap-2">
              <span className="whitespace-nowrap text-[13px] font-semibold leading-[18px] tracking-[0.1px] text-[#6B3700]">
                Da evadere
              </span>

              <span className="inline-flex shrink-0 items-center rounded-full bg-[#FFDCC3] px-2 py-0.5">
                <span className="whitespace-nowrap text-[11px] font-medium leading-[14px] tracking-[0.2px] tabular-nums text-[#2F1500]">
                  {statistics.openCount}{" "}
                  {statistics.openCount === 1 ? "ordine" : "ordini"}
                </span>
              </span>
            </header>

            <div className="flex flex-col gap-1">
              <p className="text-[22px] font-semibold leading-7 tracking-[-0.2px] tabular-nums text-[#121C2C]">
                {formatCurrency(statistics.openTotal)}
              </p>

              <p className="text-xs leading-4 tracking-[0.1px] tabular-nums text-[#434655]">
                {percentageOpen}% del valore totale
              </p>
            </div>
          </article>

          <article className="flex h-full flex-col justify-between gap-4 rounded-md border border-[#D0D5E2] bg-white p-4">
            <header className="flex items-center justify-between gap-2">
              <span className="whitespace-nowrap text-[13px] font-semibold leading-[18px] tracking-[0.1px] text-[#006A63]">
                Ordini evasi
              </span>

              <span className="inline-flex shrink-0 items-center rounded-full bg-[#99EFE5] px-2 py-0.5">
                <span className="whitespace-nowrap text-[11px] font-medium leading-[14px] tracking-[0.2px] tabular-nums text-[#00201D]">
                  {statistics.closedCount}{" "}
                  {statistics.closedCount === 1 ? "ordine" : "ordini"}
                </span>
              </span>
            </header>

            <div className="flex flex-col gap-1">
              <p className="text-[22px] font-semibold leading-7 tracking-[-0.2px] tabular-nums text-[#121C2C]">
                {formatCurrency(statistics.closedTotal)}
              </p>

              <p className="text-xs leading-4 tracking-[0.1px] text-[#434655]">
                Completati e fatturati
              </p>
            </div>
          </article>

          <article className="flex h-full flex-col justify-between gap-4 rounded-md border border-[#D0D5E2] bg-white p-4">
            <header className="flex items-center justify-between gap-2">
              <span className="whitespace-nowrap text-[13px] font-semibold leading-[18px] tracking-[0.1px] text-[#434655]">
                Valore medio
              </span>

              <MaterialIcon
                name="analytics"
                className="shrink-0 text-[22px] text-[#434655]"
              />
            </header>

            <div className="flex flex-col gap-1">
              <p className="text-[22px] font-semibold leading-7 tracking-[-0.2px] tabular-nums text-[#121C2C]">
                {formatCurrency(statistics.average)}
              </p>

              <p className="text-xs leading-4 tracking-[0.1px] text-[#434655]">
                Su {statistics.customerCount}{" "}
                {statistics.customerCount === 1 ? "cliente" : "clienti"} attivi
                nei risultati
              </p>
            </div>
          </article>
        </section>
                {/* Barra stati, filtri e tabella */}

        <section className="flex flex-col rounded-md border border-[#D0D5E2] bg-white">
          {/* Schede stato e azione multipla */}

          <div className="flex flex-col gap-4 border-b border-[#D0D5E2] p-4">
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
              <div
                aria-label="Filtra per stato ordine"
                className="flex flex-wrap items-center gap-1.5"
                role="group"
              >
                <button
                  type="button"
                  onClick={() => changeTab("all")}
                  className={`rounded-full px-3 py-1.5 text-[13px] font-medium leading-[18px] tracking-[0.1px] tabular-nums transition duration-150 ${
                    activeTab === "all"
                      ? "bg-[#0037B0] text-white"
                      : "border border-[#D0D5E2] bg-[#F0F3FF] text-[#434655] hover:bg-[#E7EEFF]"
                  }`}
                >
                  Tutti ({orders.length})
                </button>

                <button
                  type="button"
                  onClick={() => changeTab("open")}
                  className={`rounded-full px-3 py-1.5 text-[13px] font-medium leading-[18px] tracking-[0.1px] tabular-nums transition duration-150 ${
                    activeTab === "open"
                      ? "bg-[#0037B0] text-white"
                      : "border border-[#D0D5E2] bg-[#F0F3FF] text-[#434655] hover:bg-[#E7EEFF]"
                  }`}
                >
                  Da evadere ({statistics.openCount})
                </button>

                <button
                  type="button"
                  onClick={() => changeTab("closed")}
                  className={`rounded-full px-3 py-1.5 text-[13px] font-medium leading-[18px] tracking-[0.1px] tabular-nums transition duration-150 ${
                    activeTab === "closed"
                      ? "bg-[#0037B0] text-white"
                      : "border border-[#D0D5E2] bg-[#F0F3FF] text-[#434655] hover:bg-[#E7EEFF]"
                  }`}
                >
                  Evasi ({statistics.closedCount})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs leading-4 tracking-[0.1px] text-[#434655]">
                  {selectedOrders.length === 0
                    ? "Nessun ordine selezionato"
                    : `${selectedOrders.length} ${
                        selectedOrders.length === 1
                          ? "ordine selezionato"
                          : "ordini selezionati"
                      }`}
                </span>

                <button
                  type="button"
                  disabled
                  title="La generazione DDT multipla non è ancora disponibile."
                  className="inline-flex items-center gap-1.5 rounded border border-[#D0D5E2] bg-[#F0F3FF] px-3 py-1.5 text-[13px] font-medium leading-[18px] text-[#121C2C] transition duration-150 hover:bg-[#E7EEFF]"
                >
                  <MaterialIcon
                    name="local_shipping"
                    className="text-[18px] text-[#0037B0]"
                  />
                  Genera DDT
                </button>

                {selectedOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setBulkDeleteError("");
                      setBulkDeleteOpen(true);
                    }}
                    disabled={bulkDeleting}
                    className="inline-flex items-center gap-1.5 rounded border border-[#BA1A1A] bg-[#BA1A1A] px-3 py-1.5 text-[13px] font-medium leading-[18px] text-white transition duration-150 hover:bg-[#93000A] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <MaterialIcon
                      name="delete"
                      className="text-[16px]"
                    />
                    Cancella {selectedOrders.length}
                  </button>
                )}
              </div>
            </div>

            {/* Ricerca, cliente e intervallo date */}

            <div className="grid grid-cols-1 items-end gap-2 md:grid-cols-12">
              <div className="md:col-span-5">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium leading-[14px] tracking-[0.2px] text-[#434655]">
                    Cerca ordine
                  </span>

                  <div className="relative flex items-center">
                    <MaterialIcon
                      className="pointer-events-none absolute left-3 text-[18px] text-[#434655]"
                      name="search"
                    />

                    <input
                      id="order-search"
                      type="search"
                      value={search}
                      onChange={(event) => updateSearch(event.target.value)}
                      placeholder="Numero ordine, cliente o P.IVA..."
                      className="h-[42px] w-full rounded border border-[#D0D5E2] bg-[#F0F3FF] py-2 pl-9 pr-3 text-sm leading-5 text-[#121C2C] outline-none placeholder:text-[#747686] focus:border-[#0037B0] focus-visible:ring-2 focus-visible:ring-[#0037B0]"
                    />
                  </div>
                </label>
              </div>

              <div className="md:col-span-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium leading-[14px] tracking-[0.2px] text-[#434655]">
                    Cliente
                  </span>

                  <select
                    aria-label="Filtra per cliente"
                    value={customerId}
                    onChange={(event) => updateCustomer(event.target.value)}
                    className="h-[42px] w-full rounded border border-[#D0D5E2] bg-[#F0F3FF] px-3 text-sm leading-5 text-[#121C2C] outline-none focus:border-[#0037B0] focus-visible:ring-2 focus-visible:ring-[#0037B0]"
                  >
                    <option value="">Tutti i clienti</option>

                    {(customers.data ?? []).map((customer) => (
                      <option key={customer.id} value={String(customer.id)}>
                        {customer.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="md:col-span-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium leading-[14px] tracking-[0.2px] text-[#434655]">
                    Dal
                  </span>

                  <input
                    aria-label="Data inizio"
                    type="date"
                    value={dateFrom}
                    onChange={(event) => updateDateFrom(event.target.value)}
                    className="h-[42px] w-full rounded border border-[#D0D5E2] bg-[#F0F3FF] px-3 text-sm leading-5 tabular-nums text-[#121C2C] outline-none focus:border-[#0037B0] focus-visible:ring-2 focus-visible:ring-[#0037B0]"
                  />
                </label>
              </div>

              <div className="md:col-span-2">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium leading-[14px] tracking-[0.2px] text-[#434655]">
                    Al
                  </span>

                  <input
                    aria-label="Data fine"
                    type="date"
                    value={dateTo}
                    onChange={(event) => updateDateTo(event.target.value)}
                    className="h-[42px] w-full rounded border border-[#D0D5E2] bg-[#F0F3FF] px-3 text-sm leading-5 tabular-nums text-[#121C2C] outline-none focus:border-[#0037B0] focus-visible:ring-2 focus-visible:ring-[#0037B0]"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Tabella ordini */}

          <div className="w-full overflow-x-auto">
            {query.isLoading ? (
              <div className="px-5 py-16 text-center text-sm text-[#434655]">
                Caricamento ordini...
              </div>
            ) : query.isError ? (
              <div className="flex flex-col items-center gap-3 px-5 py-16 text-center">
                <p className="text-sm text-[#BA1A1A]">
                  Impossibile caricare gli ordini.
                </p>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => query.refetch()}
                  className="rounded border border-[#D0D5E2] bg-[#F0F3FF] text-[#121C2C]"
                >
                  Riprova
                </Button>
              </div>
            ) : visibleOrders.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-5 py-16 text-center">
                <MaterialIcon
                  name="inventory_2"
                  className="text-[36px] text-[#747686]/50"
                />

                <p className="text-[15px] font-semibold leading-5 text-[#121C2C]">
                  Nessun ordine trovato
                </p>

                <p className="text-sm leading-5 text-[#434655]">
                  Prova a modificare i filtri di ricerca.
                </p>

                {hasFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setCustomerId("");
                      setDateFrom("");
                      setDateTo("");
                      setActiveTab("all");
                      setPage(1);
                      setSelectedOrders([]);
                    }}
                    className="mt-2 text-[13px] font-medium text-[#0037B0] hover:underline"
                  >
                    Azzera filtri
                  </button>
                )}
              </div>
            ) : (
              <table className="w-full min-w-[1100px] border-collapse text-left">
                <thead className="border-b border-[#D0D5E2] bg-[#F0F3FF]">
                  <tr>
                    <th className="w-10 py-3 pl-4 pr-2">
                      <input
                        id="select-all-orders"
                        type="checkbox"
                        aria-label="Seleziona tutti gli ordini"
                        checked={allVisibleSelected}
                        onChange={toggleVisibleOrders}
                        className="h-4 w-4 rounded border-[#747686] accent-[#0037B0] focus:ring-[#0037B0]"
                      />
                    </th>

                    <th className="whitespace-nowrap px-3 py-3 text-xs font-semibold leading-4 tracking-[0.1px] text-[#434655]">
                      Numero ordine
                    </th>

                    <th className="whitespace-nowrap px-3 py-3 text-xs font-semibold leading-4 tracking-[0.1px] text-[#434655]">
                      Data
                    </th>

                    <th className="px-3 py-3 text-xs font-semibold leading-4 tracking-[0.1px] text-[#434655]">
                      Cliente
                    </th>

                    <th className="whitespace-nowrap px-2.5 py-3 text-right text-xs font-semibold leading-4 tracking-[0.1px] text-[#434655]">
                      Imponibile
                    </th>

                    <th className="whitespace-nowrap px-2.5 py-3 text-right text-xs font-semibold leading-4 tracking-[0.1px] text-[#434655]">
                      IVA
                    </th>

                    <th className="whitespace-nowrap px-2.5 py-3 text-right text-xs font-semibold leading-4 tracking-[0.1px] text-[#434655]">
                      Totale
                    </th>

                    <th className="whitespace-nowrap px-3 py-3 text-xs font-semibold leading-4 tracking-[0.1px] text-[#434655]">
                      Stato
                    </th>

                    <th className="whitespace-nowrap py-3 pl-3 pr-4 text-right text-xs font-semibold leading-4 tracking-[0.1px] text-[#434655]">
                      Azioni
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[#D0D5E2]">
                  {visibleOrders.map((order) => {
                    const status = getStatusConfig(order.status);
                    const selected = selectedOrders.includes(order.id);
                    const isClosed = order.status === "EVASO";

                    return (
                      <tr
                        key={order.id}
                        onClick={() => openOrder(order)}
                        className={`cursor-pointer transition duration-150 hover:bg-[#F0F3FF] ${
                          selected ? "bg-[#DCE1FF]/40" : ""
                        }`}
                      >
                        <td
                          className="py-3.5 pl-4 pr-2"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Seleziona ordine ${order.order_number}`}
                            checked={selected}
                            onChange={() => toggleOrder(order.id)}
                            className="h-4 w-4 rounded border-[#747686] accent-[#0037B0] focus:ring-[#0037B0]"
                          />
                        </td>

                        <td className="px-3 py-3.5">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              openOrder(order);
                            }}
                            className="orders-mono-font whitespace-nowrap text-xs font-medium leading-4 text-[#121C2C] hover:text-[#0037B0] hover:underline"
                          >
                            {order.order_number}
                          </button>
                        </td>

                        <td className="whitespace-nowrap px-3 py-3.5 text-sm leading-5 tabular-nums text-[#434655]">
                          {formatDate(order.order_date)}
                        </td>

                        <td className="px-3 py-3.5 text-sm leading-5 text-[#121C2C]">
                          <span className="block max-w-[260px] truncate">
                            {order.customer_name ?? "—"}
                          </span>
                        </td>

                        <td className="whitespace-nowrap px-2.5 py-3.5 text-right text-sm leading-5 tabular-nums text-[#434655]">
                          {formatCurrency(order.net_amount)}
                        </td>

                        <td className="whitespace-nowrap px-2.5 py-3.5 text-right text-sm leading-5 tabular-nums text-[#434655]">
                          {formatCurrency(order.vat_amount)}
                        </td>

                        <td className="whitespace-nowrap px-2.5 py-3.5 text-right text-[13px] font-semibold leading-[18px] tracking-[0.1px] tabular-nums text-[#121C2C]">
                          {formatCurrency(order.total_amount)}
                        </td>

                        <td className="px-3 py-3.5">
                          <span
                            role="status"
                            className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium leading-[14px] tracking-[0.2px] ${status.className}`}
                          >
                            {status.label}
                          </span>
                        </td>
                                                <td
                          className="py-3.5 pl-3 pr-4"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              disabled
                              aria-label={
                                isClosed
                                  ? `Vedi fattura collegata a ${order.order_number}`
                                  : `Genera DDT per ${order.order_number}`
                              }
                              title={
                                isClosed
                                  ? "Collegamento fattura non disponibile"
                                  : "Generazione DDT non disponibile"
                              }
                              className={`inline-flex h-8 w-8 items-center justify-center rounded transition duration-150 ${
                                isClosed
                                  ? "text-[#006A63] hover:bg-[#99EFE5]"
                                  : "text-[#0037B0] hover:bg-[#DCE1FF]"
                              }`}
                            >
                              <MaterialIcon
                                name={isClosed ? "receipt_long" : "local_shipping"}
                                className="text-[18px]"
                              />
                            </button>

                            <button
                              type="button"
                              aria-label={`Modifica ordine ${order.order_number}`}
                              title="Modifica ordine"
                              onClick={() => setEditTarget(order)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded text-[#434655] transition duration-150 hover:bg-[#E7EEFF]"
                            >
                              <MaterialIcon
                                name="edit"
                                className="text-[18px]"
                              />
                            </button>

                            <button
                              type="button"
                              aria-label={`Elimina ordine ${order.order_number}`}
                              title="Elimina ordine"
                              onClick={() => setDeleteTarget(order)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded text-[#BA1A1A] transition duration-150 hover:bg-[#FFDAD6]"
                            >
                              <MaterialIcon
                                name="delete"
                                className="text-[18px]"
                              />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Paginazione */}

          {!query.isLoading &&
            !query.isError &&
            filteredOrders.length > 0 && (
              <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-[#D0D5E2] px-4 py-3">
                <span className="text-xs leading-4 tracking-[0.1px] tabular-nums text-[#434655]">
                  Visualizzati{" "}
                  {(currentPage - 1) * PAGE_SIZE + 1}–
                  {Math.min(
                    currentPage * PAGE_SIZE,
                    filteredOrders.length,
                  )}{" "}
                  di {filteredOrders.length} ordini
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => goToPage(Math.max(1, currentPage - 1))}
                    className="inline-flex items-center gap-1 rounded border border-[#D0D5E2] bg-[#F0F3FF] px-3 py-1 text-[13px] leading-5 text-[#434655] transition duration-150 hover:bg-[#E7EEFF] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <MaterialIcon
                      name="chevron_left"
                      className="text-[18px]"
                    />
                    Precedente
                  </button>

                  {Array.from(
                    { length: totalPages },
                    (_, index) => index + 1,
                  ).map((pageNumber) => (
                    <button
                      key={pageNumber}
                      type="button"
                      onClick={() => goToPage(pageNumber)}
                      className={`inline-flex min-w-8 items-center justify-center rounded px-3 py-1 text-[13px] leading-5 tabular-nums transition duration-150 ${
                        currentPage === pageNumber
                          ? "bg-[#0037B0] text-white"
                          : "border border-[#D0D5E2] bg-white text-[#121C2C] hover:bg-[#F0F3FF]"
                      }`}
                    >
                      {pageNumber}
                    </button>
                  ))}

                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() =>
                      goToPage(Math.min(totalPages, currentPage + 1))
                    }
                    className="inline-flex items-center gap-1 rounded border border-[#D0D5E2] bg-[#F0F3FF] px-3 py-1 text-[13px] leading-5 text-[#434655] transition duration-150 hover:bg-[#E7EEFF] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Successiva
                    <MaterialIcon
                      name="chevron_right"
                      className="text-[18px]"
                    />
                  </button>
                </div>
              </footer>
            )}
        </section>

        {/* Modifica ordine */}

        {editTarget && editQuery.data && (
          <OrderEditDialog
            order={editQuery.data}
            open={Boolean(editTarget)}
            onOpenChange={(open) => {
              if (!open) setEditTarget(null);
            }}
            onSaved={() => {
              void query.refetch();
              setEditTarget(null);
            }}
          />
        )}

        {editTarget && editQuery.isLoading && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
            <div className="rounded-md bg-white px-6 py-4 text-sm text-[#434655] shadow-xl">
              Caricamento dati ordine...
            </div>
          </div>
        )}

        {editTarget && editQuery.isError && (
          <AlertDialog
            open
            onOpenChange={(open) => !open && setEditTarget(null)}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  Impossibile aprire l'ordine
                </AlertDialogTitle>

                <AlertDialogDescription>
                  {humanizeError(editQuery.error)}
                </AlertDialogDescription>
              </AlertDialogHeader>

              <AlertDialogFooter>
                <AlertDialogCancel>Chiudi</AlertDialogCancel>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}

        {/* Conferma eliminazione multipla */}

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
                Eliminare gli ordini selezionati?
              </AlertDialogTitle>

              <AlertDialogDescription>
                Stai per eliminare definitivamente{" "}
                <strong>
                  {selectedOrders.length}{" "}
                  {selectedOrders.length === 1 ? "ordine" : "ordini"}
                </strong>{" "}
                dal database. Gli ordini eliminati non compariranno più
                nelle analisi. Gli XML originali non vengono modificati.
                Questa operazione non può essere annullata.
              </AlertDialogDescription>
            </AlertDialogHeader>

            {bulkDeleteError && (
              <div
                role="alert"
                className="rounded border border-[#FFDAD6] bg-[#FFF0EE] px-3 py-2 text-sm text-[#BA1A1A]"
              >
                {bulkDeleteError}
              </div>
            )}

            <AlertDialogFooter>
              <AlertDialogCancel disabled={bulkDeleting}>
                Annulla
              </AlertDialogCancel>

              <AlertDialogAction
                className="bg-[#BA1A1A] text-white hover:bg-[#93000A] disabled:opacity-60"
                disabled={bulkDeleting || selectedOrders.length === 0}
                onClick={(event) => {
                  event.preventDefault();
                  void deleteSelectedOrders();
                }}
              >
                {bulkDeleting
                  ? "Eliminazione…"
                  : `Elimina ${selectedOrders.length} ${
                      selectedOrders.length === 1 ? "ordine" : "ordini"
                    }`}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Conferma eliminazione singola */}

        <AlertDialog
          open={Boolean(deleteTarget)}
          onOpenChange={(open) => !open && setDeleteTarget(null)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Eliminare questo ordine?
              </AlertDialogTitle>

              <AlertDialogDescription>
                L'ordine{" "}
                <strong>{deleteTarget?.order_number}</strong> verrà eliminato
                dal database e non comparirà più nelle analisi. L'XML
                originale non viene modificato.
              </AlertDialogDescription>
            </AlertDialogHeader>

            {remove.isError && (
              <p className="text-sm text-[#BA1A1A]">
                {humanizeError(remove.error)}
              </p>
            )}

            <AlertDialogFooter>
              <AlertDialogCancel>Annulla</AlertDialogCancel>

              <AlertDialogAction
                className="bg-[#BA1A1A] text-white hover:bg-[#93000A]"
                onClick={() =>
                  deleteTarget && remove.mutate(deleteTarget.id)
                }
              >
                {remove.isPending ? "Eliminazione…" : "Elimina ordine"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </main>
    </>
  );
}
