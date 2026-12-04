'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import PageTransition from '@/components/PageTransition';
import { useAuth } from '@/lib/auth-context';
import { apiFetch, ApiError } from '@/lib/api';
import { PortfolioItem, effectiveType, isInstagram, mediaTypeLabel, portfolioCategories } from '@/lib/portfolio';
import { uploadImage } from '@/components/ImageUpload';
import { CAMERA_MESSAGE, isCameraCapture } from '@/lib/panelUpload';
import PanelAdmin from '@/components/PanelAdmin';
import ImageUpload from '@/components/ImageUpload';
import UserProfileModal from '@/components/UserProfileModal';

type Tab = 'codes' | 'portfolio' | 'users' | 'admins' | 'panel';

const isAdminRole = (r?: string) => r === 'admin' || r === 'super_admin';
const roleLabel: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  member: 'Üye',
  influencer: 'Influencer',
};

type PromoCode = {
  id: number;
  code: string;
  discount_type: 'percent' | 'amount' | 'none';
  discount_value: string;
  owner_user_id: number | null;
  owner_name: string | null;
  owner_email: string | null;
  referred_count: number;
  usage_limit: number | null;
  used_count: number;
  starts_at: string | null;
  expires_at: string | null;
  is_active: boolean;
};

type AdminUser = {
  id: number;
  name: string;
  email: string;
  role: string;
  is_reference: boolean;
  referred_code?: string | null;
  referred_by?: string | null;
};

const tabBtn = (on: boolean) =>
  `rounded-full border px-4 py-2 text-sm transition ${
    on ? 'border-accent-500 bg-accent-500/15 text-white' : 'border-white/15 text-white/60 hover:border-white/30'
  }`;

// Sunucu tüm uçlarda admin rolünü ayrıca doğrular; buradaki kontrol yalnızca arayüz içindir.
export default function AdminPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('codes');
  const [driveResult, setDriveResult] = useState<string | null>(null);

  // Google Drive bağlantısından dönüşte (?tab=panel&drive=ok) doğru sekmeyi aç.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('tab') === 'panel') setTab('panel');
    if (q.get('drive')) {
      setDriveResult(q.get('drive'));
      window.history.replaceState(null, '', '/yonetim');
    }
  }, []);

  useEffect(() => {
    if (!loading && (!user || !isAdminRole(user.role))) router.push('/');
  }, [loading, user, router]);

  if (loading || !user || !isAdminRole(user.role)) return null;

  return (
    <PageTransition>
      <section className="container-page py-20">
        <span className="section-label">Yönetim</span>
        <h1 className="font-display mt-4 text-5xl font-semibold">Yönetici Paneli</h1>
        <div className="mt-8 flex flex-wrap gap-2">
          <button className={tabBtn(tab === 'panel')} onClick={() => setTab('panel')}>Müşteri Paneli</button>
          <button className={tabBtn(tab === 'codes')} onClick={() => setTab('codes')}>Promosyon Kodları</button>
          <button className={tabBtn(tab === 'portfolio')} onClick={() => setTab('portfolio')}>Portföy</button>
          <button className={tabBtn(tab === 'users')} onClick={() => setTab('users')}>Kullanıcılar & Referanslar</button>
          {user.role === 'super_admin' && (
            <button className={tabBtn(tab === 'admins')} onClick={() => setTab('admins')}>Yönetici Yönetimi</button>
          )}
        </div>
        <div className="mt-10">
          {tab === 'panel' && <PanelAdmin driveResult={driveResult} />}
          {tab === 'codes' && <CodesAdmin />}
          {tab === 'portfolio' && <PortfolioAdmin />}
          {tab === 'users' && <UsersAdmin />}
          {tab === 'admins' && user.role === 'super_admin' && <AdminsAdmin selfId={user.id} />}
        </div>
      </section>
    </PageTransition>
  );
}

function useApi() {
  const { token } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const call = useCallback(
    async <T,>(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', body?: unknown) => {
      setError(null);
      try {
        return await apiFetch<T>(path, { method, token, body });
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'İşlem başarısız.');
        return null;
      }
    },
    [token]
  );
  return { call, error };
}

const toLocalInput = (v: string | null) => (v ? new Date(v).toISOString().slice(0, 16) : '');

