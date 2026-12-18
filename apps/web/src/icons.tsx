import {
  LayoutGrid,
  CalendarDays,
  Check,
  Clock,
  BookOpen,
  Layers,
  ChartNoAxesColumn,
  UserRound,
  Search,
  Bell,
  Plus,
  Moon,
  Sun,
  ChevronRight,
  Menu,
  X,
  Pencil,
  Trash2,
  Copy,
  Flag,
  Download,
  LogOut,
  Ellipsis,
  Sparkles,
  ArrowRight,
  ListFilter,
  Flame,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

// Static imports keep the bundle limited to the icons used by UniPlan.
const icons: Record<string, LucideIcon> = {
  grid: LayoutGrid,
  calendar: CalendarDays,
  check: Check,
  clock: Clock,
  book: BookOpen,
  layers: Layers,
  chart: ChartNoAxesColumn,
  user: UserRound,
  search: Search,
  bell: Bell,
  plus: Plus,
  moon: Moon,
  sun: Sun,
  chevron: ChevronRight,
  menu: Menu,
  x: X,
  edit: Pencil,
  trash: Trash2,
  copy: Copy,
  flag: Flag,
  download: Download,
  logout: LogOut,
  more: Ellipsis,
  spark: Sparkles,
  arrow: ArrowRight,
  filter: ListFilter,
  flame: Flame,
};
export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const Glyph = icons[name] ?? LayoutGrid;
  return (
    <Glyph size={size} strokeWidth={1.8} aria-hidden="true" focusable="false" />
  );
}

export function BrandLogo({ className, size = 28 }: { className?: string; size?: number }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <rect x="1" y="1" width="12" height="12" rx="3" fill="#2f5bd3" />
      <rect x="15" y="1" width="12" height="12" rx="3" fill="#e8892b" />
      <rect x="1" y="15" width="12" height="12" rx="3" fill="#1a9c8c" />
      <rect x="15" y="15" width="12" height="12" rx="3" fill="#15204a" />
    </svg>
  );
}
