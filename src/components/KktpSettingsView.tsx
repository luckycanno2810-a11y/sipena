import React, { useEffect, useState } from 'react';
import { Lock, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { DEFAULT_PREDIKAT_RANGES, KktpConfig, PredikatRange, TeacherUser } from '../types/sipena';

interface KktpItem extends KktpConfig {
  subjectName: string;
  className: string;
  teacherId: string | null;
  teacherName: string | null;
  canEdit: boolean;
}

interface KktpSettingsViewProps {
  user: TeacherUser;
  initialClassId?: string;
  initialSubjectId?: string;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const KktpSettingsView: React.FC<KktpSettingsViewProps> = ({
  user,
  initialClassId,
  initialSubjectId,
  onNotify,
}) => {
  const [items, setItems] = useState<KktpItem[]>([]);
  const [kktpLockedGlobally, setKktpLockedGlobally] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>('');

  const [batasTuntas, setBatasTuntas] = useState<number>(70);
  const [ranges, setRanges] = useState<PredikatRange[]>(DEFAULT_PREDIKAT_RANGES);
  const [isLocked, setIsLocked] = useState(false);
  const [applyAllClasses, setApplyAllClasses] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadKktp = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ kktpLockedGlobally: boolean; items: KktpItem[] }>('/api/kktp');
      setItems(res.items);
      setKktpLockedGlobally(res.kktpLockedGlobally);

      const initialMatch =
        initialSubjectId && initialClassId
          ? res.items.find((i) => i.subjectId === initialSubjectId && i.classId === initialClassId)
          : null;
      const picked = initialMatch || res.items.find((i) => i.id === selectedId) || res.items[0];
      if (picked) {
        setSelectedId(picked.id);
        setBatasTuntas(picked.batasTuntas);
        setRanges(picked.ranges.map((r) => ({ ...r })));
        setIsLocked(picked.isLocked);
      }
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal memuat pengaturan KKTP.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadKktp();
  }, [initialClassId, initialSubjectId]);

  const currentItem = items.find((i) => i.id === selectedId) || null;

  const handleSelectItem = (item: KktpItem) => {
    setSelectedId(item.id);
    setBatasTuntas(item.batasTuntas);
    setRanges(item.ranges.map((r) => ({ ...r })));
    setIsLocked(item.isLocked);
    setApplyAllClasses(false);
  };

  const handleRangeChange = (idx: number, field: keyof PredikatRange, value: string | number) => {
    setRanges((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r))
    );
  };

  const handleAddRange = () => {
    setRanges((prev) => [...prev, { label: 'Predikat Baru', min: 0, max: 100, deskripsi: '' }]);
  };

  const handleRemoveRange = (idx: number) => {
    if (ranges.length <= 2) return;
    setRanges((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleResetDefault = () => {
    setBatasTuntas(70);
    setRanges(DEFAULT_PREDIKAT_RANGES.map((r) => ({ ...r })));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentItem) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/kktp/${encodeURIComponent(currentItem.subjectId)}/${encodeURIComponent(currentItem.classId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            batasTuntas: Number(batasTuntas),
            ranges: ranges.map((r) => ({
              label: r.label,
              min: Number(r.min),
              max: Number(r.max),
              deskripsi: r.deskripsi,
            })),
            isLocked,
            applyToAllMyClassesForSubject: applyAllClasses,
          }),
        }
      );
      onNotify('success', res.message);
      await loadKktp();
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal menyimpan pengaturan KKTP.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Memuat pengaturan KKTP...</div>;
  }

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Belum ada mata pelajaran yang ditugaskan untuk pengaturan KKTP.
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left List of Subject-Class KKTP */}
      <div className="rounded-xl border border-slate-200 bg-white lg:col-span-4">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Daftar KKTP per Mapel & Kelas</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            KKTP dapat ditetapkan berbeda antar mata pelajaran maupun antar kelas.
          </p>
        </div>
        <div className="max-h-[560px] divide-y divide-slate-100 overflow-y-auto">
          {items.map((item) => {
            const active = item.id === selectedId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectItem(item)}
                className={`flex w-full items-center justify-between px-5 py-3 text-left transition-colors ${
                  active ? 'bg-[#0F2547] text-white' : 'hover:bg-slate-50 text-slate-900'
                }`}
              >
                <div className="min-w-0 pr-2">
                  <p className="truncate text-sm font-semibold">{item.subjectName}</p>
                  <p className={`text-xs ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                    Kelas {item.className}
                    {user.role === 'ADMIN' && item.teacherName ? ` · ${item.teacherName}` : ''}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <span className={`font-mono text-sm font-bold tabular-nums ${active ? 'text-[#E7C873]' : 'text-[#0F2547]'}`}>
                    {item.batasTuntas}
                  </span>
                  {(item.isLocked || kktpLockedGlobally) && (
                    <div className={`text-[10px] ${active ? 'text-amber-200' : 'text-amber-700'}`}>Terkunci</div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right KKTP Editor */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8">
        {currentItem && (
          <form onSubmit={handleSave} className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold text-[#9A7214]">
                  PENGATURAN KKTP & PREDIKAT
                </p>
                <h2 className="mt-0.5 text-lg font-bold text-slate-900">
                  {currentItem.subjectName} — Kelas {currentItem.className}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Perubahan KKTP tidak mengubah nilai asli siswa, hanya memperbarui hasil predikat dan status ketuntasan secara otomatis.
                </p>
              </div>
              {!currentItem.canEdit && (
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
                  <Lock className="h-3.5 w-3.5" />
                  KKTP Terkunci
                </div>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="kktp-batas" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Nilai Batas Ketuntasan (KKTP)
                </label>
                <input
                  id="kktp-batas"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  required
                  disabled={!currentItem.canEdit}
                  value={batasTuntas}
                  onChange={(e) => setBatasTuntas(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-base font-semibold text-slate-900 focus:border-[#0F2547] focus:outline-none disabled:bg-slate-100"
                />
                <p className="mt-1 text-xs text-slate-500">
                  Nilai Akhir &lt; {batasTuntas} = BELUM TUNTAS · Nilai Akhir ≥ {batasTuntas} = TUNTAS.
                </p>
              </div>

              <div className="flex flex-col justify-center space-y-2.5 pt-2">
                {currentItem.canEdit && (
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={applyAllClasses}
                      onChange={(e) => setApplyAllClasses(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#0F2547]"
                    />
                    Terapkan KKTP ini ke semua kelas untuk {currentItem.subjectName}
                  </label>
                )}

                {user.role === 'ADMIN' && (
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={isLocked}
                      onChange={(e) => setIsLocked(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#0F2547]"
                    />
                    Kunci KKTP mata pelajaran ini agar tidak diubah guru
                  </label>
                )}
              </div>
            </div>

            {/* Predikat Ranges Table */}
            <div>
              <div className="mb-2.5 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Rentang & Deskripsi Predikat</h3>
                {currentItem.canEdit && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetDefault}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset Default
                    </button>
                    <button
                      type="button"
                      onClick={handleAddRange}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-[#0F2547] hover:bg-slate-50"
                    >
                      <Plus className="h-3 w-3" />
                      Tambah Rentang
                    </button>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <th className="px-3 py-2.5 w-20">Min</th>
                      <th className="px-3 py-2.5 w-20">Maks</th>
                      <th className="px-3 py-2.5 w-36">Predikat</th>
                      <th className="px-3 py-2.5">Deskripsi Predikat</th>
                      {currentItem.canEdit && <th className="w-10 px-2 py-2.5" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {ranges.map((r, idx) => (
                      <tr key={idx}>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            disabled={!currentItem.canEdit}
                            value={r.min}
                            onChange={(e) => handleRangeChange(idx, 'min', Number(e.target.value))}
                            className="w-full rounded border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums disabled:bg-slate-100"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            disabled={!currentItem.canEdit}
                            value={r.max}
                            onChange={(e) => handleRangeChange(idx, 'max', Number(e.target.value))}
                            className="w-full rounded border border-slate-300 px-2 py-1.5 text-center font-mono tabular-nums disabled:bg-slate-100"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            required
                            disabled={!currentItem.canEdit}
                            value={r.label}
                            onChange={(e) => handleRangeChange(idx, 'label', e.target.value)}
                            className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-medium text-slate-900 disabled:bg-slate-100"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            disabled={!currentItem.canEdit}
                            value={r.deskripsi}
                            onChange={(e) => handleRangeChange(idx, 'deskripsi', e.target.value)}
                            placeholder="Deskripsi capaian kompetensi..."
                            className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-slate-700 disabled:bg-slate-100"
                          />
                        </td>
                        {currentItem.canEdit && (
                          <td className="px-2 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveRange(idx)}
                              disabled={ranges.length <= 2}
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                              aria-label="Hapus rentang"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {currentItem.canEdit && (
              <div className="flex justify-end border-t border-slate-200 pt-4">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0F2547] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#183663] disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {saving ? 'Menyimpan...' : 'Simpan Pengaturan KKTP'}
                </button>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
