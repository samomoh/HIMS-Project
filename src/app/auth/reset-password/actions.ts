'use server';

import { and, eq, gt, sql } from 'drizzle-orm';
import { headers as requestHeaders } from 'next/headers';
import { db } from '@/db';
import { users } from '@/db/schema';
import { hashPassword, hashResetToken } from '@/lib/auth';
import { logAuditTrail } from '@/lib/audit';
import { consumeRateLimit, rateLimitKey } from '@/lib/rate-limit';
import { sendPasswordSetupEmail } from '@/lib/password-reset-email';

const genericMessage = 'If an account with that email exists, a reset link will be sent.';

export async function requestPasswordResetAction(email: string) {
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!normalizedEmail || normalizedEmail.length > 255) return { success: true, message: genericMessage };
  if (await consumeRateLimit(rateLimitKey('password-reset', normalizedEmail), 4, 60 * 60_000)) return { success: true, message: genericMessage };

  const user = await db.query.users.findFirst({ where: eq(users.email, normalizedEmail) });
  if (!user) return { success: true, message: genericMessage };
  try {
    await sendPasswordSetupEmail(user, user.id);
  } catch (error) {
    console.error('Password reset request could not be processed.', error);
  }
  return { success: true, message: genericMessage };
}

export async function verifyAndResetPasswordAction(token: string, newPassword: string) {
  if (typeof token !== 'string' || token.length < 32 || token.length > 128) {
    return { success: false, message: 'This reset link is invalid or has expired.' };
  }
  const headerBag = await requestHeaders();
  const clientIp = headerBag.get('x-nf-client-connection-ip') ?? headerBag.get('cf-connecting-ip') ?? 'unknown';
  if (await consumeRateLimit(rateLimitKey('password-reset-submit', clientIp), 21, 15 * 60_000)) {
    return { success: false, message: 'Too many reset attempts. Please wait and try again.' };
  }
  const tokenHash = hashResetToken(token);
  const validToken = await db.query.users.findFirst({ where: and(eq(users.resetToken, tokenHash), gt(users.resetTokenExpiry, new Date())) });
  if (!validToken) return { success: false, message: 'This reset link is invalid or has expired.' };

  let passwordHash: string;
  try {
    passwordHash = await hashPassword(newPassword);
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : 'Password does not meet the requirements.' };
  }

  const [user] = await db.update(users).set({ passwordHash, resetToken: null, resetTokenExpiry: null, sessionVersion: sql`${users.sessionVersion} + 1` })
    .where(and(eq(users.id, validToken.id), eq(users.resetToken, tokenHash), gt(users.resetTokenExpiry, new Date())))
    .returning({ id: users.id });
  if (!user) return { success: false, message: 'This reset link is invalid or has expired.' };

  await logAuditTrail(user.id, 'Completed Password Reset', 'Authentication', 'Password successfully reset.');
  return { success: true, message: 'Password has been reset. You can now sign in.' };
}
