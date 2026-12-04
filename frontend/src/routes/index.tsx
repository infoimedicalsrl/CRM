
import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  CalendarDays,
  CirclePlus,
  FileText,
  Filter,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Wallet,
  ReceiptText,
  Clock3,
  Truck,
  ShoppingCart,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { GlobalFilters } from "@/components/app/global-filters";
import { ChartSkeleton, ErrorState, KpiSkeleton } from "@/components/app/states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/format";
import { apiGet } from "@/services/api";
import { getOrders } from "@/services/orders";
import { getDDTs } from "@/services/ddts";
import type {
  DDTListItem,
  GlobalFilterState,
  Order,
} from "@/types";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard — Peppol Sales Analytics" },
      {
        name: "description",
        content: "Panoramica economica e operativa di Peppol Sales Analytics.",
      },
    ],
  }),
  component: DashboardPage,
});

type LinkedMovement = {
  id: number;
  booking_date: string;
  amount: number;
};

type SalesInvoice = {
  id: number;
  invoice_number: string;
  issue_date: string;
  customer_name: string;
  net_amount: number;
  vat_amount: number;
  gross_amount: number;
  status: string;
  linked_movements: LinkedMovement[];
};

type PurchaseInvoice = {
  id: number;
  invoice_number: string;
  issue_date: string;
  due_date: string | null;
  supplier_name: string;
  net_amount: number;
  vat_amount: number;
  gross_amount: number;
  status: string;
};

type PurchaseInvoiceResponse = {
  rows: PurchaseInvoice[];
};

type CustomerDistributionItem = {
  name: string;
  value: number;
};

const MONTHS = [
  "Gen",
  "Feb",
  "Mar",
  "Apr",
  "Mag",
  "Giu",
  "Lug",
  "Ago",
  "Set",
  "Ott",
  "Nov",
  "Dic",
];

const CHART_COLORS = [
  "#2151DA",
  "#479E96",
  "#D97707",
  "#8B78C6",
  "#8290A6",
  "#747686",
];

const STATUS_STYLES: Record<string, string> = {
  INCASSATA: "is-paid",
  INCASSO_PARZIALE: "is-partial",
  DA_INCASSARE: "is-open",
  SCADUTA: "is-overdue",
  ANNULLATA: "is-cancelled",
};

