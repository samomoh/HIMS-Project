'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, Search, ArrowUpRight, LoaderCircle } from 'lucide-react';
import { getHeaderNotificationsAction, searchWorkspaceAction, type HeaderNotification, type WorkspaceSearchResult } from '@/app/workspace-actions';

type SearchItem = { label: string; href: string; category: string };

export default function HeaderActions({ searchItems }: { searchItems: SearchItem[] }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [recordResults, setRecordResults] = useState<{ query: string; items: WorkspaceSearchResult[] }>({ query: '', items: [] });
  const [notifications, setNotifications] = useState<HeaderNotification[]>([]);
  const [searching, setSearching] = useState(false);
  const [loadingNotifications, setLoadingNotifications] = useState(false);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setNotificationOpen(false);
        setSearchOpen(true);
      } else if (event.key === 'Escape') {
        setSearchOpen(false);
        setNotificationOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [searchOpen]);

  useEffect(() => {
    const term = query.trim();
    const requestId = ++requestRef.current;
    if (term.length < 2) return;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const results = await searchWorkspaceAction(term);
        if (requestRef.current === requestId) setRecordResults({ query: term, items: results });
      } catch {
        if (requestRef.current === requestId) setRecordResults({ query: term, items: [] });
      } finally {
        if (requestRef.current === requestId) setSearching(false);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  async function refreshNotifications() {
    setLoadingNotifications(true);
    try { setNotifications(await getHeaderNotificationsAction()); }
    catch { setNotifications([]); }
    finally { setLoadingNotifications(false); }
  }

  function openNotifications() {
    const next = !notificationOpen;
    setNotificationOpen(next);
    setSearchOpen(false);
    if (next) void refreshNotifications();
  }

  const routeResults = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return searchItems.slice(0, 8);
    return searchItems.filter((item) => `${item.label} ${item.category}`.toLowerCase().includes(term)).slice(0, 8);
  }, [query, searchItems]);
  const results: WorkspaceSearchResult[] = useMemo(() => {
    const routeItems = routeResults.map((item) => ({ ...item, detail: `Open ${item.category}`, category: item.category }));
    const seen = new Set(routeItems.map((item) => `${item.href}:${item.label.toLowerCase()}`));
    const matchingRecords = recordResults.query === query.trim() ? recordResults.items : [];
    return [...routeItems, ...matchingRecords.filter((item) => !seen.has(`${item.href}:${item.label.toLowerCase()}`))].slice(0, 12);
  }, [query, recordResults, routeResults]);
  const isSearching = query.trim().length >= 2 && searching;
  const totalNotifications = notifications.reduce((total, item) => total + item.count, 0);

  function navigateTo(href: string) {
    setSearchOpen(false);
    setNotificationOpen(false);
    setQuery('');
    router.push(href);
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') setSearchOpen(false);
    if (event.key === 'Enter' && results[0]) { event.preventDefault(); navigateTo(results[0].href); }
  }

  return (
    <div className="relative flex items-center gap-3">
      <button type="button" onClick={() => { setNotificationOpen(false); setSearchOpen(true); }} className="flex min-w-0 items-center gap-3 rounded-md px-1 py-2 text-left text-sm text-slate-500 hover:text-slate-800" aria-label="Search workspace">
        <Search size={19} aria-hidden="true" />
        <span className="hidden sm:inline">Search workspace</span>
        <kbd className="hidden rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-500 sm:inline">⌘ K</kbd>
      </button>

      <span className="topbar-divider" />

      <button type="button" onClick={openNotifications} className="icon-button relative" aria-label={totalNotifications ? `Notifications, ${totalNotifications} items need attention` : 'Notifications'} aria-expanded={notificationOpen}>
        <Bell size={19} aria-hidden="true" />
        {totalNotifications > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-bold leading-none text-white">{totalNotifications > 99 ? '99+' : totalNotifications}</span>}
      </button>

      {notificationOpen && <>
        <button type="button" className="fixed inset-0 z-40 cursor-default" aria-label="Close notifications" onClick={() => setNotificationOpen(false)} />
        <section className="absolute right-0 top-12 z-50 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl" aria-label="Notifications" aria-live="polite">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><div><h2 className="text-sm font-semibold text-slate-900">Notifications</h2><p className="text-xs text-slate-500">Work queues that need attention</p></div><button type="button" onClick={() => void refreshNotifications()} className="text-xs font-medium text-blue-700 hover:underline">Refresh</button></div>
          {loadingNotifications ? <div className="flex items-center gap-2 px-4 py-6 text-sm text-slate-500"><LoaderCircle size={16} className="animate-spin" /> Checking your work queues…</div>
            : notifications.length ? <ul className="max-h-[60vh] overflow-y-auto py-1">{notifications.map((item) => <li key={item.href}><button type="button" onClick={() => navigateTo(item.href)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50"><span className="text-sm text-slate-700">{item.label}</span><span className="flex shrink-0 items-center gap-1.5"><span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{item.count}</span><ArrowUpRight size={14} className="text-slate-400" /></span></button></li>)}</ul>
              : <p className="px-4 py-6 text-sm text-slate-500">{loadingNotifications ? 'Loading…' : 'You’re all caught up.'}</p>}
        </section>
      </>}

      {searchOpen && <div className="fixed inset-0 z-[100] bg-slate-950/35 px-4 pt-[12vh]" onMouseDown={(event) => { if (event.target === event.currentTarget) setSearchOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-label="Search workspace" className="mx-auto max-w-2xl overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-black/10">
          <div className="flex items-center gap-3 border-b border-slate-200 px-4"><Search size={19} className="shrink-0 text-slate-400" /><input ref={inputRef} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={handleSearchKeyDown} placeholder="Search pages, patients, wards, or staff…" className="h-14 min-w-0 flex-1 border-0 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400" /><kbd className="rounded border border-slate-200 px-1.5 py-0.5 text-xs text-slate-500">Esc</kbd></div>
          <div className="max-h-[60vh] overflow-y-auto p-2">
            {results.length ? <ul>{results.map((item, index) => <li key={`${item.href}-${item.label}-${index}`}><button type="button" onClick={() => navigateTo(item.href)} className="flex w-full items-center justify-between gap-4 rounded-lg px-3 py-2.5 text-left hover:bg-blue-50 focus:bg-blue-50 focus:outline-none"><span className="min-w-0"><span className="block truncate text-sm font-medium text-slate-900">{item.label}</span><span className="block truncate text-xs text-slate-500">{item.detail}</span></span><span className="flex shrink-0 items-center gap-1 text-xs text-slate-400">{item.category}<ArrowUpRight size={13} /></span></button></li>)}</ul>
              : isSearching ? <p className="px-3 py-6 text-center text-sm text-slate-500">Searching workspace…</p>
                : query.trim().length >= 2 ? <p className="px-3 py-6 text-center text-sm text-slate-500">No matching pages or records found.</p>
                  : <p className="px-3 py-6 text-center text-sm text-slate-500">Type at least 2 characters to search pages and records.</p>}
          </div>
          <div className="border-t border-slate-100 px-4 py-2 text-xs text-slate-400">Search results are limited to areas available to your account.</div>
        </section>
      </div>}
    </div>
  );
}
