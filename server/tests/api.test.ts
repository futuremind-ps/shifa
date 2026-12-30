import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { seedDemo } from '../src/seed.js';

let server: Server; let base = ''; let token = '';
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const call = async (method: string, path: string, body?: unknown, tok = token) => {
  const res = await fetch(base + path, { method,
    headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const bytes = Buffer.from(await res.arrayBuffer());
  const text = bytes.toString('utf8'); let data: Any = {};
  try { data = JSON.parse(text); } catch { /* csv */ }
  return { status: res.status, data, text, bytes };
};
before(async () => {
  const db = openDb(':memory:'); seedDemo(db);
  server = createApp(db).listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const login = await call('POST', '/api/auth/login', { email: 'demo@shifa.app', password: 'demo1234' }, '');
  token = login.data.token;
});
after(() => server.close());

test('health, demo login, wrong password, auth required', async () => {
  assert.equal((await call('GET', '/api/health', undefined, '')).status, 200);
  assert.ok(token);
  assert.equal((await call('POST', '/api/auth/login', { email: 'demo@shifa.app', password: 'wrong' }, '')).status, 401);
  assert.equal((await call('GET', '/api/dashboard', undefined, '')).status, 401);
});
test('seed shape: 14 patients, overdue followups, abnormal labs, chronic counts', async () => {
  const d = await call('GET', '/api/dashboard');
  assert.equal(d.data.patients, 14);
  assert.ok(d.data.visitsToday.length >= 2);
  assert.ok(d.data.overdueFollowups.length >= 2);
  assert.ok(d.data.abnormalLabs.length >= 5);
  assert.ok(d.data.chronic.some((c: Any) => c.code === 'diabetes' && c.count >= 2));
  assert.ok(d.data.withAllergies >= 3);
});
test('patients list: allergy flags, masked id, arabic search', async () => {
  const all = await call('GET', '/api/patients');
  assert.equal(all.data.patients.length, 14);
  const child = all.data.patients.find((p: Any) => p.code === 'SH-DEMO03');
  assert.deepEqual(child.allergies, ['بنسلين']);
  assert.equal(child.pediatric, true);
  assert.ok(child.idMasked.startsWith('••••'));
  const search = await call('GET', '/api/patients?q=' + encodeURIComponent('محمد'));
  assert.ok(search.data.patients.some((p: Any) => p.code === 'SH-DEMO01'));
  const byPhone = await call('GET', '/api/patients?q=0599100001');
  assert.ok(byPhone.data.patients.some((p: Any) => p.code === 'SH-DEMO01'));
});
test('patient detail: timeline, rx items, labs, followups, card QR', async () => {
  const list = await call('GET', '/api/patients?q=SH-DEMO01');
  const id = list.data.patients[0].id;
  const d = await call('GET', '/api/patients/' + id);
  assert.ok(d.data.visits.length >= 2);
  assert.ok(d.data.visits[0].vitalFlags.some((f: Any) => f.key === 'bp' && f.level === 'alert'));
  assert.ok(d.data.prescriptions[0].items.length >= 3);
  assert.ok(d.data.prescriptions[0].items[0].instructions_ar.includes('مرتين'));
  assert.ok(d.data.labs.some((l: Any) => l.test_code === 'hba1c' && l.flag.level === 'high'));
  assert.ok(d.data.cardQr.startsWith('data:image'));
});
test('create patient + visit with vitals flags and auto follow-up', async () => {
  const p = await call('POST', '/api/patients', { name: 'مريض اختبار', phone: '0599555000',
    dob: '1980-05-01', sex: 'male', allergies: 'بنسلين', chronic: ['diabetes'], chronicMeds: 'Metformin 850mg' });
  assert.equal(p.status, 201);
  const v = await call('POST', `/api/patients/${p.data.patient.id}/visits`, {
    complaint: 'مراجعة', diagnosisCode: 'diabetes',
    vitals: { systolic: 160, diastolic: 100, glucoseMgDl: 200, glucoseFasting: true, weightKg: 95, heightCm: 170 },
    feeMinor: 5000, paidMinor: 5000 });
  assert.equal(v.status, 201);
  assert.ok(v.data.visit.vitalFlags.some((f: Any) => f.key === 'bp' && f.level === 'alert'));
  assert.ok(v.data.visit.vitalFlags.some((f: Any) => f.key === 'bmi'));
  assert.ok(v.data.followup, 'chronic diabetes creates follow-up');
  const days = (Date.parse(v.data.followup.due_date) - Date.parse(v.data.visit.visit_date)) / 86400000;
  assert.equal(days, 90);
});
test('rx check warns allergy + interaction before saving', async () => {
  const list = await call('GET', '/api/patients?q=SH-DEMO12'); // warfarin patient
  const id = list.data.patients[0].id;
  const r = await call('POST', '/api/rx/check', { patientId: id, drugs: ['Ibuprofen 400mg'] });
  assert.ok(r.data.warnings.some((w: Any) => w.severity === 'high'));
  assert.ok(r.data.disclaimer.includes('غير شاملة'));
});
test('prescription with high warning blocked without override, saved with reason', async () => {
  const list = await call('GET', '/api/patients?q=SH-DEMO03'); // penicillin-allergic child
  const id = list.data.patients[0].id;
  const blocked = await call('POST', '/api/prescriptions', { patientId: id,
    items: [{ drugName: 'Amoxicillin', strength: '250mg', frequency: 'TID', durationDays: 7 }] });
  assert.equal(blocked.status, 422);
  assert.ok(blocked.data.warnings.some((w: Any) => w.type === 'allergy'));
  const saved = await call('POST', '/api/prescriptions', { patientId: id,
    overrideReason: 'حساسية قديمة غير مؤكدة — نوقش مع الأهل وسيُراقب',
    items: [{ drugName: 'Amoxicillin', strength: '250mg', frequency: 'TID', durationDays: 7 }] });
  assert.equal(saved.status, 201);
  assert.equal(saved.data.prescription.items[0].total_qty, 21);
  assert.ok(saved.data.prescription.items[0].instructions_ar.includes('ثلاث مرات'));
  const detail = await call('GET', '/api/prescriptions/' + saved.data.prescription.id);
  assert.ok(detail.data.prescription.qr.startsWith('data:image'));
  assert.deepEqual(detail.data.prescription.allergies, ['بنسلين']);
});
test('labs: create with flag, trend in list, critical notifies', async () => {
  const list = await call('GET', '/api/patients?q=SH-DEMO01');
  const id = list.data.patients[0].id;
  const created = await call('POST', '/api/labs', { patientId: id, testCode: 'potassium', value: 6.3 });
  assert.equal(created.status, 201);
  assert.equal(created.data.lab.flag.level, 'critical');
  const labs = await call('GET', `/api/labs?patientId=${id}&testCode=hba1c`);
  assert.ok(labs.data.labs[0].trend, 'trend vs previous hba1c');
  assert.equal(labs.data.labs[0].trend.direction, 'up');
  const notif = await call('GET', '/api/notifications');
  assert.ok(notif.data.notifications.some((n: Any) => n.message.includes('حرجة')));
});
test('followups: complete, reschedule, remind generates notifications', async () => {
  const list = await call('GET', '/api/followups?status=pending');
  assert.ok(list.data.followups.length >= 5);
  const overdue = list.data.followups.find((f: Any) => f.statusInfo.status === 'overdue');
  assert.ok(overdue);
  const reminded = await call('POST', '/api/followups/remind', {});
  assert.ok(reminded.data.reminded >= 2);
  const done = await call('PATCH', '/api/followups/' + overdue.id, { action: 'complete' });
  assert.equal(done.data.followup.status, 'done');
  const another = (await call('GET', '/api/followups?status=pending')).data.followups[0];
  const moved = await call('PATCH', '/api/followups/' + another.id, { action: 'reschedule', dueDate: '2030-01-01' });
  assert.equal(moved.data.followup.due_date, '2030-01-01');
});
test('stats CSV is anonymized with BOM', async () => {
  const r = await call('GET', '/api/reports/stats.csv');
  assert.equal(r.status, 200);
  assert.equal(r.bytes[0], 0xef); assert.equal(r.bytes[1], 0xbb); assert.equal(r.bytes[2], 0xbf);
  assert.ok(r.text.includes('مجهول الهوية'));
  assert.ok(!r.text.includes('0599100001'), 'no phone numbers in anonymized report');
  assert.ok(!r.text.includes('SH-DEMO01'), 'no patient codes in anonymized report');
});
test('patient portal: own record only, generic errors', async () => {
  const ok = await call('POST', '/api/public/patient/shifa', { phone: '0599100001', code: 'SH-DEMO01' }, '');
  assert.equal(ok.status, 200);
  assert.ok(ok.data.patient.name.includes('محمد'));
  assert.ok(ok.data.prescriptions.length >= 1);
  assert.ok(ok.data.followups.length >= 1);
  const wrongPhone = await call('POST', '/api/public/patient/shifa', { phone: '0599999999', code: 'SH-DEMO01' }, '');
  const wrongSlug = await call('POST', '/api/public/patient/nope', { phone: '0599100001', code: 'SH-DEMO01' }, '');
  const wrongCode = await call('POST', '/api/public/patient/shifa', { phone: '0599100001', code: 'SH-XXXXXX' }, '');
  assert.equal(wrongPhone.status, 404);
  assert.equal(wrongPhone.data.error, wrongSlug.data.error);
  assert.equal(wrongPhone.data.error, wrongCode.data.error);
});
test('clinic isolation: second clinic cannot see first clinic patients', async () => {
  const reg = await call('POST', '/api/auth/register',
    { clinicName: 'عيادة أخرى', email: 'other@shifa.app', password: 'secret123', doctorName: 'د. آخر' }, '');
  assert.equal(reg.status, 201);
  const other = reg.data.token;
  const list = await call('GET', '/api/patients', undefined, other);
  assert.equal(list.data.patients.length, 0);
  const demoList = await call('GET', '/api/patients?q=SH-DEMO01');
  const stolen = await call('GET', '/api/patients/' + demoList.data.patients[0].id, undefined, other);
  assert.equal(stolen.status, 404);
  const dup = await call('POST', '/api/auth/register',
    { clinicName: 'مكررة', email: 'demo@shifa.app', password: 'secret123' }, '');
  assert.equal(dup.status, 409);
});
test('doctors CRUD and settings slug clash', async () => {
  const docs = await call('GET', '/api/doctors');
  assert.equal(docs.data.doctors.length, 2);
  const created = await call('POST', '/api/doctors', { name: 'د. جديد', specialty: 'جلدية' });
  assert.equal(created.status, 201);
  const clash = await call('PUT', '/api/settings', { name: 'عيادة الشفاء', slug: 'shifa' });
  assert.equal(clash.status, 200); // own slug is fine
});
test('catalog exposes conditions, labs, frequencies', async () => {
  const c = await call('GET', '/api/catalog', undefined, '');
  assert.ok(c.data.conditions.length >= 30);
  assert.ok(c.data.labTests.length >= 15);
  assert.ok(c.data.frequencies.BID);
});
test('audit log records clinical actions', async () => {
  const a = await call('GET', '/api/audit');
  assert.ok(a.data.audit.some((x: Any) => x.action === 'rx.create'));
  assert.ok(a.data.audit.some((x: Any) => x.action === 'visit.create'));
});
