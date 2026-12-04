
import { Link } from "@tanstack/react-router";
import {
  Cloud,
  BarChart3,
  FileSpreadsheet,
  Boxes,
  FileStack,
  LayoutDashboard,
  Wallet,
  ReceiptText,
  FileText,
  Truck,
  Settings,
  Users,
} from "lucide-react";
import type { LucideProps } from "lucide-react";
import type { ComponentType } from "react";
import { cn } from "@/lib/utils";
import { useBackendStatus } from "./backend-status";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<LucideProps>;
}

export const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/orders", label: "Ordini Clienti", icon: ReceiptText },
  { to: "/sales-invoices", label: "Fatture vendita", icon: FileText },
  { to: "/purchase-invoices", label: "Fatture acquisti", icon: FileSpreadsheet },
  { to: "/ddts", label: "DDT", icon: Truck },
  { to: "/customers", label: "Clienti", icon: Users },
  { to: "/products", label: "Prodotti", icon: Boxes },
  { to: "/analytics", label: "Analisi", icon: BarChart3 },
  { to: "/customer-statements", label: "Estratto conto cliente", icon: FileSpreadsheet },
  { to: "/bank", label: "Banca", icon: Wallet },
  { to: "/imports", label: "Importazioni", icon: FileStack },
  { to: "/settings", label: "Impostazioni", icon: Settings },
];

export function SidebarNav({
  collapsed,
  onNavigate,
}: {
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <nav
      className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 py-5"
      aria-label="Navigazione principale"
    >
      {NAV_ITEMS.map((item) => {
        const link = (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            activeOptions={{ exact: item.to === "/" }}
            activeProps={{
              className:
                "!bg-[#273142] !text-[#FFFFFF] before:absolute before:left-0 before:top-1/2 before:h-6 before:w-[3px] before:-translate-y-1/2 before:rounded-r-full before:bg-[#479E96]",
            }}
            className={cn(
              "relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-[13px] font-medium text-[#A1ABC0] transition-colors hover:bg-[#273142] hover:text-[#ECF1FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#479E96]",
              collapsed && "justify-center px-0",
            )}
          >
            <item.icon className="size-[18px] shrink-0" strokeWidth={1.8} aria-hidden />
            {!collapsed && <span className="truncate">{item.label}</span>}
            {collapsed && <span className="sr-only">{item.label}</span>}
          </Link>
        );

        if (!collapsed) return link;

        return (
          <Tooltip key={item.to}>
            <TooltipTrigger asChild>{link}</TooltipTrigger>
            <TooltipContent side="right">{item.label}</TooltipContent>
          </Tooltip>
        );
      })}
    </nav>
  );
}

export function SidebarBrand({ collapsed }: { collapsed?: boolean }) {
  return (
    <div
      className={cn(
        "flex min-h-[88px] shrink-0 items-center gap-3 border-b border-white/10 px-5",
        collapsed && "justify-center px-0",
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#273142] text-[#ECF1FF]">
        <Cloud className="size-5" strokeWidth={1.8} aria-hidden />
      </span>

      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[15px] font-semibold tracking-[0.01em] text-[#ECF1FF]">
            Peppol
          </p>
          <p className="mt-1 truncate text-[11px] font-medium tracking-[0.04em] text-[#A1ABC0]">
            SALES ANALYTICS
          </p>
        </div>
      )}
    </div>
  );
}

export function SidebarFooter({ collapsed }: { collapsed?: boolean }) {
  const { isSuccess } = useBackendStatus();

  return (
    <div
      className={cn(
        "shrink-0 border-t border-white/10 px-5 py-5",
        collapsed && "flex justify-center px-0",
      )}
    >
      {collapsed ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className={cn(
                "size-2.5 rounded-full",
                isSuccess ? "bg-[#479E96]" : "bg-[#D97707]",
              )}
              aria-label={isSuccess ? "Sistema attivo" : "Backend non raggiungibile"}
            />
          </TooltipTrigger>
          <TooltipContent side="right">
            {isSuccess ? "Sistema operativo" : "Sistema non raggiungibile"}
          </TooltipContent>
        </Tooltip>
      ) : (
        <div className="flex items-center gap-3 rounded-lg bg-[#273142] px-3 py-3">
          <span
            className={cn(
              "size-2.5 shrink-0 rounded-full",
              isSuccess ? "bg-[#479E96]" : "bg-[#D97707]",
            )}
            aria-hidden
          />
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#ECF1FF]">
              {isSuccess ? "Sistema operativo" : "Connessione assente"}
            </p>
            <p className="mt-0.5 text-[10px] text-[#A1ABC0]">
              Peppol Cloud
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export function AppSidebar({ collapsed }: { collapsed: boolean }) {
  return (
    <aside
      className={cn(
        "hidden h-dvh shrink-0 flex-col overflow-hidden bg-[#121C2C] transition-[width] duration-200 lg:flex",
        collapsed ? "w-[68px]" : "w-[240px]",
      )}
    >
      <SidebarBrand collapsed={collapsed} />
      <SidebarNav collapsed={collapsed} />
      <SidebarFooter collapsed={collapsed} />
    </aside>
  );
}
