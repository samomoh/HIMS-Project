'use server';

import { and, count, eq, gte, ilike, isNull, ne, or } from 'drizzle-orm';
import { db } from '@/db';
import { appointments, emergencyTriage, imagingResults, invoices, labResults, patients, prescriptions, supportTickets, users, wardAdmissions, wards } from '@/db/schema';
import { requireUser } from '@/lib/auth';

export type WorkspaceSearchResult = { label: string; detail: string; href: string; category: string };
export type HeaderNotification = { label: string; count: number; href: string };

const patientRoles = ['super_admin', 'admin', 'doctor', 'specialist', 'nurse', 'receptionist', 'emergency', 'medical_records'];
const wardRoles = ['super_admin', 'admin', 'doctor', 'specialist', 'nurse', 'receptionist', 'emergency', 'pharmacist', 'laboratory', 'radiology', 'medical_records'];

export async function searchWorkspaceAction(rawQuery: string): Promise<WorkspaceSearchResult[]> {
  const actor = await requireUser();
  const query = typeof rawQuery === 'string' ? rawQuery.trim().slice(0, 100) : '';
  if (query.length < 2) return [];
  const pattern = `%${query}%`;
  const searches: Promise<WorkspaceSearchResult[]>[] = [];

  if (patientRoles.includes(actor.role)) searches.push(
    db.select({ id: patients.id, firstName: patients.firstName, lastName: patients.lastName })
      .from(patients).where(or(ilike(patients.firstName, pattern), ilike(patients.lastName, pattern))).limit(6)
      .then((rows) => rows.map((row) => ({ label: `${row.firstName} ${row.lastName}`, detail: `Patient record · ID ${row.id}`, href: `/patients/${row.id}`, category: 'Patients' }))),
  );
  if (wardRoles.includes(actor.role)) searches.push(
    db.select({ id: wards.id, name: wards.name, specialty: wards.specialty, location: wards.location })
      .from(wards).where(and(eq(wards.active, true), or(ilike(wards.name, pattern), ilike(wards.specialty, pattern), ilike(wards.location, pattern)))).limit(5)
      .then((rows) => rows.map((row) => ({ label: row.name, detail: [row.specialty, row.location].filter(Boolean).join(' · ') || 'Ward', href: '/wards', category: 'Wards' }))),
  );
  if (['super_admin', 'admin', 'hr'].includes(actor.role)) searches.push(
    db.select({ id: users.id, name: users.name, department: users.department, role: users.role })
      .from(users).where(and(ilike(users.name, pattern), ne(users.role, 'patient'))).limit(5)
      .then((rows) => rows.map((row) => ({ label: row.name, detail: [row.department, row.role.replaceAll('_', ' ')].filter(Boolean).join(' · '), href: '/staff', category: 'Staff' }))),
  );

  return (await Promise.all(searches)).flat().slice(0, 12);
}

export async function getHeaderNotificationsAction(): Promise<HeaderNotification[]> {
  const actor = await requireUser();
  const roles = actor.role;
  const entries: Promise<HeaderNotification | null>[] = [];
  const addCount = (label: string, href: string, query: Promise<{ total: number }[]>) => entries.push(
    query.then(([row]) => row.total > 0 ? { label, count: row.total, href } : null),
  );

  if (['super_admin', 'admin', 'emergency', 'doctor', 'nurse'].includes(roles)) addCount('Active emergency patients', '/emergency', db.select({ total: count() }).from(emergencyTriage).where(eq(emergencyTriage.status, 'Active')));
  if (wardRoles.includes(roles)) addCount('Admissions awaiting a bed', '/wards', db.select({ total: count() }).from(wardAdmissions).where(and(eq(wardAdmissions.status, 'Admitted'), isNull(wardAdmissions.bedId))));
  if (['super_admin', 'admin', 'doctor', 'specialist', 'laboratory', 'emergency'].includes(roles)) addCount('Lab tests awaiting results', '/laboratory', db.select({ total: count() }).from(labResults).where(eq(labResults.status, 'Pending')));
  if (['super_admin', 'admin', 'doctor', 'specialist', 'radiology', 'emergency'].includes(roles)) addCount('Imaging requests pending', '/radiology', db.select({ total: count() }).from(imagingResults).where(eq(imagingResults.status, 'Pending')));
  if (['super_admin', 'admin', 'doctor', 'pharmacist'].includes(roles)) addCount('Prescriptions awaiting dispensing', '/pharmacy', db.select({ total: count() }).from(prescriptions).where(eq(prescriptions.status, 'Pending')));
  if (['super_admin', 'admin', 'receptionist'].includes(roles)) addCount('Unpaid invoices', '/billing', db.select({ total: count() }).from(invoices).where(eq(invoices.status, 'Unpaid')));
  if (['super_admin', 'admin', 'doctor', 'specialist', 'receptionist'].includes(roles)) addCount('Upcoming appointments', '/appointments', db.select({ total: count() }).from(appointments).where(and(eq(appointments.status, 'Scheduled'), gte(appointments.appointmentDate, new Date()))));
  if (['super_admin', 'admin', 'ict_support'].includes(roles)) addCount('Open ICT support tickets', '/ict-support', db.select({ total: count() }).from(supportTickets).where(or(eq(supportTickets.status, 'Open'), eq(supportTickets.status, 'In Progress'))));

  return (await Promise.all(entries)).filter((entry): entry is HeaderNotification => Boolean(entry));
}
