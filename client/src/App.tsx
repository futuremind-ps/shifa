import { useCallback, useEffect, useState } from 'react';
import { api, post, put, patch, del, getToken, setToken, downloadCsv, fmtMoney, toMinor } from './api';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = Record<string, any>;
const today = () => new Date().toISOString().slice(0, 10);

function useRoute(): string {
  const [route, setRoute] = useState(location.hash.replace(/^#/, '') || '/');
  useEffect(() => {
    const on = () => setRoute(location.hash.replace(/^#/, '') || '/');
    addEventListener('hashchange', on); return () => removeEventListener('hashchange', on);
  }, []);
  return route;
}
const go = (r: string) => { location.hash = r; };

let toastFn: (msg: string, bad?: boolean) => void = () => undefined;
function Toasts() {
  const [items, setItems] = useState<{ id: number; msg: string; bad?: boolean }[]>([]);
  useEffect(() => {
    toastFn = (msg, bad) => {
      const id = Date.now() + Math.random();
      setItems((x) => [...x, { id, msg, bad }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 4200);
    };
  }, []);
  return <div className="toasts">{items.map((i) => <div key={i.id} className={'toast' + (i.bad ? ' bad' : '')}>{i.msg}</div>)}</div>;
}
const toast = (m: string) => toastFn(m);
const toastErr = (e: unknown) => toastFn(e instanceof Error ? e.message : 'حدث خطأ', true);

function LevelBadge({ level, children }: { level: string; children: React.ReactNode }) {
  const cls = level === 'alert' || level === 'critical' || level === 'high' && children ? 'b-alert' : '';
  const map: Record<string, string> = { normal: 'b-ok', warn: 'b-warn', alert: 'b-alert', critical: 'b-alert', low: 'b-warn', high: 'b-warn' };
  return <span className={'badge ' + (map[level] || cls || 'b-muted')}>{children}</span>;
}
function AllergyBanner({ allergies }: { allergies: string[] }) {
  if (!allergies?.length) return null;
  return <div className="allergy-banner">⚠ حساسية مسجلة: {allergies.join('، ')} — تحقق قبل أي وصف</div>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}
const Disclaimer = () => (
  <div className="disclaimer">
    <strong>تنبيه مهم:</strong> شفاء أداة لتوثيق الملفات الطبية وتنظيمها فقط — ليست ذكاءً تشخيصيًا
    ولا تغني عن حكم الطبيب. تنبيهات الحساسية والتداخلات والفحوصات مبنية على قوائم مرجعية محدودة
    غير شاملة، ومسؤولية القرار الطبي تقع على الطبيب المعالج دائمًا.
  </div>
);

export default function App() {
  const route = useRoute();
  const [clinic, setClinic] = useState<Any | null>(null);
  const [catalog, setCatalog] = useState<Any>({ conditions: [], labTests: [], frequencies: {} });
  const [loading, setLoading] = useState(true);

  useEffect(() => { api('/catalog').then(setCatalog).catch(() => undefined); }, []);
  const loadMe = useCallback(async () => {
    if (!getToken()) { setClinic(null); setLoading(false); return; }
    try { const r = await api<Any>('/me'); setClinic(r.clinic); }
    catch { setToken(''); setClinic(null); }
    setLoading(false);
  }, []);
  useEffect(() => { loadMe(); }, [loadMe]);

  if (route.startsWith('/portal/')) return <><Toasts /><Portal slug={route.split('/')[2] || ''} /></>;
  if (loading) return <div className="center-page">جارٍ التحميل…</div>;
  if (!clinic) {
    if (route === '/login') return <><Toasts /><Auth mode="login" onDone={(c) => { setClinic(c); go('/app'); }} /></>;
    if (route === '/register') return <><Toasts /><Auth mode="register" onDone={(c) => { setClinic(c); go('/app'); }} /></>;
    return <><Toasts /><Landing /></>;
  }
  return (
    <div className="shell">
      <Toasts />
      <aside className="sidebar no-print">
        <div className="brand"><span className="brand-mark">✚</span><div><strong>شفاء</strong><small>{clinic.name}</small></div></div>
        <nav>
          {[['/app', '🏠 لوحة اليوم'], ['/patients', '🗂 ملفات المرضى'], ['/prescriptions', '💊 الوصفات'],
            ['/labs', '🧪 الفحوصات'], ['/followups', '🔔 المتابعات'], ['/reports', '📊 التقارير'],
            ['/settings', '⚙ الإعدادات']].map(([r, label]) => (
            <a key={r} href={'#' + r} className={route === r || (r === '/patients' && route.startsWith('/patient')) ? 'active' : ''}>{label}</a>
          ))}
        </nav>
        <div className="side-foot">
          <div className="muted small">بوابة المرضى:<br /><code>#/portal/{clinic.slug}</code></div>
          <button className="btn ghost" onClick={() => { setToken(''); setClinic(null); go('/'); }}>تسجيل الخروج</button>
        </div>
      </aside>
      <main className="main">
        {route === '/app' && <Dashboard clinic={clinic} />}
        {route === '/patients' && <Patients catalog={catalog} />}
        {route.startsWith('/patient/') && <PatientDetail id={route.split('/')[2]} catalog={catalog} clinic={clinic} />}
        {route.startsWith('/visit/') && <NewVisit patientId={route.split('/')[2]} catalog={catalog} />}
        {route === '/prescriptions' && <Prescriptions />}
        {route.startsWith('/rx/') && <RxPrint id={route.split('/')[2]} />}
        {route === '/labs' && <Labs catalog={catalog} />}
        {route === '/followups' && <Followups />}
        {route === '/reports' && <Reports />}
        {route === '/settings' && <Settings clinic={clinic} onClinic={setClinic} />}
        {!['/app', '/patients', '/prescriptions', '/labs', '/followups', '/reports', '/settings'].includes(route)
          && !route.startsWith('/patient/') && !route.startsWith('/visit/') && !route.startsWith('/rx/')
          && <Dashboard clinic={clinic} />}
      </main>
    </div>
  );
}

function Landing() {
  return (
    <div className="landing">
      <header className="landing-nav"><span className="brand-mark">✚</span><strong>شفاء · Shifa</strong>
        <span className="spacer" /><a href="#/login">دخول</a><a className="btn" href="#/register">أنشئ عيادتك</a></header>
      <section className="hero">
        <h1>ملفات مرضاك، وصفاتك ومتابعاتك —<br />منظمة بهدوء، بالعربية أولًا</h1>
        <p>ودّع الملفات الورقية: ملف مريض كامل مع شريط حساسية واضح، زيارات SOAP، علامات حيوية
          بتنبيهات فورية، وصفات عربية قابلة للطباعة مع فحص حساسية وتداخلات، فحوصات بحدود مرجعية،
          ومتابعات لا تضيع.</p>
        <div className="hero-cta"><a className="btn big" href="#/register">ابدأ مجانًا — مفتوح المصدر</a>
          <a className="btn big ghost" href="#/portal/shifa">جرّب بوابة المريض</a></div>
        <p className="muted">حساب تجريبي: <code>demo@shifa.app</code> / <code>demo1234</code> (بيانات خيالية) ·
          بوابة المريض: هاتف <code>0599100001</code> ورمز <code>SH-DEMO01</code></p>
      </section>
      <section className="features">
        {[['🗂', 'ملف مريض كامل', 'حساسية بارزة، أمراض مزمنة، أدوية دائمة، بطاقة QR، وخط زمني لكل زيارة ووصفة وفحص.'],
          ['🩺', 'علامات حيوية ذكية', 'ضغط وكتلة جسم وحرارة وأكسجين وسكر — تنبيهات فورية مع مراعاة عمر الطفل.'],
          ['💊', 'وصفات عربية آمنة', 'تعليمات جرعة بالعربية، كمية كلية وتاريخ إعادة صرف، وتحذير حساسية/تداخل قبل الحفظ.'],
          ['🧪', 'فحوصات بحدود مرجعية', 'أعلام منخفض/مرتفع/حرج حسب الجنس والعمر، مع اتجاه التغيّر عبر الزمن.'],
          ['🔔', 'متابعات لا تضيع', 'مواعيد تلقائية للأمراض المزمنة، قائمة متأخرات، وتذكيرات مسجلة.'],
          ['🔐', 'خصوصية أولًا', 'استضافة ذاتية، عزل كامل بين العيادات، هوية مقنّعة، وسجل تدقيق لكل إجراء.'],
        ].map(([icon, title, text]) => (
          <div className="feature" key={title}><div className="f-icon">{icon}</div><h3>{title}</h3><p>{text}</p></div>
        ))}
      </section>
      <Disclaimer />
      <footer className="landing-foot">شفاء — مشروع مفتوح المصدر من FutureMind Technologies · رخصة MIT</footer>
    </div>
  );
}

function Auth({ mode, onDone }: { mode: 'login' | 'register'; onDone: (c: Any) => void }) {
  const [form, setForm] = useState<Any>({});
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      const r = await post<Any>('/auth/' + mode, form);
      setToken(r.token); onDone(r.clinic);
    } catch (err) { toastErr(err); } finally { setBusy(false); }
  };
  return (
    <div className="center-page">
      <form className="card auth-card" onSubmit={submit}>
        <div className="brand center"><span className="brand-mark">✚</span><strong>شفاء · Shifa</strong></div>
        <h2>{mode === 'login' ? 'دخول العيادة' : 'إنشاء حساب عيادة'}</h2>
        {mode === 'register' && <>
          <Field label="اسم العيادة"><input required value={form.clinicName || ''} onChange={set('clinicName')} placeholder="عيادة الشفاء" /></Field>
          <Field label="اسم الطبيب الرئيسي"><input value={form.doctorName || ''} onChange={set('doctorName')} placeholder="د. …" /></Field>
          <Field label="المدينة"><input value={form.city || ''} onChange={set('city')} /></Field>
        </>}
        <Field label="البريد الإلكتروني"><input required type="email" dir="ltr" value={form.email || ''} onChange={set('email')} /></Field>
        <Field label="كلمة المرور"><input required type="password" dir="ltr" value={form.password || ''} onChange={set('password')} /></Field>
        <button className="btn big full" disabled={busy}>{busy ? 'جارٍ…' : mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
        {mode === 'login'
          ? <p className="muted center">تجريبي: demo@shifa.app / demo1234 · <a href="#/register">حساب جديد</a></p>
          : <p className="muted center">لديك حساب؟ <a href="#/login">دخول</a></p>}
      </form>
    </div>
  );
}

function Dashboard({ clinic }: { clinic: Any }) {
  const [d, setD] = useState<Any | null>(null);
  useEffect(() => { api<Any>('/dashboard').then(setD).catch(toastErr); }, []);
  if (!d) return <p className="muted">جارٍ التحميل…</p>;
  return (
    <div>
      <h1>لوحة اليوم — {clinic.name}</h1>
      <div className="kpis">
        <div className="kpi"><strong>{d.patients}</strong><span>مريض نشط</span></div>
        <div className="kpi"><strong>{d.visitsToday.length}</strong><span>زيارة اليوم</span></div>
        <div className="kpi warn"><strong>{d.overdueFollowups.length}</strong><span>متابعة متأخرة</span></div>
        <div className="kpi"><strong>{d.dueSoonFollowups.length}</strong><span>متابعة هذا الأسبوع</span></div>
        <div className="kpi"><strong>{d.withAllergies}</strong><span>لديهم حساسية مسجلة</span></div>
        <div className="kpi"><strong>{fmtMoney(d.paidThisMonthMinor, clinic.currency)}</strong><span>محصّل هذا الشهر</span></div>
      </div>
      <div className="grid2">
        <section className="card"><h2>زيارات اليوم</h2>
          {d.visitsToday.length === 0 && <p className="muted">لا زيارات اليوم بعد.</p>}
          {d.visitsToday.map((v: Any) => (
            <div className="row" key={v.id}>
              <a href={'#/patient/' + v.patient_id}>{v.patient_name}</a>
              <span className="muted">{v.diagnosisLabel || v.complaint}</span>
              <span>{v.vitalFlags.filter((f: Any) => f.level !== 'normal').map((f: Any) =>
                <LevelBadge key={f.key} level={f.level}>{f.labelAr} {f.value}</LevelBadge>)}</span>
            </div>))}
        </section>
        <section className="card"><h2>متابعات تحتاج انتباهًا</h2>
          {[...d.overdueFollowups, ...d.dueSoonFollowups].length === 0 && <p className="muted">كل المتابعات على الموعد 🎉</p>}
          {[...d.overdueFollowups, ...d.dueSoonFollowups].map((f: Any) => (
            <div className="row" key={f.id}><a href={'#/patient/' + f.patient_id}>{f.patient_name}</a>
              <span className="muted">{f.reason}</span>
              <LevelBadge level={f.statusInfo.status === 'overdue' ? 'alert' : 'warn'}>{f.statusInfo.labelAr}</LevelBadge></div>))}
          <a className="btn ghost small" href="#/followups">كل المتابعات</a>
        </section>
        <section className="card"><h2>فحوصات غير طبيعية حديثة</h2>
          {d.abnormalLabs.length === 0 && <p className="muted">لا نتائج شاذة حديثة.</p>}
          {d.abnormalLabs.slice(0, 8).map((l: Any) => (
            <div className="row" key={l.id}><a href={'#/patient/' + l.patient_id}>{l.patient_name}</a>
              <span>{l.labelAr}: <strong dir="ltr">{l.value}</strong> {l.unit}</span>
              <LevelBadge level={l.flag.level}>{l.flag.level === 'critical' ? 'حرج' : l.flag.level === 'high' ? 'مرتفع' : 'منخفض'}</LevelBadge></div>))}
        </section>
        <section className="card"><h2>الأمراض المزمنة في العيادة</h2>
          {d.chronic.length === 0 && <p className="muted">لا حالات مزمنة مسجلة.</p>}
          {d.chronic.map((c: Any) => (
            <div className="row" key={c.code}><span>{c.labelAr}</span>
              <span className="bar"><i style={{ width: Math.min(100, c.count * 14) + '%' }} /></span><strong>{c.count}</strong></div>))}
        </section>
      </div>
      <Disclaimer />
    </div>
  );
}

function Patients({ catalog }: { catalog: Any }) {
  const [patients, setPatients] = useState<Any[]>([]);
  const [q, setQ] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<Any>({ sex: 'male', chronic: [] });
  const load = useCallback(() => {
    api<Any>('/patients?q=' + encodeURIComponent(q)).then((r) => setPatients(r.patients)).catch(toastErr);
  }, [q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });
  const toggleChronic = (codeKey: string) => setForm({ ...form,
    chronic: form.chronic.includes(codeKey) ? form.chronic.filter((c: string) => c !== codeKey) : [...form.chronic, codeKey] });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await post<Any>('/patients', form);
      toast('أُنشئ ملف المريض ' + r.patient.code); setShowForm(false); setForm({ sex: 'male', chronic: [] }); load();
      go('/patient/' + r.patient.id);
    } catch (err) { toastErr(err); }
  };
  return (
    <div>
      <div className="page-head"><h1>ملفات المرضى</h1><span className="spacer" />
        <input className="search" placeholder="ابحث بالاسم أو الهاتف أو الرمز…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" onClick={() => setShowForm(!showForm)}>+ مريض جديد</button></div>
      {showForm && (
        <form className="card form-grid" onSubmit={submit}>
          <Field label="الاسم الكامل *"><input required value={form.name || ''} onChange={set('name')} /></Field>
          <Field label="الهاتف"><input dir="ltr" value={form.phone || ''} onChange={set('phone')} placeholder="0599…" /></Field>
          <Field label="تاريخ الميلاد"><input type="date" value={form.dob || ''} onChange={set('dob')} /></Field>
          <Field label="الجنس"><select value={form.sex} onChange={set('sex')}><option value="male">ذكر</option><option value="female">أنثى</option></select></Field>
          <Field label="زمرة الدم"><select value={form.bloodType || ''} onChange={set('bloodType')}>
            <option value="">غير معروفة</option>{['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((b) => <option key={b}>{b}</option>)}</select></Field>
          <Field label="رقم الهوية (يُحفظ آخر ٤ فقط)"><input dir="ltr" value={form.nationalId || ''} onChange={set('nationalId')} /></Field>
          <Field label="حساسية (افصل بفاصلة)"><input value={form.allergies || ''} onChange={set('allergies')} placeholder="بنسلين، سلفا" /></Field>
          <Field label="أدوية دائمة (افصل بفاصلة)"><input value={form.chronicMeds || ''} onChange={set('chronicMeds')} placeholder="Metformin 850mg" /></Field>
          <div className="field full"><span>أمراض مزمنة</span>
            <div className="chips">{catalog.conditions.filter((c: Any) => c.chronic).map((c: Any) => (
              <button type="button" key={c.code} className={'chip' + (form.chronic.includes(c.code) ? ' on' : '')}
                onClick={() => toggleChronic(c.code)}>{c.labelAr}</button>))}</div></div>
          <Field label="ملاحظات"><input value={form.notes || ''} onChange={set('notes')} /></Field>
          <button className="btn">حفظ الملف</button>
        </form>)}
      <div className="card table-wrap"><table>
        <thead><tr><th>المريض</th><th>الرمز</th><th>العمر</th><th>الهاتف</th><th>مزمن</th><th>آخر زيارة</th><th></th></tr></thead>
        <tbody>{patients.map((p) => (
          <tr key={p.id}>
            <td><a href={'#/patient/' + p.id}><strong>{p.name}</strong></a>
              {p.allergies.length > 0 && <span className="allergy-dot" title={'حساسية: ' + p.allergies.join('، ')}> ⚠</span>}
              {p.pediatric && <span className="badge b-muted">طفل</span>}</td>
            <td dir="ltr">{p.code}</td><td>{p.ageLabel}</td><td dir="ltr">{p.phone}</td>
            <td>{p.chronicLabels.join('، ') || '—'}</td><td>{p.lastVisit || '—'}</td>
            <td><a className="btn ghost small" href={'#/visit/' + p.id}>زيارة جديدة</a></td>
          </tr>))}
          {patients.length === 0 && <tr><td colSpan={7} className="muted center">لا مرضى مطابقين</td></tr>}
        </tbody></table></div>
    </div>
  );
}

function PatientDetail({ id, catalog, clinic }: { id: string; catalog: Any; clinic: Any }) {
  const [data, setData] = useState<Any | null>(null);
  const [tab, setTab] = useState('timeline');
  const load = useCallback(() => { api<Any>('/patients/' + id).then(setData).catch(toastErr); }, [id]);
  useEffect(load, [load]);
  if (!data) return <p className="muted">جارٍ التحميل…</p>;
  const p = data.patient;
  return (
    <div>
      <div className="page-head"><div>
        <h1>{p.name} {p.pediatric && <span className="badge b-muted">طفل</span>}</h1>
        <p className="muted">{p.code} · {p.ageLabel} · {p.sex === 'female' ? 'أنثى' : 'ذكر'}
          {p.blood_type ? ` · زمرة ${p.blood_type}` : ''} · <span dir="ltr">{p.phone}</span>
          {p.idMasked ? ` · هوية ${p.idMasked}` : ''}</p>
        {p.chronicLabels.length > 0 && <p>مزمن: {p.chronicLabels.map((c: string) => <span key={c} className="badge b-warn">{c}</span>)}</p>}
        {p.chronicMeds.length > 0 && <p className="muted">أدوية دائمة: {p.chronicMeds.join('، ')}</p>}
      </div><span className="spacer" />
        <div className="patient-card no-print">
          {data.cardQr && <img src={data.cardQr} alt="QR بطاقة المريض" width={86} height={86} />}
          <div><strong>{clinic.name}</strong><br />{p.name}<br /><code>{p.code}</code><br />
            <button className="btn ghost small" onClick={() => print()}>طباعة البطاقة</button></div>
        </div>
        <a className="btn" href={'#/visit/' + p.id}>+ زيارة جديدة</a></div>
      <AllergyBanner allergies={p.allergies} />
      <div className="tabs no-print">
        {[['timeline', 'الخط الزمني'], ['rx', 'الوصفات'], ['labs', 'الفحوصات'], ['followups', 'المتابعات'], ['edit', 'تعديل الملف']]
          .map(([k, label]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {tab === 'timeline' && <div className="card">
        {data.visits.length === 0 && <p className="muted">لا زيارات بعد.</p>}
        {data.visits.map((v: Any) => (
          <article className="visit" key={v.id}>
            <header><strong>{v.visit_date}</strong><span>{v.diagnosisLabel || v.complaint}</span>
              <span className="muted">{v.doctor_name || ''}</span><span className="spacer" />
              <span className="muted">{fmtMoney(v.fee_minor, clinic.currency)}</span></header>
            {v.complaint && <p><b>الشكوى:</b> {v.complaint}</p>}
            <div className="vitals">{v.vitalFlags.map((f: Any) =>
              <span key={f.key} className={'vital ' + f.level}>{f.labelAr}: <b dir="ltr">{f.value}</b> — {f.messageAr}</span>)}</div>
            {v.subjective && <p><b>S:</b> {v.subjective}</p>}
            {v.objective && <p><b>O:</b> {v.objective}</p>}
            {v.assessment && <p><b>A:</b> {v.assessment}</p>}
            {v.plan && <p><b>P:</b> {v.plan}</p>}
          </article>))}
      </div>}
      {tab === 'rx' && <RxList prescriptions={data.prescriptions} />}
      {tab === 'labs' && <PatientLabs patient={p} labs={data.labs} catalog={catalog} reload={load} />}
      {tab === 'followups' && <FollowupList followups={data.followups} reload={load} />}
      {tab === 'edit' && <PatientEdit patient={p} catalog={catalog} reload={load} />}
    </div>
  );
}

function RxList({ prescriptions }: { prescriptions: Any[] }) {
  if (!prescriptions.length) return <div className="card muted">لا وصفات بعد.</div>;
  return <div className="card">{prescriptions.map((r) => (
    <article className="visit" key={r.id}>
      <header><strong>{r.rx_date}</strong><span dir="ltr">{r.code}</span>
        <span className="muted">{r.doctor_name || ''}</span><span className="spacer" />
        <span className="badge b-muted">{r.status === 'active' ? 'سارية' : r.status === 'completed' ? 'منتهية' : 'ملغاة'}</span>
        <a className="btn ghost small" href={'#/rx/' + r.id}>طباعة</a></header>
      <ul>{r.items.map((i: Any) => <li key={i.id}><b dir="ltr">{i.drug_name} {i.strength}</b> — {i.instructions_ar}
        {i.total_qty ? ` (الكمية ${i.total_qty})` : ''}</li>)}</ul>
      {r.warnings?.length > 0 && <p className="warn-text">⚠ {r.warnings.map((w: Any) => w.messageAr).join('؛ ')}
        {r.override_reason ? ` — سبب التجاوز: ${r.override_reason}` : ''}</p>}
    </article>))}</div>;
}

function PatientLabs({ patient, labs, catalog, reload }: { patient: Any; labs: Any[]; catalog: Any; reload: () => void }) {
  const [form, setForm] = useState<Any>({ testCode: 'hba1c', takenDate: today() });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await post('/labs', { ...form, patientId: patient.id, value: parseFloat(form.value) }); toast('سُجلت النتيجة'); reload(); }
    catch (err) { toastErr(err); }
  };
  const byTest = new Map<string, Any[]>();
  for (const l of [...labs].reverse()) byTest.set(l.test_code, [...(byTest.get(l.test_code) || []), l]);
  return (
    <div>
      <form className="card form-grid" onSubmit={submit}>
        <Field label="الفحص"><select value={form.testCode} onChange={(e) => setForm({ ...form, testCode: e.target.value })}>
          {catalog.labTests.map((t: Any) => <option key={t.code} value={t.code}>{t.labelAr} ({t.unit})</option>)}</select></Field>
        <Field label="القيمة"><input required type="number" step="any" dir="ltr" value={form.value || ''}
          onChange={(e) => setForm({ ...form, value: e.target.value })} /></Field>
        <Field label="التاريخ"><input type="date" value={form.takenDate} onChange={(e) => setForm({ ...form, takenDate: e.target.value })} /></Field>
        <button className="btn">تسجيل نتيجة</button>
      </form>
      {[...byTest.entries()].map(([testCode, series]) => {
        const last = series[series.length - 1];
        const max = Math.max(...series.map((s) => s.value), last.flag.range?.[1] || 0) * 1.15;
        return (
          <section className="card" key={testCode}>
            <h3>{last.labelAr} <span className="muted">({last.unit}) — الطبيعي {last.flag.range ? `${last.flag.range[0]}–${last.flag.range[1]}` : '—'}</span></h3>
            <div className="lab-chart">{series.map((s) => (
              <div className="lab-bar" key={s.id} title={`${s.taken_date}: ${s.value}`}>
                <i className={s.flag.level} style={{ height: Math.max(6, (s.value / max) * 90) + 'px' }} />
                <small dir="ltr">{s.value}</small><small>{s.taken_date.slice(5)}</small>
              </div>))}</div>
            <p>{last.flag.messageAr} <LevelBadge level={last.flag.level}>{last.flag.level}</LevelBadge></p>
          </section>);
      })}
      {labs.length === 0 && <div className="card muted">لا فحوصات مسجلة.</div>}
    </div>
  );
}

function FollowupList({ followups, reload }: { followups: Any[]; reload: () => void }) {
  const [dates, setDates] = useState<Any>({});
  const act = async (id: number, action: string) => {
    try { await patch('/followups/' + id, { action, dueDate: dates[id] }); toast('تم'); reload(); }
    catch (err) { toastErr(err); }
  };
  if (!followups.length) return <div className="card muted">لا متابعات.</div>;
  return <div className="card">{followups.map((f) => (
    <div className="row" key={f.id}>
      <strong>{f.due_date}</strong><span>{f.reason}</span>
      {f.patient_name && <a href={'#/patient/' + f.patient_id}>{f.patient_name}</a>}
      <span className="spacer" />
      {f.status === 'pending'
        ? <><LevelBadge level={f.statusInfo.status === 'overdue' ? 'alert' : f.statusInfo.status === 'due-soon' ? 'warn' : 'normal'}>{f.statusInfo.labelAr}</LevelBadge>
          <input type="date" value={dates[f.id] || ''} onChange={(e) => setDates({ ...dates, [f.id]: e.target.value })} />
          <button className="btn ghost small" onClick={() => act(f.id, 'reschedule')}>إعادة جدولة</button>
          <button className="btn small" onClick={() => act(f.id, 'complete')}>أُنجزت</button>
          <button className="btn ghost small danger" onClick={() => act(f.id, 'cancel')}>إلغاء</button></>
        : <span className="badge b-muted">{f.status === 'done' ? 'منجزة ' + (f.completed_date || '') : 'ملغاة'}</span>}
    </div>))}</div>;
}

function PatientEdit({ patient, catalog, reload }: { patient: Any; catalog: Any; reload: () => void }) {
  const [form, setForm] = useState<Any>({ ...patient, allergies: patient.allergies.join('، '),
    chronicMeds: patient.chronicMeds.join('، '), chronic: patient.chronic });
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const toggle = (c: string) => setForm({ ...form, chronic: form.chronic.includes(c) ? form.chronic.filter((x: string) => x !== c) : [...form.chronic, c] });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await put('/patients/' + patient.id, form); toast('حُفظ الملف'); reload(); } catch (err) { toastErr(err); }
  };
  return (
    <form className="card form-grid" onSubmit={submit}>
      <Field label="الاسم"><input value={form.name} onChange={set('name')} /></Field>
      <Field label="الهاتف"><input dir="ltr" value={form.phone} onChange={set('phone')} /></Field>
      <Field label="تاريخ الميلاد"><input type="date" value={form.dob || ''} onChange={set('dob')} /></Field>
      <Field label="الجنس"><select value={form.sex} onChange={set('sex')}><option value="male">ذكر</option><option value="female">أنثى</option></select></Field>
      <Field label="زمرة الدم"><select value={form.blood_type || ''} onChange={set('bloodType')}>
        <option value="">غير معروفة</option>{['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((b) => <option key={b}>{b}</option>)}</select></Field>
      <Field label="حساسية (فاصلة)"><input value={form.allergies} onChange={set('allergies')} /></Field>
      <Field label="أدوية دائمة (فاصلة)"><input value={form.chronicMeds} onChange={set('chronicMeds')} /></Field>
      <Field label="العنوان"><input value={form.address || ''} onChange={set('address')} /></Field>
      <div className="field full"><span>أمراض مزمنة</span><div className="chips">
        {catalog.conditions.filter((c: Any) => c.chronic).map((c: Any) => (
          <button type="button" key={c.code} className={'chip' + (form.chronic.includes(c.code) ? ' on' : '')}
            onClick={() => toggle(c.code)}>{c.labelAr}</button>))}</div></div>
      <Field label="ملاحظات"><input value={form.notes || ''} onChange={set('notes')} /></Field>
      <div className="row"><button className="btn">حفظ</button>
        <button type="button" className="btn ghost danger" onClick={async () => {
          if (confirm('أرشفة ملف المريض؟')) { await del('/patients/' + patient.id); go('/patients'); }
        }}>أرشفة الملف</button></div>
    </form>
  );
}

function NewVisit({ patientId, catalog }: { patientId: string; catalog: Any }) {
  const [patient, setPatient] = useState<Any | null>(null);
  const [doctors, setDoctors] = useState<Any[]>([]);
  const [form, setForm] = useState<Any>({ visitDate: today(), vitals: {}, fee: '50' });
  const [items, setItems] = useState<Any[]>([]);
  const [warnings, setWarnings] = useState<Any[]>([]);
  const [overrideReason, setOverrideReason] = useState('');
  const [savedVisit, setSavedVisit] = useState<Any | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<Any>('/patients/' + patientId).then((r) => setPatient(r.patient)).catch(toastErr);
    api<Any>('/doctors').then((r) => setDoctors(r.doctors.filter((d: Any) => d.active))).catch(() => undefined);
  }, [patientId]);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });
  const setVital = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, vitals: { ...form.vitals, [k]: e.target.value === '' ? undefined : parseFloat(e.target.value) } });
  const checkRx = async (list: Any[]) => {
    const drugs = list.map((i) => i.drugName).filter(Boolean);
    if (!drugs.length) { setWarnings([]); return; }
    try { const r = await post<Any>('/rx/check', { patientId: Number(patientId), drugs }); setWarnings(r.warnings); }
    catch { /* preview only */ }
  };
  const setItem = (idx: number, k: string, v: string) => {
    const list = items.map((i, j) => j === idx ? { ...i, [k]: v } : i);
    setItems(list); if (k === 'drugName') checkRx(list);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      let visit = savedVisit;
      if (!visit) {
        const r = await post<Any>(`/patients/${patientId}/visits`, { ...form,
          doctorId: form.doctorId ? Number(form.doctorId) : undefined,
          feeMinor: toMinor(form.fee || '0'), paidMinor: toMinor(form.fee || '0'),
          followUpDays: form.followUpDays ? Number(form.followUpDays) : undefined });
        visit = r.visit; setSavedVisit(visit);
        toast('حُفظت الزيارة' + (r.followup ? ` — متابعة بتاريخ ${r.followup.due_date}` : ''));
      }
      const realItems = items.filter((i) => i.drugName?.trim());
      if (realItems.length) {
        try {
          await post('/prescriptions', { patientId: Number(patientId), visitId: (visit as Any).id,
            doctorId: form.doctorId ? Number(form.doctorId) : undefined,
            items: realItems.map((i) => ({ ...i, doseQty: parseFloat(i.doseQty || '1'), durationDays: Number(i.durationDays || 7) })),
            overrideReason });
          toast('حُفظت الوصفة');
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (msg.includes('تحذيرات')) { toast('الزيارة محفوظة — راجع تحذيرات الوصفة واكتب سبب التجاوز ثم احفظ مجددًا'); setBusy(false); return; }
          throw err;
        }
      }
      go('/patient/' + patientId);
    } catch (err) { toastErr(err); } finally { setBusy(false); }
  };
  if (!patient) return <p className="muted">جارٍ التحميل…</p>;
  const v = form.vitals;
  const bmiVal = v.weightKg && v.heightCm ? (v.weightKg / Math.pow(v.heightCm / 100, 2)).toFixed(1) : null;
  return (
    <form onSubmit={submit}>
      <h1>زيارة جديدة — {patient.name}</h1>
      <p className="muted">{patient.ageLabel} · {patient.chronicLabels.join('، ') || 'لا أمراض مزمنة'}
        {patient.chronicMeds.length ? ` · أدوية دائمة: ${patient.chronicMeds.join('، ')}` : ''}</p>
      <AllergyBanner allergies={patient.allergies} />
      <section className="card form-grid">
        <Field label="التاريخ"><input type="date" value={form.visitDate} onChange={set('visitDate')} /></Field>
        <Field label="الطبيب"><select value={form.doctorId || ''} onChange={set('doctorId')}>
          <option value="">—</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.specialty})</option>)}</select></Field>
        <Field label="الشكوى الرئيسية"><input value={form.complaint || ''} onChange={set('complaint')} placeholder="مثال: سعال وحمى منذ يومين" /></Field>
        <Field label="التشخيص"><select value={form.diagnosisCode || ''} onChange={set('diagnosisCode')}>
          <option value="">— اختر —</option>
          {catalog.conditions.map((c: Any) => <option key={c.code} value={c.code}>{c.labelAr} ({c.icd})</option>)}</select></Field>
        <Field label="تشخيص حر (إن لم يوجد بالقائمة)"><input value={form.diagnosisText || ''} onChange={set('diagnosisText')} /></Field>
        <Field label="الكشفية"><input type="number" step="any" dir="ltr" value={form.fee} onChange={set('fee')} /></Field>
      </section>
      <section className="card"><h2>العلامات الحيوية</h2>
        <div className="form-grid">
          <Field label="ضغط انقباضي"><input type="number" dir="ltr" onChange={setVital('systolic')} /></Field>
          <Field label="ضغط انبساطي"><input type="number" dir="ltr" onChange={setVital('diastolic')} /></Field>
          <Field label="النبض /د"><input type="number" dir="ltr" onChange={setVital('pulse')} /></Field>
          <Field label="الحرارة °م"><input type="number" step="0.1" dir="ltr" onChange={setVital('tempC')} /></Field>
          <Field label="SpO2 %"><input type="number" dir="ltr" onChange={setVital('spo2')} /></Field>
          <Field label="معدل التنفس /د"><input type="number" dir="ltr" onChange={setVital('respRate')} /></Field>
          <Field label="الوزن كغ"><input type="number" step="0.1" dir="ltr" onChange={setVital('weightKg')} /></Field>
          <Field label="الطول سم"><input type="number" dir="ltr" onChange={setVital('heightCm')} /></Field>
          <Field label="سكر الدم ملغ/دل"><input type="number" dir="ltr" onChange={setVital('glucoseMgDl')} /></Field>
          <label className="field check"><input type="checkbox" checked={!!v.glucoseFasting}
            onChange={(e) => setForm({ ...form, vitals: { ...v, glucoseFasting: e.target.checked } })} /> سكر صائم</label>
        </div>
        {bmiVal && <p className="muted">مؤشر كتلة الجسم: <strong dir="ltr">{bmiVal}</strong>
          {v.systolic >= 140 || v.diastolic >= 90 ? ' · ⚠ ضغط مرتفع' : ''}{v.tempC >= 37.6 ? ' · ⚠ حمى' : ''}
          {v.spo2 && v.spo2 < 95 ? ' · ⚠ أكسجين منخفض' : ''}</p>}
      </section>
      <section className="card form-grid">
        <Field label="S — ما يقوله المريض"><textarea rows={2} value={form.subjective || ''} onChange={set('subjective')} /></Field>
        <Field label="O — الفحص الموضوعي"><textarea rows={2} value={form.objective || ''} onChange={set('objective')} /></Field>
        <Field label="A — التقييم"><textarea rows={2} value={form.assessment || ''} onChange={set('assessment')} /></Field>
        <Field label="P — الخطة"><textarea rows={2} value={form.plan || ''} onChange={set('plan')} /></Field>
        <Field label="متابعة بعد (أيام) — اتركه فارغًا للتلقائي حسب المرض المزمن">
          <input type="number" dir="ltr" value={form.followUpDays || ''} onChange={set('followUpDays')} /></Field>
        <label className="field check"><input type="checkbox" checked={!!form.noFollowUp}
          onChange={(e) => setForm({ ...form, noFollowUp: e.target.checked })} /> بدون متابعة</label>
      </section>
      <section className="card"><h2>الوصفة الطبية</h2>
        {items.map((item, idx) => (
          <div className="rx-row" key={idx}>
            <input placeholder="اسم الدواء (EN/عربي)" value={item.drugName || ''} onChange={(e) => setItem(idx, 'drugName', e.target.value)} />
            <input placeholder="التركيز 500mg" dir="ltr" value={item.strength || ''} onChange={(e) => setItem(idx, 'strength', e.target.value)} />
            <input placeholder="الجرعة" type="number" step="any" dir="ltr" value={item.doseQty || ''} onChange={(e) => setItem(idx, 'doseQty', e.target.value)} />
            <select value={item.unit || 'حبة'} onChange={(e) => setItem(idx, 'unit', e.target.value)}>
              {['حبة', 'كبسولة', 'مل', 'بخة', 'نقطة', 'كيس'].map((u) => <option key={u}>{u}</option>)}</select>
            <select value={item.frequency || 'QD'} onChange={(e) => setItem(idx, 'frequency', e.target.value)}>
              {(Object.entries(catalog.frequencies) as [string, Any][]).map(([k, f]) => <option key={k} value={k}>{f.labelAr}</option>)}</select>
            <input placeholder="أيام" type="number" dir="ltr" value={item.durationDays || ''} onChange={(e) => setItem(idx, 'durationDays', e.target.value)} />
            <input placeholder="التوقيت: بعد الأكل…" value={item.timing || ''} onChange={(e) => setItem(idx, 'timing', e.target.value)} />
            <button type="button" className="btn ghost small danger" onClick={() => { const l = items.filter((_, j) => j !== idx); setItems(l); checkRx(l); }}>حذف</button>
          </div>))}
        <button type="button" className="btn ghost" onClick={() => setItems([...items, { frequency: 'QD', durationDays: 7, doseQty: 1, unit: 'حبة' }])}>+ إضافة دواء</button>
        {warnings.length > 0 && <div className="warnings">
          <strong>⚠ تحذيرات (قائمة محدودة غير شاملة):</strong>
          <ul>{warnings.map((w, i) => <li key={i} className={w.severity}>
            {w.severity === 'high' ? '🔴' : '🟠'} {w.drug} × {w.against}: {w.messageAr}</li>)}</ul>
          {warnings.some((w) => w.severity === 'high') &&
            <Field label="سبب تجاوز التحذير عالي الخطورة (يُسجَّل في الملف)">
              <input value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} placeholder="مثال: ناقشت الخطر مع المريض والبديل غير متوفر" /></Field>}
        </div>}
      </section>
      <div className="row"><button className="btn big" disabled={busy}>{busy ? 'جارٍ الحفظ…' : 'حفظ الزيارة والوصفة'}</button>
        <a className="btn ghost" href={'#/patient/' + patientId}>رجوع للملف</a></div>
    </form>
  );
}

