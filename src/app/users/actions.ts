'use server';

import { eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/db';
import { users } from '@/db/schema';
import { logAuditTrail } from '@/lib/audit';
import { hashPassword, requireUser } from '@/lib/auth';
import { ROLES, type Role } from '@/lib/session-token';
import { getPasswordEmailConfigIssue, sendPasswordSetupEmail } from '@/lib/password-reset-email';
import { consumeRateLimit, rateLimitKey } from '@/lib/rate-limit';

type CreateMode = 'email' | 'manual';

function canManageTarget(actorRole: Role, targetRole: string) {
  if (targetRole === 'patient') return false;
  return actorRole === 'super_admin' || !['admin', 'super_admin'].includes(targetRole);
}

function validateUser(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Enter valid user details.');
  const data = value as Record<string, unknown>;
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const role = data.role;
  const department = typeof data.department === 'string' ? data.department.trim() : '';
  if (!name || name.length > 255 || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || typeof role !== 'string' || !ROLES.includes(role as Role)
    || department.length > 100) {
    throw new Error('Enter a valid name, email, role, and department.');
  }
  return { name, email, role: role as Role, department: department || null };
}

export async function createSystemUserAction(value: unknown, mode: CreateMode, password?: string) {
  const actor = await requireUser(['super_admin', 'admin']);
  if (mode !== 'email' && mode !== 'manual') throw new Error('Choose an account setup method.');
  const input = validateUser(value);
  if (actor.role !== 'super_admin' && ['admin', 'super_admin'].includes(input.role)) {
    throw new Error('Only a super administrator can create administrator accounts.');
  }

  if (mode === 'email') {
    const configIssue = getPasswordEmailConfigIssue();
    if (configIssue) return { blocked: true as const, emailIssue: configIssue };
  }

  let passwordHash: string | null = null;
  if (mode === 'manual') {
    if (typeof password !== 'string') throw new Error('Enter an initial password.');
    passwordHash = await hashPassword(password);
  }

  let created: { id: number; email: string; role: string; name: string; department: string | null; passwordHash: string | null };
  try {
    [created] = await db.insert(users).values({ ...input, passwordHash }).returning({
      id: users.id,
      email: users.email,
      role: users.role,
      name: users.name,
      department: users.department,
      passwordHash: users.passwordHash,
    });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
      throw new Error('An account with this email already exists.');
    }
    throw error;
  }

  await logAuditTrail(actor.id, 'Created System User', 'User Management', `Created ${created.role} account ID ${created.id}.`);
  let emailSent = false;
  if (mode === 'email') {
    emailSent = await sendPasswordSetupEmail(created, actor.id);
  }
  revalidatePath('/users');
  revalidatePath('/staff');
  return {
    blocked: false as const,
    user: { id: created.id, email: created.email, role: created.role, name: created.name, department: created.department },
    emailSent,
    emailIssue: emailSent ? null : getPasswordEmailConfigIssue() ?? 'The account was created, but the email provider did not accept the setup message. Check the server log and email provider before retrying.',
  };
}

export async function setSystemUserPasswordAction(id: number, password: string) {
  const actor = await requireUser(['super_admin', 'admin']);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Select a valid user account.');
  if (typeof password !== 'string') throw new Error('Enter a new password.');
  const passwordHash = await hashPassword(password);
  const target = await db.query.users.findFirst({ where: eq(users.id, id), columns: { id: true, name: true, role: true } });
  if (!target || !canManageTarget(actor.role, target.role)) throw new Error('This account cannot be managed by your role.');

  const [updated] = await db.update(users).set({
    passwordHash,
    resetToken: null,
    resetTokenExpiry: null,
    sessionVersion: sql`${users.sessionVersion} + 1`,
  }).where(eq(users.id, id)).returning({ id: users.id });
  if (!updated) throw new Error('The account could not be updated.');

  await logAuditTrail(actor.id, 'Manually Reset User Password', 'User Management', `Manually reset password for account ID ${target.id} (${target.role}).`);
  revalidatePath('/users');
  return { success: true };
}

export async function sendSystemUserPasswordEmailAction(id: number) {
  const actor = await requireUser(['super_admin', 'admin']);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Select a valid user account.');
  const target = await db.query.users.findFirst({
    where: eq(users.id, id),
    columns: { id: true, email: true, role: true, passwordHash: true },
  });
  if (!target || !canManageTarget(actor.role, target.role)) throw new Error('This account cannot be managed by your role.');

  const configIssue = getPasswordEmailConfigIssue();
  if (configIssue) return { success: false, message: configIssue };

  const key = rateLimitKey('managed-password-email', String(actor.id), String(target.id));
  if (await consumeRateLimit(key, 4, 60 * 60_000)) {
    return { success: false, message: 'Too many links were requested for this account. Try again later.' };
  }

  const sent = await sendPasswordSetupEmail(target, actor.id);
  if (sent) revalidatePath('/users');
  return {
    success: sent,
    message: sent ? `A secure link was emailed to ${target.email}.` : getPasswordEmailConfigIssue() ?? 'The email service rejected the message. Check the server log for the provider response, then try again.',
  };
}
