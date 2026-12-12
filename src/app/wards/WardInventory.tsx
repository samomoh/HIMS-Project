'use client';

import { useState, type FormEvent } from 'react';
import { BedDouble, Camera, Pencil, Save, Trash2, X } from 'lucide-react';
import RecordViewToggle from '@/components/feedback/RecordViewToggle';
import { setBedStatusAction, updateBedAction, updateWardAction, markBedAvailableAction } from './actions';

type WardBed = {
  wardId: number;
  wardName: string;
  specialty: string | null;
  location: string | null;
  bedId: number | null;
  bedNumber: string | null;
  bedStatus: string | null;
};

type Ward = {
  id: number;
  name: string;
  specialty: string | null;
  location: string | null;
  hasPhoto: boolean;
  beds: (WardBed & { bedId: number; bedNumber: string })[];
};

type RunAction = (action: () => Promise<unknown>, success: string, form?: HTMLFormElement, onSuccess?: () => void) => void;

export default function WardInventory({
  wards,
  canManageBeds,
  canReleaseBeds,
  pending,
  onRun,
  onAddBeds,
  onDeleteWard,
}: {
  wards: Ward[];
  canManageBeds: boolean;
  canReleaseBeds: boolean;
  pending: boolean;
  onRun: RunAction;
  onAddBeds: (event: FormEvent<HTMLFormElement>, wardId: number) => void;
  onDeleteWard: (wardId: number, wardName: string) => void;
}) {
  const [viewMode, setViewMode] = useState<'list' | 'tile'>('tile');
  const [editingWardId, setEditingWardId] = useState<number | null>(null);
  const [editingBedId, setEditingBedId] = useState<number | null>(null);

  function saveWard(event: FormEvent<HTMLFormElement>, wardId: number) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    onRun(() => updateWardAction({
      wardId,
      name: String(data.get('name') || ''),
      specialty: String(data.get('specialty') || ''),
      location: String(data.get('location') || ''),
      photo: data.get('photo') instanceof File ? data.get('photo') as File : null,
    }), 'Ward details updated.', form, () => setEditingWardId(null));
  }

  function saveBed(event: FormEvent<HTMLFormElement>, bedId: number, bedNumber: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    onRun(() => updateBedAction({ bedId, bedNumber: String(data.get('bedNumber') || '') }), 'Bed label updated.', form, () => setEditingBedId(null));
  }

  return (
    <section aria-labelledby="beds-heading">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="beds-heading" className="text-lg font-semibold text-gray-900">Ward beds</h2>
          <p className="text-sm text-gray-500">Occupancy and readiness by ward. Admins can edit ward details, bed labels, and availability.</p>
        </div>
        <RecordViewToggle value={viewMode} onChange={setViewMode} />
      </div>

      <div className={viewMode === 'tile' ? 'grid gap-4 lg:grid-cols-2' : 'space-y-3'}>
        {wards.map((ward) => {
          const occupied = ward.beds.filter((bed) => bed.bedStatus === 'Occupied').length;
          const ready = ward.beds.filter((bed) => bed.bedStatus === 'Available').length;
          const cleaning = ward.beds.filter((bed) => bed.bedStatus === 'Cleaning').length;
          const reserved = ward.beds.filter((bed) => bed.bedStatus === 'Reserved').length;
          const outOfService = ward.beds.filter((bed) => bed.bedStatus === 'Out of service').length;
          return (
            <article key={ward.id} className={`rounded-xl bg-white p-5 shadow-sm ring-1 ring-gray-200 ${viewMode === 'list' ? 'sm:flex sm:items-start sm:gap-6' : ''}`}>
              <div className={viewMode === 'list' ? 'min-w-56 flex-1' : ''}>
                {editingWardId === ward.id ? (
                  <form onSubmit={(event) => saveWard(event, ward.id)} className="space-y-2" encType="multipart/form-data">
                    {ward.hasPhoto && <img src={`/api/wards/${ward.id}/photo`} alt={`${ward.name} ward`} className="h-24 w-full rounded-lg object-cover" />}
                    <label className="block text-xs font-medium text-gray-600">Ward name<input name="name" required maxLength={120} defaultValue={ward.name} className={`${inputClass} mt-1`} /></label>
                    <label className="block text-xs font-medium text-gray-600">Specialty<input name="specialty" maxLength={120} defaultValue={ward.specialty ?? ''} className={`${inputClass} mt-1`} /></label>
                    <label className="block text-xs font-medium text-gray-600">Location<input name="location" maxLength={120} defaultValue={ward.location ?? ''} className={`${inputClass} mt-1`} /></label>
                    <label className="block text-xs font-medium text-gray-600">Ward photo (JPEG, PNG, or WebP; up to 3 MB)<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" className={`${inputClass} mt-1`} /></label>
                    <div className="flex gap-2 pt-1"><button type="submit" disabled={pending} className={secondaryButton}><Save size={14} /> Save</button><button type="button" onClick={() => setEditingWardId(null)} className={secondaryButton}><X size={14} /> Cancel</button></div>
                  </form>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">{ward.hasPhoto ? <img src={`/api/wards/${ward.id}/photo`} alt={`${ward.name} ward`} className="h-16 w-20 rounded-lg object-cover ring-1 ring-gray-200" /> : <div className="flex h-16 w-20 items-center justify-center rounded-lg bg-slate-100 text-slate-400" aria-label="No ward photo"><Camera size={20} /></div>}<div><h3 className="font-semibold text-gray-900">{ward.name}</h3><p className="text-sm text-gray-500">{[ward.specialty, ward.location].filter(Boolean).join(' · ') || 'General care'}</p></div></div>
                    <div className="flex shrink-0 items-center gap-2"><span className="text-sm font-medium text-gray-600">{occupied}/{ward.beds.length} occupied</span>{canManageBeds && <><button type="button" onClick={() => { setEditingWardId(ward.id); setEditingBedId(null); }} aria-label={`Edit ${ward.name}`} className="rounded-md border border-gray-200 p-1.5 text-gray-600 hover:bg-gray-50"><Pencil size={15} /></button><button type="button" disabled={pending} onClick={() => onDeleteWard(ward.id, ward.name)} aria-label={`Delete ${ward.name}`} className="rounded-md border border-red-200 p-1.5 text-red-700 hover:bg-red-50 disabled:opacity-50"><Trash2 size={15} /></button></>}</div>
                  </div>
                )}
              </div>

              <div className={viewMode === 'list' ? 'mt-3 flex-1 sm:mt-0' : ''}>
                <div className="mt-3 flex flex-wrap gap-2">
                  {ward.beds.map((bed) => {
                    const status = bed.bedStatus || 'Available';
                    const color = status === 'Occupied' ? 'bg-blue-100 text-blue-800' : status === 'Cleaning' ? 'bg-amber-100 text-amber-800' : status === 'Reserved' ? 'bg-violet-100 text-violet-800' : status === 'Out of service' ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800';
                    const canChangeStatus = canManageBeds && ['Available', 'Reserved', 'Out of service'].includes(status);
                    const canRename = canChangeStatus && bed.bedId === editingBedId;
                    return (
                      <div key={bed.bedId} className={`flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium ${color}`} title={status}>
                        <BedDouble className="h-3.5 w-3.5" />
                        {canRename ? (
                          <form onSubmit={(event) => saveBed(event, bed.bedId, bed.bedNumber)} className="flex items-center gap-1">
                            <input name="bedNumber" aria-label={`Bed label for ${bed.bedNumber}`} required maxLength={30} defaultValue={bed.bedNumber} className="w-24 rounded border border-white/70 bg-white/90 px-1.5 py-1 text-xs text-gray-800" />
                            <button type="submit" disabled={pending} aria-label="Save bed label" className="rounded bg-white/80 p-1 text-green-800"><Save size={13} /></button>
                            <button type="button" onClick={() => setEditingBedId(null)} aria-label="Cancel bed label edit" className="rounded bg-white/80 p-1 text-gray-700"><X size={13} /></button>
                          </form>
                        ) : <>{bed.bedNumber}{canChangeStatus && canManageBeds && <button type="button" disabled={pending} onClick={() => { setEditingBedId(bed.bedId); setEditingWardId(null); }} aria-label={`Edit bed ${bed.bedNumber}`} className="ml-1 rounded bg-white/70 p-1 text-gray-700 hover:bg-white"><Pencil size={12} /></button>}</>}
                        {!canRename && canChangeStatus && <select aria-label={'Change ' + bed.bedNumber + ' status'} value={status} disabled={pending} onChange={(event) => onRun(() => setBedStatusAction({ bedId: bed.bedId, status: event.target.value as 'Available' | 'Reserved' | 'Out of service' }), bed.bedNumber + ' status updated.')} className="ml-1 max-w-32 rounded border border-white/70 bg-white/80 px-1 py-0.5 text-xs text-gray-800"><option value="Available">Available</option><option value="Reserved">Reserved</option><option value="Out of service">Out of service</option></select>}
                        {status === 'Cleaning' && canReleaseBeds && <button type="button" disabled={pending} onClick={() => onRun(() => markBedAvailableAction(bed.bedId), bed.bedNumber + ' is available after cleaning.')} className="ml-1 rounded bg-white/70 px-1.5 py-0.5 text-amber-900">Release</button>}
                      </div>
                    );
                  })}
                </div>
                <p className="mt-3 text-xs text-gray-500">{ready} available · {reserved} reserved · {outOfService} out of service · {cleaning} cleaning</p>
                {canManageBeds && <form onSubmit={(event) => onAddBeds(event, ward.id)} className="mt-4 flex items-end gap-2 border-t border-gray-100 pt-3"><label className="text-xs font-medium text-gray-600">Add beds<input name="bedCount" type="number" min={1} max={100} defaultValue={2} className={inputClass + ' mt-1 w-24'} /></label><button disabled={pending} className={secondaryButton}>Add capacity</button></form>}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

const inputClass = 'block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 shadow-sm placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500';
const secondaryButton = 'inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50';
