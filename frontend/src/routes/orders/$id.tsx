
import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Download,
  FileCode2,
  FileText,
  Pencil,
  ReceiptText,
  RotateCcw,
  Trash2,
  Truck,
  Package,
  type LucideIcon,
} from "lucide-react";

import { OrderEditDialog } from "@/components/app/order-edit-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  deleteOrder,
  getOrder,
  getRestorePreview,
  restoreOrder,
  updateOrderDeliveryLine,
} from "@/services/orders";

import { humanizeError } from "@/services/api";
import {
  formatCurrency,
  formatDate,
  formatNumber,
} from "@/lib/format";

import type {
  DeliverySummaryLine,
  Order,
  OrderLine,
} from "@/types";

export const Route = createFileRoute("/orders/$id")({
  component: OrderDetailPage,
});

const iconMap: Record<string, LucideIcon> = {
  package: Package,
  truck: Truck,
  receipt: ReceiptText,
  file: FileText,
  download: Download,
  edit: Pencil,
  restore: RotateCcw,
  delete: Trash2,
  back: ArrowLeft,
};

function MaterialIcon({
  name,
  className = "",
}: {
  name: string;
  className?: string;
}) {
  const Icon = iconMap[name] ?? FileText;

  return (
    <Icon
      aria-hidden="true"
      className={`inline-block h-[1em] w-[1em] shrink-0 ${className}`}
      strokeWidth={2}
    />
  );
}

function OrderStatusBadge({ status }: { status?: string }) {
  const config =
    status === "EVASO"
      ? {
          label: "Evaso",
          className: "bg-[#99EFE5] text-[#00201D]",
          dot: "bg-[#006A63]",
        }
      : status === "PARZIALE"
        ? {
            label: "Parzialmente evaso",
            className: "bg-[#FFDCC3] text-[#2F1500]",
            dot: "bg-[#D97707]",
          }
        : {
            label: "Da evadere",
            className: "bg-[#E7EEFF] text-[#434655]",
            dot: "bg-[#747686]",
          };

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium leading-[14px] tracking-[0.2px] ${config.className}`}
    >
      <span className={`h-2 w-2 rounded-full ${config.dot}`} />
      {config.label}
    </span>
  );
}

function DeliveryStatusBadge({ status }: { status?: string }) {
  const config: Record<
    string,
    { label: string; className: string; dot: string }
  > = {
    NON_CONSEGNATO: {
      label: "Non evaso",
      className: "bg-[#E7EEFF] text-[#434655]",
      dot: "bg-[#747686]",
    },
    PARZIALMENTE_CONSEGNATO: {
      label: "Parziale",
      className: "bg-[#FFDCC3] text-[#2F1500]",
      dot: "bg-[#D97707]",
    },
    COMPLETAMENTE_CONSEGNATO: {
      label: "Evaso",
      className: "bg-[#99EFE5] text-[#00201D]",
      dot: "bg-[#006A63]",
    },
    SOVRACONSEGNATO: {
      label: "Sovraconsegnato",
      className: "bg-[#FFDCC3] text-[#2F1500]",
      dot: "bg-[#D97707]",
    },
  };

  const current =
    config[status ?? "NON_CONSEGNATO"] ?? config.NON_CONSEGNATO;

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 ${current.className}`}
    >
      <span className={`h-2 w-2 rounded-full ${current.dot}`} />
      <span className="text-[11px] font-medium leading-[14px]">
        {current.label}
      </span>
    </span>
  );
}

function DeliveryLineControl({
  line,
  saving,
  onSave,
}: {
  line: DeliverySummaryLine;
  saving: boolean;
  onSave: (quantity: number | null) => void;
}) {
  const [value, setValue] = useState(
    String(line.delivered_quantity ?? 0),
  );

  useEffect(() => {
    setValue(String(line.delivered_quantity ?? 0));
  }, [line.delivered_quantity]);

  const quantity = Number(value);
  const valid = Number.isFinite(quantity) && quantity >= 0;

  return (
    <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
      <Input
        className="h-7 w-[68px] rounded border-[#D0D5E2] bg-white px-2 text-right text-xs"
        type="number"
        min="0"
        step="0.01"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        disabled={saving}
        aria-label="Quantità consegnata"
      />

      <Button
        type="button"
        size="sm"
        disabled={saving || !valid}
        onClick={() => onSave(quantity)}
        className="h-7 rounded bg-[#0037B0] px-2 text-[11px] text-white hover:bg-[#002B8A]"
      >
        Salva
      </Button>

      {line.manual_delivered_quantity != null && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={saving}
          onClick={() => onSave(null)}
          className="h-7 px-2 text-[11px] text-[#434655]"
        >
          Usa DDT
        </Button>
      )}
    </div>
  );
}