function Prescriptions() {
  const [list, setList] = useState<Any[]>([]);
  useEffect(() => { api<Any>('/prescriptions').then((r) => setList(r.prescriptions)).catch(toastErr); }, []);
  return (
    <div><h1>الوصفات</h1>
      <div className="card">{list.length === 0 && <p className="muted">لا وصفات بعد.</p>}
        {list.map((r) => (
          <div className="row" key={r.id}><strong>{r.rx_date}</strong>
            <a href={'#/patient/' + r.patient_id}>{r.patient_name}</a>
            <span className="muted">{r.items.map((i: Any) => i.drug_name).join('، ')}</span>
            {r.warnings.length > 0 && <span title={r.warnings.map((w: Any) => w.messageAr).join('؛ ')}>⚠</span>}
            <span className="spacer" /><a className="btn ghost small" href={'#/rx/' + r.id}>عرض وطباعة</a></div>))}
      </div></div>
  );
}

function RxPrint({ id }: { id: string }) {
  const [data, setData] = useState<Any | null>(null);
  useEffect(() => { api<Any>('/prescriptions/' + id).then(setData).catch(toastErr); }, [id]);
  if (!data) return <p className="muted">جارٍ التحميل…</p>;
  const r = data.prescription; const c = data.clinic;
  return (
    <div>
      <div className="row no-print"><a className="btn ghost" href="#/prescriptions">رجوع</a>
        <button className="btn" onClick={() => print()}>🖨 طباعة الوصفة</button></div>
      <div className="rx-sheet">
        <header><div><h2>✚ {c.name}</h2><p className="muted">{c.city} {c.address} · {c.phone}</p></div>
          <div className="rx-meta"><div>وصفة <span dir="ltr">{r.code}</span></div><div>{r.rx_date}</div></div></header>
        <div className="rx-patient"><span>المريض: <strong>{r.patient_name}</strong></span>
          <span>العمر: {r.ageLabel}</span><span>الرمز: {r.patient_code}</span>
          <span>الطبيب: {r.doctor_name || '—'} {r.specialty ? `(${r.specialty})` : ''}</span></div>
        <AllergyBanner allergies={r.allergies} />
        <div className="rx-symbol">℞</div>
        <ol className="rx-items">{r.items.map((i: Any) => (
          <li key={i.id}><strong dir="ltr">{i.drug_name} {i.strength}</strong> <span className="muted">({i.form})</span>
            <div>{i.instructions_ar}{i.total_qty ? ` — الكمية الكلية: ${i.total_qty}` : ''}
              {i.refill_due ? ` · إعادة الصرف قبل ${i.refill_due}` : ''}</div></li>))}</ol>
        {r.notes && <p>ملاحظات: {r.notes}</p>}
        <footer><div>توقيع الطبيب: ______________</div>
          {r.qr && <img src={r.qr} alt="QR الوصفة" width={90} height={90} />}</footer>
        <p className="muted small">وثيقة توثيق من نظام شفاء — تحقق من الجرعة والحساسية قبل الصرف. ليست بديلًا عن مراجعة الطبيب أو الصيدلي.</p>
      </div>
    </div>
  );
}

