
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileText,
  Pencil,
  RotateCcw,
  Trash2,
  Truck,
  Package,
  ReceiptText,
  FileCode2,
} from "lucide-react";

import { OrderEditDialog } from "@/components/app/order-edit-dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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

const C = {
  background: "#F4F6FB",
  surface: "#FFFFFF",
  surfaceLow: "#F0F3FF",
  surfaceContainer: "#E7EEFF",
  text: "#121C2C",
  muted: "#434655",
  outline: "#D0D5E2",
  primary: "#0037B0",
  primaryContainer: "#DCE1FF",
  secondary: "#006A63",
  secondaryContainer: "#99EFE5",
  tertiary: "#6B3700",
  tertiaryContainer: "#FFDCC3",
  error: "#BA1A1A",
  errorContainer: "#FFDAD6",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  color: C.muted,
  fontSize: 11,
  lineHeight: "14px",
  fontWeight: 500,
  letterSpacing: "0.2px",
};

const valueStyle: React.CSSProperties = {
  color: C.text,
  fontSize: 14,
  lineHeight: "20px",
};

const cardStyle: React.CSSProperties = {
  background: C.surface,
  border: `1px solid ${C.outline}`,
  borderRadius: 8,
};

const smallButtonStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  minHeight: 38,
  padding: "8px 14px",
  border: `1px solid ${C.outline}`,
  borderRadius: 6,
  background: C.surface,
  color: C.text,
  fontSize: 13,
  fontWeight: 500,
  whiteSpace: "nowrap",
};

type ExtraOrderFields = {
  customer?: {
    id?: number;
    name?: string;
    vat_number?: string | null;
    peppol_endpoint?: string | null;
    address?: string | null;
    street?: string | null;
    city?: string | null;
    postal_code?: string | null;
    province?: string | null;
    delivery_address?: string | null;
    codice_univoco?: string | null;
    recipient_code?: string | null;
  };
  cig?: string | null;
  delivery_address?: string | null;
  delivery_due_date?: string | null;
  requested_delivery_date?: string | null;
  source_file?: string | null;
};

function OrderStatusBadge({ status }: { status?: string }) {
  const isComplete = status === "EVASO";
  const isPartial = status === "PARZIALE";

  const background = isComplete
    ? C.secondaryContainer
    : isPartial
      ? C.tertiaryContainer
      : C.surfaceContainer;

  const color = isComplete
    ? "#00201D"
    : isPartial
      ? C.tertiary
      : C.muted;

  const label = isComplete
    ? "Evaso"
    : isPartial
      ? "Parzialmente evaso"
      : "Da evadere";

  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1"
      style={{
        background,
        color,
        fontSize: 11,
        lineHeight: "16px",
        fontWeight: 600,
      }}
    >
      {isComplete ? (
        <CheckCircle2 size={13} />
      ) : (
        <Clock3 size={13} />
      )}
      {label}
    </span>
  );
}

function DeliveryLineStatus({
  ordered,
  delivered,
}: {
  ordered: number;
  delivered: number;
}) {
  const complete = ordered > 0 && delivered >= ordered;
  const partial = delivered > 0 && delivered < ordered;

  const label = complete
    ? "Evaso"
    : partial
      ? "Parziale"
      : "Non evaso";

  const background = complete
    ? C.secondaryContainer
    : partial
      ? C.tertiaryContainer
      : C.surfaceContainer;

  const color = complete
    ? "#00201D"
    : partial
      ? C.tertiary
      : C.muted;

  const dot = complete
    ? C.secondary
    : partial
      ? "#D97707"
      : "#747686";

  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1"
      style={{
        background,
        color,
        fontSize: 11,
        lineHeight: "14px",
        fontWeight: 500,
      }}
    >
      <span
        className="inline-block size-2 rounded-full"
        style={{ background: dot }}
      />
      {label}
    </span>
  );
}

