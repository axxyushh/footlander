import { ArrowLeftRight, Bell, CalendarRange, ChartScatter, Compass, Eye, GitCompareArrows, Goal, MessagesSquare, Shield, Trophy, UserRound, UsersRound, Radio, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_GROUPS: NavItem[][] = [
  [
    { href: "/", label: "Discover", icon: Compass },
    { href: "/live", label: "Live", icon: Radio },
    { href: "/competitions", label: "Competitions", icon: Trophy },
    { href: "/teams", label: "Teams", icon: Shield },
    { href: "/players", label: "Players", icon: UsersRound },
  ],
  [
    { href: "/compare", label: "Compare", icon: GitCompareArrows },
    { href: "/analytics", label: "Analytics", icon: ChartScatter },
    { href: "/goals", label: "Goal archive", icon: Goal },
    { href: "/transfers", label: "Transfers", icon: ArrowLeftRight },
  ],
  [
    { href: "/community", label: "Community", icon: MessagesSquare },
    { href: "/fantasy", label: "Fantasy", icon: CalendarRange },
  ],
  [
    { href: "/watchlist", label: "Watchlist", icon: Eye },
    { href: "/notifications", label: "Notifications", icon: Bell },
    { href: "/profile", label: "Profile", icon: UserRound },
  ],
];

export const TAB_BAR = ["/", "/live", "/players", "/fantasy"].map((href) => NAV_GROUPS.flat().find((i) => i.href === href)!);

export const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`) || (href === "/live" && path.startsWith("/matches")));