function DashboardPage() {
  const navigate = useNavigate();
  const currentYear = new Date().getFullYear();

  const [year, setYear] = useState(String(currentYear));
  const [selectedQuarter, setSelectedQuarter] = useState<number | null>(null);
  const [filters, setFilters] = useState<GlobalFilterState>({
    from: `${currentYear}-01-01`,
    to: `${currentYear}-12-31`,
  });
  const [filtersOpen, setFiltersOpen] = useState(false);

  const periodFilters = useMemo(() => {
    if (selectedQuarter === null) return filters;

    const firstMonth = (selectedQuarter - 1) * 3 + 1;
    const lastMonth = firstMonth + 2;
    const lastDay = new Date(Number(year), lastMonth, 0).getDate();

    const quarterFrom = `${year}-${String(firstMonth).padStart(2, "0")}-01`;
    const quarterTo = `${year}-${String(lastMonth).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

    return {
      ...filters,
      from:
        !filters.from || filters.from < quarterFrom
          ? quarterFrom
          : filters.from,
      to:
        !filters.to || filters.to > quarterTo
          ? quarterTo
          : filters.to,
    };
  }, [filters, selectedQuarter, year]);

  const invoices = useQuery({
    queryKey: ["dashboard", "sales-invoices"],
    queryFn: () => apiGet<SalesInvoice[]>("/api/sales-invoices"),
    retry: false,
  });

  const purchaseInvoices = useQuery({
    queryKey: ["dashboard", "purchase-invoices"],
    queryFn: () => apiGet<PurchaseInvoiceResponse>("/api/purchase-invoices"),
    retry: false,
  });

  const orders = useQuery({
    queryKey: ["dashboard", "orders"],
    queryFn: () => getOrders(),
    retry: false,
  });

  const ddts = useQuery({
    queryKey: ["dashboard", "ddts"],
    queryFn: () => getDDTs(),
    retry: false,
  });

  const allInvoices = invoices.data ?? [];
  const allPurchases = purchaseInvoices.data?.rows ?? [];
  const allOrders = orders.data ?? [];
  const allDDTs = ddts.data ?? [];

  const economicInvoices = useMemo(
    () =>
      allInvoices.filter(
        (invoice) =>
          invoice.status !== "ANNULLATA" &&
          (!periodFilters.from || invoice.issue_date >= periodFilters.from) &&
          (!periodFilters.to || invoice.issue_date <= periodFilters.to),
      ),
    [allInvoices, periodFilters.from, periodFilters.to],
  );

  const economicPurchases = useMemo(
    () =>
      allPurchases.filter(
        (invoice) =>
          (!periodFilters.from || invoice.issue_date >= periodFilters.from) &&
          (!periodFilters.to || invoice.issue_date <= periodFilters.to),
      ),
    [allPurchases, periodFilters.from, periodFilters.to],
  );

  const periodOrders = useMemo(
    () =>
      allOrders.filter(
        (order) =>
          (!periodFilters.from ||
            !order.order_date ||
            order.order_date >= periodFilters.from) &&
          (!periodFilters.to ||
            !order.order_date ||
            order.order_date <= periodFilters.to),
      ),
    [allOrders, periodFilters.from, periodFilters.to],
  );

  const periodDDTs = useMemo(
    () =>
      allDDTs.filter(
        (ddt) =>
          (!periodFilters.from ||
            !ddt.ddt_date ||
            ddt.ddt_date >= periodFilters.from) &&
          (!periodFilters.to ||
            !ddt.ddt_date ||
            ddt.ddt_date <= periodFilters.to),
      ),
    [allDDTs, periodFilters.from, periodFilters.to],
  );

  const salesTotals = useMemo(
    () =>
      economicInvoices.reduce(
        (total, invoice) => ({
          net: total.net + Number(invoice.net_amount || 0),
          vat: total.vat + Number(invoice.vat_amount || 0),
          gross: total.gross + Number(invoice.gross_amount || 0),
        }),
        { net: 0, vat: 0, gross: 0 },
      ),
    [economicInvoices],
  );

  const purchaseTotals = useMemo(
    () =>
      economicPurchases.reduce(
        (total, invoice) => ({
          net: total.net + Number(invoice.net_amount || 0),
          vat: total.vat + Number(invoice.vat_amount || 0),
          gross: total.gross + Number(invoice.gross_amount || 0),
        }),
        { net: 0, vat: 0, gross: 0 },
      ),
    [economicPurchases],
  );

  const operatingMargin = salesTotals.net - purchaseTotals.net;
  const vatBalance = salesTotals.vat - purchaseTotals.vat;

  const openReceivables = useMemo(() => {
    return economicInvoices
      .filter(
        (invoice) =>
          invoice.status !== "INCASSATA" &&
          invoice.status !== "ANNULLATA",
      )
      .map((invoice) => {
        const received = (invoice.linked_movements ?? []).reduce(
          (sum, movement) => sum + Math.abs(Number(movement.amount || 0)),
          0,
        );

        return {
          ...invoice,
          remaining: Math.max(
            0,
            Number(invoice.gross_amount || 0) - received,
          ),
        };
      })
      .filter((invoice) => invoice.remaining > 0)
      .sort((a, b) => b.issue_date.localeCompare(a.issue_date));
  }, [economicInvoices]);

  const outstandingCredits = openReceivables.reduce(
    (total, invoice) => total + invoice.remaining,
    0,
  );

  const monthlyTrend = useMemo(() => {
    const values = MONTHS.map((month) => ({
      month,
      salesNet: 0,
      salesGross: 0,
    }));

    for (const invoice of economicInvoices) {
      const month = Number(invoice.issue_date.slice(5, 7));

      if (month < 1 || month > 12) continue;

      values[month - 1].salesNet += Number(invoice.net_amount || 0);
      values[month - 1].salesGross += Number(invoice.gross_amount || 0);
    }

    return values;
  }, [economicInvoices]);

  const customerDistribution = useMemo(() => {
    const totals = new Map<string, number>();

    for (const invoice of economicInvoices) {
      const name =
        (invoice.customer_name || "Cliente non indicato").trim() ||
        "Cliente non indicato";

      totals.set(
        name,
        (totals.get(name) ?? 0) + Number(invoice.gross_amount || 0),
      );
    }

    const ranked = Array.from(totals, ([name, value]) => ({
      name,
      value,
    })).sort((a, b) => b.value - a.value);

    const mainCustomers = ranked.slice(0, 5);
    const otherCustomers = ranked.slice(5);
    const otherTotal = otherCustomers.reduce(
      (sum, customer) => sum + customer.value,
      0,
    );

    const distribution: CustomerDistributionItem[] = [...mainCustomers];

    if (otherTotal > 0) {
      distribution.push({
        name: `Altri clienti (${otherCustomers.length})`,
        value: otherTotal,
      });
    }

    return {
      items: distribution,
      total: ranked.reduce((sum, customer) => sum + customer.value, 0),
      customerCount: ranked.length,
    };
  }, [economicInvoices]);

  const grossSales = customerDistribution.total;

  const latestInvoices = useMemo(
    () =>
      economicInvoices
        .slice()
        .sort((a, b) => b.issue_date.localeCompare(a.issue_date))
        .slice(0, 5),
    [economicInvoices],
  );

  const openOrders = useMemo(
    () =>
      periodOrders.filter(
        (order) => (order.status ?? "").toUpperCase() !== "EVASO",
      ),
    [periodOrders],
  );

  const openOrdersTotal = openOrders.reduce(
    (total, order) => total + Number(order.total_amount || 0),
    0,
  );

  function changeYear(nextYear: string) {
    setYear(nextYear);
    setSelectedQuarter(null);

    setFilters({
      from: `${nextYear}-01-01`,
      to: `${nextYear}-12-31`,
    });
  }

  function refreshDashboard() {
    void invoices.refetch();
    void purchaseInvoices.refetch();
    void orders.refetch();
    void ddts.refetch();
  }

  const isEconomicLoading =
    invoices.isLoading || purchaseInvoices.isLoading;

  const hasEconomicError =
    invoices.isError || purchaseInvoices.isError;

  return (
    <div className="crm-dashboard">
      <div className="crm-dashboard-heading">
        <div>
          <h1>Dashboard</h1>
          <p className="crm-page-description">
            Panoramica della tua attività commerciale e dei flussi fiscali
          </p>
        </div>

        <div className="crm-dashboard-actions">
          <label className="crm-year-select">
            <CalendarDays aria-hidden />
            <span className="sr-only">Anno di riferimento</span>
            <select
              aria-label="Anno di riferimento"
              value={year}
              onChange={(event) => changeYear(event.target.value)}
            >
              {Array.from(
                { length: 6 },
                (_, index) => currentYear - index,
              ).map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>

          <Button
            variant="outline"
            className="crm-action-button"
            onClick={refreshDashboard}
          >
            <RefreshCw aria-hidden />
            <span>Aggiorna</span>
          </Button>

          <Button
            variant="outline"
            className="crm-action-button"
            onClick={() => setFiltersOpen(true)}
          >
            <Filter aria-hidden />
            <span>Filtri</span>
          </Button>

          <Button
            className="crm-primary-button"
            onClick={() => navigate({ to: "/sales-invoices" })}
          >
            <CirclePlus aria-hidden />
            <span>Nuova fattura</span>
          </Button>
        </div>
      </div>

      <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
        <DialogContent className="w-[calc(100%_-_2rem)] max-w-3xl p-0 sm:rounded-2xl">
          <div className="border-b px-6 py-5">
            <DialogHeader>
              <DialogTitle>Filtra dashboard</DialogTitle>
              <DialogDescription>
                Seleziona il periodo da analizzare.
              </DialogDescription>
            </DialogHeader>
          </div>

          <div className="px-6 py-6">
            <GlobalFilters
              value={filters}
              onApply={(value) => {
                setFilters(value);
                setSelectedQuarter(null);

                if (
                  value.from &&
                  value.to &&
                  value.from.slice(0, 4) === value.to.slice(0, 4)
                ) {
                  setYear(value.from.slice(0, 4));
                }
              }}
              bare
              onApplied={() => setFiltersOpen(false)}
            />
          </div>
        </DialogContent>
      </Dialog>

      <section className="crm-economic-section">
        <div className="crm-section-heading">
          <h2>Riepilogo economico {year}</h2>

          <div className="crm-quarter-selector" aria-label="Filtro periodo">
            <button
              type="button"
              className={selectedQuarter === null ? "active" : ""}
              onClick={() => setSelectedQuarter(null)}
            >
              Anno intero
            </button>

            {[1, 2, 3, 4].map((quarter) => (
              <button
                type="button"
                key={quarter}
                className={selectedQuarter === quarter ? "active" : ""}
                onClick={() =>
                  setSelectedQuarter((current) =>
                    current === quarter ? null : quarter,
                  )
                }
              >
                {quarter}° trimestre
              </button>
            ))}
          </div>
        </div>

        {isEconomicLoading ? (
          <KpiSkeleton />
        ) : (
          <div className="crm-kpi-grid">
            <KpiCard
              label="Fatturato netto"
              subtitle={`Lordo ${formatCurrency(salesTotals.gross)} · IVA ${formatCurrency(salesTotals.vat)}`}
              value={
                invoices.isError
                  ? "—"
                  : formatCurrency(salesTotals.net)
              }
              tone="blue"
              icon={TrendingUp}
            />

            <KpiCard
              label="Fatture acquisto"
              subtitle={`Lordo ${formatCurrency(purchaseTotals.gross)} · IVA ${formatCurrency(purchaseTotals.vat)}`}
              value={
                purchaseInvoices.isError
                  ? "—"
                  : formatCurrency(purchaseTotals.net)
              }
              tone="orange"
              icon={TrendingDown}
            />

            <KpiCard
              label="Margine netto"
              subtitle={`Credito IVA: ${formatCurrency(vatBalance)}`}
              value={
                hasEconomicError
                  ? "—"
                  : formatCurrency(operatingMargin)
              }
              tone="green"
              icon={Wallet}
            />

            <KpiCard
              label="Crediti aperti"
              subtitle={`${openReceivables.length} fatture da incassare`}
              value={
                invoices.isError
                  ? "—"
                  : formatCurrency(outstandingCredits)
              }
              tone="violet"
              icon={ReceiptText}
            />
          </div>
        )}
      </section>

      <div className="crm-dashboard-grid">
        <div className="crm-dashboard-main-column">
          <Card className="crm-card crm-chart-card">
            <CardHeader className="crm-card-header">
              <div>
                <CardTitle>Andamento fatturato {year}</CardTitle>
                <p>
                  Confronto mensile tra imponibile netto e totale lordo
                </p>
              </div>

              <div className="crm-chart-legend">
                <span>
                  <i className="sales-net" /> Netto
                </span>
                <span>
                  <i className="sales-gross" /> Lordo
                </span>
              </div>
            </CardHeader>

            <CardContent className="crm-chart-content">
              {invoices.isLoading ? (
                <ChartSkeleton />
              ) : invoices.isError ? (
                <ErrorState onRetry={refreshDashboard} />
              ) : (
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart
                    data={monthlyTrend}
                    barGap={4}
                    barCategoryGap="22%"
                    margin={{
                      top: 8,
                      right: 8,
                      left: 0,
                      bottom: 4,
                    }}
                  >
                    <CartesianGrid
                      stroke="#E4E8F0"
                      strokeDasharray="3 3"
                      vertical={false}
                    />

                    <XAxis
                      dataKey="month"
                      tick={{
                        fontSize: 11,
                        fill: "#737E91",
                      }}
                      axisLine={false}
                      tickLine={false}
                    />

                    <YAxis
                      tickFormatter={(value) =>
                        value >= 1000
                          ? `€${Math.round(value / 1000)}k`
                          : `€${value}`
                      }
                      tick={{
                        fontSize: 10,
                        fill: "#737E91",
                      }}
                      axisLine={false}
                      tickLine={false}
                      width={52}
                    />

                    <RTooltip
                      formatter={(value: number) => formatCurrency(value)}
                      contentStyle={{
                        border: "1px solid #D0D5E2",
                        borderRadius: 8,
                        fontSize: 12,
                      }}
                    />

                    <Bar
                      dataKey="salesNet"
                      name="Netto"
                      fill="#2151DA"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={18}
                    />

                    <Bar
                      dataKey="salesGross"
                      name="Lordo"
                      fill="#479E96"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={18}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          <Card className="crm-card crm-distribution-card">
            <CardHeader className="crm-card-header">
              <div>
                <CardTitle>Distribuzione fatturato per cliente</CardTitle>
                <p>
                  Totale lordo {formatCurrency(grossSales)} suddiviso per
                  clienti
                </p>
              </div>

              <Button
                variant="ghost"
                className="crm-text-link"
                onClick={() => navigate({ to: "/customers" })}
              >
                Tutti i clienti <ArrowRight aria-hidden />
              </Button>
            </CardHeader>

            <CardContent className="crm-distribution-content">
              {invoices.isLoading ? (
                <ChartSkeleton />
              ) : invoices.isError ? (
                <p className="crm-empty-state">
                  Impossibile caricare le fatture.
                </p>
              ) : customerDistribution.items.length === 0 ? (
                <p className="crm-empty-state">
                  Nessuna fattura emessa nel periodo selezionato.
                </p>
              ) : (
                <>
                  <div className="crm-donut-wrap">
                    <ResponsiveContainer width="100%" height={176}>
                      <PieChart>
                        <Pie
                          data={customerDistribution.items}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={39}
                          outerRadius={56}
                          paddingAngle={1}
                          stroke="#FFFFFF"
                          strokeWidth={2}
                        >
                          {customerDistribution.items.map(
                            (customer, index) => (
                              <Cell
                                key={customer.name}
                                fill={
                                  CHART_COLORS[index % CHART_COLORS.length]
                                }
                              />
                            ),
                          )}
                        </Pie>

                        <RTooltip
                          formatter={(value: number) =>
                            formatCurrency(value)
                          }
                        />
                      </PieChart>
                    </ResponsiveContainer>

                    <div className="crm-donut-center">
                      <strong>{formatCurrency(grossSales)}</strong>
                      <span>Fatturato lordo</span>
                    </div>
                  </div>

                  <div className="crm-customer-legend">
                    {customerDistribution.items.map((customer, index) => {
                      const share =
                        grossSales > 0
                          ? (customer.value / grossSales) * 100
                          : 0;

                      return (
                        <div
                          className="crm-customer-legend-row"
                          key={customer.name}
                        >
                          <div className="crm-customer-legend-heading">
                            <span className="crm-legend-customer">
                              {customer.name}
                            </span>

                            <strong className="crm-legend-share">
                              {share.toLocaleString("it-IT", {
                                maximumFractionDigits: 1,
                                minimumFractionDigits: 1,
                              })}
                              % · {formatCurrency(customer.value)}
                            </strong>
                          </div>

                          <div className="crm-customer-progress-track">
                            <span
                              className="crm-customer-progress-fill"
                              style={{
                                width: `${Math.min(100, Math.max(0, share))}%`,
                                background:
                                  CHART_COLORS[index % CHART_COLORS.length],
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>

        <aside className="crm-dashboard-side-column">
          <Card className="crm-card crm-side-card">
            <CardHeader className="crm-card-header">
              <div>
                <CardTitle>Ultime fatture emesse</CardTitle>
              </div>

              <Button
                variant="ghost"
                className="crm-text-link"
                onClick={() => navigate({ to: "/sales-invoices" })}
              >
                Vedi tutte <ArrowRight aria-hidden />
              </Button>
            </CardHeader>

            <CardContent className="crm-invoice-list">
              {invoices.isLoading ? (
                <p className="crm-loading-state">
                  Caricamento fatture…
                </p>
              ) : invoices.isError ? (
                <p className="crm-empty-state">
                  Impossibile caricare le fatture.
                </p>
              ) : latestInvoices.length === 0 ? (
                <p className="crm-empty-state">
                  Nessuna fattura nel periodo selezionato.
                </p>
              ) : (
                latestInvoices.map((invoice) => (
                  <button
                    type="button"
                    key={invoice.id}
                    className="crm-invoice-row"
                    onClick={() =>
                      navigate({
                        to: "/sales-invoices/$id",
                        params: {
                          id: String(invoice.id),
                        },
                      })
                    }
                  >
                    <span className="crm-invoice-info">
                      <strong>{invoice.invoice_number}</strong>
                      <span>{invoice.customer_name}</span>
                      <time>{formatDate(invoice.issue_date)}</time>
                    </span>

                    <span className="crm-invoice-value">
                      <strong>
                        {formatCurrency(invoice.gross_amount)}
                      </strong>

                      <span
                        className={`crm-status-pill ${
                          STATUS_STYLES[invoice.status] ?? "is-open"
                        }`}
                      >
                        {statusLabel(invoice.status)}
                      </span>
                    </span>
                  </button>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="crm-card crm-operations-card">
            <CardHeader className="crm-card-header">
              <div>
                <CardTitle>Scadenze &amp; Operatività</CardTitle>
                <p>Elementi che richiedono azione</p>
              </div>

              <span className="crm-heading-icon">
                <Clock3 aria-hidden />
              </span>
            </CardHeader>

            <CardContent className="crm-operations-content">
              <div className="crm-operation-alert">
                <div className="crm-operation-alert-heading">
                  <span className="crm-operation-icon">
                    <Clock3 aria-hidden />
                  </span>
                  <span>Crediti da incassare</span>
                </div>

                {invoices.isLoading ? (
                  <p className="crm-loading-state">
                    Caricamento crediti…
                  </p>
                ) : invoices.isError ? (
                  <p className="crm-empty-state">
                    Impossibile caricare i crediti.
                  </p>
                ) : openReceivables.length === 0 ? (
                  <p className="crm-operation-empty">
                    Nessun credito aperto nel periodo selezionato.
                  </p>
                ) : (
                  <>
                    <div className="crm-operation-alert-detail">
                      <strong>
                        {openReceivables[0].invoice_number}
                      </strong>
                      <span>
                        {openReceivables[0].customer_name}
                      </span>
                    </div>

                    <div className="crm-operation-alert-footer">
                      <strong>
                        {formatCurrency(openReceivables[0].remaining)}
                      </strong>
                      <span>
                        {statusLabel(openReceivables[0].status)}
                      </span>
                    </div>

                    <Button
                      variant="outline"
                      className="crm-operation-action"
                      onClick={() => navigate({ to: "/sales-invoices" })}
                    >
                      Apri fatture <ArrowRight aria-hidden />
                    </Button>
                  </>
                )}
              </div>

              <div className="crm-operation-metric">
                <div className="crm-operation-metric-info">
                  <span className="crm-operation-icon is-blue">
                    <Truck aria-hidden />
                  </span>

                  <div>
                    <strong>
                      {ddts.isLoading
                        ? "Caricamento DDT…"
                        : `${periodDDTs.length} DDT registrati`}
                    </strong>
                    <span>Documenti di trasporto nel periodo</span>
                  </div>
                </div>

                <Button
                  variant="outline"
                  className="crm-operation-action"
                  onClick={() => navigate({ to: "/ddts" })}
                >
                  Apri
                </Button>
              </div>

              <div className="crm-operation-metric">
                <div className="crm-operation-metric-info">
                  <span className="crm-operation-icon is-green">
                    <ShoppingCart aria-hidden />
                  </span>

                  <div>
                    <strong>
                      {orders.isLoading
                        ? "Caricamento ordini…"
                        : `${openOrders.length} ordini clienti aperti`}
                    </strong>
                    <span>
                      {orders.isError
                        ? "Totale non disponibile"
                        : `${formatCurrency(openOrdersTotal)} in lavorazione`}
                    </span>
                  </div>
                </div>

                <Button
                  variant="outline"
                  className="crm-operation-action"
                  onClick={() => navigate({ to: "/orders" })}
                >
                  Apri
                </Button>
              </div>

              {(ddts.isError || orders.isError) && (
                <p className="crm-operation-warning">
                  Alcuni dati operativi non sono disponibili.
                </p>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  subtitle,
  value,
  tone,
  icon: Icon,
}: {
  label: string;
  subtitle: string;
  value: string;
  tone: "blue" | "orange" | "green" | "violet";
  icon: LucideIcon;
}) {
  return (
    <Card className={`crm-kpi-card tone-${tone}`}>
      <div className="crm-kpi-top">
        <span className="crm-kpi-icon">
          <Icon aria-hidden />
        </span>

        <span className="crm-kpi-label">{label}</span>
      </div>

      <strong className="crm-kpi-value">{value}</strong>
      <span className="crm-kpi-subtitle">{subtitle}</span>
    </Card>
  );
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    INCASSATA: "Incassata",
    INCASSO_PARZIALE: "Parziale",
    DA_INCASSARE: "Da incassare",
    SCADUTA: "Scaduta",
    ANNULLATA: "Annullata",
  };

  return labels[status] ?? status.replaceAll("_", " ").toLowerCase();
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Data non disponibile";

  const date = new Date(`${value.slice(0, 10)}T12:00:00`);

  if (Number.isNaN(date.getTime())) return "Data non disponibile";

  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}
