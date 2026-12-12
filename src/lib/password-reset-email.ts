import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';
import { hashResetToken } from '@/lib/auth';
import { logAuditTrail } from '@/lib/audit';

function getResetOrigin() {
  try {
    const configuredUrl = new URL(process.env.APP_URL ?? '');
    const localDevelopment = process.env.NODE_ENV !== 'production'
      && configuredUrl.hostname === 'localhost'
      && configuredUrl.protocol === 'http:';
    if ((configuredUrl.protocol === 'https:' || localDevelopment) && configuredUrl.pathname === '/') {
      return configuredUrl.origin;
    }
  } catch { /* A missing or invalid URL disables email delivery. */ }
  return null;
}

export function getPasswordEmailConfigIssue() {
  const missing: string[] = [];
  if (!process.env.RESEND_API_KEY) missing.push('RESEND_API_KEY');
  if (!process.env.RESET_EMAIL_FROM) missing.push('RESET_EMAIL_FROM');
  if (!getResetOrigin()) missing.push('APP_URL (public HTTPS origin)');
  return missing.length ? `Configure ${missing.join(', ')} to send password links.` : null;
}

export async function sendPasswordSetupEmail(
  user: { id: number; email: string; passwordHash: string | null },
  actorId: number,
) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESET_EMAIL_FROM;
  const origin = getResetOrigin();
  const configIssue = getPasswordEmailConfigIssue();
  if (!apiKey || !from || !origin || configIssue) {
    console.error('Password link email not sent.', configIssue);
    return false;
  }

  const token = randomBytes(32).toString('base64url');
  const expiry = new Date(Date.now() + 30 * 60 * 1000);
  await db.update(users).set({ resetToken: hashResetToken(token), resetTokenExpiry: expiry }).where(eq(users.id, user.id));
  const resetUrl = `${origin}/auth/reset-password?token=${encodeURIComponent(token)}`;
  const setup = !user.passwordHash;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [user.email],
        subject: setup ? 'Set up your HealthAI account' : 'Reset your HealthAI password',
        text: setup
          ? `An administrator created a HealthAI account for you. Set your password using this link within 30 minutes:\n\n${resetUrl}\n\nIf you were not expecting this, contact your system administrator.`
          : `A password reset was requested for your HealthAI account. Use this link within 30 minutes:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const serviceMessage = (await response.text()).slice(0, 500);
      throw new Error(`Email service returned ${response.status}: ${serviceMessage}`);
    }

    await logAuditTrail(actorId, setup ? 'Sent Account Setup Email' : 'Sent Password Reset Email', 'User Management', `Sent a ${setup ? 'setup' : 'password reset'} email for account ID ${user.id}.`);
    return true;
  } catch (error) {
    await db.update(users).set({ resetToken: null, resetTokenExpiry: null }).where(eq(users.id, user.id));
    console.error('Password setup/reset email could not be sent.', error);
    return false;
  }
}
