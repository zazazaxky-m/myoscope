import {
  Activity,
  BrainCircuit,
  FileAudio,
  History,
  House,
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

// ------------------------------------------------------------------ patient

export function PatientLayout() {
  const user = useUser();
  const logout = useLogout();
  const { pathname } = useLocation();
  // A result belongs to the history section.
  const inResult = pathname.startsWith("/pasien/hasil/");
  const link = ({ isActive }: { isActive: boolean }) =>
    `relative flex h-16 items-center px-1 text-[15px] font-semibold no-underline transition-colors ${
      isActive
        ? "text-primary-700 after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-t-full after:bg-primary-600 after:content-[''] hover:text-primary-700"
        : "text-ink-700 hover:text-ink-900"
    }`;
  const tab = ({ isActive }: { isActive: boolean }) =>
    `flex flex-1 flex-col items-center gap-0.5 rounded-sm py-1.5 text-[12px] leading-4 font-semibold no-underline ${
      isActive ? "bg-primary-100 text-primary-700 hover:text-primary-700" : "text-ink-700 hover:text-ink-900"
    }`;
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <RouteFocus />
      <ScrollRestoration />
      <header className="glass sticky top-0 z-40 border-b">
        <div className="mx-auto flex h-16 max-w-content-max items-center justify-between gap-4 px-6 max-sm:h-14 max-sm:px-4">
          <div className="flex items-center gap-10">
            <Logo to="/pasien" />
            <nav aria-label="Menu utama" className="flex gap-6 max-sm:hidden">
              <NavLink to="/pasien" end className={link}>
                Beranda
              </NavLink>
              <NavLink to="/pasien/riwayat" className={({ isActive }) => link({ isActive: isActive || inResult })}>
                Riwayat
              </NavLink>
            </nav>
          </div>
          <div className="flex items-center gap-1">
            <NavLink
              to="/pasien/akun"
              className="flex items-center gap-2.5 rounded-sm py-1 pr-3 pl-1 text-[15px] font-semibold text-ink-900 no-underline hover:bg-primary-50 hover:text-ink-900 max-sm:hidden"
            >
              <Avatar text={initials(user.full_name)} />
              <span>{user.full_name}</span>
            </NavLink>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex h-10 items-center gap-2 rounded-sm px-3 text-sm font-semibold text-primary-700 hover:bg-primary-50"
            >
              <LogOut aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
              Keluar
            </button>
          </div>
        </div>
      </header>
      <main id="konten" tabIndex={-1} className="flex-1 outline-none">
        <div className="mx-auto flex max-w-content-max flex-col gap-8 px-6 pt-10 pb-16 max-sm:gap-6 max-sm:px-4 max-sm:pt-6 max-sm:pb-28">
          <Outlet />
        </div>
      </main>
      {/* Phones: tab bar within thumb reach; content scrolls under it. */}
      <nav aria-label="Menu bawah" className="glass fixed inset-x-0 bottom-0 z-40 border-t px-3 pt-1.5 pb-[max(6px,env(safe-area-inset-bottom))] sm:hidden">
        <div className="flex gap-1">
          <NavLink to="/pasien" end className={tab}>
            <House aria-hidden="true" className="size-5" strokeWidth={1.75} />
            Beranda
          </NavLink>
          <NavLink to="/pasien/riwayat" className={({ isActive }) => tab({ isActive: isActive || inResult })}>
            <History aria-hidden="true" className="size-5" strokeWidth={1.75} />
            Riwayat
          </NavLink>
          <NavLink to="/pasien/akun" className={tab}>
            <UserRound aria-hidden="true" className="size-5" strokeWidth={1.75} />
            Akun
          </NavLink>
        </div>
      </nav>
    </div>
  );
}

// ------------------------------------------------------------------ doctor and admin

interface NavItem {
  to: string;
  text: string;
  icon: LucideIcon;
  end?: boolean;
  count?: number;
}

function useUnverifiedCount(): number | undefined {
  // Small query just for the menu badge.
  const { data } = useDetections({ verification_status: "unverified", status: "completed", limit: 1 });
  return data?.total;
}

