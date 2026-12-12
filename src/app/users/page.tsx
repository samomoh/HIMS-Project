import { desc, ne, notInArray } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';
import { requireUser } from '@/lib/auth';
import { ROLES, type Role } from '@/lib/session-token';
import { getPasswordEmailConfigIssue } from '@/lib/password-reset-email';
import UsersClient from './UsersClient';

export const dynamic = 'force-dynamic';

const roleNames: Record<Role, string> = {
  super_admin: 'Super administrator',
  admin: 'Administrator',
  doctor: 'Physician',
  specialist: 'Specialist',
  nurse: 'Nurse',
  receptionist: 'Reception',
  pharmacist: 'Pharmacy',
  laboratory: 'Laboratory',
  radiology: 'Radiology',
  emergency: 'Emergency staff',
  medical_records: 'Medical records',
  health_authority: 'Health authority',
  ict_support: 'ICT support',
  hr: 'Human resources',
};

export default async function SystemUsersPage() {
  const actor = await requireUser(['super_admin', 'admin']);
  const visibleRoles = actor.role === 'super_admin' ? ROLES : ROLES.filter((role) => !['admin', 'super_admin'].includes(role));
  const rows = await db.select({
    id: users.id,
    name: users.name,
    email: users.email,
    role: users.role,
    department: users.department,
    hasPassword: users.passwordHash,
    createdAt: users.createdAt,
  }).from(users)
    .where(actor.role === 'super_admin' ? ne(users.role, 'patient') : notInArray(users.role, ['patient', 'admin', 'super_admin']))
    .orderBy(desc(users.createdAt));

  return (
    <UsersClient
      initialUsers={rows.map((user) => ({ ...user, hasPassword: Boolean(user.hasPassword) }))}
      actorRole={actor.role}
      roleNames={roleNames}
      availableRoles={visibleRoles}
      emailConfigIssue={getPasswordEmailConfigIssue()}
    />
  );
}
