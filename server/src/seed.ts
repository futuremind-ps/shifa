import type { Db } from './db.js';
import { hashPassword } from './auth.js';
import * as D from './domain.js';

// Fictional demo data only — no real patients. Idempotent: seeds only an
// empty database. Disable with SEED_DEMO=0.
export function seedDemo(db: Db): boolean {
  const row = db.prepare('SELECT COUNT(*) c FROM users').get() as { c: number };
  if (row.c > 0) return false;
  const today = D.todayISO();
  const year = Number(today.slice(0, 4));
  const dobForAge = (age: number, month = '03', day = '15') => `${year - age}-${month}-${day}`;
  const run = (sql: string, ...p: unknown[]) => db.prepare(sql).run(...(p as never[]));

  const clinicId = Number(run(`INSERT INTO users (name,email,password_hash,slug,city,address,phone,currency)
    VALUES (?,?,?,?,?,?,?,?)`, 'عيادة الشفاء (بيانات تجريبية)', 'demo@shifa.app', hashPassword('demo1234'),
    'shifa', 'رام الله', 'شارع الإرسال، عمارة النور', '022950000', 'ILS').lastInsertRowid);
  const doc1 = Number(run('INSERT INTO doctors (clinic_id,name,specialty,phone,license_no) VALUES (?,?,?,?,?)',
    clinicId, 'د. ليلى حداد', 'طب عام وباطني', '0599000111', 'PS-1001').lastInsertRowid);
  const doc2 = Number(run('INSERT INTO doctors (clinic_id,name,specialty,phone,license_no) VALUES (?,?,?,?,?)',
    clinicId, 'د. عمر ناصر', 'طب أطفال', '0599000222', 'PS-1002').lastInsertRowid);

  interface SeedPatient { code: string; name: string; age: number; sex: string; blood: string;
    allergies?: string[]; chronic?: string[]; meds?: string[]; phone?: string }
  const patients: SeedPatient[] = [
    { code: 'SH-DEMO01', name: 'محمد أبو سامر (تجريبي)', age: 58, sex: 'male', blood: 'O+', phone: '0599100001',
      chronic: ['diabetes', 'hypertension', 'dyslipidemia'], meds: ['Metformin 850mg', 'Lisinopril 10mg', 'Atorvastatin 20mg'] },
    { code: 'SH-DEMO02', name: 'فاطمة الزهراء (تجريبي)', age: 45, sex: 'female', blood: 'A+',
      chronic: ['hypothyroid', 'anemia'], meds: ['Levothyroxine 75mcg'] },
    { code: 'SH-DEMO03', name: 'يوسف الصغير (تجريبي)', age: 7, sex: 'male', blood: 'B+',
      allergies: ['بنسلين'], chronic: ['asthma'], meds: ['Salbutamol inhaler'] },
    { code: 'SH-DEMO04', name: 'حاجة أم خالد (تجريبي)', age: 72, sex: 'female', blood: 'O-',
      chronic: ['hypertension', 'ckd', 'osteoarthritis'], meds: ['Amlodipine 5mg', 'Furosemide 40mg'], allergies: ['سلفا'] },
    { code: 'SH-DEMO05', name: 'أحمد الشاب (تجريبي)', age: 29, sex: 'male', blood: 'AB+', chronic: ['allergic_rhinitis'] },
    { code: 'SH-DEMO06', name: 'سارة المعلمة (تجريبي)', age: 34, sex: 'female', blood: 'A-', chronic: ['migraine'], allergies: ['أسبرين'] },
    { code: 'SH-DEMO07', name: 'خليل السائق (تجريبي)', age: 51, sex: 'male', blood: 'O+',
      chronic: ['diabetes', 'obesity', 'fatty_liver'], meds: ['Metformin 1000mg', 'Glimepiride 2mg'] },
    { code: 'SH-DEMO08', name: 'نور الطالبة (تجريبي)', age: 21, sex: 'female', blood: 'B-', chronic: ['vitd_deficiency', 'anemia'] },
    { code: 'SH-DEMO09', name: 'عمر الرضيع (تجريبي)', age: 1, sex: 'male', blood: 'O+' },
    { code: 'SH-DEMO10', name: 'ريم الأم (تجريبي)', age: 38, sex: 'female', blood: 'A+', chronic: ['gerd'], meds: ['Omeprazole 20mg'] },
    { code: 'SH-DEMO11', name: 'سامي التاجر (تجريبي)', age: 63, sex: 'male', blood: 'B+',
      chronic: ['cad', 'hypertension'], meds: ['Aspirin 100mg', 'Clopidogrel 75mg', 'Bisoprolol 5mg'], allergies: ['بنسلين'] },
    { code: 'SH-DEMO12', name: 'هند الجدة (تجريبي)', age: 80, sex: 'female', blood: 'O+', chronic: ['hypertension', 'af'], meds: ['Warfarin 5mg'] },
    { code: 'SH-DEMO13', name: 'كريم الرياضي (تجريبي)', age: 26, sex: 'male', blood: 'A+' },
    { code: 'SH-DEMO14', name: 'ليان الصغيرة (تجريبي)', age: 4, sex: 'female', blood: 'AB-', chronic: ['asthma'] },
  ];
  const ids = new Map<string, number>();
  patients.forEach((p, i) => {
    const phone = p.phone || `05991000${String(i + 2).padStart(2, '0')}`;
    const id = Number(run(`INSERT INTO patients (clinic_id,code,name,phone,phone_norm,dob,sex,blood_type,
      id_last4,address,allergies_json,chronic_json,chronic_meds_json,notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      clinicId, p.code, p.name, phone, D.normalizePhone(phone), dobForAge(p.age), p.sex, p.blood,
      String(1000 + i), 'حي تجريبي', JSON.stringify(p.allergies || []), JSON.stringify(p.chronic || []),
      JSON.stringify(p.meds || []), 'بيانات خيالية للعرض فقط').lastInsertRowid);
    ids.set(p.code, id);
  });

  const visit = (patientCode: string, doctor: number, daysAgo: number, complaint: string,
    diagnosis: string, vitals: D.Vitals, fee = 5000): number => Number(run(`INSERT INTO visits
    (clinic_id,patient_id,doctor_id,visit_date,complaint,subjective,objective,assessment,plan,
     diagnosis_code,vitals_json,fee_minor,paid_minor) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    clinicId, ids.get(patientCode), doctor, D.addDays(today, -daysAgo), complaint,
    complaint, 'فحص سريري ضمن المعتاد ما لم يُذكر غير ذلك', D.conditionByCode(diagnosis)?.labelAr || diagnosis,
    'خطة علاج ومتابعة حسب الموعد', diagnosis, JSON.stringify(vitals), fee, fee).lastInsertRowid);

  const v1 = visit('SH-DEMO01', doc1, 0, 'مراجعة سكري وضغط دورية', 'diabetes',
    { systolic: 148, diastolic: 92, pulse: 82, tempC: 36.8, spo2: 97, weightKg: 88, heightCm: 172, glucoseMgDl: 168, glucoseFasting: true });
  visit('SH-DEMO01', doc1, 95, 'مراجعة سكري', 'diabetes',
    { systolic: 138, diastolic: 86, pulse: 78, weightKg: 90, heightCm: 172, glucoseMgDl: 142, glucoseFasting: true });
  const v3 = visit('SH-DEMO03', doc2, 0, 'سعال وصفير خفيف منذ يومين', 'asthma',
    { pulse: 112, tempC: 37.9, spo2: 95, respRate: 26, weightKg: 23, heightCm: 122 }, 4000);
  visit('SH-DEMO05', doc1, 1, 'عطاس وحكة أنف موسمية', 'allergic_rhinitis', { systolic: 118, diastolic: 76, pulse: 70, tempC: 36.6 });
  visit('SH-DEMO09', doc2, 2, 'حمى وسيلان أنف', 'uri', { pulse: 138, tempC: 38.4, spo2: 98, respRate: 38, weightKg: 9.5, heightCm: 76 }, 4000);
  visit('SH-DEMO07', doc1, 6, 'مراجعة سكري ووزن', 'diabetes',
    { systolic: 132, diastolic: 84, pulse: 88, weightKg: 104, heightCm: 175, glucoseMgDl: 190, glucoseFasting: true });
  visit('SH-DEMO13', doc1, 3, 'ألم عضلي بعد تمرين', 'myalgia', { systolic: 122, diastolic: 78, pulse: 64, tempC: 36.7 });
  visit('SH-DEMO04', doc1, 20, 'مراجعة ضغط وكلى', 'ckd', { systolic: 152, diastolic: 88, pulse: 76, weightKg: 68, heightCm: 158 });

  const rx = (patientCode: string, doctor: number, visitId: number | null, daysAgo: number,
    items: { drug: string; strength: string; freq: string; days: number; timing?: string; unit?: string; form?: string }[],
    warnings: D.RxWarning[] = [], override = ''): void => {
    const rxDate = D.addDays(today, -daysAgo);
    const rxId = Number(run(`INSERT INTO prescriptions (clinic_id,patient_id,visit_id,doctor_id,code,rx_date,warnings_json,override_reason,notes)
      VALUES (?,?,?,?,?,?,?,?,?)`, clinicId, ids.get(patientCode), visitId, doctor,
      'RX-DEMO' + Math.floor(Math.random() * 90000 + 10000), rxDate, JSON.stringify(warnings), override,
      'وصفة تجريبية').lastInsertRowid);
    for (const i of items) {
      const s = D.rxSchedule({ frequency: i.freq, durationDays: i.days, unit: i.unit || 'حبة', startDate: rxDate, timingAr: i.timing });
      run(`INSERT INTO prescription_items (clinic_id,prescription_id,drug_name,strength,form,dose_qty,unit,
        frequency,duration_days,timing,instructions_ar,total_qty,refill_due) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        clinicId, rxId, i.drug, i.strength, i.form || 'أقراص', 1, i.unit || 'حبة', i.freq, i.days,
        i.timing || '', s.instructionAr, s.totalQty, s.refillDue);
    }
  };
  rx('SH-DEMO01', doc1, v1, 0, [
    { drug: 'Metformin', strength: '850mg', freq: 'BID', days: 90, timing: 'بعد الأكل' },
    { drug: 'Lisinopril', strength: '10mg', freq: 'QD', days: 90, timing: 'صباحًا' },
    { drug: 'Atorvastatin', strength: '20mg', freq: 'QD', days: 90, timing: 'مساءً' },
  ]);
  rx('SH-DEMO03', doc2, v3, 0, [
    { drug: 'Salbutamol inhaler', strength: '100mcg', freq: 'PRN', days: 30, unit: 'بخة', form: 'بخاخ' },
    { drug: 'Paracetamol syrup', strength: '250mg/5ml', freq: 'Q8H', days: 3, unit: 'مل', form: 'شراب' },
  ]);
  rx('SH-DEMO05', doc1, null, 1, [
    { drug: 'Cetirizine', strength: '10mg', freq: 'QD', days: 14, timing: 'قبل النوم' },
  ]);

  const lab = (patientCode: string, test: string, value: number, daysAgo: number): void => {
    const p = patients.find((x) => x.code === patientCode) as SeedPatient;
    const flag = D.labFlag(test, value, p.sex, p.age);
    run(`INSERT INTO labs (clinic_id,patient_id,test_code,value,unit,taken_date,flag_level,notes)
      VALUES (?,?,?,?,?,?,?,?)`, clinicId, ids.get(patientCode), test, value, flag.unit,
      D.addDays(today, -daysAgo), flag.level, 'نتيجة تجريبية');
  };
  lab('SH-DEMO01', 'hba1c', 8.4, 0); lab('SH-DEMO01', 'hba1c', 7.9, 95);
  lab('SH-DEMO01', 'glucose_fasting', 168, 0); lab('SH-DEMO01', 'creatinine', 1.1, 0);
  lab('SH-DEMO01', 'cholesterol', 228, 0); lab('SH-DEMO01', 'ldl', 142, 0);
  lab('SH-DEMO02', 'tsh', 6.8, 12); lab('SH-DEMO02', 'hb', 10.9, 12); lab('SH-DEMO02', 'ferritin', 9, 12);
  lab('SH-DEMO04', 'creatinine', 1.9, 20); lab('SH-DEMO04', 'potassium', 5.4, 20);
  lab('SH-DEMO07', 'hba1c', 9.1, 6); lab('SH-DEMO07', 'triglycerides', 310, 6);
  lab('SH-DEMO08', 'vitamin_d', 14, 9); lab('SH-DEMO08', 'hb', 11.4, 9);
  lab('SH-DEMO12', 'potassium', 4.6, 15);

  const fu = (patientCode: string, inDays: number, reason: string): void => {
    run('INSERT INTO followups (clinic_id,patient_id,due_date,reason) VALUES (?,?,?,?)',
      clinicId, ids.get(patientCode), D.addDays(today, inDays), reason);
  };
  fu('SH-DEMO01', 90, 'متابعة سكري وضغط مع سكر تراكمي');
  fu('SH-DEMO02', -6, 'متابعة غدة درقية وفقر دم'); // overdue
  fu('SH-DEMO03', 14, 'مراجعة ربو طفل');
  fu('SH-DEMO04', 3, 'متابعة كلى وضغط وبوتاسيوم');
  fu('SH-DEMO07', -12, 'متابعة سكري'); // overdue
  fu('SH-DEMO08', 30, 'إعادة فيتامين د وهيموغلوبين');
  fu('SH-DEMO12', 0, 'مراجعة وارفارين وفحص INR');
  run('INSERT INTO notifications (clinic_id,recipient,message) VALUES (?,?,?)',
    clinicId, '', 'تم إنشاء بيانات شفاء التجريبية (خيالية بالكامل)');
  run('INSERT INTO audit_log (clinic_id,action,detail) VALUES (?,?,?)', clinicId, 'seed.demo', '14 مريضًا تجريبيًا');
  return true;
}
