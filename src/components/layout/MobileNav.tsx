"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Play,
  CalendarDays,
  TrendingUp,
  Scale,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAppNavigation } from "@/components/common/NavigationContext";

const MOBILE_NAV_ITEMS = [
  { name: "Overview", href: "/overview", icon: LayoutDashboard },
  { name: "Plans", href: "/plans", icon: CalendarDays },
  { name: "Workout", href: "/workouts", icon: Play, isCenter: true },
  { name: "Analytics", href: "/progress", icon: TrendingUp },
  { name: "Body", href: "/body-metrics", icon: Scale },
];

export default function MobileNav() {
  const pathname = usePathname();
  const { pendingHref, startNavigation, prefetchRoute } = useAppNavigation();
  const effectivePath = pendingHref || pathname;

  const handleNavClick = (e: React.MouseEvent, href: string) => {
    if (pendingHref === href) {
      e.preventDefault();
      return;
    }
    if (pathname !== href) {
      startNavigation(href);
    }
  };

  return (
    <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#BDF7B6] border-t-[1.5px] border-[#142746] px-1.5 sm:px-3 py-1.5">
      <div className="flex items-center justify-around max-w-lg mx-auto gap-0.5">
        {MOBILE_NAV_ITEMS.map((item) => {
          const isActive =
            effectivePath === item.href ||
            (item.href !== "/overview" && effectivePath.startsWith(item.href));
          const isPending = Boolean(
            pendingHref && pendingHref === item.href && pathname !== item.href
          );
          const Icon = item.icon;

          if (item.isCenter) {
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={(e) => handleNavClick(e, item.href)}
                onMouseEnter={() => prefetchRoute(item.href)}
                onFocus={() => prefetchRoute(item.href)}
                aria-current={isActive ? "page" : undefined}
                className="relative -top-3.5 flex flex-col items-center group shrink-0 px-1"
              >
                <div className="w-[52px] h-[52px] p-3 rounded-2xl bg-[#142746] flex items-center justify-center text-[#E9FF91] border-[1.5px] border-[#142746] shadow-neo active:translate-x-0.5 active:translate-y-0.5 transition-all">
                  {isPending ? (
                    <Loader2 className="w-5 h-5 animate-spin text-[#E9FF91]" />
                  ) : (
                    <Icon className="w-5 h-5 fill-[#E9FF91]" />
                  )}
                </div>
                <span className="text-[10px] font-heading font-bold text-[#142746] mt-0.5">
                  Log
                </span>
              </Link>
            );
          }

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={(e) => handleNavClick(e, item.href)}
              onMouseEnter={() => prefetchRoute(item.href)}
              onFocus={() => prefetchRoute(item.href)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 min-h-[44px] min-w-[48px] py-1.5 px-2 sm:px-3 rounded-xl transition-colors border-[1.5px]",
                isActive
                  ? "bg-[#E9FF91] text-[#142746] font-bold border-[#142746] shadow-neo-sm"
                  : "border-transparent text-[#142746]/80 hover:text-[#142746]"
              )}
            >
              {isPending ? (
                <Loader2 className="w-4 h-4 animate-spin stroke-[2.2]" />
              ) : (
                <Icon className="w-4 h-4 stroke-[2.2]" />
              )}
              <span className="text-[10px] font-heading font-bold truncate">{item.name}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