const emptyCode = { code: '', discountType: 'none', discountValue: '', usageLimit: '', startsAt: '', expiresAt: '', isActive: true, ownerUserId: '' };
type Owner = { id: number; name: string; email: string; role: string };
type Referred = { id: number; name: string; email: string; referred_at: string };

function CodesAdmin() {
  const { call, error } = useApi();
  const [codes, setCodes] = useState<PromoCode[]>([]);
  const [form, setForm] = useState(emptyCode);
  const [editId, setEditId] = useState<number | null>(null);
  const [owners, setOwners] = useState<Owner[]>([]);
  const [openCode, setOpenCode] = useState<number | null>(null);
  const [referred, setReferred] = useState<Referred[] | null>(null);

  const load = useCallback(async () => {
    const d = await call<{ codes: PromoCode[] }>('/api/promo');
    if (d) setCodes(d.codes);
  }, [call]);
  useEffect(() => {
    call<{ users: Owner[] }>('/api/promo/owners').then((d) => d && setOwners(d.users));
  }, [call]);

  async function toggleUsers(id: number) {
    if (openCode === id) return setOpenCode(null);
    setOpenCode(id);
    setReferred(null);
    const d = await call<{ users: Referred[] }>(`/api/promo/${id}/users`);
    setReferred(d ? d.users : []);
  }
  useEffect(() => {
    load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const body = {
      ...form,
      startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
      expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
    };
    const ok = editId ? await call(`/api/promo/${editId}`, 'PUT', body) : await call('/api/promo', 'POST', body);
    if (ok) {
      setForm(emptyCode);
      setEditId(null);
      load();
    }
  }

  function edit(c: PromoCode) {
    setEditId(c.id);
    setForm({
      code: c.code,
      discountType: c.discount_type,
      discountValue: String(Number(c.discount_value)),
      usageLimit: c.usage_limit ? String(c.usage_limit) : '',
      startsAt: toLocalInput(c.starts_at),
      expiresAt: toLocalInput(c.expires_at),
      isActive: c.is_active,
      ownerUserId: c.owner_user_id ? String(c.owner_user_id) : '',
    });
  }

  async function remove(id: number) {
    if (!confirm('Bu kod silinsin mi?')) return;
    if (await call(`/api/promo/${id}`, 'DELETE')) load();
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[360px_1fr]">
      <form onSubmit={save} className="card h-fit space-y-3 p-6">
        <p className="font-display font-semibold text-paper">{editId ? 'Kodu Düzenle' : 'Yeni Kod'}</p>
        <input required placeholder="KOD" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} className="input-field" />
        <label className="block text-xs text-white/50">Kimin kodu? (kod girenler bu kişiden gelmiş sayılır)
          <select value={form.ownerUserId} onChange={(e) => setForm({ ...form, ownerUserId: e.target.value })} className="input-field mt-1">
            <option value="" className="bg-surface">— Kimseye bağlı değil —</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id} className="bg-surface">
                {o.name} ({o.email}){o.role === 'influencer' ? ' · Influencer' : ''}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          <select value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value })} className="input-field">
            <option value="none" className="bg-surface">İndirim yok (sadece takip)</option>
            <option value="percent" className="bg-surface">Yüzde (%)</option>
            <option value="amount" className="bg-surface">Tutar (TRY)</option>
          </select>
          {form.discountType !== 'none' && (
            <input required type="number" min="0.01" step="0.01" placeholder="Değer" value={form.discountValue} onChange={(e) => setForm({ ...form, discountValue: e.target.value })} className="input-field" />
          )}
        </div>
        <input type="number" min="1" placeholder="Kullanım limiti (boş = sınırsız)" value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: e.target.value })} className="input-field" />
        <label className="block text-xs text-white/50">Başlangıç
          <input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} className="input-field mt-1" />
        </label>
        <label className="block text-xs text-white/50">Bitiş
          <input type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className="input-field mt-1" />
        </label>
        <label className="flex items-center gap-2 text-sm text-white/70">
          <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Aktif
        </label>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" className="btn-noir flex-1 !py-2.5">{editId ? 'Güncelle' : 'Oluştur'}</button>
          {editId && (
            <button type="button" onClick={() => { setEditId(null); setForm(emptyCode); }} className="btn-noir-outline !py-2.5">İptal</button>
          )}
        </div>
      </form>

      <div className="space-y-3">
        {codes.length === 0 && <p className="text-white/50">Henüz kod yok.</p>}
        {codes.map((c) => {
          const expired = c.expires_at && new Date(c.expires_at) < new Date();
          return (
            <div key={c.id} className="card flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
              <div>
                <p className="font-semibold text-paper">
                  {c.code}{' '}
                  <span className={`ml-2 text-xs ${c.is_active && !expired ? 'text-green-400' : 'text-white/40'}`}>
                    {expired ? 'Süresi doldu' : c.is_active ? 'Aktif' : 'Pasif'}
                  </span>
                </p>
                <p className="text-white/50">
                  {c.owner_name ? <span className="text-paper">{c.owner_name}</span> : 'Kimseye bağlı değil'} ·{' '}
                  {c.discount_type === 'none'
                    ? 'İndirimsiz'
                    : c.discount_type === 'percent'
                      ? `%${Number(c.discount_value)}`
                      : `${Number(c.discount_value)} TRY`}
                  {c.usage_limit ? ` · limit ${c.usage_limit}` : ''}
                  {c.expires_at && ` · ${new Date(c.expires_at).toLocaleDateString('tr-TR')} tarihine kadar`}
                </p>
              </div>
              <div className="flex gap-3">
                <button onClick={() => toggleUsers(c.id)} className="font-semibold text-accent-400 hover:text-accent-300">
                  {c.referred_count} kişi geldi {openCode === c.id ? '▴' : '▾'}
                </button>
                <button onClick={() => edit(c)} className="text-white/60 hover:text-white">Düzenle</button>
                <button onClick={() => remove(c.id)} className="text-white/40 hover:text-red-400">Sil</button>
              </div>
              {openCode === c.id && (
                <div className="w-full rounded-xl bg-white/[0.03] p-3">
                  {referred === null && <p className="text-white/40">Yükleniyor...</p>}
                  {referred?.length === 0 && <p className="text-white/40">Bu kodu henüz kimse girmedi.</p>}
                  {referred?.map((u) => (
                    <p key={u.id} className="flex justify-between gap-3 py-1">
                      <span className="truncate text-white/80">
                        {u.name} <span className="text-white/40">{u.email}</span>
                      </span>
                      <span className="shrink-0 text-white/30">{new Date(u.referred_at).toLocaleDateString('tr-TR')}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const emptyItem = {
  category: 'video',
  title: '',
  description: '',
  mediaType: 'video',
  mediaUrl: '',
  thumbnailUrl: '',
  sortOrder: '0',
  gallery: [] as string[],
};

// Kategori seçilince en olası medya türü önerilir (tasarımlar görsel, video edit video).
const defaultType = (category: string) => (category === 'video' ? 'video' : 'gallery');

// Kaydırmalı post için çoklu görsel: sırala, sil, ekle.
function GalleryEditor({ images, onChange, token }: { images: string[]; onChange: (v: string[]) => void; token: string | null }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function add(files: FileList | null) {
    if (!files || !token) return;
    setErr(null);
    setBusy(true);
    const added: string[] = [];
    for (const f of Array.from(files)) {
      if (!f.type.startsWith('image/')) continue;
      if (isCameraCapture(f)) {
        setErr(CAMERA_MESSAGE);
        continue;
      }
      try {
        added.push(await uploadImage(f, token, 2000));
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Görsel yüklenemedi.');
      }
    }
    onChange([...images, ...added].slice(0, 20));
    setBusy(false);
    if (input.current) input.current.value = '';
  }

  const move = (i: number, d: number) => {
    const next = [...images];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <div
      className="space-y-2"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        add(e.dataTransfer.files);
      }}
    >
      {images.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {images.map((src, i) => (
            <div key={src + i} className="group relative aspect-square overflow-hidden rounded-lg bg-black/40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" className="h-full w-full object-cover" />
              <span className="absolute left-1 top-1 rounded bg-black/70 px-1.5 text-[10px] text-white">{i + 1}</span>
              <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/70 px-1 text-xs text-white opacity-0 transition group-hover:opacity-100">
                <button type="button" onClick={() => move(i, -1)} aria-label="Sola">‹</button>
                <button type="button" onClick={() => onChange(images.filter((_, k) => k !== i))} className="hover:text-red-400">Sil</button>
                <button type="button" onClick={() => move(i, 1)} aria-label="Sağa">›</button>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-white/15 px-4 py-3 text-sm">
        <button type="button" disabled={busy || !token} onClick={() => input.current?.click()} className="btn-noir-outline !px-4 !py-2 disabled:opacity-50">
          {busy ? 'Yükleniyor...' : images.length ? 'Görsel ekle' : 'Görselleri yükle'}
        </button>
        <span className="text-white/40">Birden fazla seçebilir veya sürükleyebilirsiniz</span>
        <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => add(e.target.files)} />
      </div>
      {err && <p className="text-sm text-red-400">{err}</p>}
    </div>
  );
}

function PortfolioAdmin() {
  const { call, error } = useApi();
  const { token } = useAuth();
  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [form, setForm] = useState(emptyItem);
  const [editId, setEditId] = useState<number | null>(null);

  const load = useCallback(async () => {
    const d = await call<{ items: PortfolioItem[] }>('/api/portfolio');
    if (d) setItems(d.items);
  }, [call]);
  useEffect(() => {
    load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const ok = editId ? await call(`/api/portfolio/${editId}`, 'PUT', form) : await call('/api/portfolio', 'POST', form);
    if (ok) {
      setForm(emptyItem);
      setEditId(null);
      load();
    }
  }

  async function remove(id: number) {
    if (!confirm('Bu içerik silinsin mi?')) return;
    if (await call(`/api/portfolio/${id}`, 'DELETE')) load();
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[360px_1fr]">
      <form onSubmit={save} className="card h-fit space-y-3 p-6">
        <p className="font-display font-semibold text-paper">{editId ? 'İçeriği Düzenle' : 'Yeni İçerik'}</p>
        <select
          value={form.category}
          onChange={(e) => {
            const category = e.target.value;
            // Henüz medya eklenmediyse türü kategoriye göre öner.
            setForm((f) => (f.mediaUrl || f.gallery.length ? { ...f, category } : { ...f, category, mediaType: defaultType(category) }));
          }}
          className="input-field"
        >
          {portfolioCategories.map((c) => (
            <option key={c.value} value={c.value} className="bg-surface">{c.label}</option>
          ))}
        </select>
        <input required placeholder="Başlık" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input-field" />
        <textarea rows={3} placeholder="Açıklama" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="input-field resize-none" />
        <select value={form.mediaType} onChange={(e) => setForm({ ...form, mediaType: e.target.value })} className="input-field">
          <option value="gallery" className="bg-surface">Kaydırmalı görseller (1 veya daha fazla)</option>
          <option value="instagram" className="bg-surface">Instagram gönderisi / Reels bağlantısı</option>
          <option value="video" className="bg-surface">Video (YouTube, Vimeo veya .mp4)</option>
          <option value="image" className="bg-surface">Tek görsel</option>
        </select>
        {form.mediaType === 'gallery' && (
          <GalleryEditor images={form.gallery} onChange={(g) => setForm((f) => ({ ...f, gallery: g }))} token={token} />
        )}
        {form.mediaType === 'image' && (
          <div className="space-y-2">
            {form.mediaUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={form.mediaUrl} alt="" className="max-h-40 w-full rounded-lg object-cover" />
            )}
            <ImageUpload value={form.mediaUrl} onChange={(u) => setForm((f) => ({ ...f, mediaUrl: u }))} token={token} label="Görsel" maxSize={2400} />
          </div>
        )}
        {(form.mediaType === 'video' || form.mediaType === 'instagram') && (
          <input
            required
            type="url"
            placeholder={form.mediaType === 'instagram' ? 'https://www.instagram.com/p/...' : 'Video bağlantısı (YouTube, Vimeo veya .mp4)'}
            value={form.mediaUrl}
            onChange={(e) => {
              const v = e.target.value;
              // Instagram bağlantısı yapıştırılırsa türü otomatik Instagram yap.
              setForm((f) => ({ ...f, mediaUrl: v, mediaType: isInstagram(v) ? 'instagram' : f.mediaType }));
            }}
            className="input-field"
          />
        )}
        {form.mediaType === 'instagram' && (
          <p className="text-xs text-white/40">Kaydırmalı post ziyaretçiye Instagram görünümüyle, kaydırılabilir şekilde açılır. Kartta güzel görünmesi için aşağıdan kapak ekleyin.</p>
        )}
        <div className="space-y-2">
          <p className="text-xs text-white/40">Kapak görseli (isteğe bağlı)</p>
          {form.thumbnailUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={form.thumbnailUrl} alt="" className="max-h-32 w-full rounded-lg object-cover" />
          )}
          <ImageUpload value={form.thumbnailUrl} onChange={(u) => setForm((f) => ({ ...f, thumbnailUrl: u }))} token={token} label="Kapak" maxSize={1600} />
        </div>
        <p className="text-xs text-white/40">Sıra (küçük sayı önce gösterilir)</p>
        <input type="number" placeholder="Sıra" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} className="input-field" />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" className="btn-noir flex-1 !py-2.5">{editId ? 'Güncelle' : 'Ekle'}</button>
          {editId && (
            <button type="button" onClick={() => { setEditId(null); setForm(emptyItem); }} className="btn-noir-outline !py-2.5">İptal</button>
          )}
        </div>
      </form>

      <div className="space-y-3">
        {items.length === 0 && <p className="text-white/50">Henüz içerik yok.</p>}
        {items.map((i) => (
          <div key={i.id} className="card flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <div className="min-w-0">
              <p className="font-semibold text-paper">{i.title}</p>
              <p className="truncate text-white/50">
                {portfolioCategories.find((c) => c.value === i.category)?.label} · {mediaTypeLabel[effectiveType(i)]}
                {i.media_type === 'gallery' && ` (${i.gallery.length})`}
              </p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => {
                  setEditId(i.id);
                  setForm({
                    category: i.category,
                    title: i.title,
                    description: i.description,
                    mediaType: effectiveType(i),
                    mediaUrl: i.media_url,
                    thumbnailUrl: i.thumbnail_url || '',
                    sortOrder: String(i.sort_order),
                    gallery: i.gallery || [],
                  });
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="text-white/60 hover:text-white"
              >
                Düzenle
              </button>
              <button onClick={() => remove(i.id)} className="text-white/40 hover:text-red-400">Sil</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function UsersAdmin() {
  const { call, error } = useApi();
  const [q, setQ] = useState('');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [profileId, setProfileId] = useState<number | null>(null);
  const closeProfile = useCallback(() => setProfileId(null), []);

  const search = useCallback(async (term: string) => {
    const d = await call<{ users: AdminUser[] }>(`/api/profiles/admin/users?q=${encodeURIComponent(term)}`);
    if (d) setUsers(d.users);
  }, [call]);
  useEffect(() => {
    search('');
  }, [search]);

  async function update(u: AdminUser, patch: Partial<AdminUser>) {
    const next = { ...u, ...patch };
    const d = await call<{ user: AdminUser }>(`/api/profiles/admin/users/${u.id}`, 'PUT', {
      role: next.role,
      isReference: next.is_reference,
    });
    if (d) setUsers((list) => list.map((x) => (x.id === u.id ? { ...x, ...d.user } : x)));
  }

  return (
    <div>
      <form onSubmit={(e) => { e.preventDefault(); search(q); }} className="flex max-w-md gap-2">
        <input placeholder="Ad, e-posta veya kod ara" value={q} onChange={(e) => setQ(e.target.value)} className="input-field !py-2.5" />
        <button className="btn-noir !px-5 !py-2.5">Ara</button>
      </form>
      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
      <UserProfileModal userId={profileId} onClose={closeProfile} />
      <div className="mt-6 space-y-3">
        {users.map((u) => (
          <div key={u.id} className="card flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <button onClick={() => setProfileId(u.id)} className="min-w-0 text-left" title="Profili gör">
              <p className="font-semibold text-paper hover:underline">{u.name}</p>
              <p className="truncate text-white/50">{u.email}</p>
              {u.referred_code && (
                <p className="mt-0.5 text-xs text-accent-400">
                  Kod: {u.referred_code}{u.referred_by ? ` · ${u.referred_by} aracılığıyla geldi` : ''}
                </p>
              )}
            </button>
            <div className="flex items-center gap-4">
              {isAdminRole(u.role) ? (
                <span className="text-white/60">{roleLabel[u.role]}</span>
              ) : (
                <select value={u.role} onChange={(e) => update(u, { role: e.target.value })} className="input-field !w-auto !py-2">
                  <option value="member" className="bg-surface">Üye</option>
                  <option value="influencer" className="bg-surface">Influencer</option>
                </select>
              )}
              <label className="flex items-center gap-2 text-white/70">
                <input type="checkbox" checked={u.is_reference} onChange={(e) => update(u, { is_reference: e.target.checked })} />
                Referans
              </label>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

type AdminRow = { id: number; name: string; email: string; role: string };
type RoleChange = { created_at: string; old_role: string; new_role: string; target_email: string; by_email: string | null };

// Yalnızca Super Admin görür; sunucu da tüm uçlarda super_admin rolünü doğrular.
function AdminsAdmin({ selfId }: { selfId: number }) {
  const { call, error } = useApi();
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [log, setLog] = useState<RoleChange[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'super_admin'>('admin');

  const load = useCallback(async () => {
    const d = await call<{ admins: AdminRow[]; log: RoleChange[] }>('/api/profiles/admin/admins');
    if (d) {
      setAdmins(d.admins);
      setLog(d.log);
    }
  }, [call]);
  useEffect(() => {
    load();
  }, [load]);

  async function setAdminRole(targetEmail: string, newRole: string) {
    if (newRole === 'member' && !confirm(`${targetEmail} hesabının yönetici yetkisi kaldırılsın mı?`)) return;
    const d = await call('/api/profiles/admin/admins', 'PUT', { email: targetEmail, role: newRole });
    if (d) {
      setEmail('');
      load();
    }
  }

  return (
    <div>
      <form
        onSubmit={(e) => { e.preventDefault(); if (email.trim()) setAdminRole(email.trim(), role); }}
        className="flex max-w-xl flex-wrap gap-2"
      >
        <input type="email" required placeholder="Kayıtlı e-posta adresi" value={email} onChange={(e) => setEmail(e.target.value)} className="input-field !py-2.5 flex-1" />
        <select value={role} onChange={(e) => setRole(e.target.value as 'admin' | 'super_admin')} className="input-field !w-auto !py-2.5">
          <option value="admin" className="bg-surface">Admin</option>
          <option value="super_admin" className="bg-surface">Super Admin</option>
        </select>
        <button className="btn-noir !px-5 !py-2.5">Yetki Ver</button>
      </form>
      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

      <div className="mt-6 space-y-3">
        {admins.map((a) => (
          <div key={a.id} className="card flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
            <div className="min-w-0">
              <p className="truncate font-semibold text-paper">{a.email}</p>
              <p className="text-white/50">{a.name} · {roleLabel[a.role]} · Aktif</p>
            </div>
            {a.id === selfId ? (
              <span className="text-white/40">Siz</span>
            ) : (
              <div className="flex items-center gap-3">
                <button onClick={() => setAdminRole(a.email, a.role === 'admin' ? 'super_admin' : 'admin')} className="text-white/60 hover:text-white">
                  {a.role === 'admin' ? 'Super Admin yap' : 'Admin yap'}
                </button>
                <button onClick={() => setAdminRole(a.email, 'member')} className="text-red-400 hover:text-red-300">
                  Yetkiyi Kaldır
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      <h2 className="font-display mt-12 text-xl font-semibold text-paper">Yetki Değişiklikleri</h2>
      <div className="mt-4 space-y-2 text-sm text-white/60">
        {log.length === 0 && <p>Henüz kayıt yok.</p>}
        {log.map((l, i) => (
          <p key={i}>
            {new Date(l.created_at).toLocaleString('tr-TR')} — <b className="text-paper">{l.target_email}</b>:{' '}
            {roleLabel[l.old_role] || l.old_role} → {roleLabel[l.new_role] || l.new_role} ({l.by_email || 'kurulum betiği'})
          </p>
        ))}
      </div>
    </div>
  );
}
