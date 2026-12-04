
import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "@tanstack/react-router";
import { useIsFetching } from "@tanstack/react-query";
import {
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  AppSidebar,
  SidebarBrand,
  SidebarFooter,
  SidebarNav,
} from "./app-sidebar";
import { BackendStatus } from "./backend-status";
import { GlobalSearch } from "./global-search";
import { supabase } from "@/lib/supabase";

export function AppShell({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(() => new Date());

  const router = useRouter();

  const updating =
    useIsFetching({
      predicate: (query) =>
        query.queryKey[0] !== "health" &&
        query.state.data !== undefined,
    }) > 0;

  useEffect(() => {
    if (!updating) {
      setLastUpdated(new Date());
    }
  }, [updating]);

  const formattedLastUpdated = new Intl.DateTimeFormat("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(lastUpdated);

  return (
    <div className="flex h-dvh overflow-hidden bg-[#F4F6FB] text-[#121C2C]">
      <AppSidebar collapsed={collapsed} />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="relative z-30 flex min-h-[72px] shrink-0 items-center gap-3 border-b border-[#D0D5E2] bg-white px-4 lg:px-6">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0 text-[#526078] hover:bg-[#F4F6FB] hover:text-[#121C2C] lg:hidden"
                aria-label="Apri menu"
              >
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>

            <SheetContent
              side="left"
              className="w-[240px] border-none bg-[#121C2C] p-0 text-[#ECF1FF]"
            >
              <SheetTitle className="sr-only">Navigazione principale</SheetTitle>

              <div className="flex h-full flex-col">
                <SidebarBrand />
                <SidebarNav onNavigate={() => setMobileOpen(false)} />
                <SidebarFooter />
              </div>
            </SheetContent>
          </Sheet>

          <Button
            variant="ghost"
            size="icon"
            className="hidden shrink-0 text-[#526078] hover:bg-[#F4F6FB] hover:text-[#121C2C] lg:inline-flex"
            aria-label={collapsed ? "Espandi menu" : "Comprimi menu"}
            onClick={() => setCollapsed((value) => !value)}
          >
            {collapsed ? (
              <PanelLeftOpen className="size-5" />
            ) : (
              <PanelLeftClose className="size-5" />
            )}
          </Button>

          <div className="hidden shrink-0 items-center gap-2 text-[11px] text-[#7B8496] xl:flex">
            <span className="size-1.5 rounded-full bg-[#479E96]" />
            <span>
              {updating ? "Sincronizzazione in corso" : "Ultimo aggiornamento"}
            </span>
            {!updating && (
              <span className="font-medium tabular-nums text-[#526078]">
                {formattedLastUpdated}
              </span>
            )}
          </div>

          <div className="ml-auto flex min-w-0 items-center justify-end gap-2 lg:gap-4">
            <div
              className="min-w-0 flex-1 sm:flex-none [&>button]:!flex [&>button]:!h-10 [&>button]:!w-full [&>button]:!min-w-0 [&>button]:!justify-start [&>button]:!rounded-lg [&>button]:!border-[#D0D5E2] [&>button]:!bg-[#F8F9FC] [&>button]:!px-3 [&>button]:!text-[12px] [&>button]:!text-[#7B8496] [&>button]:!shadow-none sm:w-[260px] lg:w-[320px]"
            >
              <GlobalSearch />
            </div>

            <div className="hidden shrink-0 sm:block">
              <BackendStatus />
            </div>

            <div className="h-7 w-px shrink-0 bg-[#D0D5E2]" />

            <Button
              variant="ghost"
              size="sm"
              onClick={() => void supabase.auth.signOut()}
              aria-label="Esci"
              className="shrink-0 gap-2 rounded-lg px-2 text-[12px] font-medium text-[#526078] hover:bg-[#F4F6FB] hover:text-[#121C2C] sm:px-3"
            >
              <LogOut className="size-[17px]" aria-hidden />
              <span className="hidden sm:inline">Esci</span>
            </Button>
          </div>
        </header>

        <main className="min-h-0 w-full flex-1 overflow-y-auto overscroll-contain bg-[#F4F6FB] p-4 lg:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
