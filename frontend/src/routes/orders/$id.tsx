
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileCode2,
  FileText,
  Pencil,
  RotateCcw,
  Trash2,
  Truck,
  Package,
  ReceiptText,
  CalendarDays,
} from "lucide-react";

import { PageHeader } from "@/components/app/page-header";
import { DataTable, type DataTableColumn } from "@/components/app/data-table";
import { ProductCodeBadge, ZeroValueBadge } from "@/components/app/badges";
import { OrderEditDialog } from "@/components/app/order-edit-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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

import {
  deleteOrder,
  getOrder,
  getRestorePreview,
  restoreOrder,
  updateOrderDeliveryLine,
} from "@/services/orders";

import { humanizeError } from "@/services/api";
import { formatCurrency, formatDate, formatNumber } from "@/lib/format";
import type { OrderLine } from "@/types";

export const Route = createFileRoute("/orders/$id")({
  component: OrderDetailPage,
});

function DeliveryStatusBadge({ status }: { status: string }) {
  const labels: Record<string, string> = {
    NON_CONSEGNATO: "Non consegnato",
    PARZIALMENTE_CONSEGNATO: "Parzialmente consegnato",
    COMPLETAMENTE_CONSEGNATO: "Completamente consegnato",
    SOVRACONSEGNATO: "Sovraconsegnato",
  };

  const styles: Record<string, string> = {
    NON_CONSEGNATO: "border-rose-200 bg-rose-50 text-rose-700",
    PARZIALMENTE_CONSEGNATO: "border-amber-200 bg-amber-50 text-amber-700",
    COMPLETAMENTE_CONSEGNATO: "border-emerald-200 bg-emerald-50 text-emerald-700",
    SOVRACONSEGNATO: "border-orange-200 bg-orange-50 text-orange-700",
  };

  return (
    <Badge
      variant="outline"
      className={styles[status] ?? ""}
    >
      {labels[status] ?? status}
    </Badge>
  );
}

function OrderStatusBadge({ status }: { status?: string }) {
  if (status === "EVASO") {
    return (
      <Badge className="gap-1.5 border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-50">
        <CheckCircle2 className="size-3" />
        Evaso
      </Badge>
    );
  }

  if (status === "PARZIALE") {
    return (
      <Badge className="gap-1.5 border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-50">
        <Clock3 className="size-3" />
        Parzialmente evaso
      </Badge>
    );
  }

  return (
    <Badge className="gap-1.5 border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-50">
      <Clock3 className="size-3" />
      Da evadere
    </Badge>
  );
}

