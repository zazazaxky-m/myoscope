import { isRouteErrorResponse, useRouteError } from "react-router";
import { PublicPage } from "../components/layout/PublicChrome";
import { LinkButton } from "../components/ui/Button";
import { EmptyState } from "../components/ui/Feedback";

export function NotFoundPage() {
  return (
    <PublicPage links={false}>
      <div className="mx-auto max-w-content-max px-6 py-16">
        <h1 className="sr-only">Halaman tidak ditemukan</h1>
        <EmptyState title="Halaman tidak ditemukan">
          <p className="m-0 mb-4">Alamat yang Anda buka tidak ada atau sudah dipindahkan.</p>
          <LinkButton to="/">Ke beranda</LinkButton>
        </EmptyState>
      </div>
    </PublicPage>
  );
}

export function ErrorPage() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;
  return (
    <PublicPage links={false}>
      <div className="mx-auto max-w-content-max px-6 py-16">
        <h1 className="sr-only">Terjadi kesalahan</h1>
        <EmptyState title="Terjadi kesalahan">
          <p className="m-0 mb-4">Halaman ini gagal dimuat. Muat ulang halaman, atau kembali ke beranda.</p>
          <LinkButton to="/">Ke beranda</LinkButton>
        </EmptyState>
      </div>
    </PublicPage>
  );
}