function Labs({ catalog }: { catalog: Any }) {
  const [labs, setLabs] = useState<Any[]>([]);
  const [patients, setPatients] = useState<Any[]>([]);
  const [form, setForm] = useState<Any>({ testCode: 'hba1c', takenDate: today() });
  const load = useCallback(() => { api<Any>('/labs').then((r) => setLabs(r.labs)).catch(toastErr); }, []);
  useEffect(() => { load(); api<Any>('/patients').then((r) => setPatients(r.patients)).catch(() => undefined); }, [load]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await post('/labs', { ...form, patientId: Number(form.patientId), value: parseFloat(form.value) }); toast('سُجلت النتيجة'); load(); }
    catch (err) { toastErr(err); }
  };
  return (
    <div><h1>الفحوصات المخبرية</h1>
      <form className="card form-grid" onSubmit={submit}>
        <Field label="المريض"><select required value={form.patientId || ''} onChange={(e) => setForm({ ...form, patientId: e.target.value })}>
          <option value="">— اختر —</option>{patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="الفحص"><select value={form.testCode} onChange={(e) => setForm({ ...form, testCode: e.target.value })}>
          {catalog.labTests.map((t: Any) => <option key={t.code} value={t.code}>{t.labelAr} ({t.unit})</option>)}</select></Field>
        <Field label="القيمة"><input required type="number" step="any" dir="ltr" value={form.value || ''}
          onChange={(e) => setForm({ ...form, value: e.target.value })} /></Field>
        <Field label="التاريخ"><input type="date" value={form.takenDate} onChange={(e) => setForm({ ...form, takenDate: e.target.value })} /></Field>
        <button className="btn">تسجيل</button>
      </form>
      <div className="card table-wrap"><table>
        <thead><tr><th>التاريخ</th><th>المريض</th><th>الفحص</th><th>القيمة</th><th>الطبيعي</th><th>التقييم</th><th>الاتجاه</th><th></th></tr></thead>
        <tbody>{labs.map((l) => (
          <tr key={l.id}><td>{l.taken_date}</td><td><a href={'#/patient/' + l.patient_id}>{l.patient_name}</a></td>
            <td>{l.labelAr}</td><td dir="ltr"><strong>{l.value}</strong> {l.unit}</td>
            <td dir="ltr">{l.flag.range ? `${l.flag.range[0]}–${l.flag.range[1]}` : '—'}</td>
            <td><LevelBadge level={l.flag.level}>{l.flag.level === 'normal' ? 'طبيعي' : l.flag.level === 'critical' ? 'حرج' : l.flag.level === 'high' ? 'مرتفع' : 'منخفض'}</LevelBadge></td>
            <td>{l.trend ? (l.trend.direction === 'up' ? '↑' : l.trend.direction === 'down' ? '↓' : '→') + ` ${l.trend.pct ?? ''}%` : '—'}</td>
            <td><button className="btn ghost small danger" onClick={async () => { await del('/labs/' + l.id); load(); }}>حذف</button></td></tr>))}
          {labs.length === 0 && <tr><td colSpan={8} className="muted center">لا فحوصات بعد</td></tr>}
        </tbody></table></div>
      <p className="muted small">النطاقات المرجعية تقريبية للبالغين/الأطفال وقد تختلف بين المختبرات — اعتمد نطاق مختبرك عند التفسير.</p>
    </div>
  );
}

