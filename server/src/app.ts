import express, { type Response } from 'express';
import QRCode from 'qrcode';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { audit, notify, type Db } from './db.js';
import { hashPassword, requireAuth, signToken, verifyPassword, type AuthedRequest } from './auth.js';
import * as D from './domain.js';

type Row = Record<string, unknown>;
const today = D.todayISO;
const code = (p: string) => p + '-' + randomBytes(3).toString('hex').toUpperCase();
const str = (v: unknown, d = '') => (typeof v === 'string' ? v.trim() : d);
const num = (v: unknown, d = 0) => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && isFinite(Number(v)) ? Number(v) : d);
const int = (v: unknown, d = 0) => Math.trunc(num(v, d));
const strList = (v: unknown): string[] => Array.isArray(v) ? v.map((x) => str(x)).filter(Boolean)
  : typeof v === 'string' ? v.split(/[،,\n]/).map((x) => x.trim()).filter(Boolean) : [];
const parseJson = <T,>(v: unknown, fallback: T): T => { try { return JSON.parse(String(v || '')) as T; } catch { return fallback; } };

export function createApp(db: Db) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  const get = (sql: string, ...p: unknown[]) => db.prepare(sql).get(...(p as never[])) as Row | undefined;
  const all = (sql: string, ...p: unknown[]) => db.prepare(sql).all(...(p as never[])) as Row[];
  const run = (sql: string, ...p: unknown[]) => db.prepare(sql).run(...(p as never[]));
  const err = (res: Response, status: number, message: string) => res.status(status).json({ error: message });
  const clinic = (req: AuthedRequest) => req.clinicId as number;
  const clinicRow = (id: number) => get('SELECT id,name,email,slug,city,address,phone,currency FROM users WHERE id=?', id);

  const patientView = (p: Row): Row => {
    const dob = str(p.dob);
    return { ...p, allergies: parseJson<string[]>(p.allergies_json, []),
      chronic: parseJson<string[]>(p.chronic_json, []),
      chronicLabels: parseJson<string[]>(p.chronic_json, []).map((c) => D.conditionByCode(c)?.labelAr || c),
      chronicMeds: parseJson<string[]>(p.chronic_meds_json, []),
      age: dob ? D.ageYears(dob) : null, ageLabel: dob ? D.ageLabel(dob) : '', pediatric: dob ? D.isPediatric(dob) : false,
      idMasked: p.id_last4 ? '••••' + p.id_last4 : '' };
  };
  const ownPatient = (clinicId: number, id: unknown) =>
    get('SELECT * FROM patients WHERE id=? AND clinic_id=?', int(id), clinicId);
  const visitView = (v: Row, dob = ''): Row => {
    const vitals = parseJson<D.Vitals>(v.vitals_json, {});
    const cond = D.conditionByCode(str(v.diagnosis_code));
    return { ...v, vitals, vitalFlags: D.vitalsFlags(vitals, dob, str(v.visit_date) || today()),
      diagnosisLabel: cond ? `${cond.labelAr} (${cond.icd})` : str(v.diagnosis_text) };
  };
  const rxItems = (rxId: unknown) => all('SELECT * FROM prescription_items WHERE prescription_id=? ORDER BY id', rxId);
  const labView = (l: Row, sex: string, age: number): Row => {
    const f = D.labFlag(str(l.test_code), num(l.value), sex, age);
    const t = D.labTest(str(l.test_code));
    return { ...l, labelAr: t?.labelAr || l.test_code, flag: f };
  };

  // ---------- public ----------
  app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'shifa', version: '0.1.0' }));
  app.get('/api/catalog', (_req, res) => res.json({
    conditions: D.CONDITIONS, labTests: D.LAB_TESTS, frequencies: D.FREQUENCIES,
    drugClasses: Object.entries(D.DRUG_CLASSES).map(([codeKey, c]) => ({ code: codeKey, labelAr: c.labelAr })),
  }));

  // ---------- auth / clinic ----------
  app.post('/api/auth/register', (req, res) => {
    const name = str(req.body?.clinicName || req.body?.name);
    const email = str(req.body?.email).toLowerCase();
    const password = str(req.body?.password);
    if (!name || !email.includes('@') || password.length < 6) return err(res, 400, 'اسم العيادة وبريد صحيح وكلمة مرور ٦ أحرف على الأقل مطلوبة');
    if (get('SELECT id FROM users WHERE email=?', email)) return err(res, 409, 'هذا البريد مسجل مسبقًا');
    let slug = D.slugify(str(req.body?.slug) || email.split('@')[0]);
    if (get('SELECT id FROM users WHERE slug=?', slug)) slug = slug + '-' + randomBytes(2).toString('hex');
    const r = run('INSERT INTO users (name,email,password_hash,slug,city,address,phone,currency) VALUES (?,?,?,?,?,?,?,?)',
      name, email, hashPassword(password), slug, str(req.body?.city), str(req.body?.address), str(req.body?.phone), str(req.body?.currency, 'ILS'));
    const id = Number(r.lastInsertRowid);
    if (str(req.body?.doctorName)) run('INSERT INTO doctors (clinic_id,name,specialty) VALUES (?,?,?)', id, str(req.body.doctorName), str(req.body?.specialty, 'طب عام'));
    audit(db, id, 'clinic.register', name);
    res.status(201).json({ token: signToken(id), clinic: clinicRow(id) });
  });
  app.post('/api/auth/login', (req, res) => {
    const email = str(req.body?.email).toLowerCase();
    const user = get('SELECT * FROM users WHERE email=?', email);
    if (!user || !verifyPassword(str(req.body?.password), str(user.password_hash))) return err(res, 401, 'بيانات الدخول غير صحيحة');
    res.json({ token: signToken(int(user.id)), clinic: clinicRow(int(user.id)) });
  });
  app.use('/api', (req, res, next) => {
    if (req.path.startsWith('/public/') || req.path === '/health' || req.path === '/catalog' || req.path.startsWith('/auth/')) return next();
    return requireAuth(db)(req as AuthedRequest, res, next);
  });
  app.get('/api/me', (req: AuthedRequest, res) => res.json({ clinic: clinicRow(clinic(req)) }));
  app.put('/api/settings', (req: AuthedRequest, res) => {
    const id = clinic(req);
    const slug = D.slugify(str(req.body?.slug) || str(clinicRow(id)?.slug));
    const clash = get('SELECT id FROM users WHERE slug=? AND id<>?', slug, id);
    if (clash) return err(res, 409, 'هذا الرابط مستخدم من عيادة أخرى');
    run('UPDATE users SET name=?,slug=?,city=?,address=?,phone=?,currency=? WHERE id=?',
      str(req.body?.name) || str(clinicRow(id)?.name), slug, str(req.body?.city), str(req.body?.address),
      str(req.body?.phone), str(req.body?.currency, 'ILS'), id);
    audit(db, id, 'clinic.settings', slug);
    res.json({ clinic: clinicRow(id) });
  });

  // ---------- doctors ----------
  app.get('/api/doctors', (req: AuthedRequest, res) =>
    res.json({ doctors: all('SELECT * FROM doctors WHERE clinic_id=? ORDER BY active DESC,name', clinic(req)) }));
  app.post('/api/doctors', (req: AuthedRequest, res) => {
    if (!str(req.body?.name)) return err(res, 400, 'اسم الطبيب مطلوب');
    const r = run('INSERT INTO doctors (clinic_id,name,specialty,phone,license_no) VALUES (?,?,?,?,?)',
      clinic(req), str(req.body.name), str(req.body?.specialty, 'طب عام'), str(req.body?.phone), str(req.body?.licenseNo));
    audit(db, clinic(req), 'doctor.create', str(req.body.name));
    res.status(201).json({ doctor: get('SELECT * FROM doctors WHERE id=?', Number(r.lastInsertRowid)) });
  });
  app.put('/api/doctors/:id', (req: AuthedRequest, res) => {
    const d = get('SELECT * FROM doctors WHERE id=? AND clinic_id=?', int(req.params.id), clinic(req));
    if (!d) return err(res, 404, 'الطبيب غير موجود');
    run('UPDATE doctors SET name=?,specialty=?,phone=?,license_no=?,active=? WHERE id=?',
      str(req.body?.name) || str(d.name), str(req.body?.specialty), str(req.body?.phone), str(req.body?.licenseNo),
      req.body?.active === false ? 0 : 1, d.id);
    res.json({ doctor: get('SELECT * FROM doctors WHERE id=?', d.id) });
  });
  app.delete('/api/doctors/:id', (req: AuthedRequest, res) => {
    run('UPDATE doctors SET active=0 WHERE id=? AND clinic_id=?', int(req.params.id), clinic(req));
    res.json({ ok: true });
  });

  // ---------- patients ----------
  app.get('/api/patients', (req: AuthedRequest, res) => {
    const q = D.normalizeArabic(str(req.query.q));
    const status = str(req.query.status);
    let rows = all('SELECT * FROM patients WHERE clinic_id=? ORDER BY name', clinic(req));
    if (status) rows = rows.filter((p) => p.status === status);
    if (q) rows = rows.filter((p) => D.normalizeArabic(str(p.name)).includes(q)
      || str(p.phone_norm).includes(q.replace(/\D/g, '')) && q.replace(/\D/g, '').length >= 3
      || D.normalizeArabic(str(p.code)).includes(q));
    const counts = new Map(all('SELECT patient_id,COUNT(*) c,MAX(visit_date) last FROM visits WHERE clinic_id=? GROUP BY patient_id', clinic(req))
      .map((r) => [int(r.patient_id), r]));
    res.json({ patients: rows.map((p) => ({ ...patientView(p),
      visitCount: int(counts.get(int(p.id))?.c), lastVisit: counts.get(int(p.id))?.last || null })) });
  });
  app.post('/api/patients', (req: AuthedRequest, res) => {
    const name = str(req.body?.name);
    if (!name) return err(res, 400, 'اسم المريض مطلوب');
    const phone = str(req.body?.phone);
    const idDigits = str(req.body?.nationalId).replace(/\D/g, '');
    const r = run(`INSERT INTO patients (clinic_id,code,name,phone,phone_norm,dob,sex,blood_type,id_last4,address,
      allergies_json,chronic_json,chronic_meds_json,notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      clinic(req), code('SH'), name, phone, D.normalizePhone(phone), str(req.body?.dob),
      req.body?.sex === 'female' ? 'female' : 'male', str(req.body?.bloodType),
      idDigits ? idDigits.slice(-4) : '', str(req.body?.address),
      JSON.stringify(strList(req.body?.allergies)), JSON.stringify(strList(req.body?.chronic)),
      JSON.stringify(strList(req.body?.chronicMeds)), str(req.body?.notes));
    audit(db, clinic(req), 'patient.create', name);
    res.status(201).json({ patient: patientView(get('SELECT * FROM patients WHERE id=?', Number(r.lastInsertRowid)) as Row) });
  });
  app.get('/api/patients/:id', async (req: AuthedRequest, res) => {
    const p = ownPatient(clinic(req), req.params.id);
    if (!p) return err(res, 404, 'المريض غير موجود');
    const age = p.dob ? D.ageYears(str(p.dob)) : 30;
    const visits = all(`SELECT v.*,d.name doctor_name FROM visits v LEFT JOIN doctors d ON d.id=v.doctor_id
      WHERE v.patient_id=? AND v.clinic_id=? ORDER BY v.visit_date DESC,v.id DESC`, p.id, clinic(req))
      .map((v) => visitView(v, str(p.dob)));
    const prescriptions = all(`SELECT r.*,d.name doctor_name FROM prescriptions r LEFT JOIN doctors d ON d.id=r.doctor_id
      WHERE r.patient_id=? AND r.clinic_id=? ORDER BY r.rx_date DESC,r.id DESC`, p.id, clinic(req))
      .map((r) => ({ ...r, warnings: parseJson(r.warnings_json, []), items: rxItems(r.id) }));
    const labs = all('SELECT * FROM labs WHERE patient_id=? AND clinic_id=? ORDER BY taken_date DESC,id DESC', p.id, clinic(req))
      .map((l) => labView(l, str(p.sex), age));
    const followups = all('SELECT * FROM followups WHERE patient_id=? AND clinic_id=? ORDER BY due_date', p.id, clinic(req))
      .map((f) => ({ ...f, statusInfo: D.followUpStatus(str(f.due_date)) }));
    const cardQr = await QRCode.toDataURL(`shifa:patient:${p.code}`, { width: 220, margin: 1 }).catch(() => '');
    res.json({ patient: patientView(p), visits, prescriptions, labs, followups, cardQr });
  });
  app.put('/api/patients/:id', (req: AuthedRequest, res) => {
    const p = ownPatient(clinic(req), req.params.id);
    if (!p) return err(res, 404, 'المريض غير موجود');
    const phone = str(req.body?.phone, str(p.phone));
    const idDigits = str(req.body?.nationalId).replace(/\D/g, '');
    run(`UPDATE patients SET name=?,phone=?,phone_norm=?,dob=?,sex=?,blood_type=?,id_last4=?,address=?,
      allergies_json=?,chronic_json=?,chronic_meds_json=?,notes=?,status=? WHERE id=?`,
      str(req.body?.name) || str(p.name), phone, D.normalizePhone(phone), str(req.body?.dob, str(p.dob)),
      req.body?.sex === 'female' ? 'female' : 'male', str(req.body?.bloodType, str(p.blood_type)),
      idDigits ? idDigits.slice(-4) : str(p.id_last4), str(req.body?.address, str(p.address)),
      JSON.stringify(strList(req.body?.allergies)), JSON.stringify(strList(req.body?.chronic)),
      JSON.stringify(strList(req.body?.chronicMeds)), str(req.body?.notes, str(p.notes)),
      str(req.body?.status, str(p.status)), p.id);
    audit(db, clinic(req), 'patient.update', str(p.name));
    res.json({ patient: patientView(ownPatient(clinic(req), p.id) as Row) });
  });
  app.delete('/api/patients/:id', (req: AuthedRequest, res) => {
    run("UPDATE patients SET status='archived' WHERE id=? AND clinic_id=?", int(req.params.id), clinic(req));
    audit(db, clinic(req), 'patient.archive', String(req.params.id));
    res.json({ ok: true });
  });

  // ---------- visits ----------
  app.get('/api/visits', (req: AuthedRequest, res) => {
    const date = str(req.query.date);
    const patientId = int(req.query.patientId);
    let rows = all(`SELECT v.*,p.name patient_name,p.code patient_code,p.dob,d.name doctor_name
      FROM visits v JOIN patients p ON p.id=v.patient_id LEFT JOIN doctors d ON d.id=v.doctor_id
      WHERE v.clinic_id=? ORDER BY v.visit_date DESC,v.id DESC LIMIT 300`, clinic(req));
    if (date) rows = rows.filter((v) => v.visit_date === date);
    if (patientId) rows = rows.filter((v) => int(v.patient_id) === patientId);
    res.json({ visits: rows.map((v) => visitView(v, str(v.dob))) });
  });
  app.post('/api/patients/:id/visits', (req: AuthedRequest, res) => {
    const p = ownPatient(clinic(req), req.params.id);
    if (!p) return err(res, 404, 'المريض غير موجود');
    const b = req.body || {};
    const vitals: D.Vitals = {
      systolic: num(b.vitals?.systolic) || null, diastolic: num(b.vitals?.diastolic) || null,
      pulse: num(b.vitals?.pulse) || null, tempC: num(b.vitals?.tempC) || null,
      spo2: num(b.vitals?.spo2) || null, respRate: num(b.vitals?.respRate) || null,
      weightKg: num(b.vitals?.weightKg) || null, heightCm: num(b.vitals?.heightCm) || null,
      glucoseMgDl: num(b.vitals?.glucoseMgDl) || null, glucoseFasting: !!b.vitals?.glucoseFasting,
    };
    const visitDate = str(b.visitDate) || today();
    const r = run(`INSERT INTO visits (clinic_id,patient_id,doctor_id,visit_date,complaint,subjective,objective,
      assessment,plan,diagnosis_code,diagnosis_text,vitals_json,fee_minor,paid_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      clinic(req), p.id, int(b.doctorId) || null, visitDate, str(b.complaint), str(b.subjective),
      str(b.objective), str(b.assessment), str(b.plan), str(b.diagnosisCode), str(b.diagnosisText),
      JSON.stringify(vitals), int(b.feeMinor), int(b.paidMinor));
    const visitId = Number(r.lastInsertRowid);
    // chronic conditions recorded on the patient can be extended from a visit
    if (str(b.diagnosisCode) && D.conditionByCode(str(b.diagnosisCode))?.chronic) {
      const chronic = parseJson<string[]>(p.chronic_json, []);
      if (!chronic.includes(str(b.diagnosisCode))) {
        run('UPDATE patients SET chronic_json=? WHERE id=?', JSON.stringify([...chronic, str(b.diagnosisCode)]), p.id);
      }
    }
    let followup: Row | null = null;
    const codes = [...parseJson<string[]>(p.chronic_json, []), str(b.diagnosisCode)].filter(Boolean);
    const next = b.noFollowUp ? null : D.nextFollowUp(visitDate, codes, int(b.followUpDays) || undefined);
    if (next) {
      const fr = run('INSERT INTO followups (clinic_id,patient_id,visit_id,due_date,reason) VALUES (?,?,?,?,?)',
        clinic(req), p.id, visitId, next.due, next.reasonAr);
      followup = get('SELECT * FROM followups WHERE id=?', Number(fr.lastInsertRowid)) || null;
    }
    audit(db, clinic(req), 'visit.create', `${p.name} — ${str(b.diagnosisCode) || str(b.complaint)}`);
    const visit = get('SELECT * FROM visits WHERE id=?', visitId) as Row;
    res.status(201).json({ visit: visitView(visit, str(p.dob)), followup });
  });

  // ---------- prescriptions ----------
  app.post('/api/rx/check', (req: AuthedRequest, res) => {
    const p = ownPatient(clinic(req), req.body?.patientId);
    if (!p) return err(res, 404, 'المريض غير موجود');
    const warnings = D.checkPrescription({
      allergies: parseJson<string[]>(p.allergies_json, []),
      currentMeds: parseJson<string[]>(p.chronic_meds_json, []),
      newDrugs: strList(req.body?.drugs),
    });
    res.json({ warnings, disclaimer: 'فحص تحذيري من قائمة محدودة غير شاملة — لا يغني عن حكم الطبيب ومراجعته' });
  });
  app.get('/api/prescriptions', (req: AuthedRequest, res) => {
    const patientId = int(req.query.patientId);
    let rows = all(`SELECT r.*,p.name patient_name,p.code patient_code,d.name doctor_name
      FROM prescriptions r JOIN patients p ON p.id=r.patient_id LEFT JOIN doctors d ON d.id=r.doctor_id
      WHERE r.clinic_id=? ORDER BY r.rx_date DESC,r.id DESC LIMIT 300`, clinic(req));
    if (patientId) rows = rows.filter((r) => int(r.patient_id) === patientId);
    res.json({ prescriptions: rows.map((r) => ({ ...r, warnings: parseJson(r.warnings_json, []), items: rxItems(r.id) })) });
  });
  app.post('/api/prescriptions', (req: AuthedRequest, res) => {
    const p = ownPatient(clinic(req), req.body?.patientId);
    if (!p) return err(res, 404, 'المريض غير موجود');
    const items = Array.isArray(req.body?.items) ? req.body.items.filter((i: Row) => str(i.drugName)) : [];
    if (!items.length) return err(res, 400, 'أضف دواء واحدًا على الأقل للوصفة');
    const warnings = D.checkPrescription({
      allergies: parseJson<string[]>(p.allergies_json, []),
      currentMeds: parseJson<string[]>(p.chronic_meds_json, []),
      newDrugs: items.map((i: Row) => str(i.drugName)),
    });
    const overrideReason = str(req.body?.overrideReason);
    if (warnings.some((w) => w.severity === 'high') && !overrideReason) {
      return res.status(422).json({ error: 'توجد تحذيرات عالية الخطورة — راجعها واكتب سبب التجاوز للمتابعة', warnings });
    }
    const rxDate = str(req.body?.rxDate) || today();
    const r = run(`INSERT INTO prescriptions (clinic_id,patient_id,visit_id,doctor_id,code,rx_date,warnings_json,override_reason,notes)
      VALUES (?,?,?,?,?,?,?,?,?)`, clinic(req), p.id, int(req.body?.visitId) || null, int(req.body?.doctorId) || null,
      code('RX'), rxDate, JSON.stringify(warnings), overrideReason, str(req.body?.notes));
    const rxId = Number(r.lastInsertRowid);
    for (const i of items as Row[]) {
      const sched = D.rxSchedule({ frequency: str(i.frequency, 'QD'), durationDays: int(i.durationDays, 7),
        doseQty: num(i.doseQty, 1), unit: str(i.unit, 'حبة'), startDate: rxDate, timingAr: str(i.timing) });
      run(`INSERT INTO prescription_items (clinic_id,prescription_id,drug_name,strength,form,dose_qty,unit,
        frequency,duration_days,timing,instructions_ar,total_qty,refill_due) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        clinic(req), rxId, str(i.drugName), str(i.strength), str(i.form, 'أقراص'), num(i.doseQty, 1),
        str(i.unit, 'حبة'), str(i.frequency, 'QD'), int(i.durationDays, 7), str(i.timing),
        sched.instructionAr, sched.totalQty, sched.refillDue);
    }
    audit(db, clinic(req), 'rx.create', `${p.name}${overrideReason ? ' — تجاوز تحذير: ' + overrideReason : ''}`);
    const rx = get('SELECT * FROM prescriptions WHERE id=?', rxId) as Row;
    res.status(201).json({ prescription: { ...rx, warnings, items: rxItems(rxId) } });
  });
  app.get('/api/prescriptions/:id', async (req: AuthedRequest, res) => {
    const rx = get(`SELECT r.*,p.name patient_name,p.code patient_code,p.dob,p.sex,p.allergies_json,d.name doctor_name,d.specialty
      FROM prescriptions r JOIN patients p ON p.id=r.patient_id LEFT JOIN doctors d ON d.id=r.doctor_id
      WHERE r.id=? AND r.clinic_id=?`, int(req.params.id), clinic(req));
    if (!rx) return err(res, 404, 'الوصفة غير موجودة');
    const qr = await QRCode.toDataURL(`shifa:rx:${rx.code}`, { width: 200, margin: 1 }).catch(() => '');
    res.json({ prescription: { ...rx, warnings: parseJson(rx.warnings_json, []),
      allergies: parseJson<string[]>(rx.allergies_json, []),
      ageLabel: rx.dob ? D.ageLabel(str(rx.dob), str(rx.rx_date)) : '', items: rxItems(rx.id), qr },
      clinic: clinicRow(clinic(req)) });
  });
  app.patch('/api/prescriptions/:id', (req: AuthedRequest, res) => {
    const status = ['active', 'completed', 'cancelled'].includes(str(req.body?.status)) ? str(req.body.status) : 'active';
    run('UPDATE prescriptions SET status=? WHERE id=? AND clinic_id=?', status, int(req.params.id), clinic(req));
    res.json({ ok: true });
  });

  // ---------- labs ----------
  app.get('/api/labs', (req: AuthedRequest, res) => {
    const patientId = int(req.query.patientId);
    const testCode = str(req.query.testCode);
    let rows = all(`SELECT l.*,p.name patient_name,p.sex,p.dob FROM labs l JOIN patients p ON p.id=l.patient_id
      WHERE l.clinic_id=? ORDER BY l.taken_date DESC,l.id DESC LIMIT 500`, clinic(req));
    if (patientId) rows = rows.filter((l) => int(l.patient_id) === patientId);
    if (testCode) rows = rows.filter((l) => l.test_code === testCode);
    const byKey = new Map<string, Row[]>();
    for (const l of [...rows].reverse()) {
      const key = `${l.patient_id}:${l.test_code}`;
      byKey.set(key, [...(byKey.get(key) || []), l]);
    }
    res.json({ labs: rows.map((l) => {
      const series = byKey.get(`${l.patient_id}:${l.test_code}`) || [];
      const idx = series.findIndex((s) => s.id === l.id);
      const prev = idx > 0 ? series[idx - 1] : null;
      return { ...labView(l, str(l.sex), l.dob ? D.ageYears(str(l.dob)) : 30),
        trend: prev ? D.labTrend(num(prev.value), num(l.value)) : null };
    }) });
  });
  app.post('/api/labs', (req: AuthedRequest, res) => {
    const p = ownPatient(clinic(req), req.body?.patientId);
    if (!p) return err(res, 404, 'المريض غير موجود');
    const testCode = str(req.body?.testCode);
    const value = num(req.body?.value, NaN);
    if (!testCode || !isFinite(value)) return err(res, 400, 'نوع الفحص وقيمته مطلوبان');
    const age = p.dob ? D.ageYears(str(p.dob)) : 30;
    const flag = D.labFlag(testCode, value, str(p.sex), age);
    const r = run(`INSERT INTO labs (clinic_id,patient_id,visit_id,test_code,value,unit,taken_date,flag_level,notes)
      VALUES (?,?,?,?,?,?,?,?,?)`, clinic(req), p.id, int(req.body?.visitId) || null, testCode, value,
      str(req.body?.unit) || flag.unit, str(req.body?.takenDate) || today(), flag.level, str(req.body?.notes));
    if (flag.level === 'critical') notify(db, clinic(req), str(p.phone), `نتيجة حرجة: ${flag.messageAr} للمريض ${p.name} (${p.code})`);
    audit(db, clinic(req), 'lab.create', `${p.name} — ${testCode}=${value} (${flag.level})`);
    const lab = get('SELECT * FROM labs WHERE id=?', Number(r.lastInsertRowid)) as Row;
    res.status(201).json({ lab: labView(lab, str(p.sex), age) });
  });
  app.delete('/api/labs/:id', (req: AuthedRequest, res) => {
    run('DELETE FROM labs WHERE id=? AND clinic_id=?', int(req.params.id), clinic(req));
    res.json({ ok: true });
  });

  // ---------- follow-ups ----------
  app.get('/api/followups', (req: AuthedRequest, res) => {
    const status = str(req.query.status);
    let rows = all(`SELECT f.*,p.name patient_name,p.code patient_code,p.phone FROM followups f
      JOIN patients p ON p.id=f.patient_id WHERE f.clinic_id=? ORDER BY f.due_date`, clinic(req));
    if (status) rows = rows.filter((f) => f.status === status);
    res.json({ followups: rows.map((f) => ({ ...f, statusInfo: D.followUpStatus(str(f.due_date)) })) });
  });
  app.post('/api/followups', (req: AuthedRequest, res) => {
    const p = ownPatient(clinic(req), req.body?.patientId);
    if (!p) return err(res, 404, 'المريض غير موجود');
    if (!str(req.body?.dueDate)) return err(res, 400, 'تاريخ المتابعة مطلوب');
    const r = run('INSERT INTO followups (clinic_id,patient_id,due_date,reason,notes) VALUES (?,?,?,?,?)',
      clinic(req), p.id, str(req.body.dueDate), str(req.body?.reason, 'متابعة'), str(req.body?.notes));
    res.status(201).json({ followup: get('SELECT * FROM followups WHERE id=?', Number(r.lastInsertRowid)) });
  });
  app.patch('/api/followups/:id', (req: AuthedRequest, res) => {
    const f = get('SELECT * FROM followups WHERE id=? AND clinic_id=?', int(req.params.id), clinic(req));
    if (!f) return err(res, 404, 'المتابعة غير موجودة');
    const action = str(req.body?.action);
    if (action === 'complete') {
      run("UPDATE followups SET status='done',completed_date=? WHERE id=?", today(), f.id);
      audit(db, clinic(req), 'followup.complete', String(f.id));
    } else if (action === 'reschedule') {
      const due = str(req.body?.dueDate);
      if (!due) return err(res, 400, 'التاريخ الجديد مطلوب');
      run("UPDATE followups SET status='pending',due_date=? WHERE id=?", due, f.id);
      audit(db, clinic(req), 'followup.reschedule', `${f.id} -> ${due}`);
    } else if (action === 'cancel') {
      run("UPDATE followups SET status='cancelled' WHERE id=?", f.id);
    } else return err(res, 400, 'إجراء غير معروف');
    res.json({ followup: get('SELECT * FROM followups WHERE id=?', f.id) });
  });
  app.post('/api/followups/remind', (req: AuthedRequest, res) => {
    const rows = all(`SELECT f.*,p.name patient_name,p.phone FROM followups f JOIN patients p ON p.id=f.patient_id
      WHERE f.clinic_id=? AND f.status='pending' AND f.due_date<=? ORDER BY f.due_date`,
      clinic(req), D.addDays(today(), 7));
    for (const f of rows) {
      notify(db, clinic(req), str(f.phone),
        `تذكير متابعة: ${f.patient_name} — ${f.reason} بتاريخ ${f.due_date} في ${str(clinicRow(clinic(req))?.name)}`);
    }
    audit(db, clinic(req), 'followup.remind', `${rows.length} تذكير`);
    res.json({ reminded: rows.length });
  });

  // ---------- dashboard / reports / logs ----------
  app.get('/api/dashboard', (req: AuthedRequest, res) => {
    const id = clinic(req); const t = today();
    const patients = all("SELECT * FROM patients WHERE clinic_id=? AND status='active'", id);
    const visitsToday = all(`SELECT v.*,p.name patient_name,p.dob FROM visits v JOIN patients p ON p.id=v.patient_id
      WHERE v.clinic_id=? AND v.visit_date=? ORDER BY v.id DESC`, id, t);
    const pendingFu = all(`SELECT f.*,p.name patient_name,p.phone FROM followups f JOIN patients p ON p.id=f.patient_id
      WHERE f.clinic_id=? AND f.status='pending' ORDER BY f.due_date`, id)
      .map((f) => ({ ...f, statusInfo: D.followUpStatus(str(f.due_date), t) }));
    const abnormalLabs = all(`SELECT l.*,p.name patient_name,p.sex,p.dob FROM labs l JOIN patients p ON p.id=l.patient_id
      WHERE l.clinic_id=? AND l.flag_level<>'normal' ORDER BY l.taken_date DESC LIMIT 20`, id)
      .map((l) => labView(l, str(l.sex), l.dob ? D.ageYears(str(l.dob)) : 30));
    const chronicCounts: Record<string, number> = {};
    for (const p of patients) for (const c of parseJson<string[]>(p.chronic_json, [])) chronicCounts[c] = (chronicCounts[c] || 0) + 1;
    const fees = get('SELECT COALESCE(SUM(fee_minor),0) fees,COALESCE(SUM(paid_minor),0) paid FROM visits WHERE clinic_id=? AND visit_date>=?', id, t.slice(0, 8) + '01');
    res.json({
      patients: patients.length,
      pediatric: patients.filter((p) => p.dob && D.isPediatric(str(p.dob), t)).length,
      withAllergies: patients.filter((p) => parseJson<string[]>(p.allergies_json, []).length).length,
      visitsToday: visitsToday.map((v) => visitView(v, str(v.dob))),
      visitsThisMonth: int(get('SELECT COUNT(*) c FROM visits WHERE clinic_id=? AND visit_date>=?', id, t.slice(0, 8) + '01')?.c),
      feesThisMonthMinor: int(fees?.fees), paidThisMonthMinor: int(fees?.paid),
      overdueFollowups: pendingFu.filter((f) => f.statusInfo.status === 'overdue'),
      dueSoonFollowups: pendingFu.filter((f) => f.statusInfo.status === 'due-soon'),
      abnormalLabs,
      chronic: Object.entries(chronicCounts).map(([c, n]) => ({ code: c, labelAr: D.conditionByCode(c)?.labelAr || c, count: n }))
        .sort((a, b) => b.count - a.count),
      activePrescriptions: int(get("SELECT COUNT(*) c FROM prescriptions WHERE clinic_id=? AND status='active'", id)?.c),
    });
  });
  app.get('/api/reports/stats.csv', (req: AuthedRequest, res) => {
    const id = clinic(req);
    const patients = all("SELECT * FROM patients WHERE clinic_id=? AND status='active'", id);
    const rows: unknown[][] = [['تقرير إحصائي مجهول الهوية — شفاء'], ['المؤشر', 'القيمة'],
      ['عدد المرضى النشطين', patients.length],
      ['ذكور', patients.filter((p) => p.sex === 'male').length],
      ['إناث', patients.filter((p) => p.sex === 'female').length],
      ['أطفال دون ١٢ سنة', patients.filter((p) => p.dob && D.isPediatric(str(p.dob))).length],
      ['مرضى لديهم حساسية مسجلة', patients.filter((p) => parseJson<string[]>(p.allergies_json, []).length).length],
      [], ['الحالة المزمنة', 'عدد المرضى']];
    const counts: Record<string, number> = {};
    for (const p of patients) for (const c of parseJson<string[]>(p.chronic_json, [])) counts[c] = (counts[c] || 0) + 1;
    for (const [c, n] of Object.entries(counts).sort((a, b) => b[1] - a[1])) rows.push([D.conditionByCode(c)?.labelAr || c, n]);
    rows.push([], ['الشهر', 'عدد الزيارات']);
    for (const r of all("SELECT substr(visit_date,1,7) m,COUNT(*) c FROM visits WHERE clinic_id=? GROUP BY m ORDER BY m", id)) rows.push([r.m, r.c]);
    rows.push([], ['نتيجة الفحوصات', 'العدد']);
    for (const r of all('SELECT flag_level,COUNT(*) c FROM labs WHERE clinic_id=? GROUP BY flag_level', id)) rows.push([r.flag_level, r.c]);
    rows.push([], ['المتابعات', 'العدد']);
    for (const r of all('SELECT status,COUNT(*) c FROM followups WHERE clinic_id=? GROUP BY status', id)) rows.push([r.status, r.c]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="shifa-stats.csv"');
    res.send(D.csvDoc(rows));
  });
  app.get('/api/notifications', (req: AuthedRequest, res) =>
    res.json({ notifications: all('SELECT * FROM notifications WHERE clinic_id=? ORDER BY id DESC LIMIT 100', clinic(req)) }));
  app.get('/api/audit', (req: AuthedRequest, res) =>
    res.json({ audit: all('SELECT * FROM audit_log WHERE clinic_id=? ORDER BY id DESC LIMIT 100', clinic(req)) }));

  // ---------- patient portal (own record only) ----------
  const hits = new Map<string, number[]>();
  const rateLimited = (ip: string): boolean => {
    const now = Date.now();
    const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
    list.push(now); hits.set(ip, list);
    return list.length > 30;
  };
  app.post('/api/public/patient/:slug', (req, res) => {
    if (rateLimited(req.ip || '')) return err(res, 429, 'محاولات كثيرة — انتظر دقيقة');
    const clinicRowPublic = get('SELECT id,name,city,phone FROM users WHERE slug=?', str(req.params.slug));
    const phoneNorm = D.normalizePhone(str(req.body?.phone));
    const p = clinicRowPublic
      ? get('SELECT * FROM patients WHERE clinic_id=? AND code=? AND phone_norm=?',
          clinicRowPublic.id, str(req.body?.code).toUpperCase(), phoneNorm)
      : undefined;
    // identical generic error for wrong slug / code / phone: no enumeration
    if (!clinicRowPublic || !p || !phoneNorm) return err(res, 404, 'لم يتم العثور على ملف بهذه البيانات');
    const age = p.dob ? D.ageYears(str(p.dob)) : 30;
    res.json({
      clinic: { name: clinicRowPublic.name, city: clinicRowPublic.city, phone: clinicRowPublic.phone },
      patient: { name: p.name, code: p.code, bloodType: p.blood_type,
        allergies: parseJson<string[]>(p.allergies_json, []),
        chronicLabels: parseJson<string[]>(p.chronic_json, []).map((c) => D.conditionByCode(c)?.labelAr || c),
        chronicMeds: parseJson<string[]>(p.chronic_meds_json, []) },
      visits: all(`SELECT v.visit_date,v.diagnosis_code,v.diagnosis_text,v.plan,d.name doctor_name
        FROM visits v LEFT JOIN doctors d ON d.id=v.doctor_id
        WHERE v.patient_id=? AND v.clinic_id=? ORDER BY v.visit_date DESC LIMIT 30`, p.id, clinicRowPublic.id)
        .map((v) => ({ ...v, diagnosisLabel: D.conditionByCode(str(v.diagnosis_code))?.labelAr || str(v.diagnosis_text) })),
      prescriptions: all(`SELECT r.code,r.rx_date,r.status FROM prescriptions r
        WHERE r.patient_id=? AND r.clinic_id=? ORDER BY r.rx_date DESC LIMIT 20`, p.id, clinicRowPublic.id)
        .map((r) => ({ ...r, items: all(`SELECT drug_name,strength,instructions_ar,refill_due
          FROM prescription_items WHERE prescription_id=(SELECT id FROM prescriptions WHERE code=?)`, r.code) })),
      labs: all('SELECT * FROM labs WHERE patient_id=? AND clinic_id=? ORDER BY taken_date DESC LIMIT 30', p.id, clinicRowPublic.id)
        .map((l) => labView(l, str(p.sex), age)),
      followups: all("SELECT due_date,reason,status FROM followups WHERE patient_id=? AND clinic_id=? AND status='pending' ORDER BY due_date",
        p.id, clinicRowPublic.id).map((f) => ({ ...f, statusInfo: D.followUpStatus(str(f.due_date)) })),
    });
  });

  const dist = join(process.cwd(), 'dist-client');
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get('*', (req, res, next) => { if (req.path.startsWith('/api/')) return next(); res.sendFile(join(dist, 'index.html')); });
  }
  return app;
}
