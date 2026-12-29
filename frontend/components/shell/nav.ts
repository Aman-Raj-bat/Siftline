import {
  BookmarkIcon, CircleHelpIcon, CompassIcon, LayoutDashboardIcon, MessagesSquareIcon, RadioTowerIcon, SearchIcon, Settings2Icon,
  TrendingUpIcon, type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Reached from the search box at the top of every page, so the sidebar does not repeat it. */
  inTopbar?: boolean;
}

export const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: "Explore",
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboardIcon },
      { href: "/discover", label: "Discover", icon: CompassIcon },
      { href: "/search", label: "Search", icon: SearchIcon, inTopbar: true },
      { href: "/research", label: "Research Assistant", icon: MessagesSquareIcon },
      { href: "/trends", label: "Trends", icon: TrendingUpIcon },
    ],
  },
  {
    label: "Library",
    items: [
      { href: "/saved", label: "Saved Items", icon: BookmarkIcon },
      { href: "/sources", label: "Sources", icon: RadioTowerIcon },
      { href: "/settings", label: "Settings", icon: Settings2Icon },
      { href: "/about", label: "What is Siftline", icon: CircleHelpIcon },
    ],
  },
];

export const NAV_ITEMS = NAV.flatMap((group) => group.items);

export const isActive = (href: string, pathname: string) =>
  href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
