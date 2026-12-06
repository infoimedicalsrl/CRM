import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileUp,
  Package,
  Pencil,
  ReceiptText,
  Search,
  Trash2,
  TrendingUp,
  Truck,
  X,
} from "lucide-react";

import { ExportMenu } from "@/components/app/export-menu";
import { OrderEditDialog } from "@/components/app/order-edit-dialog";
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

import { deleteOrder, getOrder, getOrders } from "@/services/orders";
import {
  apiPostForm,
  postFilesInBatches,
  humanizeError,
} from "@/services/api";
import { getCustomers } from "@/services/customers";
import { formatCurrency, formatDate } from "@/lib/format";
import type { Order } from "@/types";

export const Route = createFileRoute("/orders/")({
  component: OrdersPage,
});

const PAGE_SIZE = 6;

type OrderTab = "all" | "open" | "closed";

function getStatusConfig(status?: string) {
  switch (status) {
    case "EVASO":
      return {
        label: "Evaso",
        className: "bg-[#99EFE5] text-[#00201D]",
      };

    case "PARZIALE":
      return {
        label: "Parzialmente evaso",
        className: "bg-[#FFDCC3] text-[#2F1500]",
      };

    default:
      return {
        label: "Da evadere",
        className: "bg-[#FFDCC3] text-[#2F1500]",
      };
  }
}

function OrdersPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [customerId, setCustomerId] = useState<string>("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [activeTab, setActiveTab] = useState<OrderTab>("all");
  const [page, setPage] = useState(1);

  const [selectedOrders, setSelectedOrders] = useState<number[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);
  const [editTarget, setEditTarget] = useState<Order | null>(null);

  const [importBusy, setImportBusy] = useState(false);
  const [importMessage, setImportMessage] = useState("");
  const [importError, setImportError] = useState("");

  const customers = useQuery({
    queryKey: ["customers"],
    queryFn: () => getCustomers(),
    staleTime: 60_000,
  });

  const query = useQuery({
    queryKey: ["orders", search, customerId, dateFrom, dateTo],
    queryFn: () =>
      getOrders({
        search,
        customerId: customerId || undefined,
        from: dateFrom || undefined,
        to: dateTo || undefined,
      }),
    retry: false,
  });

  const editQuery = useQuery({
    queryKey: ["orders", editTarget?.id, "edit"],
    queryFn: () => getOrder(String(editTarget!.id)),
    enabled: Boolean(editTarget),
    retry: false,
  });

  const remove = useMutation({
    mutationFn: (id: number) => deleteOrder(id),

    onSuccess: async () => {
      setDeleteTarget(null);
      setSelectedOrders([]);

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
        const formData = new FormData();
        formData.append("file", files[0]);

        const result = await apiPostForm<{ order_number: string }>(
          "/api/imports/upload",
          formData,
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

  function resetFilters() {
    setSearch("");
    setCustomerId("");
    setDateFrom("");
    setDateTo("");
    setActiveTab("all");
    setPage(1);
    setSelectedOrders([]);
  }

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

  const percentageOpen =
    statistics.total > 0
      ? ((statistics.openTotal / statistics.total) * 100)
          .toFixed(1)
          .replace(".", ",")
      : "0,0";

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-8">
      {/* Intestazione pagina */}

      <section className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div className="flex flex-col gap-1">
          <h1
            className="text-[28px] font-normal leading-9 tracking-tight text-[#121C2C]"
            style={{ fontFamily: "Alata, sans-serif" }}
          >
            Ordini Clienti
          </h1>

          <p className="text-sm leading-5 text-[#434655]">
            Consulta, filtra e trasforma in DDT o fattura gli ordini Peppol
            importati
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportMenu
            path="/api/exports/orders"
            params={{
              search,
              customer_id: customerId || undefined,
              date_from: dateFrom || undefined,
              date_to: dateTo || undefined,
            }}
          />

          <Button
            disabled={importBusy}
            onClick={() =>
              document.getElementById("orders-import-input")?.click()
            }
            className="h-10 gap-2 rounded bg-[#0037B0] px-4 text-white hover:bg-[#002D91]"
          >
            <FileUp className="size-4" />
            {importBusy ? "Importazione…" : "Importa XML / ZIP"}
          </Button>
        </div>
      </section>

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
          className="flex items-center justify-between gap-3 rounded border border-[#99EFE5] bg-[#E4FAF6] px-4 py-3 text-sm text-[#00201D]"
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
          className="flex items-center justify-between gap-3 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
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

      {/* Quattro KPI */}

      <section
        aria-label="Riepilogo ordini clienti"
        className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <article className="flex h-full flex-col justify-between gap-4 rounded-md border border-[#D0D5E2] bg-white p-4">
          <header className="flex items-center justify-between gap-2">
            <span className="whitespace-nowrap text-[13px] font-semibold text-[#0037B0]">
              Totale ordini
            </span>

            <ReceiptText className="size-5 shrink-0 text-[#0037B0]" />
          </header>

          <div className="flex flex-col gap-1">
            <p className="text-[22px] font-semibold leading-7 tabular-nums text-[#121C2C]">
              {formatCurrency(statistics.total)}
            </p>

            <p className="text-xs leading-4 tabular-nums text-[#434655]">
              {statistics.count}{" "}
              {statistics.count === 1 ? "ordine" : "ordini"} secondo i filtri
              attivi
            </p>
          </div>
        </article>

        <article className="flex h-full flex-col justify-between gap-4 rounded-md border border-[#D0D5E2] bg-white p-4">
          <header className="flex items-center justify-between gap-2">
            <span className="whitespace-nowrap text-[13px] font-semibold text-[#6B3700]">
              Da evadere
            </span>

            <span className="inline-flex shrink-0 items-center rounded-full bg-[#FFDCC3] px-2 py-0.5">
              <span className="whitespace-nowrap text-[11px] font-medium tabular-nums text-[#2F1500]">
                {statistics.openCount}{" "}
                {statistics.openCount === 1 ? "ordine" : "ordini"}
              </span>
            </span>
          </header>

          <div className="flex flex-col gap-1">
            <p className="text-[22px] font-semibold leading-7 tabular-nums text-[#121C2C]">
              {formatCurrency(statistics.openTotal)}
            </p>

            <p className="text-xs leading-4 tabular-nums text-[#434655]">
              {percentageOpen}% del valore totale
            </p>
          </div>
        </article>

        <article className="flex h-full flex-col justify-between gap-4 rounded-md border border-[#D0D5E2] bg-white p-4">
          <header className="flex items-center justify-between gap-2">
            <span className="whitespace-nowrap text-[13px] font-semibold text-[#006A63]">
              Ordini evasi
            </span>

            <span className="inline-flex shrink-0 items-center rounded-full bg-[#99EFE5] px-2 py-0.5">
              <span className="whitespace-nowrap text-[11px] font-medium tabular-nums text-[#00201D]">
                {statistics.closedCount}{" "}
                {statistics.closedCount === 1 ? "ordine" : "ordini"}
              </span>
            </span>
          </header>

          <div className="flex flex-col gap-1">
            <p className="text-[22px] font-semibold leading-7 tabular-nums text-[#121C2C]">
              {formatCurrency(statistics.closedTotal)}
            </p>

            <p className="text-xs leading-4 text-[#434655]">
              Completati e fatturati
            </p>
          </div>
        </article>

        <article className="flex h-full flex-col justify-between gap-4 rounded-md border border-[#D0D5E2] bg-white p-4">
          <header className="flex items-center justify-between gap-2">
            <span className="whitespace-nowrap text-[13px] font-semibold text-[#434655]">
              Valore medio
            </span>

            <TrendingUp className="size-5 shrink-0 text-[#434655]" />
          </header>

          <div className="flex flex-col gap-1">
            <p className="text-[22px] font-semibold leading-7 tabular-nums text-[#121C2C]">
              {formatCurrency(statistics.average)}
            </p>

            <p className="text-xs leading-4 text-[#434655]">
              Su {statistics.customerCount}{" "}
              {statistics.customerCount === 1 ? "cliente" : "clienti"} attivi
              nei risultati
            </p>
          </div>
        </article>
      </section>

      {/* Barra stati, filtri e tabella */}

      <section className="flex flex-col rounded-md border border-[#D0D5E2] bg-white">
        {/* Schede stato */}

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
                className={`rounded-full px-3 py-1.5 text-[13px] font-medium transition ${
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
                className={`rounded-full px-3 py-1.5 text-[13px] font-medium transition ${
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
                className={`rounded-full px-3 py-1.5 text-[13px] font-medium transition ${
                  activeTab === "closed"
                    ? "bg-[#0037B0] text-white"
                    : "border border-[#D0D5E2] bg-[#F0F3FF] text-[#434655] hover:bg-[#E7EEFF]"
                }`}
              >
                Evasi ({statistics.closedCount})
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-[#434655]">
                {selectedOrders.length === 0
                  ? "Nessun ordine selezionato"
                  : `${selectedOrders.length} ${
                      selectedOrders.length === 1
                        ? "ordine selezionato"
                        : "ordini selezionati"
                    }`}
              </span>

              <Button
                type="button"
                disabled
                title="La generazione DDT direttamente dagli ordini non è ancora disponibile."
                className="h-9 gap-1.5 rounded border border-[#D0D5E2] bg-[#F0F3FF] px-3 text-[#121C2C] hover:bg-[#E7EEFF] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Truck className="size-4 text-[#0037B0]" />
                Genera DDT
              </Button>
            </div>
          </div>

          {/* Filtri */}

          <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-12">
            <div className="md:col-span-5">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-[#434655]">
                  Cerca ordine
                </span>

                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-3 size-4 text-[#747686]" />

                  <input
                    type="search"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setPage(1);
                      setSelectedOrders([]);
                    }}
                    placeholder="Numero ordine, cliente o P.IVA..."
                    className="h-10 w-full rounded border border-[#D0D5E2] bg-[#F0F3FF] py-2 pl-9 pr-3 text-sm text-[#121C2C] outline-none placeholder:text-[#747686] focus:border-[#0037B0] focus:ring-2 focus:ring-[#0037B0]/15"
                  />
                </div>
              </label>
            </div>

            <div className="md:col-span-3">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-[#434655]">
                  Cliente
                </span>

                <select
                  aria-label="Filtra per cliente"
                  value={customerId}
                  onChange={(event) => {
                    setCustomerId(event.target.value);
                    setPage(1);
                    setSelectedOrders([]);
                  }}
                  className="h-10 w-full rounded border border-[#D0D5E2] bg-[#F0F3FF] px-3 text-sm text-[#121C2C] outline-none focus:border-[#0037B0] focus:ring-2 focus:ring-[#0037B0]/15"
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
                <span className="text-[11px] font-medium text-[#434655]">
                  Dal
                </span>

                <input
                  aria-label="Data inizio"
                  type="date"
                  value={dateFrom}
                  onChange={(event) => {
                    setDateFrom(event.target.value);
                    setPage(1);
                    setSelectedOrders([]);
                  }}
                  className="h-10 w-full rounded border border-[#D0D5E2] bg-[#F0F3FF] px-3 text-sm tabular-nums text-[#121C2C] outline-none focus:border-[#0037B0] focus:ring-2 focus:ring-[#0037B0]/15"
                />
              </label>
            </div>

            <div className="md:col-span-2">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-[#434655]">
                  Al
                </span>

                <input
                  aria-label="Data fine"
                  type="date"
                  value={dateTo}
                  onChange={(event) => {
                    setDateTo(event.target.value);
                    setPage(1);
                    setSelectedOrders([]);
                  }}
                  className="h-10 w-full rounded border border-[#D0D5E2] bg-[#F0F3FF] px-3 text-sm tabular-nums text-[#121C2C] outline-none focus:border-[#0037B0] focus:ring-2 focus:ring-[#0037B0]/15"
                />
              </label>
            </div>
          </div>

          {hasFilters && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-medium text-[#0037B0] hover:underline"
              >
                Azzera filtri
              </button>
            </div>
          )}
        </div>

        {/* Tabella ordini */}

        <div className="w-full overflow-x-auto">
          {query.isLoading ? (
            <div className="px-5 py-16 text-center text-sm text-[#434655]">
              Caricamento ordini...
            </div>
          ) : query.isError ? (
            <div className="flex flex-col items-center gap-3 px-5 py-16 text-center">
              <p className="text-sm text-red-700">
                Impossibile caricare gli ordini.
              </p>

              <Button
                variant="outline"
                size="sm"
                onClick={() => query.refetch()}
              >
                Riprova
              </Button>
            </div>
          ) : visibleOrders.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-5 py-16 text-center">
              <Package className="size-9 text-[#747686]/50" />

              <p className="font-semibold text-[#121C2C]">
                Nessun ordine trovato
              </p>

              <p className="text-sm text-[#434655]">
                Prova a modificare i filtri di ricerca.
              </p>

              {hasFilters && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={resetFilters}
                >
                  Azzera filtri
                </Button>
              )}
            </div>
          ) : (
            <table className="w-full min-w-[1050px] border-collapse text-left">
              <thead className="border-b border-[#D0D5E2] bg-[#F0F3FF]">
                <tr>
                  <th className="w-10 py-3 pl-4 pr-2">
                    <input
                      type="checkbox"
                      aria-label="Seleziona tutti gli ordini"
                      checked={allVisibleSelected}
                      onChange={toggleVisibleOrders}
                      className="size-4 rounded border-[#747686] accent-[#0037B0]"
                    />
                  </th>

                  <th className="whitespace-nowrap px-2.5 py-3 text-xs font-semibold text-[#434655]">
                    Numero ordine
                  </th>

                  <th className="whitespace-nowrap px-2.5 py-3 text-xs font-semibold text-[#434655]">
                    Data
                  </th>

                  <th className="px-2.5 py-3 text-xs font-semibold text-[#434655]">
                    Cliente
                  </th>

                  <th className="whitespace-nowrap px-2.5 py-3 text-right text-xs font-semibold text-[#434655]">
                    Imponibile
                  </th>

                  <th className="whitespace-nowrap px-2.5 py-3 text-right text-xs font-semibold text-[#434655]">
                    IVA
                  </th>

                  <th className="whitespace-nowrap px-2.5 py-3 text-right text-xs font-semibold text-[#434655]">
                    Totale
                  </th>

                  <th className="whitespace-nowrap px-2.5 py-3 text-xs font-semibold text-[#434655]">
                    Stato
                  </th>

                  <th className="whitespace-nowrap py-3 pl-2.5 pr-4 text-right text-xs font-semibold text-[#434655]">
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
                      className={`cursor-pointer transition-colors hover:bg-[#F0F3FF] ${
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
                          className="size-4 rounded border-[#747686] accent-[#0037B0]"
                        />
                      </td>

                      <td className="px-3 py-3.5">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            openOrder(order);
                          }}
                          className="whitespace-nowrap font-mono text-xs font-medium text-[#121C2C] hover:text-[#0037B0] hover:underline"
                        >
                          {order.order_number}
                        </button>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 text-sm tabular-nums text-[#434655]">
                        {formatDate(order.order_date)}
                      </td>

                      <td className="px-3 py-3.5 text-sm text-[#121C2C]">
                        <span className="block max-w-[260px] truncate">
                          {order.customer_name ?? "—"}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5 text-right text-sm tabular-nums text-[#434655]">
                        {formatCurrency(order.net_amount)}
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5 text-right text-sm tabular-nums text-[#434655]">
                        {formatCurrency(order.vat_amount)}
                      </td>

                      <td className="whitespace-nowrap px-2.5 py-3.5 text-right text-[13px] font-semibold tabular-nums text-[#121C2C]">
                        {formatCurrency(order.total_amount)}
                      </td>

                      <td className="px-3 py-3.5">
                        <span
                          role="status"
                          className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium ${status.className}`}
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
                            className={`inline-flex size-8 items-center justify-center rounded transition ${
                              isClosed
                                ? "text-[#006A63] hover:bg-[#99EFE5]"
                                : "text-[#0037B0] hover:bg-[#DCE1FF]"
                            } disabled:cursor-not-allowed disabled:opacity-70`}
                          >
                            {isClosed ? (
                              <ReceiptText className="size-4" />
                            ) : (
                              <Truck className="size-4" />
                            )}
                          </button>

                          <button
                            type="button"
                            aria-label={`Modifica ordine ${order.order_number}`}
                            title="Modifica ordine"
                            onClick={() => setEditTarget(order)}
                            className="inline-flex size-8 items-center justify-center rounded text-[#434655] transition hover:bg-[#E7EEFF]"
                          >
                            <Pencil className="size-4" />
                          </button>

                          <button
                            type="button"
                            aria-label={`Elimina ordine ${order.order_number}`}
                            title="Elimina ordine"
                            onClick={() => setDeleteTarget(order)}
                            className="inline-flex size-8 items-center justify-center rounded text-[#BA1A1A] transition hover:bg-[#FFDAD6]"
                          >
                            <Trash2 className="size-4" />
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
            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D0D5E2] px-4 py-3">
              <span className="text-xs tabular-nums text-[#434655]">
                Visualizzati{" "}
                {(currentPage - 1) * PAGE_SIZE + 1}–
                {Math.min(
                  currentPage * PAGE_SIZE,
                  filteredOrders.length,
                )}{" "}
                di {filteredOrders.length} ordini
              </span>

              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage <= 1}
                  onClick={() => {
                    setPage((value) => Math.max(1, value - 1));
                    setSelectedOrders([]);
                  }}
                  className="h-8 rounded border-[#D0D5E2] bg-[#F0F3FF] px-3 text-xs text-[#434655]"
                >
                  <ChevronLeft className="size-4" />
                  Precedente
                </Button>

                {Array.from({ length: totalPages }, (_, index) => index + 1)
                  .map((pageNumber) => (
                    <button
                      key={pageNumber}
                      type="button"
                      onClick={() => {
                        setPage(pageNumber);
                        setSelectedOrders([]);
                      }}
                      className={`inline-flex h-8 min-w-8 items-center justify-center rounded px-2 text-xs font-medium tabular-nums ${
                        currentPage === pageNumber
                          ? "bg-[#0037B0] text-white"
                          : "border border-[#D0D5E2] bg-white text-[#121C2C] hover:bg-[#F0F3FF]"
                      }`}
                    >
                      {pageNumber}
                    </button>
                  ))}

                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= totalPages}
                  onClick={() => {
                    setPage((value) =>
                      Math.min(totalPages, value + 1),
                    );
                    setSelectedOrders([]);
                  }}
                  className="h-8 rounded border-[#D0D5E2] bg-[#F0F3FF] px-3 text-xs text-[#434655]"
                >
                  Successiva
                  <ChevronRight className="size-4" />
                </Button>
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

      {/* Conferma eliminazione */}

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
            <p className="text-sm text-red-700">
              {humanizeError(remove.error)}
            </p>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>

            <AlertDialogAction
              className="bg-red-700 text-white hover:bg-red-800"
              onClick={() =>
                deleteTarget && remove.mutate(deleteTarget.id)
              }
            >
              {remove.isPending ? "Eliminazione…" : "Elimina ordine"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