function DeliveryQuantityControl({
  ordered,
  delivered,
  unit,
  manualQuantity,
  saving,
  onSave,
}: {
  ordered: number;
  delivered: number;
  unit?: string | null;
  manualQuantity?: number | null;
  saving: boolean;
  onSave: (quantity: number | null) => void;
}) {
  const [value, setValue] = useState(String(delivered ?? 0));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    setValue(String(delivered ?? 0));
  }, [delivered]);

  const normalizedUnit =
    (unit ?? "").toUpperCase() === "C62"
      ? "PZ"
      : (unit ?? "").toUpperCase();

  const percentage =
    ordered > 0
      ? Math.min(100, Math.max(0, (delivered / ordered) * 100))
      : 0;

  const complete = ordered > 0 && delivered >= ordered;
  const partial = delivered > 0 && delivered < ordered;

  const progressColor = complete
    ? C.secondary
    : partial
      ? "#D97707"
      : "#747686";

  const parsed = Number(value);
  const valid = Number.isFinite(parsed) && parsed >= 0;

  return (
    <div className="flex min-w-[145px] flex-col items-end gap-1.5">
      {!editing ? (
        <>
          <span
            className="font-semibold tabular-nums"
            style={{
              color: complete
                ? C.secondary
                : partial
                  ? C.tertiary
                  : C.muted,
              fontSize: 13,
            }}
          >
            {formatNumber(delivered)} / {formatNumber(ordered)}{" "}
            {normalizedUnit}
          </span>

          <div
            className="h-1.5 w-24 overflow-hidden rounded-full"
            style={{ background: C.surfaceContainer }}
          >
            <div
              className="h-full rounded-full"
              style={{
                width: `${percentage}%`,
                background: progressColor,
              }}
            />
          </div>

          <button
            type="button"
            className="text-xs underline"
            style={{ color: C.primary }}
            onClick={() => setEditing(true)}
          >
            Modifica quantità
          </button>
        </>
      ) : (
        <div className="flex min-w-[190px] flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min="0"
              step="0.01"
              className="h-8 w-24 text-right"
              value={value}
              disabled={saving}
              aria-label="Quantità evasa"
              onChange={(event) => setValue(event.target.value)}
            />
            <Button
              size="sm"
              className="h-8"
              disabled={saving || !valid}
              onClick={() => {
                onSave(parsed);
                setEditing(false);
              }}
            >
              Salva
            </Button>
          </div>

          <div className="flex flex-wrap justify-end gap-1">
            <button
              type="button"
              className="text-xs underline"
              style={{ color: C.muted }}
              disabled={saving}
              onClick={() => {
                onSave(0);
                setEditing(false);
              }}
            >
              Azzera
            </button>
            <button
              type="button"
              className="text-xs underline"
              style={{ color: C.muted }}
              disabled={saving}
              onClick={() => {
                onSave(ordered);
                setEditing(false);
              }}
            >
              Completo
            </button>
            {manualQuantity != null && (
              <button
                type="button"
                className="text-xs underline"
                style={{ color: C.muted }}
                disabled={saving}
                onClick={() => {
                  onSave(null);
                  setEditing(false);
                }}
              >
                Usa DDT
              </button>
            )}
            <button
              type="button"
              className="text-xs underline"
              style={{ color: C.error }}
              onClick={() => {
                setValue(String(delivered));
                setEditing(false);
              }}
            >
              Annulla
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function DetailField({
  label,
  children,
  className = "",
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 pt-2 ${className}`}>
      <span style={labelStyle}>{label}</span>
      <span className="break-words" style={valueStyle}>
        {children}
      </span>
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

  const extra = o as (typeof o & ExtraOrderFields) | undefined;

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

  const customer = extra?.customer;
  const customerName =
    o?.customer_name ?? customer?.name ?? "Cliente non disponibile";

  const customerVat =
    o?.customer_vat ??
    customer?.vat_number ??
    "—";

  const endpoint =
    customer?.codice_univoco ??
    customer?.recipient_code ??
    customer?.peppol_endpoint ??
    "—";

   const composedAddress = [
    customer?.street,
    customer?.postal_code,
    customer?.city,
    customer?.province ? `(${customer.province})` : null,
  ]
    .filter(Boolean)
    .join(" ");

  const deliveryAddress =
    extra?.delivery_address ??
    customer?.delivery_address ??
    customer?.address ??
    (composedAddress || "Non disponibile");

  const requestedDelivery =
    extra?.delivery_due_date ??
    extra?.requested_delivery_date ??
    null;

  const cig = extra?.cig;

  const getDeliveryLine = (line: OrderLine) =>
    deliveryByLine.get(line.id);

  if (q.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 animate-pulse rounded" style={{ background: C.surfaceContainer }} />
        <div className="h-36 animate-pulse rounded-lg" style={{ background: C.surfaceContainer }} />
        <div className="h-72 animate-pulse rounded-lg" style={{ background: C.surfaceContainer }} />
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
    <div
      className="mx-auto flex w-full max-w-[1440px] flex-col gap-6"
      style={{ color: C.text }}
    >
      {/* Intestazione e navigazione */}
      <section className="flex flex-col gap-3">
        <div>
          <Link
            to="/orders"
            className="inline-flex items-center gap-1.5 hover:underline"
            style={{
              color: C.primary,
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            <ArrowLeft size={16} />
            Torna a Ordini Clienti
          </Link>
        </div>

        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1
                className="break-words"
                style={{
                  color: C.text,
                  fontSize: 28,
                  lineHeight: "36px",
                  fontWeight: 400,
                  letterSpacing: "-0.25px",
                }}
              >
                Ordine {o.order_number}
              </h1>
              <OrderStatusBadge status={o.status} />
            </div>

            <span
              className="tabular-nums"
              style={{
                color: C.muted,
                fontSize: 14,
                lineHeight: "20px",
              }}
            >
              Emesso il {formatDate(o.order_date)}
            </span>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              style={smallButtonStyle}
              onClick={() => setEditOpen(true)}
            >
              <Pencil size={16} />
              Modifica
            </button>

            <button
              type="button"
              style={smallButtonStyle}
              onClick={() => setRestoreOpen(true)}
            >
              <RotateCcw size={16} />
              Ripristina da XML
            </button>

            <button
              type="button"
              style={{
                ...smallButtonStyle,
                color: C.error,
              }}
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 size={16} />
              Elimina
            </button>
          </div>
        </div>
      </section>

      {/* Scheda cliente e destinazione: tutta larghezza */}
      <article
        className="flex flex-col gap-4 p-6"
        style={cardStyle}
      >
        <header className="flex items-center justify-between gap-2">
          <h2 style={{ fontSize: 15, lineHeight: "20px", fontWeight: 600 }}>
            Cliente e Destinazione
          </h2>
          {o.customer_id && (
            <Link
              to="/customers/$id"
              params={{ id: String(o.customer_id) }}
              className="inline-flex shrink-0 items-center gap-1 hover:underline"
              style={{
                color: C.primary,
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              Scheda
              <ArrowRight size={16} />
            </Link>
          )}
        </header>

        <div
          className="grid grid-cols-1 gap-4 border-t pt-3 sm:grid-cols-2 lg:grid-cols-12"
          style={{ borderColor: C.outline }}
        >
          <DetailField label="Ragione sociale" className="lg:col-span-3">
            <strong style={{ fontSize: 13 }}>{customerName}</strong>
          </DetailField>

          <DetailField label="Partita IVA" className="lg:col-span-2">
            <span className="font-mono" style={{ fontSize: 12 }}>
              {customerVat}
            </span>
          </DetailField>

          <DetailField label="Codice Univoco PA" className="lg:col-span-2">
            <span className="font-mono" style={{ fontSize: 12 }}>
              {endpoint}
            </span>
          </DetailField>

          <DetailField label="Indirizzo di consegna" className="lg:col-span-3">
            {deliveryAddress}
          </DetailField>

          <DetailField label="Consegna richiesta entro" className="lg:col-span-2">
            <span
              className="tabular-nums"
              style={{
                color: requestedDelivery ? C.tertiary : C.muted,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {requestedDelivery ? formatDate(requestedDelivery) : "Non disponibile"}
            </span>
          </DetailField>
        </div>
      </article>

      {/* Articoli e righe ordine */}
      <article
        className="flex flex-col overflow-hidden"
        style={cardStyle}
      >
        <header
          className="flex flex-wrap items-center justify-between gap-3 border-b p-6"
          style={{ borderColor: C.outline }}
        >
          <div>
            <h2 style={{ fontSize: 15, lineHeight: "20px", fontWeight: 600 }}>
              Articoli e righe ordine
            </h2>
            <p
              className="mt-1"
              style={{ color: C.muted, fontSize: 12, lineHeight: "16px" }}
            >
              {o.lines.length} {o.lines.length === 1 ? "riga importata" : "righe importate"} da tracciato Peppol UBL 2.1
            </p>
          </div>

          {cig && (
            <span
              className="rounded px-2.5 py-1 font-mono"
              style={{
                background: C.surfaceLow,
                border: `1px solid ${C.outline}`,
                color: C.muted,
                fontSize: 12,
              }}
            >
              CIG: {cig}
            </span>
          )}
        </header>

        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead style={{ background: C.surfaceLow }}>
              <tr style={{ borderBottom: `1px solid ${C.outline}` }}>
                {[
                  "Stato",
                  "Codice",
                  "Descrizione articolo",
                  "Q.tà evasa",
                  "Prezzo unit.",
                  "IVA",
                  "Subtotale",
                ].map((heading, index) => (
                  <th
                    key={heading}
                    scope="col"
                    className={`whitespace-nowrap py-3.5 ${
                      index === 0 ? "pl-6 pr-4" : index === 6 ? "pl-4 pr-6" : "px-4"
                    } ${index >= 3 ? "text-right" : "text-left"}`}
                    style={{
                      color: C.muted,
                      fontSize: 13,
                      fontWeight: 500,
                    }}
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {o.lines.map((line) => {
                const deliveryLine = getDeliveryLine(line);
                const ordered = deliveryLine?.ordered_quantity ?? line.quantity;
                const delivered = deliveryLine?.delivered_quantity ?? 0;
                const unit =
                  (line.unit ?? "").toUpperCase() === "C62"
                    ? "PZ"
                    : (line.unit ?? "").toUpperCase();

                return (
                  <tr
                    key={line.id}
                    className="transition-colors hover:bg-[#F0F3FF]"
                    style={{ borderBottom: `1px solid ${C.outline}` }}
                  >
                    <td className="whitespace-nowrap py-4 pl-6 pr-4 align-middle">
                      <DeliveryLineStatus
                        ordered={ordered}
                        delivered={delivered}
                      />
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 align-middle">
                      <span
                        className="font-mono"
                        style={{ color: C.text, fontSize: 12 }}
                      >
                        {line.supplier_product_code || "—"}
                      </span>
                    </td>

                    <td className="min-w-[240px] px-4 py-4 align-middle">
                      <span style={{ ...valueStyle, fontSize: 14 }}>
                        {line.description ?? "—"}
                      </span>
                      {line.is_zero_value && (
                        <span
                          className="ml-2 inline-flex rounded-full px-2 py-0.5"
                          style={{
                            background: C.surfaceContainer,
                            color: C.muted,
                            fontSize: 10,
                          }}
                        >
                          Omaggio
                        </span>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-right align-middle">
                      <DeliveryQuantityControl
                        ordered={ordered}
                        delivered={delivered}
                        unit={unit}
                        manualQuantity={deliveryLine?.manual_delivered_quantity}
                        saving={deliveryUpdate.isPending}
                        onSave={(quantity) => {
                          if (deliveryLine) {
                            deliveryUpdate.mutate({
                              lineId: deliveryLine.order_line_id,
                              quantity,
                            });
                          }
                        }}
                      />
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-right align-middle">
                      <span
                        className="tabular-nums"
                        style={{ color: C.muted, fontSize: 14 }}
                      >
                        {formatCurrency(line.unit_price)}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-4 py-4 text-right align-middle">
                      <span
                        className="tabular-nums"
                        style={{ color: C.muted, fontSize: 14 }}
                      >
                        {formatNumber(line.vat_rate)}%
                      </span>
                    </td>

                    <td className="whitespace-nowrap py-4 pl-4 pr-6 text-right align-middle">
                      <span
                        className="font-semibold tabular-nums"
                        style={{ color: C.text, fontSize: 13 }}
                      >
                        {formatCurrency(line.line_net)}
                      </span>
                    </td>
                  </tr>
                );
              })}

              {o.lines.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-12 text-center"
                    style={{ color: C.muted, fontSize: 13 }}
                  >
                    Nessuna riga presente nell&apos;ordine.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {deliveryUpdate.isError && (
          <p className="px-6 py-3 text-sm text-destructive">
            {humanizeError(deliveryUpdate.error)}
          </p>
        )}

        {/* Riepilogo economico nel footer della tabella */}
        <footer
          className="flex flex-col items-end gap-2 border-t p-6"
          style={{
            background: C.surfaceLow,
            borderColor: C.outline,
          }}
        >
          <div className="flex w-full items-center justify-between sm:w-72">
            <span style={{ color: C.muted, fontSize: 14 }}>
              Imponibile
            </span>
            <span className="tabular-nums" style={{ fontSize: 14 }}>
              {formatCurrency(o.net_amount)}
            </span>
          </div>

          <div className="flex w-full items-center justify-between sm:w-72">
            <span style={{ color: C.muted, fontSize: 14 }}>
              IVA
            </span>
            <span className="tabular-nums" style={{ fontSize: 14 }}>
              {formatCurrency(o.vat_amount)}
            </span>
          </div>

          <div
            className="flex w-full items-center justify-between border-t pt-3 sm:w-72"
            style={{ borderColor: C.outline }}
          >
            <span style={{ fontSize: 15, fontWeight: 600 }}>
              Totale ordine
            </span>
            <span
              className="tabular-nums"
              style={{
                color: C.primary,
                fontSize: 22,
                lineHeight: "28px",
                fontWeight: 600,
              }}
            >
              {formatCurrency(o.total_amount)}
            </span>
          </div>
        </footer>
      </article>

      {/* Documenti collegati e cronologia Peppol */}
      <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
        <article
          className="flex flex-col gap-4 p-6"
          style={cardStyle}
        >
          <header>
            <h2 style={{ fontSize: 15, lineHeight: "20px", fontWeight: 600 }}>
              Documenti collegati
            </h2>
            <p
              className="mt-1"
              style={{ color: C.muted, fontSize: 12, lineHeight: "16px" }}
            >
              Evasione logistica e fatturazione
            </p>
          </header>

          <div className="flex flex-1 flex-col justify-center gap-2">
            {delivery?.ddts.length ? (
              delivery.ddts.map((ddt) => (
                <div
                  key={ddt.id}
                  className="flex items-center justify-between gap-3 rounded p-4"
                  style={{
                    background: C.surfaceLow,
                    border: `1px solid ${C.outline}`,
                  }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Truck
                      size={22}
                      className="shrink-0"
                      style={{ color: C.secondary }}
                    />
                    <div className="flex min-w-0 flex-col">
                      <span style={{ fontSize: 13, fontWeight: 600 }}>
                        DDT {ddt.number}
                      </span>
                      <span
                        className="tabular-nums"
                        style={{
                          color: C.secondary,
                          fontSize: 12,
                          lineHeight: "16px",
                        }}
                      >
                        {formatDate(ddt.date)} · {ddt.status}
                      </span>
                    </div>
                  </div>

                  <Link
                    to="/ddts/$id"
                    params={{ id: String(ddt.id) }}
                    className="shrink-0 rounded px-3 py-1.5"
                    style={{
                      background: C.surface,
                      border: `1px solid ${C.outline}`,
                      color: C.primary,
                      fontSize: 11,
                      fontWeight: 500,
                    }}
                  >
                    Apri DDT
                  </Link>
                </div>
              ))
            ) : (
              <div
                className="flex flex-col items-center gap-2 rounded border border-dashed px-4 py-8 text-center"
                style={{ borderColor: C.outline }}
              >
                <Truck size={28} style={{ color: "#A1ABC0" }} />
                <p style={{ fontSize: 13, fontWeight: 500 }}>
                  Nessun DDT collegato
                </p>
                <p style={{ color: C.muted, fontSize: 12 }}>
                  I documenti di trasporto associati all&apos;ordine appariranno qui.
                </p>
              </div>
            )}

            <div
              className="flex items-center justify-between gap-3 rounded p-4"
              style={{
                background: C.surfaceLow,
                border: `1px solid ${C.outline}`,
              }}
            >
              <div className="flex min-w-0 items-center gap-3">
                <ReceiptText
                  size={22}
                  className="shrink-0"
                  style={{ color: C.primary }}
                />
                <div className="flex min-w-0 flex-col">
                  <span style={{ fontSize: 13, fontWeight: 600 }}>
                    Fattura di vendita
                  </span>
                  <span style={{ color: C.muted, fontSize: 12 }}>
                    Collegamento fattura non disponibile
                  </span>
                </div>
              </div>
            </div>
          </div>
        </article>

        <article
          className="flex flex-col gap-4 p-6"
          style={cardStyle}
        >
          <header>
            <h2 style={{ fontSize: 15, lineHeight: "20px", fontWeight: 600 }}>
              Cronologia Peppol / NSO
            </h2>
          </header>

          <div className="flex flex-col gap-4">
            {delivery?.ddts
              .slice()
              .sort((a, b) => {
                const dateA = a.date ? new Date(a.date).getTime() : 0;
                const dateB = b.date ? new Date(b.date).getTime() : 0;
                return dateB - dateA;
              })
              .map((ddt) => (
                <div key={ddt.id} className="flex items-center gap-3">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: C.tertiary }}
                  />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span style={{ fontSize: 13, fontWeight: 600 }}>
                      DDT {ddt.number}
                    </span>
                    <span
                      className="tabular-nums"
                      style={{ color: C.muted, fontSize: 12 }}
                    >
                      {formatDate(ddt.date)} · {ddt.status}
                    </span>
                  </div>
                </div>
              ))}

            <div className="flex items-center gap-3">
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: C.secondary }}
              />
              <div className="flex min-w-0 flex-col gap-0.5">
                <span style={{ fontSize: 13, fontWeight: 600 }}>
                  Ordine importato nel CRM
                </span>
                <span
                  className="tabular-nums"
                  style={{ color: C.muted, fontSize: 12 }}
                >
                  {formatDate(o.order_date)}
                </span>
              </div>
            </div>

            {!delivery?.ddts.length && (
              <p className="pl-6" style={{ color: C.muted, fontSize: 12 }}>
                Non risultano ancora eventi di consegna collegati.
              </p>
            )}
          </div>
        </article>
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
              Le modifiche manuali dell&apos;ordine verranno sostituite dai
              valori presenti nell&apos;XML originale archiviato.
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
              L&apos;ordine <strong>{o.order_number}</strong> verrà rimosso
              dal database e dalle analisi. Il documento originale resta
              invariato nell&apos;archivio.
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
