'use client';

import { useMemo, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { BedDouble, ClipboardList, FileText, HeartPulse, Plus, RefreshCw, Stethoscope, UserRound, X } from 'lucide-react';
import WardInventory from './WardInventory';
import {
  addBedsAction, addWardCareEntryAction, allocateAdmissionBedAction, administerWardMedicationAction, createAdmissionAction, deleteWardAction,
  createWardAction, dischargeAdmissionAction, finalizeWardInvoiceAction,
  recordWardVitalsAction, transferAdmissionAction,
} from './actions';

type WardBed = { wardId: number; wardName: string; specialty: string | null; location: string | null; hasPhoto: number | null; bedId: number | null; bedNumber: string | null; bedStatus: string | null };
type WardBedItem = Omit<WardBed, 'hasPhoto'> & { bedId: number; bedNumber: string };
type Admission = { id: number; admissionNumber: string; patientId: number; patientName: string; patientLastName: string; dob: string; source: string; sourceDetails: string | null; diagnosis: string; attendingDoctorId: number | null; attendingDoctorName: string | null; wardId: number; wardName: string; bedId: number | null; bedNumber: string | null; status: string; admittedAt: Date | string; dischargedAt: Date | string | null; dischargeSummary: string | null; finalInvoiceId: number | null };
type CareEntry = { id: number; admissionId: number; authorName?: string | null; entryType: string; note: string; createdAt: Date | string };
type Vital = { id: number; patientId: number; bloodPressure: string | null; heartRate: number | null; temperature: string | null; respiratoryRate: number | null; oxygenSaturation: number | null; weight: string | null; height: string | null; recordedAt: Date | string; nurseName: string | null };
type Lab = { id: number; patientId: number; testName: string; status: string; result: string | null; requestedAt: Date | string };
type Imaging = { id: number; patientId: number; procedureName: string; status: string; scheduledDate: Date | string | null; requestedAt: Date | string };
type Prescription = { id: number; patientId: number; medication: string; dosage: string; instructions: string | null; status: string; prescribedDate: Date | string };
type Administration = { id: number; patientId: number; prescriptionId: number; medication: string; nurseName: string | null; administeredAt: Date | string; outcome: string; administeredDose: string | null; reason: string | null; notes: string | null };
type Patient = { id: number; firstName: string; lastName: string; dob: string; gender: string; contact: string };
type Clinician = { id: number; name: string; role: string };
type ERWaiting = { id: number; patientId: number; firstName: string; lastName: string; triageLevel: string; chiefComplaint: string; arrivalTime: Date | string };
type QueueItem = { id: string | number; patientId: number; name: string; detail: string; time?: Date | string };

const toDate = (value: Date | string) => typeof value === 'string' ? new Date(value) : value;
const day = (value: Date | string) => toDate(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const canAdmitRoles = ['super_admin', 'admin', 'doctor', 'specialist', 'emergency', 'receptionist'];
const canWriteNotes = ['super_admin', 'admin', 'doctor', 'specialist', 'nurse'];
const canNurse = ['super_admin', 'admin', 'nurse'];
const canDoctor = ['super_admin', 'admin', 'doctor', 'specialist'];

export default function WardsClient(props: {
  actorRole: string; asOf: Date | string; wards: WardBed[]; clinicians: Clinician[]; patients: Patient[]; admissions: Admission[];
  careEntries: CareEntry[]; vitals: Vital[]; labs: Lab[]; imaging: Imaging[]; prescriptions: Prescription[];
  administrations: Administration[]; transfers: CareEntry[];
  erAwaitingAdmission: ERWaiting[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<{ text: string; error?: boolean; pending?: boolean } | null>(null);
  const [showWardSetup, setShowWardSetup] = useState(false);
  const [showAdmission, setShowAdmission] = useState(false);
  const canManageBeds = ['super_admin', 'admin'].includes(props.actorRole);
  const canAllocateBeds = ['super_admin', 'admin', 'doctor', 'specialist', 'nurse', 'emergency', 'receptionist'].includes(props.actorRole);
  const canBill = ['super_admin', 'admin', 'receptionist'].includes(props.actorRole);
  const canAdmit = canAdmitRoles.includes(props.actorRole);
  const isNurse = canNurse.includes(props.actorRole);
  const isDoctor = canDoctor.includes(props.actorRole);

  const wards = useMemo(() => {
    const groups = new Map<number, { id: number; name: string; specialty: string | null; location: string | null; hasPhoto: boolean; beds: WardBedItem[] }>();
    for (const row of props.wards) {
      if (!groups.has(row.wardId)) groups.set(row.wardId, { id: row.wardId, name: row.wardName, specialty: row.specialty, location: row.location, hasPhoto: row.hasPhoto !== null, beds: [] });
      if (row.bedId !== null && row.bedNumber !== null) groups.get(row.wardId)!.beds.push({
        wardId: row.wardId, wardName: row.wardName, specialty: row.specialty, location: row.location,
        bedId: row.bedId, bedNumber: row.bedNumber, bedStatus: row.bedStatus,
      });
    }
    return [...groups.values()];
  }, [props.wards]);
  const [admissionWardId, setAdmissionWardId] = useState<number | null>(props.wards[0]?.wardId ?? null);
  const selectedAdmissionWardId = admissionWardId ?? props.wards[0]?.wardId ?? null;
  const activeAdmissions = props.admissions.filter((admission) => admission.status === 'Admitted');
  const recentDischarges = props.admissions.filter((admission) => admission.status === 'Discharged').slice(0, 15);
  const availableBeds = props.wards.filter((row): row is WardBed & { bedId: number; bedNumber: string } => row.bedId !== null && row.bedNumber !== null && row.bedStatus === 'Available');
  const activeCount = activeAdmissions.length;
  const occupiedCount = props.wards.filter((row) => row.bedStatus === 'Occupied').length;
  const cleaningCount = props.wards.filter((row) => row.bedStatus === 'Cleaning').length;
  const reservedCount = props.wards.filter((row) => row.bedStatus === 'Reserved').length;
  const outOfServiceCount = props.wards.filter((row) => row.bedStatus === 'Out of service').length;
  const now = toDate(props.asOf).getTime();
  const latestCareByAdmission = (admissionId: number, entryType: string) => props.careEntries
    .filter((entry) => entry.admissionId === admissionId && entry.entryType === entryType)
    .sort((a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime())[0];
  const workflowQueues: Array<{ title: string; hint?: string; items: QueueItem[] }> = [
    { title: 'Patients awaiting admission', items: props.erAwaitingAdmission.map((item) => ({ id: item.id, patientId: item.patientId, name: `${item.firstName} ${item.lastName}`, detail: `${item.triageLevel} · ${item.chiefComplaint}`, time: item.arrivalTime })) },
    { title: 'Patients awaiting bed allocation', items: activeAdmissions.filter((item) => !item.bedId).map((item) => ({ id: item.id, patientId: item.patientId, name: `${item.patientName} ${item.patientLastName}`, detail: `${item.wardName} · ${item.admissionNumber}`, time: item.admittedAt })) },
    { title: 'Patients in postoperative recovery', items: activeAdmissions.filter((item) => item.source === 'Surgery / Operating Theatre').map((item) => ({ id: item.id, patientId: item.patientId, name: `${item.patientName} ${item.patientLastName}`, detail: `${item.wardName} · ${item.diagnosis}`, time: item.admittedAt })) },
    { title: 'Patients under observation', items: activeAdmissions.filter((item) => item.source === 'Observation / Emergency Department').map((item) => ({ id: item.id, patientId: item.patientId, name: `${item.patientName} ${item.patientLastName}`, detail: `${item.wardName} · ${item.diagnosis}`, time: item.admittedAt })) },
    { title: 'Patients awaiting investigations', items: activeAdmissions.filter((admission) => props.labs.some((item) => item.patientId === admission.patientId && ['Pending', 'In Progress', 'Scheduled'].includes(item.status)) || props.imaging.some((item) => item.patientId === admission.patientId && ['Pending', 'In Progress', 'Scheduled'].includes(item.status))).map((item) => ({ id: item.id, patientId: item.patientId, name: `${item.patientName} ${item.patientLastName}`, detail: 'One or more lab or imaging investigations are still pending', time: item.admittedAt })) },
    { title: 'Patients with overdue nursing observations', hint: 'Flagged when no vital signs are recorded within 4 hours.', items: activeAdmissions.filter((admission) => { const last = props.vitals.filter((item) => item.patientId === admission.patientId).sort((a, b) => toDate(b.recordedAt).getTime() - toDate(a.recordedAt).getTime())[0]; return now - toDate(last?.recordedAt || admission.admittedAt).getTime() >= 4 * 60 * 60 * 1000; }).map((item) => ({ id: item.id, patientId: item.patientId, name: `${item.patientName} ${item.patientLastName}`, detail: 'No vital signs recorded in the last 4 hours', time: item.admittedAt })) },
    { title: 'Patients awaiting doctor review', hint: 'Flagged when no medical review is recorded within 24 hours.', items: activeAdmissions.filter((admission) => { const last = latestCareByAdmission(admission.id, 'Medical Review'); return now - toDate(last?.createdAt || admission.admittedAt).getTime() >= 24 * 60 * 60 * 1000; }).map((item) => ({ id: item.id, patientId: item.patientId, name: `${item.patientName} ${item.patientLastName}`, detail: 'No medical review recorded in the last 24 hours', time: item.admittedAt })) },
    { title: 'Patients ready for discharge', items: activeAdmissions.filter((admission) => { const ready = latestCareByAdmission(admission.id, 'Discharge Readiness'); return !!ready && ready.note.startsWith('READY:'); }).map((item) => { const readiness = latestCareByAdmission(item.id, 'Discharge Readiness'); return { id: item.id, patientId: item.patientId, name: `${item.patientName} ${item.patientLastName}`, detail: readiness?.note.replace(/^READY:\s*/, '') || 'Clinician marked ready for discharge', time: readiness?.createdAt }; }) },
  ];
  const queueTones = [
    { panel: 'border-orange-200 bg-orange-50/50', count: 'bg-orange-100 text-orange-800', link: 'hover:border-orange-200 hover:bg-orange-50' },
    { panel: 'border-blue-200 bg-blue-50/50', count: 'bg-blue-100 text-blue-800', link: 'hover:border-blue-200 hover:bg-blue-50' },
    { panel: 'border-rose-200 bg-rose-50/50', count: 'bg-rose-100 text-rose-800', link: 'hover:border-rose-200 hover:bg-rose-50' },
    { panel: 'border-violet-200 bg-violet-50/50', count: 'bg-violet-100 text-violet-800', link: 'hover:border-violet-200 hover:bg-violet-50' },
    { panel: 'border-amber-200 bg-amber-50/50', count: 'bg-amber-100 text-amber-800', link: 'hover:border-amber-200 hover:bg-amber-50' },
    { panel: 'border-red-200 bg-red-50/50', count: 'bg-red-100 text-red-800', link: 'hover:border-red-200 hover:bg-red-50' },
    { panel: 'border-indigo-200 bg-indigo-50/50', count: 'bg-indigo-100 text-indigo-800', link: 'hover:border-indigo-200 hover:bg-indigo-50' },
    { panel: 'border-emerald-200 bg-emerald-50/50', count: 'bg-emerald-100 text-emerald-800', link: 'hover:border-emerald-200 hover:bg-emerald-50' },
  ];

  const run = (action: () => Promise<unknown>, success: string, form?: HTMLFormElement, onSuccess?: () => void) => {
    startTransition(async () => {
      try {
        const result = await action();
        const resultText = result && typeof result === 'object' && 'admissionNumber' in result ? ` Admission number: ${(result as { admissionNumber: string }).admissionNumber}.` : '';
        setNotice({ text: `${success}${resultText}` });
        form?.reset();
        onSuccess?.();
        router.refresh();
      } catch (error) {
        setNotice({ text: error instanceof Error ? error.message : 'The request could not be completed.', error: true });
      }
    });
  };
  const deleteWard = (wardId: number, wardName: string) => {
    if (!window.confirm(`Delete ${wardName}? This permanently removes its beds. Wards with admission or transfer history cannot be deleted.`)) return;
    setNotice({ text: `Deleting ${wardName}…`, pending: true });
    startTransition(async () => {
      try {
        await deleteWardAction(wardId);
        setNotice({ text: `${wardName} deleted successfully.` });
        router.refresh();
      } catch (error) {
        setNotice({ text: error instanceof Error ? error.message : 'Ward could not be deleted.', error: true });
      }
    });
  };

  const handleWard = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    run(() => createWardAction({ name: String(data.get('name')), specialty: String(data.get('specialty') || ''), location: String(data.get('location') || ''), bedCount: Number(data.get('bedCount')) }), 'Ward and beds created.', form);
  };
  const handleAddBeds = (event: FormEvent<HTMLFormElement>, wardId: number) => {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    run(() => addBedsAction({ wardId, bedCount: Number(data.get('bedCount')) }), 'Beds added to ward.', form);
  };
  const handleAdmission = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    run(() => createAdmissionAction({ patientId: Number(data.get('patientId')), source: String(data.get('source')), sourceDetails: String(data.get('sourceDetails') || ''), diagnosis: String(data.get('diagnosis')), attendingDoctorId: Number(data.get('attendingDoctorId')), wardId: Number(data.get('wardId')), bedId: data.get('bedId') ? Number(data.get('bedId')) : undefined }), 'Patient admitted to ward care.', form);
  };

  const submitCare = (event: FormEvent<HTMLFormElement>, admissionId: number) => {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    const selectedType = String(data.get('entryType'));
    const readiness = selectedType === 'Discharge Ready' || selectedType === 'Discharge Hold';
    const note = String(data.get('note'));
    run(() => addWardCareEntryAction({ admissionId, entryType: readiness ? 'Discharge Readiness' : selectedType, note: readiness ? `${selectedType === 'Discharge Ready' ? 'READY' : 'HOLD'}: ${note}` : note }), readiness ? 'Discharge readiness updated.' : 'Care entry saved.', form);
  };
  const submitVitals = (event: FormEvent<HTMLFormElement>, admissionId: number) => {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    const number = (key: string) => String(data.get(key) || '').trim() ? Number(data.get(key)) : null;
    run(() => recordWardVitalsAction({ admissionId, bloodPressure: String(data.get('bloodPressure') || ''), heartRate: number('heartRate'), temperature: number('temperature'), respiratoryRate: number('respiratoryRate'), oxygenSaturation: number('oxygenSaturation'), weight: number('weight'), height: number('height'), notes: String(data.get('notes') || '') }), 'Vital signs recorded.', form);
  };
  const submitTransfer = (event: FormEvent<HTMLFormElement>, admissionId: number) => {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    const [wardId, bedId] = String(data.get('destination') || '').split(':').map(Number);
    run(() => transferAdmissionAction({ admissionId, wardId, bedId, reason: String(data.get('reason') || '') }), 'Patient transferred to the new bed.', form);
  };
  const submitDischarge = (event: FormEvent<HTMLFormElement>, admissionId: number) => {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    run(() => dischargeAdmissionAction({ admissionId, summary: String(data.get('summary') || '') }), 'Patient clinically discharged. Final billing is ready for the billing desk.', form);
  };
  const submitFinalBill = (event: FormEvent<HTMLFormElement>, admissionId: number) => {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    run(() => finalizeWardInvoiceAction({ admissionId, finalBill: Number(data.get('finalBill')) }), 'Final invoice recorded in Billing.', form);
  };
  const submitMedication = (event: FormEvent<HTMLFormElement>, admissionId: number, prescriptionId: number) => {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    run(() => administerWardMedicationAction({ admissionId, prescriptionId, notes: String(data.get('notes') || '') }), 'Medication administration recorded.', form);
  };

  return <div className="space-y-7">
    <header className="ward-hero relative isolate flex flex-wrap items-center justify-between gap-5 overflow-hidden rounded-2xl bg-gradient-to-r from-[#142b4a] via-[#174b67] to-[#087e83] p-6 text-white shadow-lg shadow-blue-950/10 sm:p-7"><div className="pointer-events-none absolute -right-10 -top-24 -z-10 h-64 w-64 rounded-full border-[28px] border-white/5" /><div><div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.16em] text-teal-200"><BedDouble className="h-4 w-4" />Inpatient services</div><h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">Ward Management &amp; Admissions</h1><p className="mt-2 max-w-2xl text-sm text-blue-100">Coordinate admission, bed placement, inpatient care, transfer, discharge, and billing.</p></div><div className="flex flex-wrap gap-2">{canManageBeds && <button type="button" onClick={() => setShowWardSetup(!showWardSetup)} className="rounded-lg border border-white/25 bg-white/10 px-3.5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20">{showWardSetup ? 'Close ward setup' : 'Set up a ward'}</button>}{canAdmit && <button type="button" disabled={!wards.length} onClick={() => setShowAdmission(!showAdmission)} className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-blue-900 shadow-sm transition hover:bg-blue-50 disabled:opacity-50"><Plus className="h-4 w-4" />{showAdmission ? 'Close admission' : 'New admission'}</button>}</div></header>

    {notice && <div role={notice.error ? 'alert' : 'status'} aria-live="polite" className={`fixed right-4 top-4 z-[80] flex max-w-md items-center justify-between gap-4 rounded-lg px-4 py-3 text-sm shadow-lg ring-1 ${notice.error ? 'bg-white text-red-800 ring-red-200' : notice.pending ? 'bg-white text-blue-800 ring-blue-200' : 'bg-white text-green-800 ring-green-200'}`}><span>{notice.text}</span><button type="button" aria-label="Dismiss message" onClick={() => setNotice(null)}><X className="h-4 w-4" /></button></div>}

    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Ward overview">
      <Metric label="Active inpatients" value={activeCount} hint="Currently admitted" icon={<UserRound className="h-5 w-5" />} tone="blue" />
      <Metric label="Occupied beds" value={occupiedCount} hint={`${props.wards.filter((bed) => bed.bedId).length} beds configured`} icon={<BedDouble className="h-5 w-5" />} tone="orange" />
      <Metric label="Available beds" value={availableBeds.length} hint="Ready for placement" icon={<HeartPulse className="h-5 w-5" />} tone="teal" />
      <Metric label="Cleaning" value={cleaningCount} hint="Release after cleaning" icon={<RefreshCw className="h-5 w-5" />} tone="amber" />
      <Metric label="Reserved beds" value={reservedCount} hint="Held for planned placement" icon={<ClipboardList className="h-5 w-5" />} tone="violet" />
      <Metric label="Beds out of service" value={outOfServiceCount} hint="Unavailable for clinical use" icon={<BedDouble className="h-5 w-5" />} tone="red" />
    </section>

    <section aria-labelledby="inpatient-queues-heading">
      <div className="mb-3"><h2 id="inpatient-queues-heading" className="text-lg font-bold tracking-tight text-slate-900">Inpatient &amp; admissions workflow</h2><p className="text-sm text-slate-500">Patients needing a next step across admission, recovery, observation, care, and discharge.</p></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{workflowQueues.map((queue, index) => { const tone = queueTones[index]; return <section key={queue.title} className={`overflow-hidden rounded-xl border bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${tone.panel}`}><div className="flex items-start justify-between gap-2 border-b border-white/80 px-4 pb-3 pt-4"><h3 className="text-sm font-semibold leading-5 text-slate-900">{queue.title}</h3><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${tone.count}`}>{queue.items.length}</span></div>{queue.hint && <p className="px-4 pt-2 text-xs text-slate-600">{queue.hint}</p>}<div className="max-h-48 space-y-2 overflow-y-auto p-3">{queue.items.length ? queue.items.map((item) => <Link key={`${item.id}-${item.patientId}`} href={`/patients/${item.patientId}`} className={`block rounded-lg border border-white/80 bg-white/90 p-2.5 transition ${tone.link}`}><span className="block text-sm font-semibold text-slate-900">{item.name}</span><span className="mt-0.5 block text-xs text-slate-600">{item.detail}</span>{item.time && <time className="mt-1 block text-[11px] text-slate-400">Since {day(item.time)}</time>}</Link>) : <p className="rounded-lg border border-white/80 bg-white/75 p-3 text-xs text-slate-500">No patients in this queue.</p>}</div>{queue.title === 'Patients awaiting admission' && <div className="px-4 pb-3"><Link href="/emergency" className="text-xs font-bold text-orange-800 hover:underline">Open Emergency &amp; Trauma →</Link></div>}</section>; })}</div>
    </section>

    {showWardSetup && canManageBeds && <section className="rounded-xl border border-blue-100 bg-white p-5 shadow-sm"><h2 className="text-lg font-semibold text-gray-900">Create ward and beds</h2><p className="mb-4 text-sm text-gray-500">New beds start as available. Bed labels are generated as B-01, B-02, and so on.</p><form onSubmit={handleWard} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Field label="Ward name"><input name="name" required maxLength={120} placeholder="Medical Ward A" className={inputClass} /></Field><Field label="Specialty"><input name="specialty" maxLength={120} placeholder="Medical, Surgical, Maternity…" className={inputClass} /></Field><Field label="Location"><input name="location" maxLength={120} placeholder="Block / floor" className={inputClass} /></Field><Field label="Number of beds"><input name="bedCount" type="number" min={1} max={200} defaultValue={10} required className={inputClass} /></Field><div className="sm:col-span-2 lg:col-span-4"><button disabled={pending} className={primaryButton}>{pending ? 'Saving…' : 'Create ward'}</button></div></form></section>}

    {showAdmission && canAdmit && <section className="rounded-xl border border-blue-100 bg-white p-5 shadow-sm"><h2 className="text-lg font-semibold text-gray-900">Register a ward admission</h2><p className="mb-4 text-sm text-gray-500">A patient can have only one active ward admission. Admission requires an attending doctor or specialist.</p>{!props.clinicians.length && <p className="mb-3 rounded-md bg-amber-50 p-3 text-sm text-amber-800">Add a doctor or specialist staff account before admitting patients.</p>}<form onSubmit={handleAdmission} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Patient"><select name="patientId" required defaultValue="" className={inputClass}><option value="" disabled>Select patient</option>{props.patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.firstName} {patient.lastName} · ID {patient.id}</option>)}</select></Field>
      <Field label="Admission source"><select name="source" required className={inputClass}><option>Surgery / Operating Theatre</option><option>Observation / Emergency Department</option><option>Outpatient or Other Department</option><option>Another Ward or Facility</option></select></Field>
      <Field label="From ward / department / facility"><input name="sourceDetails" maxLength={1000} placeholder="e.g. Emergency observation" className={inputClass} /></Field>
      <Field label="Attending clinician"><select name="attendingDoctorId" required defaultValue="" className={inputClass}><option value="" disabled>Select doctor or specialist</option>{props.clinicians.map((clinician) => <option key={clinician.id} value={clinician.id}>{clinician.name} · {clinician.role}</option>)}</select></Field>
      <Field label="Admitting ward"><select name="wardId" required value={selectedAdmissionWardId ?? ''} onChange={(event) => setAdmissionWardId(Number(event.target.value))} className={inputClass}><option value="" disabled>Select ward</option>{wards.map((ward) => <option key={ward.id} value={ward.id}>{ward.name}{ward.specialty ? ` · ${ward.specialty}` : ''}</option>)}</select></Field>
      <Field label="Bed allocation"><select name="bedId" defaultValue="" className={inputClass}><option value="">No bed yet — awaiting allocation</option>{availableBeds.filter((bed) => bed.wardId === selectedAdmissionWardId).map((bed) => <option key={bed.bedId} value={bed.bedId}>{bed.bedNumber}</option>)}</select></Field>
      <div className="sm:col-span-2 lg:col-span-3"><Field label="Admission diagnosis / reason"><textarea name="diagnosis" required maxLength={2000} rows={2} className={inputClass} placeholder="Admission diagnosis and clinical reason" /></Field></div>
      <div className="sm:col-span-2 lg:col-span-3"><button disabled={pending || !props.clinicians.length || !props.patients.length} className={primaryButton}>{pending ? 'Admitting…' : 'Confirm admission'}</button></div>
    </form></section>}

    {!wards.length && <div className="rounded-xl border border-dashed border-gray-300 bg-white p-10 text-center"><BedDouble className="mx-auto h-10 w-10 text-gray-400" /><h2 className="mt-3 text-lg font-semibold text-gray-900">Set up your first ward</h2><p className="mt-1 text-sm text-gray-600">Create wards and beds to start placing admitted patients.</p>{canManageBeds && <button onClick={() => setShowWardSetup(true)} className="mt-4 rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white">Set up a ward</button>}</div>}

    {wards.length > 0 && <WardInventory wards={wards} canManageBeds={canManageBeds} canReleaseBeds={isNurse} pending={pending} onRun={run} onAddBeds={handleAddBeds} onDeleteWard={deleteWard} />}

    <section className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-200"><div className="flex items-center justify-between border-b border-gray-200 px-5 py-4"><div><h2 className="text-lg font-semibold text-gray-900">Current inpatient census</h2><p className="text-sm text-gray-500">Open a care record for nursing, clinical review, transfer, and discharge.</p></div><span className="rounded-full bg-blue-100 px-3 py-1 text-sm font-semibold text-blue-800">{activeCount} admitted</span></div>{activeAdmissions.length === 0 ? <p className="p-8 text-center text-sm text-gray-500">No active admissions.</p> : <div className="divide-y divide-gray-200">{activeAdmissions.map((admission) => <details key={admission.id} className="group"><summary className="grid cursor-pointer list-none gap-3 px-5 py-4 hover:bg-gray-50 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center"><div><span className="font-semibold text-gray-900">{admission.patientName} {admission.patientLastName}</span><span className="ml-2 text-xs text-gray-500">ID {admission.patientId} · {admission.admissionNumber}</span><span className="block text-xs text-gray-500">{admission.diagnosis}</span></div><div><span className="block text-sm font-medium text-gray-800">{admission.wardName}{admission.bedNumber ? ` · ${admission.bedNumber}` : ' · Awaiting bed'}</span><span className="text-xs text-gray-500">Admitted {day(admission.admittedAt)}</span></div><div><span className="block text-sm text-gray-800">{admission.source}</span><span className="block text-xs text-gray-500">{admission.sourceDetails || 'Source details not recorded'}</span><span className="text-xs text-gray-500">{admission.attendingDoctorName ? `Dr. ${admission.attendingDoctorName}` : 'No attending clinician'}</span></div><span className="rounded-md bg-blue-50 px-3 py-2 text-center text-sm font-semibold text-blue-700 group-open:bg-blue-100">Open care record</span></summary><div className="border-t border-gray-100 bg-gray-50/60 px-4 py-5 sm:px-6">
        <div className="mb-5 flex flex-wrap gap-2 text-sm"><Link href={`/patients/${admission.patientId}`} className="rounded-md border border-gray-300 bg-white px-3 py-2 font-medium text-blue-700 hover:bg-blue-50">Patient record</Link>{['super_admin','admin','doctor','specialist','emergency','laboratory'].includes(props.actorRole) && <Link href="/laboratory" className="rounded-md border border-gray-300 bg-white px-3 py-2 font-medium text-blue-700 hover:bg-blue-50">Laboratory investigations</Link>}{['super_admin','admin','doctor','specialist','emergency','radiology'].includes(props.actorRole) && <Link href="/radiology" className="rounded-md border border-gray-300 bg-white px-3 py-2 font-medium text-blue-700 hover:bg-blue-50">Radiology</Link>}{['super_admin','admin','nurse'].includes(props.actorRole) && <Link href="/nursing" className="rounded-md border border-gray-300 bg-white px-3 py-2 font-medium text-blue-700 hover:bg-blue-50">Nursing &amp; medication station</Link>}</div>
        {!admission.bedId && canAllocateBeds && <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 p-4"><p className="text-sm font-semibold text-amber-900">Awaiting bed allocation</p>{availableBeds.length ? <div className="mt-2 flex flex-wrap items-end gap-2"><label className="min-w-64 text-xs font-medium text-gray-700">Available bed<select id={`allocate-bed-${admission.id}`} defaultValue="" className={`${inputClass} mt-1`}><option value="" disabled>Choose ward and bed</option>{availableBeds.map((bed) => <option key={bed.bedId} value={bed.bedId}>{bed.wardName} · {bed.bedNumber}</option>)}</select></label><button type="button" disabled={pending} onClick={() => { const bedId = Number((document.getElementById(`allocate-bed-${admission.id}`) as HTMLSelectElement)?.value); if (bedId) run(() => allocateAdmissionBedAction({ admissionId: admission.id, bedId }), 'Bed allocated to patient.'); }} className={secondaryButton}>Allocate bed</button></div> : <p className="mt-1 text-sm text-amber-800">No beds are currently available.</p>}</div>}
        <div className="grid gap-5 xl:grid-cols-2">
          <Panel title="Care notes & medical reviews" icon={<ClipboardList className="h-4 w-4" />}><div className="max-h-64 space-y-3 overflow-y-auto">{props.careEntries.filter((entry) => entry.admissionId === admission.id).map((entry) => <article key={entry.id} className="rounded-lg border border-gray-200 bg-white p-3"><div className="flex justify-between gap-2"><strong className="text-sm text-gray-800">{entry.entryType}</strong><time className="text-xs text-gray-500">{day(entry.createdAt)}</time></div><p className="mt-1 whitespace-pre-wrap text-sm text-gray-700">{entry.note}</p><p className="mt-1 text-xs text-gray-500">{entry.authorName || 'Staff'}{entry.entryType !== 'Transfer History' ? '' : ' · transfer'}</p></article>)}{props.careEntries.filter((entry) => entry.admissionId === admission.id).length === 0 && <p className="text-sm text-gray-500">No care entries yet.</p>}</div>{canWriteNotes && <form onSubmit={(event) => submitCare(event, admission.id)} className="mt-3 space-y-2"><select name="entryType" className={inputClass}>{(isNurse ? ['Nursing Care','Care Observation'] : []).concat(isDoctor ? ['Medical Review','Discharge Ready','Discharge Hold'] : []).map((type) => <option key={type}>{type}</option>)}</select><textarea name="note" required maxLength={10000} rows={3} className={inputClass} placeholder="Document care, medical review, or discharge readiness rationale" /><button disabled={pending} className={secondaryButton}>Save care entry</button></form>}</Panel>

          <Panel title="Latest observations" icon={<HeartPulse className="h-4 w-4" />}><div className="max-h-56 space-y-2 overflow-y-auto">{props.vitals.filter((vital) => vital.patientId === admission.patientId).slice(0, 5).map((vital) => <div key={vital.id} className="rounded-md bg-white p-3 text-sm ring-1 ring-gray-200"><div className="flex justify-between text-xs text-gray-500"><span>{day(vital.recordedAt)}</span><span>{vital.nurseName || 'Nursing staff'}</span></div><p className="mt-1 text-gray-800">BP {vital.bloodPressure || '—'} · HR {vital.heartRate ?? '—'} · Temp {vital.temperature ?? '—'}°C · RR {vital.respiratoryRate ?? '—'} · SpO₂ {vital.oxygenSaturation ?? '—'}% · Weight {vital.weight ?? '—'} kg · Height {vital.height ?? '—'} cm</p></div>)}{props.vitals.filter((vital) => vital.patientId === admission.patientId).length === 0 && <p className="text-sm text-gray-500">No observations recorded.</p>}</div>{isNurse && <form onSubmit={(event) => submitVitals(event, admission.id)} className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3"><input name="bloodPressure" aria-label="Blood pressure" placeholder="BP (120/80)" className={inputClass} /><input name="heartRate" aria-label="Heart rate" type="number" min="0" max="350" placeholder="HR bpm" className={inputClass} /><input name="temperature" aria-label="Temperature" type="number" step="0.1" min="20" max="50" placeholder="Temp °C" className={inputClass} /><input name="respiratoryRate" aria-label="Respiratory rate" type="number" min="0" max="100" placeholder="RR /min" className={inputClass} /><input name="oxygenSaturation" aria-label="Oxygen saturation" type="number" min="0" max="100" placeholder="SpO₂ %" className={inputClass} /><input name="weight" aria-label="Weight" type="number" step="0.01" min="0" max="1000" placeholder="Weight kg" className={inputClass} /><input name="height" aria-label="Height" type="number" step="0.1" min="0" max="300" placeholder="Height cm" className={inputClass} /><input name="notes" aria-label="Observation notes" placeholder="Observation notes" className={inputClass} /><button disabled={pending} className={`${secondaryButton} col-span-2 sm:col-span-3`}>Record observations</button></form>}</Panel>

          <Panel title="Investigations" icon={<FileText className="h-4 w-4" />}><div className="space-y-2">{props.labs.filter((lab) => lab.patientId === admission.patientId).slice(0, 5).map((lab) => <div key={`lab-${lab.id}`} className="flex items-start justify-between gap-2 rounded-md bg-white p-3 text-sm ring-1 ring-gray-200"><span className="min-w-0 font-medium text-gray-800">{lab.testName}<small className="ml-2 font-normal text-gray-500">{day(lab.requestedAt)}</small>{lab.result && <small className="mt-1 block max-h-16 overflow-hidden font-normal text-gray-600">Result: {lab.result.slice(0, 240)}</small>}</span><span className="shrink-0 rounded-full bg-amber-50 px-2 py-1 text-xs text-amber-800">{lab.status}</span></div>)}{props.imaging.filter((item) => item.patientId === admission.patientId).slice(0, 3).map((item) => <div key={`img-${item.id}`} className="flex items-center justify-between gap-2 rounded-md bg-white p-3 text-sm ring-1 ring-gray-200"><span className="font-medium text-gray-800">{item.procedureName}{item.scheduledDate && <small className="ml-2 font-normal text-gray-500">{day(item.scheduledDate)}</small>}</span><span className="rounded-full bg-indigo-50 px-2 py-1 text-xs text-indigo-800">{item.status}</span></div>)}{!props.labs.some((lab) => lab.patientId === admission.patientId) && !props.imaging.some((item) => item.patientId === admission.patientId) && <p className="text-sm text-gray-500">No investigations on record.</p>}</div><p className="mt-3 text-xs text-gray-500">Use the Laboratory or Radiology modules to request and report investigations.</p></Panel>

          <Panel title="Medication & administration record" icon={<Stethoscope className="h-4 w-4" />}><div className="space-y-2">{props.prescriptions.filter((prescription) => prescription.patientId === admission.patientId).slice(0, 8).map((prescription) => { const administrations = props.administrations.filter((item) => item.prescriptionId === prescription.id); return <div key={prescription.id} className="rounded-md bg-white p-3 ring-1 ring-gray-200"><div className="flex flex-wrap justify-between gap-2"><strong className="text-sm text-gray-800">{prescription.medication}</strong><span className="text-xs text-gray-500">{prescription.dosage} · {prescription.status}</span></div>{prescription.instructions && <p className="mt-1 text-xs text-gray-600">{prescription.instructions}</p>}{administrations.map((item) => <p key={item.id} className={`mt-1 text-xs ${item.outcome === 'Given' ? 'text-green-800' : 'text-amber-800'}`}>{item.outcome || 'Given'} {day(item.administeredAt)} by {item.nurseName || 'nursing staff'}{item.administeredDose ? ` · Dose: ${item.administeredDose}` : ''}{item.reason ? ` · Reason: ${item.reason}` : ''}{item.notes ? ` · ${item.notes}` : ''}</p>)}{isNurse && prescription.status === 'Dispensed' && <form onSubmit={(event) => submitMedication(event, admission.id, prescription.id)} className="mt-2 flex flex-wrap gap-2"><input name="notes" maxLength={5000} placeholder="Administration notes (optional)" className={`${inputClass} min-w-48 flex-1`} /><button disabled={pending} className={secondaryButton}>Record administration</button></form>}</div>; })}{props.prescriptions.filter((prescription) => prescription.patientId === admission.patientId).length === 0 && <p className="text-sm text-gray-500">No prescriptions on record.</p>}</div></Panel>
        </div>

        <div className="mt-5 grid gap-5 xl:grid-cols-2">
          {isDoctor && <Panel title="Transfer to another ward" icon={<RefreshCw className="h-4 w-4" />}><p className="mb-3 text-xs text-gray-500">The current bed is marked for cleaning and the destination bed becomes occupied.</p><form onSubmit={(event) => submitTransfer(event, admission.id)} className="space-y-2"><select name="destination" required defaultValue="" className={inputClass}><option value="" disabled>Select an available bed</option>{availableBeds.map((bed) => <option key={bed.bedId} value={`${bed.wardId}:${bed.bedId}`}>{bed.wardName} · {bed.bedNumber}</option>)}</select><textarea name="reason" required maxLength={2000} rows={2} placeholder="Clinical reason for transfer" className={inputClass} /><button disabled={pending || !availableBeds.length} className={secondaryButton}>Confirm transfer</button></form>{props.transfers.filter((transfer) => transfer.admissionId === admission.id).map((transfer) => <p key={transfer.id} className="mt-2 text-xs text-gray-600">{day(transfer.createdAt)} · {transfer.note}</p>)}</Panel>}
          {isDoctor && <Panel title="Clinical discharge" icon={<FileText className="h-4 w-4" />}><p className="mb-3 text-xs text-gray-500">Record discharge instructions; the bed will move to cleaning. Billing staff will prepare the final invoice after discharge.</p><form onSubmit={(event) => submitDischarge(event, admission.id)} className="space-y-2"><textarea name="summary" required maxLength={10000} rows={3} placeholder="Discharge diagnosis, treatment, medication, and follow-up instructions" className={inputClass} /><button disabled={pending} className="rounded-md bg-red-700 px-3 py-2 text-sm font-semibold text-white hover:bg-red-600">Discharge patient</button></form></Panel>}
        </div>
      </div></details>)}</div>}</section>

    {recentDischarges.length > 0 && <section className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-gray-200"><div className="border-b border-gray-200 px-5 py-4"><h2 className="text-lg font-semibold text-gray-900">Recent discharges</h2><p className="text-sm text-gray-500">Billing staff can finalize the invoice here; recorded invoices also appear in Billing.</p></div><div className="divide-y divide-gray-100">{recentDischarges.map((admission) => <div key={admission.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4"><div><span className="font-medium text-gray-900">{admission.patientName} {admission.patientLastName}</span><span className="ml-2 text-xs text-gray-500">{admission.admissionNumber} · {admission.wardName}</span><p className="mt-1 max-w-3xl text-sm text-gray-600">{admission.dischargeSummary}</p><p className="mt-1 text-xs text-gray-500">{admission.dischargedAt ? day(admission.dischargedAt) : ''}</p></div><div className="min-w-56 text-right">{admission.finalInvoiceId ? <p className="text-sm font-semibold text-green-700">Invoice #{admission.finalInvoiceId} recorded</p> : canBill ? <form onSubmit={(event) => submitFinalBill(event, admission.id)} className="flex flex-wrap items-end justify-end gap-2"><label className="text-left text-xs font-medium text-gray-700">Final bill (SLe)<input name="finalBill" required type="number" min="0" max="1000000000" step="0.01" defaultValue="0" className={`${inputClass} mt-1 w-40`} /></label><button disabled={pending} className={secondaryButton}>Create invoice</button></form> : <p className="text-sm text-amber-700">Final bill pending</p>}<Link href="/billing" className="mt-2 block text-sm font-semibold text-blue-700 hover:underline">Open Billing</Link></div></div>)}</div></section>}
  </div>;
}

const inputClass = 'block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 shadow-sm placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500';
const primaryButton = 'rounded-md bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-600 disabled:opacity-50';
const secondaryButton = 'rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50';

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="block text-sm font-medium text-gray-700">{label}<span className="mt-1 block">{children}</span></label>; }
function Panel({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) { return <section className="rounded-lg border border-gray-200 bg-gray-100/70 p-4"><h3 className="mb-3 flex items-center gap-2 font-semibold text-gray-900">{icon}{title}</h3>{children}</section>; }
function Metric({ label, value, hint, icon, tone }: { label: string; value: number; hint: string; icon: React.ReactNode; tone: 'blue' | 'orange' | 'teal' | 'amber' | 'violet' | 'red' }) {
  const tones = {
    blue: { accent: 'bg-blue-500', icon: 'bg-blue-50 text-blue-700' },
    orange: { accent: 'bg-orange-500', icon: 'bg-orange-50 text-orange-700' },
    teal: { accent: 'bg-teal-500', icon: 'bg-teal-50 text-teal-700' },
    amber: { accent: 'bg-amber-500', icon: 'bg-amber-50 text-amber-700' },
    violet: { accent: 'bg-violet-500', icon: 'bg-violet-50 text-violet-700' },
    red: { accent: 'bg-red-500', icon: 'bg-red-50 text-red-700' },
  }[tone];
  return <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-5 shadow-[0_3px_12px_rgba(15,23,42,.045)] transition hover:-translate-y-0.5 hover:shadow-md"><div className={`absolute inset-x-0 top-0 h-1 ${tones.accent}`} /><div className="flex items-center justify-between"><span className="text-sm font-semibold text-slate-600">{label}</span><span className={`rounded-xl p-2.5 ${tones.icon}`}>{icon}</span></div><p className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{value}</p><p className="mt-1 text-xs text-slate-500">{hint}</p></div>;
}
