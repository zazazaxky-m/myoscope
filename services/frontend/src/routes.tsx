import type { RouteObject } from "react-router";
import { AdminLayout, DoctorLayout, PatientLayout, RequireRole } from "./components/layout/AppLayouts";
import { Spinner } from "./components/ui/Feedback";
import { AccountPage } from "./pages/AccountPage";
import { ErrorPage, NotFoundPage } from "./pages/ErrorPages";
import { LandingPage } from "./pages/LandingPage";
import { LoginPage } from "./pages/LoginPage";
import { PatientHistory } from "./pages/patient/PatientHistory";
import { PatientHome } from "./pages/patient/PatientHome";
import { PatientResult } from "./pages/patient/PatientResult";
import { PrivacyPage } from "./pages/PrivacyPage";
import { RegisterPage } from "./pages/RegisterPage";

// Doctor and admin screens load on demand, so patients (mostly on phones) download less.
const staff = () => import("./pages/staff");

export const routes: RouteObject[] = [
  {
    errorElement: <ErrorPage />,
    hydrateFallbackElement: (
      <div className="aurora grid min-h-dvh place-items-center">
        <Spinner />
      </div>
    ),
    children: [
      { path: "/", element: <LandingPage /> },
      { path: "/masuk", element: <LoginPage /> },
      { path: "/daftar", element: <RegisterPage /> },
      { path: "/privasi", element: <PrivacyPage /> },
      {
        path: "/pasien",
        element: (
          <RequireRole role="patient">
            <PatientLayout />
          </RequireRole>
        ),
        children: [
          { index: true, element: <PatientHome /> },
          { path: "riwayat", element: <PatientHistory /> },
          { path: "hasil/:id", element: <PatientResult /> },
          { path: "akun", element: <AccountPage /> },
        ],
      },
      {
        path: "/dokter",
        element: (
          <RequireRole role="doctor">
            <DoctorLayout />
          </RequireRole>
        ),
        children: [
          { index: true, lazy: async () => ({ element: (await staff()).queue }) },
          { path: "rekaman", lazy: async () => ({ element: (await staff()).allRecordings }) },
          { path: "rekaman/:id", lazy: async () => ({ element: (await staff()).review }) },
          { path: "pasien", lazy: async () => ({ element: (await staff()).doctorPatients }) },
          { path: "model", lazy: async () => ({ element: (await staff()).models }) },
          { path: "akun", element: <AccountPage /> },
        ],
      },
      {
        path: "/admin",
        element: (
          <RequireRole role="admin">
            <AdminLayout />
          </RequireRole>
        ),
        children: [
          { index: true, lazy: async () => ({ element: (await staff()).adminHome }) },
          { path: "dokter", lazy: async () => ({ element: (await staff()).adminDoctors }) },
          { path: "pasien", lazy: async () => ({ element: (await staff()).adminPatients }) },
          { path: "rekaman", lazy: async () => ({ element: (await staff()).allRecordings }) },
          { path: "rekaman/:id", lazy: async () => ({ element: (await staff()).review }) },
          { path: "model", lazy: async () => ({ element: (await staff()).models }) },
          { path: "akun", element: <AccountPage /> },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];
