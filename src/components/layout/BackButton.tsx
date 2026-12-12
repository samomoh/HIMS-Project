'use client';

import { ArrowLeft } from 'lucide-react';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';

const STORAGE_KEY = 'hmis-workspace-route-history';

function readHistory() {
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(value) ? value.filter((path): path is string => typeof path === 'string' && path.startsWith('/')) : [];
  } catch {
    return [];
  }
}

export default function BackButton() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!pathname) return;
    const history = readHistory();
    if (history.at(-1) !== pathname) {
      history.push(pathname);
      try { window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(history.slice(-50))); } catch { /* Back navigation falls back to Overview if storage is unavailable. */ }
    }
  }, [pathname]);

  function goBack() {
    const history = readHistory();
    if (history.at(-1) === pathname) history.pop();
    const destination = history.at(-1) || '/';
    try { window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(history)); } catch { /* Navigation still works if storage is unavailable. */ }
    router.push(destination);
  }

  return (
    <button type="button" onClick={goBack} className="back-button" aria-label="Go back to the previous page" title="Back to previous page">
      <ArrowLeft size={16} aria-hidden="true" />
      <span>Back</span>
    </button>
  );
}
