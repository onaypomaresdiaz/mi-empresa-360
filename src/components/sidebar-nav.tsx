"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Store,
  Receipt,
  FileText,
  ShoppingBag,
  Package,
  Layers,
  Users,
  TrendingUp,
  UserCheck,
  Bot,
  Settings,
} from "lucide-react";
import { Role } from "@prisma/client";

interface SidebarNavProps {
  role?: Role | string;
  initialLowStockCount?: number;
  initialPendingOrdersCount?: number;
}

export function SidebarNav({
  role = "OWNER",
  initialLowStockCount,
  initialPendingOrdersCount,
}: SidebarNavProps) {
  const pathname = usePathname();
  const canSeeInventoryLink = role === "OWNER" || role === "ADMIN" || role === "WAREHOUSE";
  const [lowStockCount, setLowStockCount] = useState<number>(initialLowStockCount ?? 0);
  const [pendingOrdersCount, setPendingOrdersCount] = useState<number>(
    initialPendingOrdersCount ?? 0
  );

  useEffect(() => {
    if (initialLowStockCount !== undefined) {
      setLowStockCount(initialLowStockCount);
    }
  }, [initialLowStockCount]);

  useEffect(() => {
    if (initialPendingOrdersCount !== undefined) {
      setPendingOrdersCount(initialPendingOrdersCount);
    }
  }, [initialPendingOrdersCount]);

  useEffect(() => {
    let cancelled = false;
    if (initialPendingOrdersCount === undefined) {
      fetch("/api/v1/orders/pending-count")
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!cancelled && data && typeof data.pendingOrdersCount === "number") {
            setPendingOrdersCount(data.pendingOrdersCount);
          }
        })
        .catch(() => {});
    }

    const handleOrdersUpdated = (ev: Event) => {
      const customEv = ev as CustomEvent<{ pendingOrdersCount?: number }>;
      if (typeof customEv.detail?.pendingOrdersCount === "number") {
        setPendingOrdersCount(customEv.detail.pendingOrdersCount);
      } else {
        fetch("/api/v1/orders/pending-count")
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (data && typeof data.pendingOrdersCount === "number") {
              setPendingOrdersCount(data.pendingOrdersCount);
            }
          })
          .catch(() => {});
      }
    };

    window.addEventListener("orders:updated", handleOrdersUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener("orders:updated", handleOrdersUpdated);
    };
  }, [initialPendingOrdersCount]);

  useEffect(() => {
    if (!canSeeInventoryLink) return;

    let cancelled = false;
    if (initialLowStockCount === undefined) {
      fetch("/api/v1/inventory/alerts")
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!cancelled && data && typeof data.lowStockCount === "number") {
            setLowStockCount(data.lowStockCount);
          }
        })
        .catch(() => {});
    }

    const handleInventoryUpdated = (ev: Event) => {
      const customEv = ev as CustomEvent<{ lowStockCount?: number }>;
      if (typeof customEv.detail?.lowStockCount === "number") {
        setLowStockCount(customEv.detail.lowStockCount);
      } else {
        fetch("/api/v1/inventory/alerts")
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (data && typeof data.lowStockCount === "number") {
              setLowStockCount(data.lowStockCount);
            }
          })
          .catch(() => {});
      }
    };

    window.addEventListener("inventory:updated", handleInventoryUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener("inventory:updated", handleInventoryUpdated);
    };
  }, [canSeeInventoryLink, initialLowStockCount]);

  const navItems = [
    {
      id: "dashboard",
      label: "Dashboard",
      href: "/app/dashboard",
      icon: LayoutDashboard,
      roles: ["OWNER", "ADMIN", "SELLER", "WAREHOUSE"],
    },
    {
      id: "pos",
      label: "Punto de Venta",
      href: "/app/pos",
      icon: Store,
      roles: ["OWNER", "ADMIN", "SELLER"],
    },
    {
      id: "ventas",
      label: "Ventas",
      href: "/app/ventas",
      icon: Receipt,
      roles: ["OWNER", "ADMIN", "SELLER"],
    },
    {
      id: "cotizaciones",
      label: "Cotizaciones",
      href: "/app/cotizaciones",
      icon: FileText,
      roles: ["OWNER", "ADMIN", "SELLER"],
    },
    {
      id: "pedidos",
      label: "Pedidos Online",
      href: "/app/pedidos",
      icon: ShoppingBag,
      roles: ["OWNER", "ADMIN", "SELLER", "WAREHOUSE"],
    },
    {
      id: "productos",
      label: "Productos",
      href: "/app/productos",
      icon: Package,
      roles: ["OWNER", "ADMIN", "SELLER", "WAREHOUSE"],
    },
    {
      id: "inventario",
      label: "Inventario",
      href: "/app/inventario",
      icon: Layers,
      roles: ["OWNER", "ADMIN", "WAREHOUSE"],
    },
    {
      id: "clientes",
      label: "Clientes",
      href: "/app/clientes",
      icon: Users,
      roles: ["OWNER", "ADMIN", "SELLER"],
    },
    {
      id: "finanzas",
      label: "Finanzas",
      href: "/app/finanzas",
      icon: TrendingUp,
      roles: ["OWNER", "ADMIN"],
    },
    {
      id: "equipo",
      label: "Equipo",
      href: "/app/equipo",
      icon: UserCheck,
      roles: ["OWNER", "ADMIN"],
    },
    {
      id: "asistente",
      label: "Asistente IA",
      href: "/app/asistente",
      icon: Bot,
      roles: ["OWNER", "ADMIN", "SELLER", "WAREHOUSE"],
    },
    {
      id: "configuracion",
      label: "Configuración",
      href: "/app/configuracion",
      icon: Settings,
      roles: ["OWNER", "ADMIN"],
    },
  ];

  const visibleItems = navItems.filter((item) => item.roles.includes(role));

  return (
    <aside
      data-testid="sidebar-nav"
      className="w-64 border-r border-slate-200 bg-white min-h-[calc(100vh-4rem)] flex flex-col shrink-0 p-3"
    >
      <div className="space-y-1">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              data-testid={`sidebar-item-${item.id}`}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                isActive
                  ? "bg-blue-50 text-blue-700 font-semibold shadow-xs"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-blue-600" : "text-slate-400"}`} />
              <span className="truncate">{item.label}</span>
              {item.id === "pedidos" && pendingOrdersCount > 0 && (
                <span
                  data-testid="orders-pending-count"
                  className="ml-auto inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-indigo-600 text-white text-[11px] font-bold"
                  title={`${pendingOrdersCount} pedido(s) online pendiente(s)`}
                >
                  {pendingOrdersCount}
                </span>
              )}
              {item.id === "inventario" && lowStockCount > 0 && (
                <span
                  data-testid="sidebar-low-stock-count"
                  className="ml-auto inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-amber-500 text-white text-[11px] font-bold"
                  title={`${lowStockCount} producto(s) con stock bajo`}
                >
                  {lowStockCount}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </aside>
  );
}
