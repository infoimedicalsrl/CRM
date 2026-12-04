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
  Clock3,
  Filter,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Wallet,
  FileText,
  ReceiptText,
} from "lucide-react";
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
import { getDashboard } from "@/services/dashboard";
import { apiGet } from "@/services/api";
import type { GlobalFilterState } from "@/types";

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

  const dashboardFilters = useMemo(() => {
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

  const dashboard = useQuery({
    queryKey: ["dashboard", dashboardFilters],
    queryFn: () => getDashboard(dashboardFilters),
    retry: false,
  });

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

  const allInvoices = invoices.data ?? [];
  const allPurchases = purchaseInvoices.data?.rows ?? [];

  const yearInvoices = useMemo(
    () =>
      allInvoices.filter(
        (invoice) =>
          (!filters.from || invoice.issue_date >= filters.from) &&
          (!filters.to || invoice.issue_date <= filters.to),
      ),
    [allInvoices, filters.from, filters.to],
  );

  const selectedYearInvoices = yearInvoices;

  const selectedYearPurchases = useMemo(
    () =>
      allPurchases.filter(
        (invoice) =>
          (!filters.from || invoice.issue_date >= filters.from) &&
          (!filters.to || invoice.issue_date <= filters.to),
      ),
    [allPurchases, filters.from, filters.to],
  );

  const economicInvoices = useMemo(
    () =>
      selectedYearInvoices.filter((invoice) => {
        if (selectedQuarter === null) return true;

        const month = Number(invoice.issue_date.slice(5, 7));
        const firstMonth = (selectedQuarter - 1) * 3 + 1;

        return month >= firstMonth && month <= firstMonth + 2;
      }),
    [selectedYearInvoices, selectedQuarter],
  );

  const economicPurchases = useMemo(
    () =>
      selectedYearPurchases.filter((invoice) => {
        if (selectedQuarter === null) return true;

        const month = Number(invoice.issue_date.slice(5, 7));
        const firstMonth = (selectedQuarter - 1) * 3 + 1;

        return month >= firstMonth && month <= firstMonth + 2;
      }),
    [selectedYearPurchases, selectedQuarter],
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

  const outstandingCredits = useMemo(
    () =>
      economicInvoices.reduce((total, invoice) => {
        const received = (invoice.linked_movements ?? []).reduce(
          (sum, movement) => sum + Math.abs(Number(movement.amount || 0)),
          0,
        );

        return (
          total +
          Math.max(0, Number(invoice.gross_amount || 0) - received)
        );
      }, 0),
    [economicInvoices],
  );

  const monthlyTrend = useMemo(() => {
    const values = MONTHS.map((month) => ({
      month,
      salesNet: 0,
      salesGross: 0,
      purchases: 0,
    }));

    for (const invoice of selectedYearInvoices) {
      const month = Number(invoice.issue_date.slice(5, 7));

      if (month < 1 || month > 12) continue;

      values[month - 1].salesNet += Number(invoice.net_amount || 0);
      values[month - 1].salesGross += Number(invoice.gross_amount || 0);
    }

    for (const invoice of selectedYearPurchases) {
      const month = Number(invoice.issue_date.slice(5, 7));

      if (month < 1 || month > 12) continue;

      values[month - 1].purchases += Number(invoice.net_amount || 0);
    }

    return values;
  }, [selectedYearInvoices, selectedYearPurchases]);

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

    const main = ranked.slice(0, 4);

    const otherTotal = ranked
      .slice(4)
      .reduce((sum, customer) => sum + customer.value, 0);

    if (otherTotal > 0) {
      main.push({
        name: "Altri clienti",
        value: otherTotal,
      });
    }

    return main;
  }, [economicInvoices]);

  const grossSales = salesTotals.gross;

  const latestInvoices = useMemo(
    () =>
      yearInvoices
        .slice()
        .sort((a, b) => b.issue_date.localeCompare(a.issue_date))
        .slice(0, 5),
    [yearInvoices],
  );

  const dueInvoices = useMemo(() => {
    const now = new Date();
    const today = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("-");

    return selectedYearPurchases
      .filter(
        (invoice) =>
          invoice.status !== "PAGATA" && Boolean(invoice.due_date),
      )
      .sort((a, b) => {
        const aDate = a.due_date ?? "9999-12-31";
        const bDate = b.due_date ?? "9999-12-31";

        return aDate.localeCompare(bDate);
      })
      .map((invoice) => ({
        ...invoice,
        overdue: Boolean(invoice.due_date && invoice.due_date < today),
      }))
      .slice(0, 5);
  }, [selectedYearPurchases]);

  const topCustomers = (dashboard.data?.top_customers ?? []).slice(0, 5);

  function changeYear(nextYear: string) {
    setYear(nextYear);
    setSelectedQuarter(null);

    setFilters({
      from: `${nextYear}-01-01`,
      to: `${nextYear}-12-31`,
    });
  }

  function refreshDashboard() {
    void dashboard.refetch();
    void invoices.refetch();
    void purchaseInvoices.refetch();
  }

  return (
    <div className="crm-dashboard">
      <div className="crm-dashboard-heading">
        <div>
          <p className="crm-eyebrow">PEPPOL SALES ANALYTICS</p>
          <h1>Dashboard</h1>
          <p className="crm-page-description">
            Panoramica economica e operativa della tua attività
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
          <div>
            <h2>Riepilogo economico {year}</h2>
            <p>Risultati delle fatture emesse e ricevute</p>
          </div>

          <div className="crm-quarter-selector" aria-label="Periodo">
            <button
              type="button"
              className={selectedQuarter === null ? "active" : ""}
              onClick={() => setSelectedQuarter(null)}
            >
              Tutto l'anno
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
                Q{quarter}
              </button>
            ))}
          </div>
        </div>

        {invoices.isLoading || purchaseInvoices.isLoading ? (
          <KpiSkeleton />
        ) : (
          <div className="crm-kpi-grid">
            <KpiCard
              label="Fatturato netto"
              subtitle="Vendite · imponibile"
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
              subtitle="Costi · imponibile"
              value={
                purchaseInvoices.isError
                  ? "—"
                  : formatCurrency(purchaseTotals.net)
              }
              tone="orange"
              icon={TrendingDown}
            />

            <KpiCard
              label="Margine operativo"
              subtitle={`Saldo IVA: ${formatCurrency(vatBalance)}`}
              value={
                invoices.isError || purchaseInvoices.isError
                  ? "—"
                  : formatCurrency(operatingMargin)
              }
              tone="green"
              icon={Wallet}
            />

            <KpiCard
              label="Crediti da incassare"
              subtitle="Residuo delle fatture di vendita"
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
                <p>Confronto mensile tra vendite e acquisti</p>
              </div>

              <span className="crm-card-period">
                Periodo selezionato
              </span>
            </CardHeader>

            <CardContent className="crm-chart-content">
              {invoices.isLoading || purchaseInvoices.isLoading ? (
                <ChartSkeleton />
              ) : invoices.isError || purchaseInvoices.isError ? (
                <ErrorState onRetry={refreshDashboard} />
              ) : (
                <>
                  <div className="crm-chart-legend">
                    <span>
                      <i className="sales-net" /> Vendite nette
                    </span>
                    <span>
                      <i className="sales-gross" /> Vendite lorde
                    </span>
                    <span>
                      <i className="purchases" /> Acquisti
                    </span>
                  </div>

                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart
                      data={monthlyTrend}
                      barGap={3}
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
                        formatter={(value: number) =>
                          formatCurrency(value)
                        }
                        contentStyle={{
                          border: "1px solid #D0D5E2",
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                      />

                      <Bar
                        dataKey="salesNet"
                        name="Vendite nette"
                        fill="#2151DA"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={15}
                      />

                      <Bar
                        dataKey="salesGross"
                        name="Vendite lorde"
                        fill="#479E96"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={15}
                      />

                      <Bar
                        dataKey="purchases"
                        name="Acquisti"
                        fill="#D97707"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={15}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </>
              )}
            </CardContent>
          </Card>

          <Card className="crm-card crm-distribution-card">
            <CardHeader className="crm-card-header">
              <div>
                <CardTitle>Distribuzione fatturato per cliente</CardTitle>
                <p>
                  Ripartizione del fatturato lordo nel periodo selezionato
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
              ) : customerDistribution.length === 0 ? (
                <p className="crm-empty-state">
                  Nessuna fattura emessa nel periodo selezionato.
                </p>
              ) : (
                <>
                  <div className="crm-donut-wrap">
                    <ResponsiveContainer width="100%" height={220}>
                      <PieChart>
                        <Pie
                          data={customerDistribution}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={66}
                          outerRadius={94}
                          paddingAngle={2}
                          stroke="#FFFFFF"
                          strokeWidth={3}
                        >
                          {customerDistribution.map((customer, index) => (
                            <Cell
                              key={customer.name}
                              fill={
                                CHART_COLORS[index % CHART_COLORS.length]
                              }
                            />
                          ))}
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
                    {customerDistribution.map((customer, index) => {
                      const share =
                        grossSales > 0
                          ? (customer.value / grossSales) * 100
                          : 0;

                      return (
                        <div
                          className="crm-customer-legend-row"
                          key={customer.name}
                        >
                          <span
                            className="crm-legend-dot"
                            style={{
                              background:
                                CHART_COLORS[index % CHART_COLORS.length],
                            }}
                          />

                          <span className="crm-legend-customer">
                            {customer.name}
                          </span>

                          <span className="crm-legend-share">
                            {share.toLocaleString("it-IT", {
                              maximumFractionDigits: 1,
                            })}
                            %
                          </span>

                          <strong>
                            {formatCurrency(customer.value)}
                          </strong>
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
                <p>Documenti registrati più di recente</p>
              </div>

              <Button
                variant="ghost"
                className="crm-text-link"
                onClick={() => navigate({ to: "/sales-invoices" })}
              >
                Tutte <ArrowRight aria-hidden />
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
                    <span className="crm-invoice-icon">
                      <FileText aria-hidden />
                    </span>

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

          <Card className="crm-card crm-side-card">
            <CardHeader className="crm-card-header">
              <div>
                <CardTitle>Scadenze & Operatività</CardTitle>
                <p>Fatture di acquisto non ancora pagate</p>
              </div>

              <span className="crm-heading-icon">
                <Clock3 aria-hidden />
              </span>
            </CardHeader>

            <CardContent className="crm-due-list">
              {purchaseInvoices.isLoading ? (
                <p className="crm-loading-state">
                  Caricamento scadenze…
                </p>
              ) : purchaseInvoices.isError ? (
                <p className="crm-empty-state">
                  Impossibile caricare le fatture di acquisto.
                </p>
              ) : dueInvoices.length === 0 ? (
                <p className="crm-empty-state">
                  Nessuna scadenza registrata per le fatture non pagate.
                </p>
              ) : (
                dueInvoices.map((invoice) => (
                  <button
                    type="button"
                    key={invoice.id}
                    className="crm-due-row"
                    onClick={() =>
                      navigate({ to: "/purchase-invoices" })
                    }
                  >
                    <span
                      className={`crm-due-indicator ${
                        invoice.overdue
                          ? "is-overdue"
                          : "is-upcoming"
                      }`}
                    />

                    <span className="crm-due-info">
                      <strong>{invoice.supplier_name}</strong>
                      <span>
                        Fattura {invoice.invoice_number}
                      </span>
                      <time>
                        Scadenza {formatDate(invoice.due_date ?? "")}
                      </time>
                    </span>

                    <span className="crm-due-value">
                      <strong>
                        {formatCurrency(invoice.gross_amount)}
                      </strong>

                      <span
                        className={
                          invoice.overdue
                            ? "is-overdue"
                            : "is-upcoming"
                        }
                      >
                        {invoice.overdue ? "Scaduta" : "Da pagare"}
                      </span>
                    </span>
                  </button>
                ))
              )}

              <Button
                variant="outline"
                className="crm-view-all-button"
                onClick={() => navigate({ to: "/purchase-invoices" })}
              >
                Vai alle fatture di acquisto
                <ArrowRight aria-hidden />
              </Button>
            </CardContent>
          </Card>

          <Card className="crm-card crm-customers-card">
            <CardHeader className="crm-card-header">
              <div>
                <CardTitle>Clienti principali</CardTitle>
                <p>Per fatturato netto nel periodo</p>
              </div>

              <Button
                variant="ghost"
                className="crm-text-link"
                onClick={() => navigate({ to: "/customers" })}
              >
                Tutti <ArrowRight aria-hidden />
              </Button>
            </CardHeader>

            <CardContent className="crm-top-customers">
              {dashboard.isLoading ? (
                <p className="crm-loading-state">
                  Caricamento clienti…
                </p>
              ) : dashboard.isError ? (
                <p className="crm-empty-state">
                  Impossibile caricare i dati dei clienti.
                </p>
              ) : topCustomers.length === 0 ? (
                <p className="crm-empty-state">
                  Nessun cliente nel periodo selezionato.
                </p>
              ) : (
                topCustomers.map((customer, index) => {
                  const max = Math.max(
                    ...topCustomers.map(
                      (entry) => entry.net_revenue ?? 0,
                    ),
                    1,
                  );

                  return (
                    <button
                      type="button"
                      key={customer.id}
                      className="crm-top-customer-row"
                      onClick={() =>
                        navigate({
                          to: "/customers/$id",
                          params: {
                            id: customer.id,
                          },
                        })
                      }
                    >
                      <span className="crm-customer-rank">
                        {String(index + 1).padStart(2, "0")}
                      </span>

                      <span className="crm-top-customer-info">
                        <strong>{customer.name}</strong>

                        <span className="crm-progress-track">
                          <span
                            className="crm-progress-fill"
                            style={{
                              width: `${Math.max(
                                3,
                                ((customer.net_revenue ?? 0) / max) * 100,
                              )}%`,
                            }}
                          />
                        </span>
                      </span>

                      <strong className="crm-top-customer-value">
                        {formatCurrency(customer.net_revenue)}
                      </strong>
                    </button>
                  );
                })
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
  icon: typeof TrendingUp;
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

function formatDate(value: string) {
  if (!value) return "Data non disponibile";

  const date = new Date(`${value.slice(0, 10)}T12:00:00`);

  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}
