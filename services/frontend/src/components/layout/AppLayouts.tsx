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
      <div className="aurora grid min-h-dvh place-items-center">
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

/** Small lit bar above (or beside) the active menu item, as in a floating glass navbar. */
const LAMP_TOP =
  "before:absolute before:-top-[9px] before:left-1/2 before:h-[3px] before:w-7 before:-translate-x-1/2 before:rounded-full " +
  "before:bg-primary-600 before:shadow-[0_2px_12px_2px_var(--color-aqua-300)] before:content-['']";
const LAMP_LEFT =
  "before:absolute before:top-1/2 before:-left-[13px] before:h-6 before:w-[3px] before:-translate-y-1/2 before:rounded-full " +
  "before:bg-primary-600 before:shadow-[2px_0_12px_2px_var(--color-aqua-300)] before:content-['']";

// ------------------------------------------------------------------ patient

export function PatientLayout() {
  const user = useUser();
  const { pathname } = useLocation();
  // A result belongs to the history section.
  const inResult = pathname.startsWith("/pasien/hasil/");
  const logout = useLogout();
  const link = ({ isActive }: { isActive: boolean }) =>
    `relative rounded-full px-4 py-2 text-[15px] font-semibold no-underline transition-colors ${
      isActive ? `bg-primary-100/80 text-primary-700 hover:text-primary-700 ${LAMP_TOP}` : "text-ink-700 hover:bg-white/70 hover:text-ink-900"
    }`;
  const tab = ({ isActive }: { isActive: boolean }) =>
    `relative flex flex-1 flex-col items-center gap-0.5 rounded-[14px] py-1.5 text-[12px] leading-4 font-semibold no-underline ${
      isActive ? `bg-primary-100/80 text-primary-700 hover:text-primary-700 ${LAMP_TOP}` : "text-ink-700 hover:text-ink-900"
    }`;
  return (
    <div className="aurora flex min-h-dvh flex-col">
      <SkipLink />
      <RouteFocus />
      <ScrollRestoration />
      <header className="sticky top-0 z-40 px-4 pt-3 max-sm:px-3 max-sm:pt-2">
        <div className="glass mx-auto flex h-16 max-w-content-max items-center justify-between gap-3 rounded-full pr-2 pl-5 max-sm:h-14 max-sm:pl-4">
          <div className="flex items-center gap-6">
            <Logo to="/pasien" />
            <nav aria-label="Menu utama" className="flex gap-1 max-sm:hidden">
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
              className="flex items-center gap-2.5 rounded-full py-1 pr-3 pl-1 text-[15px] font-semibold text-ink-900 no-underline hover:bg-white/70 hover:text-ink-900 max-sm:hidden"
            >
              <Avatar text={initials(user.full_name)} />
              <span>{user.full_name}</span>
            </NavLink>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex h-10 items-center gap-2 rounded-full px-3.5 text-sm font-semibold text-primary-700 hover:bg-white/70"
            >
              <LogOut aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
              Keluar
            </button>
          </div>
        </div>
      </header>
      <main id="konten" tabIndex={-1} className="flex-1 outline-none">
        <div key={pathname} className="mx-auto flex max-w-content-max animate-fade-up flex-col gap-6 px-6 pt-8 pb-14 max-sm:gap-4 max-sm:px-4 max-sm:pt-5 max-sm:pb-28">
          <Outlet />
        </div>
      </main>
      {/* Phones: floating glass tab bar within thumb reach. */}
      <nav aria-label="Menu bawah" className="fixed inset-x-3 bottom-3 z-40 sm:hidden">
        <div className="glass flex gap-1 rounded-[20px] p-1.5">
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
      isActive ? `bg-primary-100/80 text-primary-700 hover:text-primary-700 ${LAMP_LEFT}` : "text-ink-700 hover:bg-white/70 hover:text-ink-900"
    }`;

  const nav = (
    <nav aria-label={menuLabel} className="flex flex-col gap-1">
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.end} className={link}>
          <item.icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
          {item.text}
          {item.count !== undefined && item.count > 0 && (
            <span className="tabular ml-auto grid h-[22px] min-w-7 place-items-center rounded-full bg-linear-to-b from-primary-600 to-primary-700 px-2 text-[13px] font-bold text-white shadow-glow">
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
    <div className="flex flex-col gap-1 border-t border-border-subtle/80 pt-3">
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
        className="flex items-center gap-2.5 rounded-sm px-3 py-2.5 text-left text-[15px] font-semibold text-primary-700 hover:bg-white/70"
      >
        <LogOut aria-hidden="true" className="size-5" strokeWidth={1.75} />
        Keluar
      </button>
    </div>
  );

  return (
    <div className="aurora flex min-h-dvh max-lg:flex-col">
      <SkipLink />
      <RouteFocus />
      <ScrollRestoration />
      {/* Desktop: floating glass sidebar */}
      <div className="sticky top-0 h-dvh w-[288px] shrink-0 p-3 pr-0 max-lg:hidden">
        <aside className="glass flex h-full flex-col gap-6 rounded-lg px-4 py-5">
          <div className="px-1">
            <Logo to={homePathFor(user.role)} />
          </div>
          {nav}
          <div className="mt-auto">{account}</div>
        </aside>
      </div>
      {/* Small screens: glass top bar with a menu button */}
      <header className="sticky top-0 z-40 px-3 pt-2 lg:hidden">
        <div className="glass rounded-[20px]">
          <div className="flex h-14 items-center justify-between gap-3 pr-1.5 pl-4">
            <Logo to={homePathFor(user.role)} />
            <button
              type="button"
              onClick={() => setOpenOn(open ? null : location.pathname)}
              aria-expanded={open}
              aria-controls="menu-staf"
              className="inline-flex h-11 items-center gap-2 rounded-full px-3.5 text-[15px] font-semibold text-primary-700 hover:bg-white/70"
            >
              {open ? <X aria-hidden="true" className="size-5" /> : <Menu aria-hidden="true" className="size-5" />}
              Menu
            </button>
          </div>
          {open && (
            <div id="menu-staf" className="flex animate-fade-up flex-col gap-3 border-t border-border-subtle/80 px-3 py-3">
              {nav}
              {account}
            </div>
          )}
        </div>
      </header>
      <main id="konten" tabIndex={-1} className="min-w-0 flex-1 outline-none">
        <div key={location.pathname} className="mx-auto flex max-w-content-max animate-fade-up flex-col gap-6 px-8 pt-8 pb-14 max-lg:px-6 max-sm:gap-4 max-sm:px-4 max-sm:pt-5 max-sm:pb-10">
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
