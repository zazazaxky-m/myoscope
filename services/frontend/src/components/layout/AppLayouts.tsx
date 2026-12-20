import {
  BrainCircuit,
  FileAudio,
  History,
  House,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Stethoscope,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Navigate, NavLink, Outlet, ScrollRestoration, useLocation } from "react-router";
import { homePathFor, useAuth, useUser } from "../../lib/auth";
import { initials } from "../../lib/format";
import { useDetections } from "../../lib/queries";
import type { Role } from "../../lib/types";
import { Spinner } from "../ui/Feedback";
import { Avatar } from "../ui/Layout";
import { Logo } from "./Logo";
import { SkipLink } from "./SkipLink";

const ROLE_TEXT: Record<Role, string> = { admin: "Admin", doctor: "Dokter", patient: "Pasien" };

/** Signed-in area for one role. Anonymous users go to /masuk and come back afterwards. */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const { state } = useAuth();
  const location = useLocation();
  if (state.status === "loading") {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Spinner label="Memuat sesi…" />
      </div>
    );
  }
  if (state.status === "anonymous") {
    // After signing out the next person starts fresh; after an expired session they come back here.
    if (state.ended === "logout" || state.ended === "password_changed") {
      return <Navigate to="/masuk" replace state={{ ended: state.ended }} />;
    }
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/masuk?next=${next}`} replace state={{ ended: state.ended }} />;
  }
  if (state.user.role !== role) return <Navigate to={homePathFor(state.user.role)} replace />;
  return <>{children}</>;
}

/** RequireRole sends the user to /masuk once the session is gone. */
function useLogout() {
  const { logout } = useAuth();
  return () => logout("logout");
}

/** Move focus to the main region after navigation so screen readers start at the new page. */
function RouteFocus() {
  const location = useLocation();
  useEffect(() => {
    const main = document.getElementById("konten");
    if (main && document.activeElement !== main && location.hash === "") {
      main.focus({ preventScroll: true });
    }
  }, [location.pathname, location.hash]);
  return null;
}

// ------------------------------------------------------------------ shell (all roles)

interface NavItem {
  to: string;
  text: string;
  icon: LucideIcon;
  end?: boolean;
  count?: number;
  /** Extra paths that also mark this item active (a result belongs to the history). */
  alsoActive?: (pathname: string) => boolean;
}

function navClass(active: boolean): string {
  return `flex h-9 items-center gap-2.5 rounded-sm border px-2.5 text-sm font-semibold no-underline transition-colors ${
    active
      ? "border-border-subtle bg-surface-card text-ink-900 shadow-xs hover:text-ink-900"
      : "border-transparent text-ink-700 hover:bg-surface-sunken/70 hover:text-ink-900"
  }`;
}

function SideNav({ items, label }: { items: NavItem[]; label: string }) {
  const { pathname } = useLocation();
  return (
    <nav aria-label={label} className="flex flex-col gap-0.5">
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => navClass(isActive || Boolean(item.alsoActive?.(pathname)))}>
          <item.icon aria-hidden="true" className="size-[18px] shrink-0" strokeWidth={1.75} />
          {item.text}
          {item.count !== undefined && item.count > 0 && (
            <span className="tabular ml-auto rounded-[5px] bg-primary-600 px-1.5 text-xs leading-5 font-bold text-white">
              <span className="sr-only">, </span>
              {item.count}
              <span className="sr-only"> belum ditinjau</span>
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

function AccountBlock() {
  const user = useUser();
  const logout = useLogout();
  const home = homePathFor(user.role);
  return (
    <div className="flex items-center gap-2 rounded-sm p-1">
      <NavLink
        to={`${home}/akun`}
        className={({ isActive }) =>
          `flex min-w-0 flex-1 items-center gap-2.5 rounded-sm p-1.5 no-underline transition-colors ${
            isActive ? "bg-surface-card shadow-xs" : "hover:bg-surface-sunken/70"
          }`
        }
      >
        <Avatar text={initials(user.full_name)} size="sm" />
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-sm font-semibold text-ink-900">{user.full_name}</span>
          <span className="text-xs font-medium text-ink-500">{ROLE_TEXT[user.role]}</span>
        </span>
      </NavLink>
      <button
        type="button"
        onClick={() => void logout()}
        aria-label="Keluar"
        title="Keluar"
        className="grid size-9 shrink-0 place-items-center rounded-sm text-ink-700 transition-colors hover:bg-surface-sunken/70 hover:text-ink-900"
      >
        <LogOut aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
      </button>
    </div>
  );
}

function Shell({ items, label, mobileTabs }: { items: NavItem[]; label: string; mobileTabs?: boolean }) {
  const user = useUser();
  const logout = useLogout();
  const location = useLocation();
  // The phone menu belongs to the page it was opened on, so navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === location.pathname;
  const home = homePathFor(user.role);

  return (
    <div className="flex min-h-dvh max-lg:flex-col max-lg:bg-surface-card">
      <SkipLink />
      <RouteFocus />
      <ScrollRestoration />

      {/* Desktop: sidebar on the page colour, content on a white canvas next to it */}
      <aside aria-label="Navigasi" className="sticky top-0 flex h-dvh w-[248px] shrink-0 flex-col gap-6 px-3 pt-5 pb-3 max-lg:hidden">
        <div className="px-2.5">
          <Logo to={home} />
        </div>
        <SideNav items={items} label={label} />
        <div className="mt-auto border-t border-border-subtle pt-2">
          <AccountBlock />
        </div>
      </aside>

      {/* Phones and tablets: top bar */}
      <header className="glass sticky top-0 z-40 border-b lg:hidden">
        <div className="flex h-14 items-center justify-between gap-3 pr-2 pl-4">
          <Logo to={home} />
          {mobileTabs ? (
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex h-10 items-center gap-2 rounded-sm px-3 text-sm font-semibold text-ink-700 hover:bg-surface-sunken/70"
            >
              <LogOut aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
              Keluar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setOpenOn(open ? null : location.pathname)}
              aria-expanded={open}
              aria-controls="menu-hp"
              className="inline-flex h-10 items-center gap-2 rounded-sm px-3 text-sm font-semibold text-ink-900 hover:bg-surface-sunken/70"
            >
              {open ? <X aria-hidden="true" className="size-5" /> : <Menu aria-hidden="true" className="size-5" />}
              Menu
            </button>
          )}
        </div>
        {open && !mobileTabs && (
          <div id="menu-hp" className="flex flex-col gap-3 border-t border-border-subtle bg-surface-page px-3 py-3">
            <SideNav items={items} label={label} />
            <div className="border-t border-border-subtle pt-2">
              <AccountBlock />
            </div>
          </div>
        )}
      </header>

      <div className="min-w-0 flex-1 lg:py-2 lg:pr-2">
        <main
          id="konten"
          tabIndex={-1}
          className="min-h-full bg-surface-card outline-none lg:min-h-[calc(100dvh-16px)] lg:rounded-lg lg:border lg:border-border-subtle lg:shadow-xs"
        >
          <div className="mx-auto flex max-w-[1120px] flex-col gap-6 px-8 pt-8 pb-14 max-lg:px-6 max-sm:px-4 max-sm:pt-5 max-sm:pb-28">
            <Outlet />
          </div>
        </main>
      </div>

      {mobileTabs && (
        <nav aria-label="Menu bawah" className="glass fixed inset-x-0 bottom-0 z-40 border-t px-3 pt-1.5 pb-[max(6px,env(safe-area-inset-bottom))] lg:hidden">
          <div className="flex gap-1">
            {items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex flex-1 flex-col items-center gap-0.5 rounded-sm py-1.5 text-xs leading-4 font-semibold no-underline ${
                    isActive || item.alsoActive?.(location.pathname) ? "bg-primary-50 text-primary-700 hover:text-primary-700" : "text-ink-700 hover:text-ink-900"
                  }`
                }
              >
                <item.icon aria-hidden="true" className="size-5" strokeWidth={1.75} />
                {item.text}
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}

