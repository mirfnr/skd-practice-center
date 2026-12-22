import { Suspense, lazy } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { AppDataProvider } from './state/AppData';
import { Layout } from './components/Layout';
import Dashboard from './pages/Dashboard';
import { Spinner } from './components/ui';

const Configure = lazy(() => import('./pages/Configure'));
const Exam = lazy(() => import('./pages/Exam'));
const Result = lazy(() => import('./pages/Result'));
const Review = lazy(() => import('./pages/Review'));
const BankSoal = lazy(() => import('./pages/BankSoal'));
const Riwayat = lazy(() => import('./pages/Riwayat'));
const Statistik = lazy(() => import('./pages/Statistik'));
const Pengaturan = lazy(() => import('./pages/Pengaturan'));

function NotFound() {
  return (
    <div className="card p-10 text-center">
      <h1 className="text-xl font-bold text-navy-900">Halaman tidak ditemukan</h1>
      <Link to="/" className="btn-primary mt-4">
        Kembali ke Dashboard
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <AppDataProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || undefined}>
        <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/ujian/:id" element={<Exam />} />
          <Route element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="latihan" element={<Configure />} />
            <Route path="hasil/:id" element={<Result />} />
            <Route path="pembahasan/:id" element={<Review />} />
            <Route path="bank-soal" element={<BankSoal />} />
            <Route path="riwayat" element={<Riwayat />} />
            <Route path="statistik" element={<Statistik />} />
            <Route path="pengaturan" element={<Pengaturan />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
        </Suspense>
      </BrowserRouter>
    </AppDataProvider>
  );
}