function DeliveryLineControl({
  line,
  saving,
  onSave,
}: {
  line: {
    ordered_quantity: number;
    delivered_quantity: number;
    manual_delivered_quantity?: number | null;
  };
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
    <div className="min-w-[190px] space-y-2">
      <div className="flex items-center gap-2">
        <Input
          className="h-9 w-24"
          type="number"
          min="0"
          step="0.01"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          disabled={saving}
          aria-label="Quantità consegnata"
        />

        <Button
          size="sm"
          disabled={saving || !valid}
          onClick={() => onSave(quantity)}
        >
          Salva
        </Button>
      </div>

      <div className="flex flex-wrap gap-1">
        <Button
          size="sm"
          variant="ghost"
          disabled={saving}
          onClick={() => onSave(0)}
        >
          Non consegnato
        </Button>

        <Button
          size="sm"
          variant="ghost"
          disabled={saving}
          onClick={() => onSave(line.ordered_quantity)}
        >
          Completo
        </Button>

        {line.manual_delivered_quantity != null && (
          <Button
            size="sm"
            variant="ghost"
            disabled={saving}
            onClick={() => onSave(null)}
          >
            Usa DDT
          </Button>
        )}
      </div>

      {line.manual_delivered_quantity != null && (
        <p className="text-[10px] text-muted-foreground">
          Quantità manuale attiva
        </p>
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

  const o = q.data;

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

  const delivery = o?.delivery;

  const deliveryByLine = useMemo(() => {
    const map = new Map<number, (typeof delivery.lines)[number]>();

    delivery?.lines.forEach((line) => {
      map.set(line.order_line_id, line);
    });

    return map;
  }, [delivery]);

  const cols: DataTableColumn<OrderLine>[] = [
    {
      key: "line",
      header: "Riga",
      cell: (line) => line.line_number ?? "—",
    },
    {
      key: "code",
      header: "Codice",
      cell: (line) => (
        <ProductCodeBadge code={line.supplier_product_code} />
      ),
    },
    {
      key: "desc",
      header: "Descrizione",
      className: "min-w-[280px] whitespace-normal",
      cell: (line) => (
        <div className="flex items-center gap-2">
          <span>{line.description ?? "—"}</span>
          {line.is_zero_value && <ZeroValueBadge />}
        </div>
      ),
    },
    {
      key: "qty",
      header: "Quantità",
      align: "right",
      cell: (line) =>
        `${formatNumber(line.quantity)} ${
          (line.unit ?? "").toUpperCase() === "C62"
            ? "PZ"
            : (line.unit ?? "")
        }`,
    },
    {
      key: "price",
      header: "Prezzo unitario",
      align: "right",
      cell: (line) => formatCurrency(line.unit_price),
    },
    {
      key: "net",
      header: "Imponibile",
      align: "right",
      cell: (line) => formatCurrency(line.line_net),
    },
    {
      key: "vat",
      header: "IVA",
      align: "right",
      cell: (line) => `${formatNumber(line.vat_rate)}%`,
    },
    {
      key: "vatamt",
      header: "IVA €",
      align: "right",
      cell: (line) => formatCurrency(line.vat_amount),
    },
    {
      key: "total",
      header: "Totale",
      align: "right",
      cell: (line) => (
        <span className="font-semibold">
          {formatCurrency(line.line_total)}
        </span>
      ),
    },
  ];

  if (q.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 animate-pulse rounded bg-muted" />
        <div className="h-40 animate-pulse rounded-lg bg-muted" />
        <div className="h-72 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (q.isError || !o) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <Package className="size-9 text-muted-foreground" />
          <p className="font-semibold">Ordine non trovato</p>
          <p className="text-sm text-muted-foreground">
            Non è stato possibile recuperare i dati dell&apos;ordine.
          </p>
          <Button asChild variant="outline">
            <Link to="/orders">
              <ArrowLeft className="size-4" />
              Torna agli ordini
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-6">
      {/* Intestazione ordine */}
      <section className="space-y-3">
        <Link
          to="/orders"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          <ArrowLeft className="size-4" />
          Torna a Ordini Clienti
        </Link>

        <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
                Ordine {o.order_number}
              </h1>
              <OrderStatusBadge status={o.status} />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <CalendarDays className="size-4" />
              <span>Emesso il {formatDate(o.order_date)}</span>
              <span>·</span>
              <span>{o.customer_name ?? "Cliente non disponibile"}</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => setEditOpen(true)}
            >
              <Pencil className="size-4" />
              Modifica
            </Button>

            <Button
              variant="outline"
              onClick={() => setRestoreOpen(true)}
            >
              <RotateCcw className="size-4" />
              Ripristina da XML
            </Button>

            <Button
              variant="outline"
              className="text-destructive"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="size-4" />
              Elimina
            </Button>
          </div>
        </div>
      </section>

      {/* Cliente e riepilogo economico */}
      <section className="grid gap-4 xl:grid-cols-12">
        <Card className="rounded-md border shadow-none xl:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-base">
              Cliente e destinazione
            </CardTitle>
            <ReceiptText className="size-5 text-muted-foreground" />
          </CardHeader>

          <CardContent className="grid gap-5 border-t pt-5 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <p className="text-xs font-medium text-muted-foreground">
                Ragione sociale
              </p>
              <p className="font-semibold">
                {o.customer_name ?? "Cliente non disponibile"}
              </p>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">
                Partita IVA
              </p>
              <p className="font-mono text-sm">
                {o.customer_vat ?? "—"}
              </p>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">
                Valuta
              </p>
              <p className="text-sm">
                {o.currency ?? "EUR"}
              </p>
            </div>

            {o.customer?.peppol_endpoint && (
              <div className="space-y-1 sm:col-span-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Endpoint Peppol
                </p>
                <p className="break-all font-mono text-xs">
                  {o.customer.peppol_endpoint}
                </p>
              </div>
            )}

            <div className="space-y-1 border-t pt-3 sm:col-span-2">
              <p className="text-xs font-medium text-muted-foreground">
                Documento sorgente
              </p>
              <p className="flex items-center gap-2 break-all text-sm">
                <FileCode2 className="size-4 shrink-0 text-muted-foreground" />
                {o.source_file ?? "File originale non disponibile"}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-md border shadow-none xl:col-span-7">
          <CardHeader>
            <CardTitle className="text-base">
              Riepilogo economico
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Valori complessivi dell&apos;ordine
            </p>
          </CardHeader>

          <CardContent className="grid gap-4 border-t pt-5 sm:grid-cols-3">
            <div className="rounded-md bg-muted/40 p-4">
              <p className="text-xs font-medium text-muted-foreground">
                Imponibile
              </p>
              <p className="mt-2 text-xl font-semibold tabular-nums">
                {formatCurrency(o.net_amount)}
              </p>
            </div>

            <div className="rounded-md bg-muted/40 p-4">
              <p className="text-xs font-medium text-muted-foreground">
                IVA
              </p>
              <p className="mt-2 text-xl font-semibold tabular-nums">
                {formatCurrency(o.vat_amount)}
              </p>
            </div>

            <div className="rounded-md border border-primary/20 bg-primary/[0.04] p-4">
              <p className="text-xs font-medium text-muted-foreground">
                Totale ordine
              </p>
              <p className="mt-2 text-xl font-semibold tabular-nums text-primary">
                {formatCurrency(o.total_amount)}
              </p>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Stato consegne */}
      {delivery && (
        <Card className="rounded-md border shadow-none">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Truck className="size-5" />
                  Stato consegne
                </CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">
                  Quantità calcolate dai DDT collegati alle righe
                  dell&apos;ordine.
                </p>
              </div>

              <DeliveryStatusBadge status={delivery.status} />
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-md border p-4">
                <p className="text-xs text-muted-foreground">Ordinato</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">
                  {formatNumber(delivery.ordered_quantity)}
                </p>
              </div>

              <div className="rounded-md border p-4">
                <p className="text-xs text-muted-foreground">Consegnato</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-emerald-700">
                  {formatNumber(delivery.delivered_quantity)}
                </p>
              </div>

              <div className="rounded-md border p-4">
                <p className="text-xs text-muted-foreground">Residuo</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">
                  {formatNumber(delivery.residual_quantity)}
                </p>
              </div>

              <div className="rounded-md border p-4">
                <p className="text-xs text-muted-foreground">
                  Sovraconsegnato
                </p>
                <p className="mt-1 text-xl font-semibold tabular-nums">
                  {formatNumber(delivery.over_quantity ?? 0)}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="border-y bg-muted/30">
                  <tr>
                    <th className="px-3 py-3 text-left">Prodotto</th>
                    <th className="px-3 py-3 text-right">Ordinato</th>
                    <th className="px-3 py-3 text-right">Consegnato</th>
                    <th className="px-3 py-3 text-right">Residuo</th>
                    <th className="px-3 py-3 text-left">Stato</th>
                    <th className="px-3 py-3 text-left">Gestione</th>
                  </tr>
                </thead>

                <tbody>
                  {delivery.lines.map((line) => (
                    <tr
                      key={line.order_line_id}
                      className="border-b align-top last:border-0"
                    >
                      <td className="px-3 py-4">
                        <p className="font-medium">
                          {line.supplier_product_code}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {line.description ?? "—"}
                        </p>
                      </td>

                      <td className="px-3 py-4 text-right tabular-nums">
                        {formatNumber(line.ordered_quantity)}{" "}
                        {line.unit_code ?? ""}
                      </td>

                      <td className="px-3 py-4 text-right font-semibold tabular-nums">
                        {formatNumber(line.delivered_quantity)}{" "}
                        {line.unit_code ?? ""}
                        {line.manual_delivered_quantity != null && (
                          <p className="mt-1 text-[10px] font-normal text-muted-foreground">
                            Quantità manuale
                          </p>
                        )}
                      </td>

                      <td className="px-3 py-4 text-right font-semibold tabular-nums">
                        {formatNumber(line.residual_quantity)}{" "}
                        {line.unit_code ?? ""}
                      </td>

                      <td className="px-3 py-4">
                        <DeliveryStatusBadge status={line.status} />
                      </td>

                      <td className="px-3 py-4">
                        <DeliveryLineControl
                          line={line}
                          saving={deliveryUpdate.isPending}
                          onSave={(quantity) =>
                            deliveryUpdate.mutate({
                              lineId: line.order_line_id,
                              quantity,
                            })
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {deliveryUpdate.isError && (
              <p className="text-sm text-destructive">
                {humanizeError(deliveryUpdate.error)}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Articoli e righe ordine */}
      <Card className="overflow-hidden rounded-md border shadow-none">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">
                Articoli e righe ordine
              </CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                Dettaglio delle righe importate dal documento Peppol.
              </p>
            </div>

            <Badge variant="outline">
              {o.lines.length} {o.lines.length === 1 ? "riga" : "righe"}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <DataTable
            columns={cols}
            rows={o.lines}
            isLoading={false}
            isError={false}
            emptyTitle="Nessuna riga ordine"
            getRowId={(line, index) => String(line.id ?? index)}
          />
        </CardContent>

        <footer className="flex flex-col items-end gap-2 border-t bg-muted/30 p-5">
          <div className="flex w-full items-center justify-between gap-6 sm:w-80">
            <span className="text-sm text-muted-foreground">
              Imponibile
            </span>
            <span className="text-sm tabular-nums">
              {formatCurrency(o.net_amount)}
            </span>
          </div>

          <div className="flex w-full items-center justify-between gap-6 sm:w-80">
            <span className="text-sm text-muted-foreground">
              IVA
            </span>
            <span className="text-sm tabular-nums">
              {formatCurrency(o.vat_amount)}
            </span>
          </div>

          <div className="flex w-full items-center justify-between gap-6 border-t pt-3 sm:w-80">
            <span className="font-semibold">
              Totale ordine
            </span>
            <span className="text-xl font-semibold tabular-nums text-primary">
              {formatCurrency(o.total_amount)}
            </span>
          </div>
        </footer>
      </Card>

      {/* Documenti collegati e cronologia */}
      <section className="grid items-stretch gap-4 lg:grid-cols-2">
        <Card className="rounded-md border shadow-none">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="size-5" />
              Documenti collegati
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              DDT associati a questo ordine.
            </p>
          </CardHeader>

          <CardContent className="space-y-3">
            {delivery?.ddts.length ? (
              delivery.ddts.map((ddt) => (
                <div
                  key={ddt.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/20 p-4"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                      <Truck className="size-5" />
                    </div>

                    <div className="min-w-0">
                      <p className="font-semibold">
                        DDT {ddt.number}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatDate(ddt.date)} ·{" "}
                        {formatNumber(ddt.quantity)} unità
                      </p>
                    </div>
                  </div>

                  <Button asChild size="sm" variant="outline">
                    <Link
                      to="/ddts/$id"
                      params={{ id: String(ddt.id) }}
                    >
                      Apri DDT
                      <ArrowRight className="size-4" />
                    </Link>
                  </Button>
                </div>
              ))
            ) : (
              <div className="flex flex-col items-center gap-2 rounded-md border border-dashed px-4 py-8 text-center">
                <Truck className="size-8 text-muted-foreground/50" />
                <p className="text-sm font-medium">
                  Nessun DDT collegato
                </p>
                <p className="text-xs text-muted-foreground">
                  I documenti di trasporto associati all&apos;ordine
                  appariranno qui.
                </p>
              </div>
            )}

            <div className="rounded-md border border-dashed p-4">
              <div className="flex items-center gap-3">
                <ReceiptText className="size-5 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">
                    Fattura di vendita
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Il collegamento della fattura non è attualmente
                    disponibile nei dati dell&apos;ordine.
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-md border shadow-none">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock3 className="size-5" />
              Cronologia ordine e consegne
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Eventi ricavati dalla data dell&apos;ordine e dai DDT
              effettivamente collegati.
            </p>
          </CardHeader>

          <CardContent>
            <div className="relative space-y-5 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-border">
              <div className="relative flex gap-3">
                <span className="z-10 mt-1 size-3.5 shrink-0 rounded-full border-2 border-primary bg-background" />

                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    Ordine {o.order_number}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatDate(o.order_date)} · Ordine importato
                  </p>
                </div>
              </div>

              {delivery?.ddts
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
                    <span className="z-10 mt-1 size-3.5 shrink-0 rounded-full border-2 border-emerald-600 bg-background" />

                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        DDT {ddt.number}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {formatDate(ddt.date)} ·{" "}
                        {formatNumber(ddt.quantity)} unità · {ddt.status}
                      </p>
                    </div>
                  </div>
                ))}

              {!delivery?.ddts.length && (
                <p className="pl-6 text-xs text-muted-foreground">
                  Non risultano ancora eventi di consegna collegati.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Modifica ordine */}
      <OrderEditDialog
        order={o}
        open={editOpen}
        onOpenChange={setEditOpen}
        onSaved={() => q.refetch()}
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
            <p className="text-sm text-muted-foreground">
              Lettura XML originale…
            </p>
          )}

          {preview.isError && (
            <p className="text-sm text-destructive">
              {humanizeError(preview.error)}
            </p>
          )}

          {preview.data && (
            <div className="space-y-2 rounded-md border bg-muted/30 p-4 text-sm">
              <div>
                <span className="text-muted-foreground">XML:</span>{" "}
                <strong>{preview.data.original.order_number}</strong>
              </div>

              <div>
                <span className="text-muted-foreground">Data:</span>{" "}
                {formatDate(preview.data.original.order_date)}
              </div>

              <div>
                <span className="text-muted-foreground">Cliente:</span>{" "}
                {preview.data.original.customer_name}
              </div>

              <div>
                <span className="text-muted-foreground">Totale:</span>{" "}
                {formatCurrency(preview.data.original.total_gross)}
              </div>

              <div>
                <span className="text-muted-foreground">Righe:</span>{" "}
                {preview.data.original.lines.length}
              </div>
            </div>
          )}

          {restore.isError && (
            <p className="text-sm text-destructive">
              {humanizeError(restore.error)}
            </p>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel>
              Annulla
            </AlertDialogCancel>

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
              L&apos;ordine <strong>{o.order_number}</strong> verrà
              rimosso dal database e dalle analisi. Il documento
              originale resta invariato nell&apos;archivio.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {remove.isError && (
            <p className="text-sm text-destructive">
              {humanizeError(remove.error)}
            </p>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel>
              Annulla
            </AlertDialogCancel>

            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? "Eliminazione…" : "Elimina ordine"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