export function PatientLayout() {
  return (
    <Shell
      label="Menu pasien"
      mobileTabs
      items={[
        { to: "/pasien", text: "Beranda", icon: House, end: true },
        { to: "/pasien/riwayat", text: "Riwayat", icon: History, alsoActive: (p) => p.startsWith("/pasien/hasil/") },
        { to: "/pasien/akun", text: "Akun", icon: UserRound },
      ]}
    />
  );
}

function useUnverifiedCount(): number | undefined {
  // Small query just for the menu badge.
  const { data } = useDetections({ verification_status: "unverified", status: "completed", limit: 1 });
  return data?.total;
}

export function DoctorLayout() {
  const unverified = useUnverifiedCount();
  return (
    <Shell
      label="Menu dokter"
      items={[
        { to: "/dokter", text: "Antrean tinjauan", icon: ListChecks, end: true, count: unverified },
        { to: "/dokter/rekaman", text: "Semua rekaman", icon: FileAudio },
        { to: "/dokter/pasien", text: "Pasien", icon: Users },
        { to: "/dokter/model", text: "Model AI", icon: BrainCircuit },
      ]}
    />
  );
}

export function AdminLayout() {
  return (
    <Shell
      label="Menu admin"
      items={[
        { to: "/admin", text: "Ringkasan", icon: LayoutDashboard, end: true },
        { to: "/admin/dokter", text: "Dokter", icon: Stethoscope },
        { to: "/admin/pasien", text: "Pasien", icon: UserRound },
        { to: "/admin/rekaman", text: "Rekaman", icon: FileAudio },
        { to: "/admin/model", text: "Model AI", icon: BrainCircuit },
      ]}
    />
  );
}
