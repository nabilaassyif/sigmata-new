import { Suspense, lazy } from 'react';
import './styles/components.css';
import { AuthGate } from './components/common/AuthGate';
import { ThemeProvider } from './theme/ThemeContext';

const AppShell = lazy(() => import('./AppShell').then((m) => ({ default: m.AppShell })));
const AuthTestPage = lazy(() => import('./pages/AuthTestPage').then((m) => ({ default: m.AuthTestPage })));

function AppBootFallback() {
  return (
    <div className="sig-lp sig-lp-loading" role="status" aria-live="polite">
      <div className="sig-lp-loading__text">
        <span>Memuat aplikasi...</span>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      {window.location.pathname === '/auth-test' ? (
        <Suspense fallback={<AppBootFallback />}>
          <AuthTestPage />
        </Suspense>
      ) : (
        <AuthGate>
          <Suspense fallback={<AppBootFallback />}>
            <AppShell />
          </Suspense>
        </AuthGate>
      )}
    </ThemeProvider>
  );
}