function OrderDetailPage() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);

  const q = useQuery({
    queryKey: ["orders", id],
    queryFn: () => getOrder(id),
    retry: false,
  });

  const order = q.data;

  const preview = useQuery({
    queryKey: ["orders", id, "restore-preview"],
    queryFn: () => getRestorePreview(id),
    enabled: restoreOpen,
    retry: false,
  });

  const restore = useMutation({
    mutationFn: () => restoreOrder(id),
    onSuccess: async () => {
      await Promise.all([
        q.refetch(),
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["customers"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]);

      setRestoreOpen(false);
    },
  });

  const deliveryUpdate = useMutation({
    mutationFn: ({
      lineId,
      quantity,
    }: {
      lineId: number;
      quantity: number | null;
    }) => updateOrderDeliveryLine(id, lineId, quantity),

    onSuccess: async () => {
      await Promise.all([
        q.refetch(),
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["ddts"] }),
      ]);
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteOrder(id),

    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["customers"] }),
        queryClient.invalidateQueries({ queryKey: ["analytics"] }),
      ]);

      navigate({ to: "/orders" });
    },
  });

  if (q.isLoading) {
    return (
      <div className="orders-detail-page mx-auto flex w-full max-w-[1440px] flex-col gap-5 p-6">
        <div className="h-8 w-64 animate-pulse rounded bg-[#E7EEFF]" />
        <div className="h-40 animate-pulse rounded-md bg-[#E7EEFF]" />
        <div className="h-72 animate-pulse rounded-md bg-[#E7EEFF]" />
      </div>
    );
  }

  if (q.isError || !order) {
    return (
      <div className="orders-detail-page mx-auto flex w-full max-w-[1440px] flex-col items-center gap-3 p-10 text-center">
        <Package className="h-10 w-10 text-[#747686]" />
        <h1 className="text-lg font-semibold text-[#121C2C]">
          Ordine non trovato
        </h1>
        <p className="text-sm text-[#434655]">
          Non è stato possibile recuperare i dati dell&apos;ordine.
        </p>
        <Button asChild variant="outline">
          <Link to="/orders">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Torna agli ordini
          </Link>
        </Button>
      </div>
    );
  }

  const lines: OrderLine[] = order.lines ?? [];
  const deliveryLines = order.delivery?.lines ?? [];
  const ddts = order.delivery?.ddts ?? [];

  const totalOrdered = order.delivery?.ordered_quantity ?? 0;
  const totalDelivered = order.delivery?.delivered_quantity ?? 0;

  const deliveryPercentage =
    totalOrdered > 0
      ? Math.min(100, (totalDelivered / totalOrdered) * 100)
      : 0;

  const currency = order.currency ?? "EUR";

  function saveDeliveryQuantity(
    lineId: number,
    quantity: number | null,
  ) {
    deliveryUpdate.mutate({
      lineId,
      quantity,
    });
  }

  return (
    <>
      <style>
        {`
          @import url('https://fonts.googleapis.com/css2?family=Alata&family=Instrument+Sans:wght@400;500;600;700&family=Red+Hat+Mono:wght@400;500&display=swap');

          .orders-detail-page {
            font-family: 'Instrument Sans', sans-serif;
            color: #121C2C;
          }

          .orders-detail-page .orders-display-font {
            font-family: 'Alata', sans-serif;
          }

          .orders-detail-page .orders-mono-font {
            font-family: 'Red Hat Mono', monospace;
          }
        `}
      </style>

      <main className="orders-detail-page mx-auto flex w-full max-w-[1440px] flex-col gap-6 p-6">
        {/* Intestazione ordine */}

        <section className="flex flex-col gap-4">
          <Link
            to="/orders"
            className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium leading-[18px] text-[#0037B0] transition hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Torna a Ordini Clienti
          </Link>

          <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="orders-display-font text-[28px] font-normal leading-9 tracking-[-0.25px] text-[#121C2C]">
                  Ordine {order.order_number}
                </h1>

                <OrderStatusBadge status={order.status} />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-sm leading-5 text-[#434655]">
                <CalendarDays className="h-4 w-4" />
                <span>Emesso il {formatDate(order.order_date)}</span>
                <span className="text-[#747686]">·</span>
                <span>
                  {order.customer_name ?? "Cliente non disponibile"}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled
                title="Il download diretto dell'XML non è disponibile."
                className="h-10 rounded border-[#D0D5E2] bg-white text-[13px] text-[#434655]"
              >
                <Download className="mr-2 h-4 w-4" />
                Scarica XML
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled
                title="La creazione della fattura da questa schermata non è disponibile."
                className="h-10 rounded border-[#D0D5E2] bg-white text-[13px] text-[#006A63]"
              >
                <ReceiptText className="mr-2 h-4 w-4" />
                Crea fattura
              </Button>

              <Button
                type="button"
                disabled
                title="La generazione del DDT da questa schermata non è disponibile."
                className="h-10 rounded bg-[#0037B0] px-4 text-[13px] text-white hover:bg-[#002B8A]"
              >
                <Truck className="mr-2 h-4 w-4" />
                Genera DDT
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => setEditOpen(true)}
                className="h-10 rounded border-[#D0D5E2] bg-white text-[13px] text-[#434655]"
              >
                <Pencil className="mr-2 h-4 w-4" />
                Modifica
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => setRestoreOpen(true)}
                className="h-10 rounded border-[#D0D5E2] bg-white text-[13px] text-[#434655]"
              >
                <RotateCcw className="mr-2 h-4 w-4" />
                Ripristina da XML
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteOpen(true)}
                className="h-10 rounded border-[#FFDAD6] bg-white text-[13px] text-[#BA1A1A] hover:bg-[#FFF0EE]"
              >
                <Trash2 className="mr-2 h-4 w-4" />
                Elimina
              </Button>
            </div>
          </div>
        </section>

        {/* Cliente e destinazione */}

        <article className="flex flex-col gap-4 rounded-md border border-[#D0D5E2] bg-white p-5">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold leading-5 text-[#121C2C]">
              Cliente e Destinazione
            </h2>

            {order.customer_id != null && (
              <Link
                to="/customers/$id"
                params={{ id: String(order.customer_id) }}
                className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-[#0037B0] hover:underline"
              >
                Scheda
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </header>

          <div className="grid grid-cols-1 gap-4 border-t border-[#D0D5E2] pt-3 sm:grid-cols-2 lg:grid-cols-12">
            <div className="flex flex-col gap-1 pt-1 lg:col-span-3">
              <span className="text-[11px] font-medium leading-[14px] tracking-[0.2px] text-[#434655]">
                Ragione sociale
              </span>
              <span className="text-[13px] font-semibold leading-[18px] text-[#121C2C]">
                {order.customer_name ?? "—"}
              </span>
            </div>

            <div className="flex flex-col gap-1 pt-1 lg:col-span-2">
              <span className="text-[11px] font-medium leading-[14px] tracking-[0.2px] text-[#434655]">
                Partita IVA
              </span>
              <span className="orders-mono-font text-xs leading-4 text-[#121C2C]">
                {order.customer_vat ?? "—"}
              </span>
            </div>

            <div className="flex flex-col gap-1 pt-1 lg:col-span-3">
              <span className="text-[11px] font-medium leading-[14px] tracking-[0.2px] text-[#434655]">
                Endpoint Peppol
              </span>
              <span className="orders-mono-font break-all text-xs leading-4 text-[#121C2C]">
                {order.customer?.peppol_endpoint ?? "—"}
              </span>
            </div>

            <div className="flex flex-col gap-1 pt-1 lg:col-span-2">
              <span className="text-[11px] font-medium leading-[14px] tracking-[0.2px] text-[#434655]">
                Valuta
              </span>
              <span className="text-[13px] leading-[18px] text-[#121C2C]">
                {currency}
              </span>
            </div>

            <div className="flex flex-col gap-1 pt-1 lg:col-span-2">
              <span className="text-[11px] font-medium leading-[14px] tracking-[0.2px] text-[#434655]">
                Documento sorgente
              </span>
              <span className="break-all text-[13px] leading-[18px] text-[#121C2C]">
                {order.source_file ?? "—"}
              </span>
            </div>
          </div>
        </article>

        {/* Articoli e righe ordine */}

        <article className="flex flex-col rounded-md border border-[#D0D5E2] bg-white">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D0D5E2] p-5">
            <div>
              <h2 className="text-[15px] font-semibold leading-5 text-[#121C2C]">
                Articoli e righe ordine
              </h2>
              <p className="mt-1 text-xs leading-4 text-[#434655]">
                {lines.length}{" "}
                {lines.length === 1 ? "riga importata" : "righe importate"}{" "}
                dal documento Peppol
              </p>
            </div>

            {order.delivery && (
              <div className="flex items-center gap-2 rounded border border-[#D0D5E2] bg-[#F0F3FF] px-3 py-2">
                <Truck className="h-4 w-4 text-[#0037B0]" />
                <span className="text-xs font-medium text-[#434655]">
                  Consegnato: {formatNumber(totalDelivered)} /{" "}
                  {formatNumber(totalOrdered)}
                </span>
              </div>
            )}
          </header>

          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[950px] border-collapse text-left">
              <thead className="border-b border-[#D0D5E2] bg-[#F0F3FF]">
                <tr>
                  <th className="whitespace-nowrap py-3.5 pl-6 pr-4 text-xs font-semibold text-[#434655]">
                    Stato
                  </th>
                  <th className="whitespace-nowrap px-4 py-3.5 text-xs font-semibold text-[#434655]">
                    Codice
                  </th>
                  <th className="px-4 py-3.5 text-xs font-semibold text-[#434655]">
                    Descrizione articolo
                  </th>
                  <th className="whitespace-nowrap px-4 py-3.5 text-right text-xs font-semibold text-[#434655]">
                    Q.tà evasa
                  </th>
                  <th className="whitespace-nowrap px-4 py-3.5 text-right text-xs font-semibold text-[#434655]">
                    Prezzo unit.
                  </th>
                  <th className="whitespace-nowrap px-4 py-3.5 text-right text-xs font-semibold text-[#434655]">
                    IVA
                  </th>
                  <th className="whitespace-nowrap py-3.5 pl-4 pr-6 text-right text-xs font-semibold text-[#434655]">
                    Subtotale
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#D0D5E2]">
                {lines.map((line, index) => {
                  const deliveryLine = deliveryLines.find(
                    (item) => item.order_line_id === line.id,
                  );

                  const orderedQuantity = Number(line.quantity ?? 0);
                  const deliveredQuantity = Number(
                    deliveryLine?.delivered_quantity ?? 0,
                  );

                  const progress =
                    orderedQuantity > 0
                      ? Math.min(
                          100,
                          (deliveredQuantity / orderedQuantity) * 100,
                        )
                      : 0;

                  const lineStatus = deliveryLine?.status ?? "NON_CONSEGNATO";

                  return (
                    <tr
                      key={line.id ?? index}
                      className="transition duration-150 hover:bg-[#F0F3FF]"
                    >
                      <td className="whitespace-nowrap py-4 pl-6 pr-4 align-middle">
                        <DeliveryStatusBadge status={lineStatus} />
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 align-middle">
                        <span className="orders-mono-font text-xs font-medium text-[#121C2C]">
                          {line.supplier_product_code}
                        </span>
                      </td>

                      <td className="px-4 py-4 align-middle">
                        <div className="flex min-w-[220px] flex-col gap-1">
                          <span className="text-sm leading-5 text-[#121C2C]">
                            {line.description ?? "—"}
                          </span>

                          {line.is_zero_value && (
                            <span className="w-fit rounded bg-[#E7EEFF] px-2 py-0.5 text-[10px] font-medium text-[#434655]">
                              Riga a valore zero
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-4 text-right align-middle">
                        <div className="flex min-w-[150px] flex-col items-end gap-1.5">
                          <span className="text-[13px] font-semibold leading-[18px] tabular-nums text-[#434655]">
                            {formatNumber(deliveredQuantity)} /{" "}
                            {formatNumber(orderedQuantity)}{" "}
                            {(line.unit ?? "").toUpperCase() === "C62"
                              ? "PZ"
                              : line.unit ?? ""}
                          </span>

                          <div
                            className="h-1.5 w-24 overflow-hidden rounded-full bg-[#E7EEFF]"
                            aria-label={`${Math.round(progress)}% consegnato`}
                          >
                            <div
                              className={`h-full rounded-full ${
                                progress >= 100
                                  ? "bg-[#006A63]"
                                  : progress > 0
                                    ? "bg-[#D97707]"
                                    : "bg-[#747686]"
                              }`}
                              style={{ width: `${progress}%` }}
                            />
                          </div>

                          {deliveryLine && (
                            <DeliveryLineControl
                              line={deliveryLine}
                              saving={deliveryUpdate.isPending}
                              onSave={(quantity) =>
                                saveDeliveryQuantity(
                                  deliveryLine.order_line_id,
                                  quantity,
                                )
                              }
                            />
                          )}
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 text-right align-middle">
                        <span className="text-sm tabular-nums text-[#434655]">
                          {formatCurrency(line.unit_price)}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-4 py-4 text-right align-middle">
                        <span className="text-sm tabular-nums text-[#434655]">
                          {formatNumber(line.vat_rate)}%
                        </span>
                      </td>

                      <td className="whitespace-nowrap py-4 pl-4 pr-6 text-right align-middle">
                        <span className="text-[13px] font-semibold leading-[18px] tabular-nums text-[#121C2C]">
                          {formatCurrency(line.line_total)}
                        </span>
                      </td>
                    </tr>
                  );
                })}

                {lines.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-6 py-12 text-center text-sm text-[#747686]"
                    >
                      Nessuna riga presente nell&apos;ordine.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {deliveryUpdate.isError && (
            <p className="border-t border-[#FFDAD6] bg-[#FFF0EE] px-5 py-3 text-sm text-[#BA1A1A]">
              {humanizeError(deliveryUpdate.error)}
            </p>
          )}

          <footer className="flex flex-col items-end gap-2 border-t border-[#D0D5E2] bg-[#F0F3FF]/50 p-5">
            <div className="flex w-full items-center justify-between gap-6 sm:w-80">
              <span className="text-sm text-[#434655]">Imponibile</span>
              <span className="text-sm tabular-nums text-[#121C2C]">
                {formatCurrency(order.net_amount)}
              </span>
            </div>

            <div className="flex w-full items-center justify-between gap-6 sm:w-80">
              <span className="text-sm text-[#434655]">IVA</span>
              <span className="text-sm tabular-nums text-[#121C2C]">
                {formatCurrency(order.vat_amount)}
              </span>
            </div>

            <div className="flex w-full items-center justify-between gap-6 border-t border-[#D0D5E2] pt-3 sm:w-80">
              <span className="text-[15px] font-semibold text-[#121C2C]">
                Totale ordine
              </span>
              <span className="text-xl font-semibold tabular-nums text-[#0037B0]">
                {formatCurrency(order.total_amount)}
              </span>
            </div>
          </footer>
        </article>

        {/* Documenti collegati e cronologia */}

        <section className="grid items-stretch gap-4 lg:grid-cols-2">
          <article className="flex flex-col gap-4 rounded-md border border-[#D0D5E2] bg-white p-5">
            <header>
              <h2 className="flex items-center gap-2 text-[15px] font-semibold leading-5 text-[#121C2C]">
                <FileText className="h-5 w-5 text-[#0037B0]" />
                Documenti collegati
              </h2>
              <p className="mt-1 text-xs leading-4 text-[#434655]">
                Evasione logistica e fatturazione
              </p>
            </header>

            <div className="flex flex-col gap-3">
              {ddts.length > 0 ? (
                ddts.map((ddt) => (
                  <div
                    key={ddt.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded border border-[#D0D5E2] bg-[#F0F3FF]/50 p-4"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-[#DCE1FF] text-[#0037B0]">
                        <Truck className="h-5 w-5" />
                      </div>

                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#121C2C]">
                          DDT #{ddt.number}
                        </p>
                        <p className="mt-1 text-xs text-[#434655]">
                          {ddt.status} · {formatDate(ddt.date)}
                        </p>
                      </div>
                    </div>

                    <Button
                      asChild
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 rounded border-[#D0D5E2] bg-white text-xs text-[#0037B0]"
                    >
                      <Link
                        to="/ddts/$id"
                        params={{ id: String(ddt.id) }}
                      >
                        Apri DDT
                        <ArrowRight className="ml-1 h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </div>
                ))
              ) : (
                <div className="flex flex-col items-center gap-2 rounded border border-dashed border-[#D0D5E2] px-4 py-8 text-center">
                  <Truck className="h-8 w-8 text-[#747686]/50" />
                  <p className="text-sm font-medium text-[#434655]">
                    Nessun DDT collegato
                  </p>
                  <p className="text-xs leading-4 text-[#747686]">
                    I documenti di trasporto associati all&apos;ordine
                    appariranno qui.
                  </p>
                </div>
              )}

              <div className="rounded border border-dashed border-[#D0D5E2] p-4">
                <div className="flex items-center gap-3">
                  <ReceiptText className="h-5 w-5 shrink-0 text-[#747686]" />
                  <div>
                    <p className="text-sm font-medium text-[#121C2C]">
                      Fattura di vendita
                    </p>
                    <p className="mt-1 text-xs leading-4 text-[#747686]">
                      Non è disponibile un collegamento fattura nei dati
                      attualmente restituiti dall&apos;ordine.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </article>

          <article className="flex flex-col gap-4 rounded-md border border-[#D0D5E2] bg-white p-5">
            <header>
              <h2 className="flex items-center gap-2 text-[15px] font-semibold leading-5 text-[#121C2C]">
                <Clock3 className="h-5 w-5 text-[#0037B0]" />
                Cronologia Peppol / NSO
              </h2>
              <p className="mt-1 text-xs leading-4 text-[#434655]">
                Eventi ricavati dall&apos;ordine e dai DDT effettivamente
                collegati.
              </p>
            </header>

            <div className="relative flex flex-col gap-5 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-[#D0D5E2]">
              <div className="relative flex gap-3">
                <span className="z-10 mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-2 border-[#0037B0] bg-white" />

                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#121C2C]">
                    Ordine {order.order_number}
                  </p>
                  <p className="mt-1 text-xs leading-4 text-[#434655]">
                    {formatDate(order.order_date)} · Ordine importato
                  </p>
                </div>
              </div>

              {ddts
                .slice()
                .sort((a, b) => {
                  const dateA = a.date ? new Date(a.date).getTime() : 0;
                  const dateB = b.date ? new Date(b.date).getTime() : 0;
                  return dateB - dateA;
                })
                .map((ddt) => (
                  <div
                    key={ddt.id}
                    className="relative flex gap-3"
                  >
                    <span className="z-10 mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-2 border-[#006A63] bg-white" />

                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#121C2C]">
                        DDT #{ddt.number}
                      </p>
                      <p className="mt-1 text-xs leading-4 text-[#434655]">
                        {formatDate(ddt.date)} ·{" "}
                        {formatNumber(ddt.quantity)} unità · {ddt.status}
                      </p>
                    </div>
                  </div>
                ))}

              {ddts.length === 0 && (
                <p className="pl-6 text-xs leading-4 text-[#747686]">
                  Non risultano ancora eventi di consegna collegati.
                </p>
              )}
            </div>
          </article>
        </section>
      </main>

      {/* Modifica ordine */}

      <OrderEditDialog
        order={order}
        open={editOpen}
        onOpenChange={setEditOpen}
        onSaved={() => {
          void q.refetch();
        }}
      />

      {/* Ripristino XML */}

      <AlertDialog
        open={restoreOpen}
        onOpenChange={setRestoreOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Ripristinare i dati originali XML?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Le modifiche manuali dell&apos;ordine verranno sostituite
              dai valori presenti nell&apos;XML originale archiviato.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {preview.isLoading && (
            <p className="text-sm text-[#434655]">
              Lettura XML originale…
            </p>
          )}

          {preview.isError && (
            <p className="text-sm text-[#BA1A1A]">
              {humanizeError(preview.error)}
            </p>
          )}

          {preview.data && (
            <div className="space-y-2 rounded border border-[#D0D5E2] bg-[#F0F3FF] p-4 text-sm">
              <div>
                <span className="text-[#747686]">XML:</span>{" "}
                <strong>{preview.data.original.order_number}</strong>
              </div>
              <div>
                <span className="text-[#747686]">Data:</span>{" "}
                {formatDate(preview.data.original.order_date)}
              </div>
              <div>
                <span className="text-[#747686]">Cliente:</span>{" "}
                {preview.data.original.customer_name}
              </div>
              <div>
                <span className="text-[#747686]">Totale:</span>{" "}
                {formatCurrency(preview.data.original.total_gross)}
              </div>
              <div>
                <span className="text-[#747686]">Righe:</span>{" "}
                {preview.data.original.lines.length}
              </div>
            </div>
          )}

          {restore.isError && (
            <p className="text-sm text-[#BA1A1A]">
              {humanizeError(restore.error)}
            </p>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel>Annulla</AlertDialogCancel>
            <AlertDialogAction
              disabled={!preview.data || restore.isPending}
              onClick={() => restore.mutate()}
            >
              {restore.isPending ? "Ripristino…" : "Ripristina"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Eliminazione ordine */}

      <AlertDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Eliminare l&apos;ordine?
            </AlertDialogTitle>
            <AlertDialogDescription>
              L&apos;ordine <strong>{order.order_number}</strong> verrà
              rimosso dal database e dalle analisi. Il documento originale
              resta invariato nell&apos;archivio.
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
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? "Eliminazione…" : "Elimina ordine"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