function StaffShell({ items, menuLabel }: { items: NavItem[]; menuLabel: string }) {
  const user = useUser();
  const logout = useLogout();
  const location = useLocation();
  // The menu belongs to the page it was opened on, so navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === location.pathname;

  const link = ({ isActive }: { isActive: boolean }) =>
    `relative flex items-center gap-2.5 rounded-sm px-3 py-2.5 text-[15px] font-semibold no-underline transition-colors ${
      isActive
        ? "bg-primary-50 text-primary-700 before:absolute before:inset-y-2 before:-left-3 before:w-[3px] before:rounded-r-full before:bg-primary-600 before:content-[''] hover:text-primary-700"
        : "text-ink-700 hover:bg-surface-page hover:text-ink-900"
    }`;

  const nav = (
    <nav aria-label={menuLabel} className="flex flex-col gap-1">
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.end} className={link}>
          <item.icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
          {item.text}
          {item.count !== undefined && item.count > 0 && (
            <span className="tabular ml-auto grid h-[22px] min-w-7 place-items-center rounded-full bg-primary-600 px-2 text-[13px] font-bold text-white">
              <span className="sr-only">, </span>
              {item.count}
              <span className="sr-only"> belum ditinjau</span>
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );

  const account = (
    <div className="flex flex-col gap-1 border-t border-border-subtle pt-3">
      <NavLink to={`/${user.role === "doctor" ? "dokter" : "admin"}/akun`} className={link}>
        <Avatar text={initials(user.full_name)} />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-ink-900">{user.full_name}</span>
          <span className="text-[13px] font-medium text-ink-500">{ROLE_TEXT[user.role]}</span>
        </span>
      </NavLink>
      <button
        type="button"
        onClick={() => void logout()}
        className="flex items-center gap-2.5 rounded-sm px-3 py-2.5 text-left text-[15px] font-semibold text-primary-700 hover:bg-surface-page"
      >
        <LogOut aria-hidden="true" className="size-5" strokeWidth={1.75} />
        Keluar
      </button>
    </div>
  );

  return (
    <div className="flex min-h-dvh max-lg:flex-col">
      <SkipLink />
      <RouteFocus />
      <ScrollRestoration />
      {/* Desktop: sidebar */}
      <aside className="sticky top-0 flex h-dvh w-[264px] shrink-0 flex-col gap-8 border-r border-border-subtle bg-surface-card px-3 py-5 max-lg:hidden">
        <div className="px-3">
          <Logo to={homePathFor(user.role)} />
        </div>
        {nav}
        <div className="mt-auto">{account}</div>
      </aside>
      {/* Small screens: top bar with a menu button; content scrolls under it */}
      <header className="glass sticky top-0 z-40 border-b lg:hidden">
        <div>
          <div className="flex h-14 items-center justify-between gap-3 pr-2 pl-4">
            <Logo to={homePathFor(user.role)} />
            <button
              type="button"
              onClick={() => setOpenOn(open ? null : location.pathname)}
              aria-expanded={open}
              aria-controls="menu-staf"
              className="inline-flex h-11 items-center gap-2 rounded-sm px-3 text-[15px] font-semibold text-primary-700 hover:bg-primary-50"
            >
              {open ? <X aria-hidden="true" className="size-5" /> : <Menu aria-hidden="true" className="size-5" />}
              Menu
            </button>
          </div>
          {open && (
            <div id="menu-staf" className="flex flex-col gap-3 border-t border-border-subtle px-4 py-3">
              {nav}
              {account}
            </div>
          )}
        </div>
      </header>
      <main id="konten" tabIndex={-1} className="min-w-0 flex-1 outline-none">
        <div className="mx-auto flex max-w-content-max flex-col gap-8 px-10 pt-10 pb-16 max-lg:px-6 max-sm:gap-6 max-sm:px-4 max-sm:pt-6 max-sm:pb-10">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

export function DoctorLayout() {
  const unverified = useUnverifiedCount();
  return (
    <StaffShell
      menuLabel="Menu dokter"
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
    <StaffShell
      menuLabel="Menu admin"
      items={[
        { to: "/admin", text: "Ringkasan", icon: Activity, end: true },
        { to: "/admin/dokter", text: "Dokter", icon: Stethoscope },
        { to: "/admin/pasien", text: "Pasien", icon: UserRound },
        { to: "/admin/rekaman", text: "Rekaman", icon: FileAudio },
        { to: "/admin/model", text: "Model AI", icon: BrainCircuit },
      ]}
    />
  );
}
