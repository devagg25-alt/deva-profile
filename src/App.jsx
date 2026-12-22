import React, { Suspense, useEffect, useState } from 'react';
import LandingPage from './components/LandingPage.jsx';

const AdminMonitorPage = React.lazy(() => import('./components/AdminMonitorPage.jsx'));

function isAdminPath(pathname) {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

export default function App() {
  const [adminRoute, setAdminRoute] = useState(() =>
    typeof window !== 'undefined' ? isAdminPath(window.location.pathname) : false
  );

  useEffect(() => {
    function handlePopState() {
      setAdminRoute(isAdminPath(window.location.pathname));
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  if (adminRoute) {
    return (
      <Suspense
        fallback={
          <div className="boot-screen" role="status" aria-live="polite">
            <div className="boot-spinner" aria-hidden="true" />
            <span>Loading Server Monitor...</span>
          </div>
        }
      >
        <AdminMonitorPage />
      </Suspense>
    );
  }

  return <LandingPage />;
}