function Followups() {
  const [list, setList] = useState<Any[]>([]);
  const [patients, setPatients] = useState<Any[]>([]);
  const [form, setForm] = useState<Any>({});
  const load = useCallback(() => { api<Any>('/followups').then((r) => setList(r.followups)).catch(toastErr); }, []);
  useEffect(() => { load(); api<Any>('/patients').then((r) => setPatients(r.patients)).catch(() => undefined); }, [load]);
  const pending = list.filter((f) => f.status === 'pending');
  const done = list.filter((f) => f.status !== 'pending');
  return (
    <div><div className="page-head"><h1>المتابعات</h1><span className="spacer" />
      <button className="btn" onClick={async () => {
        try { const r = await post<Any>('/followups/remind', {}); toast(`سُجل ${r.reminded} تذكير في سجل الإشعارات`); }
        catch (err) { toastErr(err); }
      }}>🔔 توليد تذكيرات المستحقة</button></div>
      <form className="card form-grid" onSubmit={async (e) => {
        e.preventDefault();
        try { await post('/followups', { ...form, patientId: Number(form.patientId) }); toast('أُضيفت المتابعة'); load(); }
        catch (err) { toastErr(err); }
      }}>
        <Field label="المريض"><select required value={form.patientId || ''} onChange={(e) => setForm({ ...form, patientId: e.target.value })}>
          <option value="">— اختر —</option>{patients.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="التاريخ"><input required type="date" value={form.dueDate || ''} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></Field>
        <Field label="السبب"><input value={form.reason || ''} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="مراجعة ضغط" /></Field>
        <button className="btn">إضافة</button>
      </form>
      <h2>قيد الانتظار ({pending.length})</h2>
      <FollowupList followups={pending} reload={load} />
      {done.length > 0 && <><h2>سابقة</h2><FollowupList followups={done} reload={load} /></>}
    </div>
  );
}

function Reports() {
  const [notifications, setNotifications] = useState<Any[]>([]);
  const [auditRows, setAuditRows] = useState<Any[]>([]);
  useEffect(() => {
    api<Any>('/notifications').then((r) => setNotifications(r.notifications)).catch(() => undefined);
    api<Any>('/audit').then((r) => setAuditRows(r.audit)).catch(() => undefined);
  }, []);
  return (
    <div><h1>التقارير والسجلات</h1>
      <section className="card"><h2>تقرير إحصائي مجهول الهوية</h2>
        <p className="muted">أعداد مجمعة فقط (أمراض مزمنة، زيارات شهرية، نتائج فحوصات، متابعات) — بلا أسماء أو أرقام هواتف.</p>
        <button className="btn" onClick={() => downloadCsv('/reports/stats.csv', 'shifa-stats.csv').catch(toastErr)}>⬇ تنزيل CSV</button></section>
      <div className="grid2">
        <section className="card"><h2>سجل الإشعارات</h2>
          {notifications.length === 0 && <p className="muted">لا إشعارات بعد. قناة السجل مفعّلة؛ واتساب/SMS قابلة للربط لاحقًا.</p>}
          {notifications.map((n) => <div className="row" key={n.id}><span>{n.message}</span>
            <span className="muted small">{n.created_at}</span></div>)}</section>
        <section className="card"><h2>سجل التدقيق</h2>
          {auditRows.map((a) => <div className="row" key={a.id}><code dir="ltr">{a.action}</code>
            <span className="muted">{a.detail}</span><span className="muted small">{a.created_at}</span></div>)}</section>
      </div>
      <Disclaimer />
    </div>
  );
}

function Settings({ clinic, onClinic }: { clinic: Any; onClinic: (c: Any) => void }) {
  const [form, setForm] = useState<Any>({ ...clinic });
  const [doctors, setDoctors] = useState<Any[]>([]);
  const [docForm, setDocForm] = useState<Any>({});
  const loadDocs = useCallback(() => { api<Any>('/doctors').then((r) => setDoctors(r.doctors)).catch(() => undefined); }, []);
  useEffect(loadDocs, [loadDocs]);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  return (
    <div><h1>إعدادات العيادة</h1>
      <form className="card form-grid" onSubmit={async (e) => {
        e.preventDefault();
        try { const r = await put<Any>('/settings', form); onClinic(r.clinic); toast('حُفظت الإعدادات'); }
        catch (err) { toastErr(err); }
      }}>
        <Field label="اسم العيادة"><input value={form.name} onChange={set('name')} /></Field>
        <Field label="رابط بوابة المرضى (slug)"><input dir="ltr" value={form.slug} onChange={set('slug')} /></Field>
        <Field label="المدينة"><input value={form.city || ''} onChange={set('city')} /></Field>
        <Field label="العنوان"><input value={form.address || ''} onChange={set('address')} /></Field>
        <Field label="هاتف العيادة"><input dir="ltr" value={form.phone || ''} onChange={set('phone')} /></Field>
        <Field label="العملة"><select value={form.currency} onChange={set('currency')}>
          {['ILS', 'JOD', 'USD', 'EGP', 'SAR', 'AED'].map((c) => <option key={c}>{c}</option>)}</select></Field>
        <button className="btn">حفظ</button>
      </form>
      <section className="card"><h2>الأطباء</h2>
        {doctors.map((d) => (
          <div className="row" key={d.id}><strong>{d.name}</strong><span className="muted">{d.specialty}</span>
            <span className="muted" dir="ltr">{d.phone}</span><span className="spacer" />
            {!d.active && <span className="badge b-muted">غير مفعّل</span>}
            <button className="btn ghost small" onClick={async () => {
              await put('/doctors/' + d.id, { ...d, licenseNo: d.license_no, active: !d.active }); loadDocs();
            }}>{d.active ? 'تعطيل' : 'تفعيل'}</button></div>))}
        <form className="form-grid" onSubmit={async (e) => {
          e.preventDefault();
          try { await post('/doctors', docForm); setDocForm({}); loadDocs(); toast('أُضيف الطبيب'); }
          catch (err) { toastErr(err); }
        }}>
          <Field label="اسم الطبيب"><input required value={docForm.name || ''} onChange={(e) => setDocForm({ ...docForm, name: e.target.value })} /></Field>
          <Field label="التخصص"><input value={docForm.specialty || ''} onChange={(e) => setDocForm({ ...docForm, specialty: e.target.value })} placeholder="طب عام" /></Field>
          <Field label="الهاتف"><input dir="ltr" value={docForm.phone || ''} onChange={(e) => setDocForm({ ...docForm, phone: e.target.value })} /></Field>
          <Field label="رقم الترخيص"><input dir="ltr" value={docForm.licenseNo || ''} onChange={(e) => setDocForm({ ...docForm, licenseNo: e.target.value })} /></Field>
          <button className="btn">إضافة طبيب</button>
        </form></section>
      <Disclaimer />
    </div>
  );
}

function Portal({ slug }: { slug: string }) {
  const [form, setForm] = useState<Any>({});
  const [data, setData] = useState<Any | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { setData(await post<Any>('/public/patient/' + slug, form)); }
    catch (err) { toastErr(err); } finally { setBusy(false); }
  };
  if (!data) return (
    <div className="center-page"><form className="card auth-card" onSubmit={submit}>
      <div className="brand center"><span className="brand-mark">✚</span><strong>بوابة المريض — شفاء</strong></div>
      <p className="muted center">أدخل رقم هاتفك ورمز ملفك كما في بطاقة العيادة لعرض ملفك أنت فقط.</p>
      <Field label="رقم الهاتف"><input required dir="ltr" value={form.phone || ''}
        onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="0599…" /></Field>
      <Field label="رمز الملف"><input required dir="ltr" value={form.code || ''}
        onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="SH-XXXXXX" /></Field>
      <button className="btn big full" disabled={busy}>{busy ? 'جارٍ…' : 'عرض ملفي'}</button>
      <p className="muted center small">تجريبي: 0599100001 / SH-DEMO01</p>
    </form></div>
  );
  const p = data.patient;
  return (
    <div className="portal">
      <header className="landing-nav"><span className="brand-mark">✚</span>
        <strong>{data.clinic.name}</strong><span className="muted">{data.clinic.city} · {data.clinic.phone}</span></header>
      <h1>أهلًا {p.name}</h1>
      <p className="muted">رمز الملف {p.code}{p.bloodType ? ` · زمرة الدم ${p.bloodType}` : ''}</p>
      <AllergyBanner allergies={p.allergies} />
      {p.chronicLabels.length > 0 && <p>حالات مزمنة: {p.chronicLabels.join('، ')}</p>}
      {p.chronicMeds.length > 0 && <p>أدوية دائمة: {p.chronicMeds.join('، ')}</p>}
      {data.followups.length > 0 && <section className="card"><h2>🔔 مواعيد متابعتك القادمة</h2>
        {data.followups.map((f: Any, i: number) => <div className="row" key={i}>
          <strong>{f.due_date}</strong><span>{f.reason}</span>
          <LevelBadge level={f.statusInfo.status === 'overdue' ? 'alert' : 'warn'}>{f.statusInfo.labelAr}</LevelBadge></div>)}
      </section>}
      <section className="card"><h2>💊 وصفاتك</h2>
        {data.prescriptions.length === 0 && <p className="muted">لا وصفات.</p>}
        {data.prescriptions.map((r: Any) => <article className="visit" key={r.code}>
          <header><strong>{r.rx_date}</strong><span dir="ltr">{r.code}</span></header>
          <ul>{r.items.map((i: Any, j: number) => <li key={j}><b dir="ltr">{i.drug_name} {i.strength}</b> — {i.instructions_ar}</li>)}</ul>
        </article>)}
      </section>
      <section className="card"><h2>🩺 زياراتك</h2>
        {data.visits.map((v: Any, i: number) => <div className="row" key={i}>
          <strong>{v.visit_date}</strong><span>{v.diagnosisLabel}</span>
          <span className="muted">{v.doctor_name || ''}</span><span className="muted">{v.plan}</span></div>)}
      </section>
      <section className="card"><h2>🧪 فحوصاتك</h2>
        {data.labs.map((l: Any) => <div className="row" key={l.id}>
          <span>{l.taken_date}</span><span>{l.labelAr}</span>
          <strong dir="ltr">{l.value} {l.unit}</strong>
          <LevelBadge level={l.flag.level}>{l.flag.level === 'normal' ? 'طبيعي' : l.flag.level === 'critical' ? 'راجع العيادة فورًا' : l.flag.level === 'high' ? 'مرتفع' : 'منخفض'}</LevelBadge>
        </div>)}
      </section>
      <Disclaimer />
    </div>
  );
}
