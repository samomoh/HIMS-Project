'use server';

import { db } from '@/db';
import { users, systemSettings } from '@/db/schema';
import { eq, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { logAuditTrail } from '@/lib/audit';
import { hashPassword, requireUser, verifyPassword, SESSION_COOKIE } from '@/lib/auth';
import { cookies } from 'next/headers';

export async function updateProfileSettingsAction(name: string, email: string, contactNumber: string, currentPassword: string) {
  const actor = await requireUser();
  if (typeof name !== 'string' || typeof email !== 'string' || typeof contactNumber !== 'string' || typeof currentPassword !== 'string') {
    throw new Error('Enter valid profile details.');
  }
  const normalizedName = name.trim();
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedContact = contactNumber.trim();
  if (!normalizedName || normalizedName.length > 255 || normalizedEmail.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    || normalizedContact.length > 50 || (normalizedContact && !/^[+\d().\-\s]+$/.test(normalizedContact))) {
    throw new Error('Enter a valid name, email address, and contact number.');
  }
  const current = await db.query.users.findFirst({ where: eq(users.id, actor.id), columns: { passwordHash: true } });
  if (!current) throw new Error('Your account could not be found.');
  if (normalizedEmail !== actor.email && !(await verifyPassword(currentPassword, current.passwordHash))) {
    throw new Error('Enter your current password to change your email address.');
  }
  try {
    await db.update(users).set({ name: normalizedName, email: normalizedEmail, contactNumber: normalizedContact || null }).where(eq(users.id, actor.id));
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') throw new Error('That email address is already linked to another account.');
    throw error;
  }
  
  await logAuditTrail(actor.id, 'Updated Profile', 'Settings', 'User updated their profile details.');
  revalidatePath('/settings');
  revalidatePath('/');
}

export async function changeOwnPasswordAction(currentPassword: string, nextPassword: string) {
  const actor = await requireUser();
  if (typeof currentPassword !== 'string' || !currentPassword || typeof nextPassword !== 'string') throw new Error('Enter your current and new passwords.');
  if (nextPassword.length < 12 || Buffer.byteLength(nextPassword) > 1024) throw new Error('Your new password must be at least 12 characters.');
  const current = await db.query.users.findFirst({ where: eq(users.id, actor.id), columns: { passwordHash: true } });
  if (!current || !(await verifyPassword(currentPassword, current.passwordHash))) throw new Error('Your current password is incorrect.');
  if (await verifyPassword(nextPassword, current.passwordHash)) throw new Error('Choose a password you have not used before.');

  const passwordHash = await hashPassword(nextPassword);
  await db.update(users).set({ passwordHash, sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, actor.id));
  (await cookies()).delete(SESSION_COOKIE);
  await logAuditTrail(actor.id, 'Changed Own Password', 'Settings', 'User changed their password.');
  revalidatePath('/');
}

export async function updateSystemSettingsAction(userId: number, settings: { key: string, value: string }[]) {
  const actor = await requireUser(['super_admin', 'admin']);
  if (settings.length > 100 || settings.some((setting) => !setting.key.trim() || setting.key.length > 100 || setting.value.length > 10000)) throw new Error('Invalid system settings.');
  // Upsert settings
  for (const setting of settings) {
    await db.insert(systemSettings).values({
      settingKey: setting.key,
      settingValue: setting.value,
    }).onConflictDoUpdate({
      target: systemSettings.settingKey,
      set: { settingValue: setting.value, updatedAt: new Date() }
    });
  }

  await logAuditTrail(actor.id, 'Updated System Configurations', 'Settings', `Updated global system configurations`);
  revalidatePath('/settings');
}
