'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound, Mail, Plus, ShieldCheck, UserPlus } from 'lucide-react';
import type { Role } from '@/lib/session-token';
import { createSystemUserAction, sendSystemUserPasswordEmailAction, setSystemUserPasswordAction } from './actions';

type SystemUser = {
  id: number;
  name: string;
  email: string;
  role: string;
  department: string | null;
  hasPassword: boolean;
  createdAt: Date;
};

type Mode = 'email' | 'manual';

export default function UsersClient({
  initialUsers,
  actorRole,
  roleNames,
  availableRoles,
  emailConfigIssue,
}: {
  initialUsers: SystemUser[];
  actorRole: Role;
  roleNames: Record<Role, string>;
  availableRoles: readonly Role[];
  emailConfigIssue: string | null;
}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('doctor');
  const [department, setDepartment] = useState('');
  const [mode, setMode] = useState<Mode>('email');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);

  async function createUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === 'manual' && password !== confirm) {
      setNotice({ message: 'The passwords do not match.', error: true });
      return;
    }
    setPending(true);
    setNotice(null);
    try {
      const result = await createSystemUserAction({ name, email, role, department }, mode, mode === 'manual' ? password : undefined);
      if (result.blocked) {
        setNotice({ message: `No account was created. ${result.emailIssue} Configure Resend, then try again or choose manual password setup.`, error: true });
        return;
      }
      setName(''); setEmail(''); setDepartment(''); setPassword(''); setConfirm('');
      setNotice({
        message: mode === 'manual'
          ? `Account created for ${result.user.email}. Share the initial password with them securely.`
          : result.emailSent
            ? `Account created. A password setup link was sent to ${result.user.email}.`
            : `Account created without a password. ${result.emailIssue ?? 'Email delivery failed.'} Set a password manually below or fix email configuration and retry.`,
        error: mode === 'email' && !result.emailSent,
      });
      router.refresh();
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : 'The account could not be created.', error: true });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-blue-100 p-3 text-blue-700"><ShieldCheck size={22} /></span>
          <div>
            <h1 className="text-2xl font-bold leading-6 text-gray-900">System users</h1>
            <p className="mt-2 text-sm text-gray-600">Create staff accounts, set passwords, or send secure setup and reset links.</p>
          </div>
        </div>
      </header>

      {notice && <div role={notice.error ? 'alert' : 'status'} className={`rounded-lg border px-4 py-3 text-sm ${notice.error ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>{notice.message}</div>}

      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-2">
          <UserPlus size={19} className="text-blue-700" />
          <h2 className="text-lg font-semibold text-gray-900">Add a system user</h2>
        </div>
        <form onSubmit={createUser} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-medium text-gray-700">Full name
            <input required maxLength={255} value={name} onChange={(event) => setName(event.target.value)} className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
          </label>
          <label className="text-sm font-medium text-gray-700">Work email
            <input required type="email" maxLength={255} value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
          </label>
          <label className="text-sm font-medium text-gray-700">System role
            <select value={role} onChange={(event) => setRole(event.target.value as Role)} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100">
              {availableRoles.map((item) => <option key={item} value={item}>{roleNames[item]}</option>)}
            </select>
          </label>
          <label className="text-sm font-medium text-gray-700">Department <span className="font-normal text-gray-400">(optional)</span>
            <input maxLength={100} value={department} onChange={(event) => setDepartment(event.target.value)} className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
          </label>

          <fieldset className="sm:col-span-2 lg:col-span-4">
            <legend className="mb-2 text-sm font-medium text-gray-700">Set up the account</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${mode === 'email' ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}>
                <input type="radio" name="setup-mode" checked={mode === 'email'} onChange={() => setMode('email')} className="mt-1 accent-blue-600" />
                <span><strong className="flex items-center gap-2 text-sm text-gray-900"><Mail size={16} /> Email a setup link</strong><small className="mt-1 block text-gray-600">The user chooses their own password. The link expires in 30 minutes.</small></span>
              </label>
              <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${mode === 'manual' ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}>
                <input type="radio" name="setup-mode" checked={mode === 'manual'} onChange={() => setMode('manual')} className="mt-1 accent-blue-600" />
                <span><strong className="flex items-center gap-2 text-sm text-gray-900"><KeyRound size={16} /> Set a password manually</strong><small className="mt-1 block text-gray-600">Use at least 12 characters and share it with the user securely.</small></span>
              </label>
            </div>
            {emailConfigIssue && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">Email setup links are unavailable: {emailConfigIssue} Account creation by email will be blocked until this is fixed; choose manual password setup to create an account now.</p>}
          </fieldset>

          {mode === 'manual' && <>
            <label className="text-sm font-medium text-gray-700 sm:col-span-1">Initial password
              <input required type="password" autoComplete="new-password" minLength={12} maxLength={1024} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
            </label>
            <label className="text-sm font-medium text-gray-700 sm:col-span-1">Confirm password
              <input required type="password" autoComplete="new-password" minLength={12} maxLength={1024} value={confirm} onChange={(event) => setConfirm(event.target.value)} className="mt-1 block w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
            </label>
          </>}

          <div className="flex justify-end sm:col-span-2 lg:col-span-4">
            <button type="submit" disabled={pending} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60">
              <Plus size={17} /> {pending ? 'Creating account…' : 'Create account'}
            </button>
          </div>
        </form>
      </section>

      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-5 py-4 sm:px-6">
          <h2 className="font-semibold text-gray-900">Accounts</h2>
          <p className="mt-1 text-sm text-gray-600">{initialUsers.length} system {initialUsers.length === 1 ? 'user' : 'users'}</p>
        </div>
        {initialUsers.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-gray-500">No system users have been added yet.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {initialUsers.map((user) => <UserRow key={user.id} user={user} actorRole={actorRole} roleNames={roleNames} />)}
          </div>
        )}
      </section>
    </div>
  );
}

function UserRow({ user, actorRole, roleNames }: { user: SystemUser; actorRole: Role; roleNames: Record<Role, string> }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null);
  const canManage = actorRole === 'super_admin' || !['admin', 'super_admin'].includes(user.role);

  async function emailReset() {
    setPending(true); setFeedback(null);
    try {
      const result = await sendSystemUserPasswordEmailAction(user.id);
      setFeedback({ message: result.message, error: !result.success });
    } catch (error) {
      setFeedback({ message: error instanceof Error ? error.message : 'The email could not be sent.', error: true });
    } finally { setPending(false); }
  }

  async function manualReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirm) { setFeedback({ message: 'The passwords do not match.', error: true }); return; }
    setPending(true); setFeedback(null);
    try {
      await setSystemUserPasswordAction(user.id, password);
      setPassword(''); setConfirm(''); setShowManual(false);
      setFeedback({ message: 'Password updated. Existing sessions for this account have been signed out.', error: false });
    } catch (error) {
      setFeedback({ message: error instanceof Error ? error.message : 'The password could not be updated.', error: true });
    } finally { setPending(false); }
  }

  const roleLabel = roleNames[user.role as Role] ?? user.role;
  return (
    <article className="px-5 py-4 sm:px-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-gray-900">{user.name}</h3>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">{roleLabel}</span>
            {!user.hasPassword && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">Setup pending</span>}
          </div>
          <p className="mt-1 text-sm text-gray-600">{user.email}{user.department ? ` · ${user.department}` : ''}</p>
          <p className="mt-1 text-xs text-gray-400">Added {new Date(user.createdAt).toLocaleDateString()}</p>
        </div>
        {canManage && <div className="flex flex-wrap gap-2">
          <button type="button" disabled={pending} onClick={emailReset} className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            <Mail size={16} /> {user.hasPassword ? 'Email reset link' : 'Email setup link'}
          </button>
          <button type="button" disabled={pending} onClick={() => { setShowManual((shown) => !shown); setFeedback(null); }} className="inline-flex items-center gap-2 rounded-lg border border-blue-200 px-3 py-2 text-sm font-medium text-blue-800 hover:bg-blue-50 disabled:opacity-50">
            <KeyRound size={16} /> Set password manually
          </button>
        </div>}
      </div>
      {showManual && <form onSubmit={manualReset} className="mt-4 grid gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="text-sm font-medium text-gray-700">New password
          <input required type="password" autoComplete="new-password" minLength={12} maxLength={1024} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900" />
        </label>
        <label className="text-sm font-medium text-gray-700">Confirm password
          <input required type="password" autoComplete="new-password" minLength={12} maxLength={1024} value={confirm} onChange={(event) => setConfirm(event.target.value)} className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900" />
        </label>
        <button type="submit" disabled={pending} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">{pending ? 'Saving…' : 'Update password'}</button>
      </form>}
      {feedback && <p role={feedback.error ? 'alert' : 'status'} className={`mt-3 text-sm ${feedback.error ? 'text-rose-700' : 'text-emerald-700'}`}>{feedback.message}</p>}
    </article>
  );
}
