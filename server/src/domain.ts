// Shifa domain engine — pure, dependency-free clinical record-keeping helpers.
// IMPORTANT: Shifa is a record-keeping tool, NOT diagnostic AI and NOT a
// substitute for clinical judgment. Flags/warnings below are simple reference
// checks from small curated lists; they are deliberately non-exhaustive and
// every warning can be overridden by the clinician with a logged reason.

export const todayISO = (): string => new Date().toISOString().slice(0, 10);
export function addDays(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export const diffDays = (a: string, b: string): number =>
  Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

// ---------- Arabic / text helpers ----------
export function normalizeArabic(s: string): string {
  return (s || '')
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/ـ/g, '')
    .replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/[يى]/g, 'ي')
    .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .toLowerCase().trim().replace(/\s+/g, ' ');
}
export function normalizePhone(raw: string): string {
  let p = (raw || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^\d+]/g, '');
  if (p.startsWith('00')) p = '+' + p.slice(2);
  if (p.startsWith('0') && p.length >= 9) p = '+970' + p.slice(1);
  else if (/^(59|56)\d{7}$/.test(p)) p = '+970' + p;
  return p;
}
export const slugify = (s: string): string =>
  normalizeArabic(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'clinic';
export const maskId = (id: string): string => {
  const digits = (id || '').replace(/\D/g, '');
  return digits.length >= 4 ? '••••' + digits.slice(-4) : '••••';
};
export const csvCell = (v: unknown): string => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export const csvDoc = (rows: unknown[][]): string =>
  '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

// ---------- Age ----------
export function ageYears(dob: string, on: string = todayISO()): number {
  if (!dob) return -1;
  const d = new Date(dob + 'T00:00:00Z'), o = new Date(on + 'T00:00:00Z');
  let age = o.getUTCFullYear() - d.getUTCFullYear();
  const m = o.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && o.getUTCDate() < d.getUTCDate())) age--;
  return age;
}
export function ageLabel(dob: string, on: string = todayISO()): string {
  const age = ageYears(dob, on);
  if (age < 0) return 'غير معروف';
  if (age < 1) {
    const months = Math.max(0, diffDays(dob, on) / 30.44);
    return `${Math.floor(months)} شهر`;
  }
  if (age === 1) return 'سنة';
  if (age === 2) return 'سنتان';
  if (age <= 10) return `${age} سنوات`;
  return `${age} سنة`;
}
export const isPediatric = (dob: string, on: string = todayISO()): boolean => {
  const a = ageYears(dob, on); return a >= 0 && a < 12;
};

// ---------- Vitals ----------
export interface VitalFlag { key: string; labelAr: string; value: string; level: 'normal' | 'warn' | 'alert'; messageAr: string }
export function bmi(weightKg: number, heightCm: number): { value: number; classAr: string; level: 'normal' | 'warn' | 'alert' } | null {
  if (!weightKg || !heightCm || heightCm < 30) return null;
  const v = weightKg / Math.pow(heightCm / 100, 2);
  const value = Math.round(v * 10) / 10;
  if (v < 16) return { value, classAr: 'نحافة شديدة', level: 'alert' };
  if (v < 18.5) return { value, classAr: 'نحافة', level: 'warn' };
  if (v < 25) return { value, classAr: 'وزن طبيعي', level: 'normal' };
  if (v < 30) return { value, classAr: 'زيادة وزن', level: 'warn' };
  if (v < 35) return { value, classAr: 'سمنة درجة أولى', level: 'warn' };
  if (v < 40) return { value, classAr: 'سمنة درجة ثانية', level: 'alert' };
  return { value, classAr: 'سمنة مفرطة', level: 'alert' };
}
export function bpCategory(sys: number, dia: number): { code: string; labelAr: string; level: 'normal' | 'warn' | 'alert' } {
  if (sys >= 180 || dia >= 120) return { code: 'crisis', labelAr: 'أزمة ارتفاع ضغط — تقييم فوري', level: 'alert' };
  if (sys >= 140 || dia >= 90) return { code: 'stage2', labelAr: 'ارتفاع ضغط مرحلة ثانية', level: 'alert' };
  if (sys >= 130 || dia >= 80) return { code: 'stage1', labelAr: 'ارتفاع ضغط مرحلة أولى', level: 'warn' };
  if (sys >= 120) return { code: 'elevated', labelAr: 'ضغط مرتفع قليلًا', level: 'warn' };
  if (sys < 90 || dia < 60) return { code: 'low', labelAr: 'ضغط منخفض', level: 'warn' };
  return { code: 'normal', labelAr: 'ضغط طبيعي', level: 'normal' };
}
export interface Vitals {
  systolic?: number | null; diastolic?: number | null; pulse?: number | null;
  tempC?: number | null; spo2?: number | null; respRate?: number | null;
  weightKg?: number | null; heightCm?: number | null;
  glucoseMgDl?: number | null; glucoseFasting?: boolean;
}
export function vitalsFlags(v: Vitals, dob = '', on: string = todayISO()): VitalFlag[] {
  const flags: VitalFlag[] = [];
  const age = dob ? ageYears(dob, on) : 30;
  if (v.systolic && v.diastolic) {
    const c = bpCategory(v.systolic, v.diastolic);
    flags.push({ key: 'bp', labelAr: 'ضغط الدم', value: `${v.systolic}/${v.diastolic}`, level: c.level, messageAr: c.labelAr });
  }
  if (v.pulse) {
    const [lo, hi] = age < 2 ? [100, 160] : age < 12 ? [70, 120] : [60, 100];
    const level = v.pulse >= lo && v.pulse <= hi ? 'normal' : (v.pulse < lo - 15 || v.pulse > hi + 30 ? 'alert' : 'warn');
    flags.push({ key: 'pulse', labelAr: 'النبض', value: `${v.pulse}/د`, level, messageAr: level === 'normal' ? 'ضمن الطبيعي' : v.pulse > hi ? 'تسارع نبض' : 'بطء نبض' });
  }
  if (v.tempC) {
    const t = v.tempC;
    const level = t >= 39 || t < 35 ? 'alert' : t >= 37.6 || t < 36 ? 'warn' : 'normal';
    flags.push({ key: 'temp', labelAr: 'الحرارة', value: `${t}°م`, level, messageAr: t >= 37.6 ? 'حمى' : t < 36 ? 'حرارة منخفضة' : 'طبيعية' });
  }
  if (v.spo2) {
    const level = v.spo2 >= 95 ? 'normal' : v.spo2 >= 92 ? 'warn' : 'alert';
    flags.push({ key: 'spo2', labelAr: 'تشبع الأكسجين', value: `${v.spo2}%`, level, messageAr: level === 'normal' ? 'طبيعي' : 'انخفاض تشبع الأكسجين' });
  }
  if (v.respRate) {
    const [lo, hi] = age < 2 ? [25, 50] : age < 12 ? [18, 30] : [12, 20];
    const level = v.respRate >= lo && v.respRate <= hi ? 'normal' : 'warn';
    flags.push({ key: 'resp', labelAr: 'معدل التنفس', value: `${v.respRate}/د`, level, messageAr: level === 'normal' ? 'طبيعي' : 'خارج النطاق المعتاد' });
  }
  if (v.weightKg && v.heightCm) {
    const b = bmi(v.weightKg, v.heightCm);
    if (b) flags.push({ key: 'bmi', labelAr: 'مؤشر كتلة الجسم', value: String(b.value), level: b.level, messageAr: b.classAr + (age < 18 ? ' (للأطفال يُفسَّر بمنحنيات النمو)' : '') });
  }
  if (v.glucoseMgDl) {
    const g = v.glucoseMgDl;
    let level: VitalFlag['level'] = 'normal'; let msg = 'ضمن الطبيعي';
    if (g < 70) { level = 'alert'; msg = 'انخفاض سكر الدم'; }
    else if (v.glucoseFasting && g >= 126) { level = 'alert'; msg = 'سكر صائم مرتفع (نطاق السكري)'; }
    else if (v.glucoseFasting && g >= 100) { level = 'warn'; msg = 'سكر صائم حدّي (ما قبل السكري)'; }
    else if (!v.glucoseFasting && g >= 200) { level = 'alert'; msg = 'سكر عشوائي مرتفع جدًا'; }
    else if (!v.glucoseFasting && g >= 140) { level = 'warn'; msg = 'سكر عشوائي مرتفع'; }
    flags.push({ key: 'glucose', labelAr: v.glucoseFasting ? 'سكر صائم' : 'سكر الدم', value: `${g} ملغ/دل`, level, messageAr: msg });
  }
  return flags;
}

// ---------- Prescription schedule ----------
export const FREQUENCIES: Record<string, { perDay: number; labelAr: string }> = {
  QD: { perDay: 1, labelAr: 'مرة واحدة يوميًا' },
  BID: { perDay: 2, labelAr: 'مرتين يوميًا' },
  TID: { perDay: 3, labelAr: 'ثلاث مرات يوميًا' },
  QID: { perDay: 4, labelAr: 'أربع مرات يوميًا' },
  Q12H: { perDay: 2, labelAr: 'كل ١٢ ساعة' },
  Q8H: { perDay: 3, labelAr: 'كل ٨ ساعات' },
  Q6H: { perDay: 4, labelAr: 'كل ٦ ساعات' },
  WEEKLY: { perDay: 1 / 7, labelAr: 'مرة أسبوعيًا' },
  PRN: { perDay: 0, labelAr: 'عند الحاجة' },
};
export interface RxSchedule { perDay: number; totalQty: number | null; refillDue: string | null; instructionAr: string }
export function rxSchedule(opts: {
  frequency: string; durationDays: number; doseQty?: number; unit?: string;
  startDate?: string; timingAr?: string;
}): RxSchedule {
  const f = FREQUENCIES[opts.frequency] || FREQUENCIES.QD;
  const dose = opts.doseQty && opts.doseQty > 0 ? opts.doseQty : 1;
  const unit = opts.unit || 'حبة';
  const days = Math.max(0, Math.floor(opts.durationDays || 0));
  const totalQty = f.perDay > 0 && days > 0 ? Math.ceil(f.perDay * days * dose) : null;
  const refillDue = days > 0 ? addDays(opts.startDate || todayISO(), days) : null;
  const doseText = dose === 1 ? `${unit} واحدة` : dose === 2 ? `${unit}ان` : `${dose} ${unit}`;
  const durText = days === 1 ? 'ليوم واحد' : days === 2 ? 'ليومين' : days > 0 ? `لمدة ${days} يوم` : '';
  const instructionAr = [doseText, f.labelAr, opts.timingAr || '', durText].filter(Boolean).join(' ');
  return { perDay: f.perDay, totalQty, refillDue, instructionAr };
}

// ---------- Drug classes, allergy & interaction checks (curated, non-exhaustive) ----------
export const DRUG_CLASSES: Record<string, { labelAr: string; keywords: string[] }> = {
  penicillin: { labelAr: 'بنسلينات', keywords: ['amoxicillin', 'ampicillin', 'penicillin', 'augmentin', 'co-amoxiclav', 'اموكسيسيلين', 'أموكسيسيلين', 'امبيسيلين', 'بنسلين', 'اوجمنتين'] },
  cephalosporin: { labelAr: 'سيفالوسبورينات', keywords: ['cephalexin', 'cefuroxime', 'ceftriaxone', 'cefixime', 'cefdinir', 'سيفالكسين', 'سيفوروكسيم', 'سيفترياكسون'] },
  sulfonamide: { labelAr: 'سلفوناميدات', keywords: ['sulfamethoxazole', 'co-trimoxazole', 'septrin', 'bactrim', 'سلفا', 'سبترين'] },
  nsaid: { labelAr: 'مضادات التهاب غير ستيرويدية', keywords: ['ibuprofen', 'diclofenac', 'naproxen', 'ketorolac', 'meloxicam', 'celecoxib', 'ايبوبروفين', 'ديكلوفيناك', 'نابروكسين', 'فولتارين', 'بروفين'] },
  aspirin: { labelAr: 'أسبرين', keywords: ['aspirin', 'اسبرين', 'أسبرين'] },
  paracetamol: { labelAr: 'باراسيتامول', keywords: ['paracetamol', 'acetaminophen', 'panadol', 'باراسيتامول', 'بنادول'] },
  ace: { labelAr: 'مثبطات ACE', keywords: ['lisinopril', 'enalapril', 'ramipril', 'captopril', 'perindopril', 'ليزينوبريل', 'انالابريل', 'راميبريل'] },
  arb: { labelAr: 'حاصرات مستقبل الأنجيوتنسين', keywords: ['losartan', 'valsartan', 'irbesartan', 'candesartan', 'telmisartan', 'لوسارتان', 'فالسارتان'] },
  betablocker: { labelAr: 'حاصرات بيتا', keywords: ['metoprolol', 'atenolol', 'bisoprolol', 'carvedilol', 'propranolol', 'ميتوبرولول', 'اتينولول', 'بيسوبرولول'] },
  ccb: { labelAr: 'حاصرات قنوات الكالسيوم', keywords: ['amlodipine', 'verapamil', 'diltiazem', 'nifedipine', 'املوديبين', 'فيراباميل', 'ديلتيازيم'] },
  diuretic: { labelAr: 'مدرات بول', keywords: ['furosemide', 'hydrochlorothiazide', 'hctz', 'spironolactone', 'indapamide', 'فوروسيميد', 'لازيكس'] },
  metformin: { labelAr: 'ميتفورمين', keywords: ['metformin', 'glucophage', 'ميتفورمين', 'جلوكوفاج'] },
  sulfonylurea: { labelAr: 'سلفونيل يوريا', keywords: ['glimepiride', 'gliclazide', 'glibenclamide', 'جليميبيريد', 'جليكلازيد'] },
  insulin: { labelAr: 'أنسولين', keywords: ['insulin', 'انسولين', 'أنسولين'] },
  statin: { labelAr: 'ستاتينات', keywords: ['atorvastatin', 'rosuvastatin', 'simvastatin', 'اتورفاستاتين', 'روزوفاستاتين'] },
  anticoagulant: { labelAr: 'مضادات تخثر', keywords: ['warfarin', 'apixaban', 'rivaroxaban', 'dabigatran', 'وارفارين', 'ابیکسابان'] },
  antiplatelet: { labelAr: 'مضادات صفيحات', keywords: ['clopidogrel', 'ticagrelor', 'كلوبيدوجريل', 'بلافيكس'] },
  opioid: { labelAr: 'أفيونات', keywords: ['tramadol', 'morphine', 'codeine', 'oxycodone', 'ترامادول', 'مورفين', 'كوديين'] },
  benzo: { labelAr: 'بنزوديازيبينات', keywords: ['diazepam', 'alprazolam', 'clonazepam', 'lorazepam', 'ديازيبام', 'البرازولام'] },
  ssri: { labelAr: 'مثبطات استرداد السيروتونين', keywords: ['sertraline', 'fluoxetine', 'escitalopram', 'paroxetine', 'citalopram', 'سيرترالين', 'فلوكسيتين'] },
  macrolide: { labelAr: 'ماكروليدات', keywords: ['azithromycin', 'clarithromycin', 'erythromycin', 'ازيثروميسين', 'كلاريثروميسين'] },
  fluoroquinolone: { labelAr: 'فلوروكينولونات', keywords: ['ciprofloxacin', 'levofloxacin', 'moxifloxacin', 'سيبروفلوكساسين', 'ليفوفلوكساسين'] },
  tetracycline: { labelAr: 'تتراسيكلينات', keywords: ['doxycycline', 'tetracycline', 'دوكسيسيكلين'] },
  aminoglycoside: { labelAr: 'أمينوغليكوزيدات', keywords: ['gentamicin', 'amikacin', 'جنتاميسين'] },
  ppi: { labelAr: 'مثبطات مضخة البروتون', keywords: ['omeprazole', 'pantoprazole', 'esomeprazole', 'اوميبرازول', 'بانتوبرازول'] },
  steroid: { labelAr: 'كورتيكوستيرويدات', keywords: ['prednisone', 'prednisolone', 'dexamethasone', 'hydrocortisone', 'بريدنيزون', 'ديكساميثازون'] },
  potassium: { labelAr: 'بوتاسيوم', keywords: ['potassium chloride', 'كلوريد البوتاسيوم'] },
};
export function classifyDrug(name: string): string[] {
  const n = normalizeArabic(name);
  const out: string[] = [];
  for (const [code, cls] of Object.entries(DRUG_CLASSES)) {
    if (cls.keywords.some((k) => n.includes(normalizeArabic(k)))) out.push(code);
  }
  return out;
}
const ALLERGY_CLASS_MAP: { match: string[]; classes: string[]; cross?: string[] }[] = [
  { match: ['penicillin', 'بنسلين'], classes: ['penicillin'], cross: ['cephalosporin'] },
  { match: ['cephalosporin', 'سيفالوسبورين'], classes: ['cephalosporin'], cross: ['penicillin'] },
  { match: ['sulfa', 'سلفا'], classes: ['sulfonamide', 'sulfonylurea'] },
  { match: ['aspirin', 'اسبرين', 'nsaid', 'مضادات التهاب', 'بروفين', 'ibuprofen'], classes: ['aspirin', 'nsaid'] },
  { match: ['paracetamol', 'باراسيتامول', 'بنادول'], classes: ['paracetamol'] },
  { match: ['codeine', 'كوديين', 'opioid', 'افيون'], classes: ['opioid'] },
  { match: ['tetracycline', 'تتراسيكلين', 'doxycycline', 'دوكسيسيكلين'], classes: ['tetracycline'] },
  { match: ['macrolide', 'ماكروليد', 'azithromycin', 'ازيثروميسين'], classes: ['macrolide'] },
];
export interface RxWarning { type: 'allergy' | 'cross-allergy' | 'interaction' | 'duplicate'; severity: 'high' | 'moderate'; drug: string; against: string; messageAr: string }
export function allergyWarnings(allergies: string[], drugName: string): RxWarning[] {
  const classes = classifyDrug(drugName);
  const warnings: RxWarning[] = [];
  for (const allergy of allergies || []) {
    const a = normalizeArabic(allergy);
    if (!a) continue;
    // direct name match even when the drug is not in the curated catalog
    if (normalizeArabic(drugName).includes(a) && a.length >= 4) {
      warnings.push({ type: 'allergy', severity: 'high', drug: drugName, against: allergy, messageAr: `حساسية مسجلة: ${allergy}` });
      continue;
    }
    for (const rule of ALLERGY_CLASS_MAP) {
      if (!rule.match.some((m) => a.includes(normalizeArabic(m)))) continue;
      if (classes.some((c) => rule.classes.includes(c))) {
        warnings.push({ type: 'allergy', severity: 'high', drug: drugName, against: allergy, messageAr: `حساسية مسجلة (${allergy}) — الدواء من نفس الفئة (${classes.map((c) => DRUG_CLASSES[c].labelAr).join('، ')})` });
      } else if (rule.cross && classes.some((c) => rule.cross!.includes(c))) {
        warnings.push({ type: 'cross-allergy', severity: 'moderate', drug: drugName, against: allergy, messageAr: `احتمال حساسية متقاطعة مع ${allergy} — راجع التاريخ التحسسي` });
      }
    }
  }
  return warnings;
}
const INTERACTIONS: { a: string; b: string; severity: 'high' | 'moderate'; messageAr: string }[] = [
  { a: 'anticoagulant', b: 'nsaid', severity: 'high', messageAr: 'مضاد تخثر + مضاد التهاب: خطر نزيف مرتفع' },
  { a: 'anticoagulant', b: 'aspirin', severity: 'high', messageAr: 'مضاد تخثر + أسبرين: خطر نزيف' },
  { a: 'anticoagulant', b: 'antiplatelet', severity: 'high', messageAr: 'مضاد تخثر + مضاد صفيحات: خطر نزيف — تأكد أن الجمع مقصود' },
  { a: 'antiplatelet', b: 'nsaid', severity: 'moderate', messageAr: 'مضاد صفيحات + مضاد التهاب: خطر نزيف معدي' },
  { a: 'ace', b: 'arb', severity: 'high', messageAr: 'جمع مثبط ACE مع ARB غير موصى به عادة (كلى/بوتاسيوم)' },
  { a: 'ace', b: 'potassium', severity: 'moderate', messageAr: 'مثبط ACE + بوتاسيوم: راقب بوتاسيوم الدم' },
  { a: 'arb', b: 'potassium', severity: 'moderate', messageAr: 'ARB + بوتاسيوم: راقب بوتاسيوم الدم' },
  { a: 'ace', b: 'nsaid', severity: 'moderate', messageAr: 'مثبط ACE + مضاد التهاب: قد يضعف التأثير ويؤذي الكلى' },
  { a: 'diuretic', b: 'nsaid', severity: 'moderate', messageAr: 'مدر بول + مضاد التهاب: قد يضعف الإدرار ويرفع الضغط' },
  { a: 'betablocker', b: 'ccb', severity: 'moderate', messageAr: 'حاصر بيتا + حاصر كالسيوم: راقب النبض والضغط' },
  { a: 'opioid', b: 'benzo', severity: 'high', messageAr: 'أفيون + بنزوديازيبين: خطر تثبيط تنفس — تجنب الجمع' },
  { a: 'ssri', b: 'opioid', severity: 'moderate', messageAr: 'SSRI + ترامادول/أفيون: خطر متلازمة سيروتونين' },
  { a: 'ssri', b: 'nsaid', severity: 'moderate', messageAr: 'SSRI + مضاد التهاب: خطر نزيف معدي أعلى' },
  { a: 'statin', b: 'macrolide', severity: 'moderate', messageAr: 'ستاتين + ماكروليد: خطر ألم/انحلال عضلي — فكر بإيقاف الستاتين مؤقتًا' },
  { a: 'fluoroquinolone', b: 'nsaid', severity: 'moderate', messageAr: 'فلوروكينولون + مضاد التهاب: خطر اختلاج نادر' },
  { a: 'fluoroquinolone', b: 'steroid', severity: 'moderate', messageAr: 'فلوروكينولون + كورتيزون: خطر تمزق وتر' },
  { a: 'aminoglycoside', b: 'diuretic', severity: 'moderate', messageAr: 'أمينوغليكوزيد + مدر بول: سمية كلى/سمع' },
  { a: 'sulfonylurea', b: 'fluoroquinolone', severity: 'moderate', messageAr: 'سلفونيل يوريا + فلوروكينولون: اضطراب سكر الدم' },
  { a: 'metformin', b: 'insulin', severity: 'moderate', messageAr: 'ميتفورمين + أنسولين: راقب هبوط السكر' },
  { a: 'steroid', b: 'nsaid', severity: 'moderate', messageAr: 'كورتيزون + مضاد التهاب: خطر قرحة/نزيف معدي' },
  { a: 'steroid', b: 'anticoagulant', severity: 'moderate', messageAr: 'كورتيزون + مضاد تخثر: راقب INR/النزيف' },
  { a: 'ppi', b: 'antiplatelet', severity: 'moderate', messageAr: 'مثبط مضخة بروتون قد يقلل فعالية كلوبيدوجريل' },
  { a: 'tetracycline', b: 'penicillin', severity: 'moderate', messageAr: 'تتراسيكلين قد يضعف عمل البنسلين' },
  { a: 'macrolide', b: 'anticoagulant', severity: 'moderate', messageAr: 'ماكروليد + مضاد تخثر: راقب النزيف/INR' },
  { a: 'betablocker', b: 'insulin', severity: 'moderate', messageAr: 'حاصر بيتا قد يخفي أعراض هبوط السكر' },
];
export function interactionWarnings(drugs: string[]): RxWarning[] {
  const classified = drugs.map((d) => ({ name: d, classes: classifyDrug(d) }));
  const warnings: RxWarning[] = [];
  for (let i = 0; i < classified.length; i++) {
    for (let j = i + 1; j < classified.length; j++) {
      const A = classified[i], B = classified[j];
      const shared = A.classes.filter((c) => B.classes.includes(c) && c !== 'paracetamol');
      if (shared.length) {
        warnings.push({ type: 'duplicate', severity: 'moderate', drug: A.name, against: B.name, messageAr: `تكرار علاجي محتمل: كلاهما من فئة ${DRUG_CLASSES[shared[0]].labelAr}` });
      }
      for (const rule of INTERACTIONS) {
        if ((A.classes.includes(rule.a) && B.classes.includes(rule.b)) || (A.classes.includes(rule.b) && B.classes.includes(rule.a))) {
          warnings.push({ type: 'interaction', severity: rule.severity, drug: A.name, against: B.name, messageAr: rule.messageAr });
        }
      }
    }
  }
  return warnings;
}
export function checkPrescription(opts: { allergies: string[]; currentMeds: string[]; newDrugs: string[] }): RxWarning[] {
  const warnings: RxWarning[] = [];
  for (const drug of opts.newDrugs) warnings.push(...allergyWarnings(opts.allergies, drug));
  warnings.push(...interactionWarnings([...opts.currentMeds, ...opts.newDrugs])
    .filter((w) => opts.newDrugs.includes(w.drug) || opts.newDrugs.includes(w.against)));
  return warnings;
}

// ---------- Labs ----------
export interface LabTest { code: string; labelAr: string; labelEn: string; unit: string; male: [number, number]; female: [number, number]; child?: [number, number]; criticalLow?: number; criticalHigh?: number }
export const LAB_TESTS: LabTest[] = [
  { code: 'hb', labelAr: 'الهيموغلوبين', labelEn: 'Hemoglobin', unit: 'g/dL', male: [13, 17], female: [12, 15.5], child: [11, 14], criticalLow: 7 },
  { code: 'wbc', labelAr: 'كريات الدم البيضاء', labelEn: 'WBC', unit: '×10⁹/L', male: [4, 11], female: [4, 11], child: [5, 15], criticalHigh: 30 },
  { code: 'platelets', labelAr: 'الصفيحات', labelEn: 'Platelets', unit: '×10⁹/L', male: [150, 400], female: [150, 400], criticalLow: 50, criticalHigh: 1000 },
  { code: 'glucose_fasting', labelAr: 'سكر صائم', labelEn: 'Fasting glucose', unit: 'mg/dL', male: [70, 99], female: [70, 99], criticalLow: 54, criticalHigh: 400 },
  { code: 'hba1c', labelAr: 'السكر التراكمي', labelEn: 'HbA1c', unit: '%', male: [4, 5.6], female: [4, 5.6], criticalHigh: 12 },
  { code: 'creatinine', labelAr: 'الكرياتينين', labelEn: 'Creatinine', unit: 'mg/dL', male: [0.7, 1.3], female: [0.5, 1.1], child: [0.3, 0.7], criticalHigh: 4 },
  { code: 'urea', labelAr: 'اليوريا', labelEn: 'Urea', unit: 'mg/dL', male: [15, 45], female: [15, 45] },
  { code: 'cholesterol', labelAr: 'الكولسترول الكلي', labelEn: 'Total cholesterol', unit: 'mg/dL', male: [125, 200], female: [125, 200] },
  { code: 'ldl', labelAr: 'الكولسترول الضار LDL', labelEn: 'LDL', unit: 'mg/dL', male: [0, 100], female: [0, 100] },
  { code: 'hdl', labelAr: 'الكولسترول النافع HDL', labelEn: 'HDL', unit: 'mg/dL', male: [40, 90], female: [50, 90] },
  { code: 'triglycerides', labelAr: 'الدهون الثلاثية', labelEn: 'Triglycerides', unit: 'mg/dL', male: [0, 150], female: [0, 150], criticalHigh: 500 },
  { code: 'alt', labelAr: 'إنزيم الكبد ALT', labelEn: 'ALT', unit: 'U/L', male: [7, 56], female: [7, 56], criticalHigh: 500 },
  { code: 'ast', labelAr: 'إنزيم الكبد AST', labelEn: 'AST', unit: 'U/L', male: [10, 40], female: [10, 40], criticalHigh: 500 },
  { code: 'sodium', labelAr: 'الصوديوم', labelEn: 'Sodium', unit: 'mmol/L', male: [136, 145], female: [136, 145], criticalLow: 120, criticalHigh: 160 },
  { code: 'potassium', labelAr: 'البوتاسيوم', labelEn: 'Potassium', unit: 'mmol/L', male: [3.5, 5.1], female: [3.5, 5.1], criticalLow: 2.8, criticalHigh: 6 },
  { code: 'tsh', labelAr: 'هرمون الغدة الدرقية TSH', labelEn: 'TSH', unit: 'mIU/L', male: [0.4, 4.5], female: [0.4, 4.5] },
  { code: 'vitamin_d', labelAr: 'فيتامين د', labelEn: 'Vitamin D', unit: 'ng/mL', male: [30, 100], female: [30, 100] },
  { code: 'ferritin', labelAr: 'الفيريتين', labelEn: 'Ferritin', unit: 'ng/mL', male: [30, 400], female: [13, 150] },
  { code: 'uric_acid', labelAr: 'حمض اليوريك', labelEn: 'Uric acid', unit: 'mg/dL', male: [3.4, 7], female: [2.4, 6] },
];
export const labTest = (code: string): LabTest | undefined => LAB_TESTS.find((t) => t.code === code);
export function labFlag(code: string, value: number, sex: string = 'male', age: number = 30):
  { level: 'normal' | 'low' | 'high' | 'critical'; range: [number, number] | null; unit: string; messageAr: string } {
  const t = labTest(code);
  if (!t) return { level: 'normal', range: null, unit: '', messageAr: 'فحص غير مدرج في القائمة المرجعية' };
  const range = age >= 0 && age < 12 && t.child ? t.child : sex === 'female' ? t.female : t.male;
  if ((t.criticalLow !== undefined && value < t.criticalLow) || (t.criticalHigh !== undefined && value > t.criticalHigh)) {
    return { level: 'critical', range, unit: t.unit, messageAr: `${t.labelAr} في نطاق حرج — راجع الطبيب فورًا` };
  }
  if (value < range[0]) return { level: 'low', range, unit: t.unit, messageAr: `${t.labelAr} أقل من الطبيعي` };
  if (value > range[1]) return { level: 'high', range, unit: t.unit, messageAr: `${t.labelAr} أعلى من الطبيعي` };
  return { level: 'normal', range, unit: t.unit, messageAr: `${t.labelAr} ضمن الطبيعي` };
}
export function labTrend(previous: number, current: number): { delta: number; pct: number | null; direction: 'up' | 'down' | 'flat' } {
  const delta = Math.round((current - previous) * 100) / 100;
  const pct = previous !== 0 ? Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10 : null;
  return { delta, pct, direction: Math.abs(delta) < 1e-9 ? 'flat' : delta > 0 ? 'up' : 'down' };
}

// ---------- Conditions catalog (ICD-10-ish, curated) ----------
export interface Condition { code: string; icd: string; labelAr: string; labelEn: string; chronic: boolean; followUpDays?: number }
export const CONDITIONS: Condition[] = [
  { code: 'diabetes', icd: 'E11', labelAr: 'سكري نوع ثانٍ', labelEn: 'Type 2 diabetes', chronic: true, followUpDays: 90 },
  { code: 'hypertension', icd: 'I10', labelAr: 'ارتفاع ضغط الدم', labelEn: 'Hypertension', chronic: true, followUpDays: 90 },
  { code: 'asthma', icd: 'J45', labelAr: 'ربو', labelEn: 'Asthma', chronic: true, followUpDays: 90 },
  { code: 'copd', icd: 'J44', labelAr: 'انسداد رئوي مزمن', labelEn: 'COPD', chronic: true, followUpDays: 90 },
  { code: 'hypothyroid', icd: 'E03', labelAr: 'قصور الغدة الدرقية', labelEn: 'Hypothyroidism', chronic: true, followUpDays: 180 },
  { code: 'hyperthyroid', icd: 'E05', labelAr: 'فرط الغدة الدرقية', labelEn: 'Hyperthyroidism', chronic: true, followUpDays: 90 },
  { code: 'ckd', icd: 'N18', labelAr: 'مرض كلى مزمن', labelEn: 'Chronic kidney disease', chronic: true, followUpDays: 90 },
  { code: 'cad', icd: 'I25', labelAr: 'مرض شرايين القلب', labelEn: 'Coronary artery disease', chronic: true, followUpDays: 90 },
  { code: 'af', icd: 'I48', labelAr: 'رجفان أذيني', labelEn: 'Atrial fibrillation', chronic: true, followUpDays: 90 },
  { code: 'dyslipidemia', icd: 'E78', labelAr: 'اضطراب دهون الدم', labelEn: 'Dyslipidemia', chronic: true, followUpDays: 180 },
  { code: 'obesity', icd: 'E66', labelAr: 'سمنة', labelEn: 'Obesity', chronic: true, followUpDays: 90 },
  { code: 'osteoarthritis', icd: 'M19', labelAr: 'خشونة مفاصل', labelEn: 'Osteoarthritis', chronic: true, followUpDays: 180 },
  { code: 'gerd', icd: 'K21', labelAr: 'ارتجاع مريئي', labelEn: 'GERD', chronic: true, followUpDays: 90 },
  { code: 'anxiety', icd: 'F41', labelAr: 'قلق', labelEn: 'Anxiety', chronic: true, followUpDays: 60 },
  { code: 'depression', icd: 'F32', labelAr: 'اكتئاب', labelEn: 'Depression', chronic: true, followUpDays: 60 },
  { code: 'epilepsy', icd: 'G40', labelAr: 'صرع', labelEn: 'Epilepsy', chronic: true, followUpDays: 90 },
  { code: 'allergic_rhinitis', icd: 'J30', labelAr: 'حساسية أنف', labelEn: 'Allergic rhinitis', chronic: true, followUpDays: 180 },
  { code: 'fatty_liver', icd: 'K76', labelAr: 'كبد دهني', labelEn: 'Fatty liver', chronic: true, followUpDays: 180 },
  { code: 'bph', icd: 'N40', labelAr: 'تضخم بروستاتا', labelEn: 'BPH', chronic: true, followUpDays: 180 },
  { code: 'uri', icd: 'J06', labelAr: 'التهاب مجرى تنفسي علوي', labelEn: 'Upper respiratory infection', chronic: false },
  { code: 'pharyngitis', icd: 'J02', labelAr: 'التهاب حلق', labelEn: 'Pharyngitis', chronic: false },
  { code: 'otitis', icd: 'H66', labelAr: 'التهاب أذن وسطى', labelEn: 'Otitis media', chronic: false },
  { code: 'uti', icd: 'N39', labelAr: 'التهاب مسالك بولية', labelEn: 'UTI', chronic: false },
  { code: 'gastritis', icd: 'K29', labelAr: 'التهاب معدة', labelEn: 'Gastritis', chronic: false },
  { code: 'back_pain', icd: 'M54', labelAr: 'ألم ظهر', labelEn: 'Back pain', chronic: false },
  { code: 'migraine', icd: 'G43', labelAr: 'صداع نصفي', labelEn: 'Migraine', chronic: false },
  { code: 'dermatitis', icd: 'L30', labelAr: 'التهاب جلد', labelEn: 'Dermatitis', chronic: false },
  { code: 'anemia', icd: 'D50', labelAr: 'فقر دم نقص حديد', labelEn: 'Iron-deficiency anemia', chronic: false, followUpDays: 60 },
  { code: 'vitd_deficiency', icd: 'E55', labelAr: 'نقص فيتامين د', labelEn: 'Vitamin D deficiency', chronic: false, followUpDays: 90 },
  { code: 'constipation', icd: 'K59', labelAr: 'إمساك', labelEn: 'Constipation', chronic: false },
  { code: 'fever', icd: 'R50', labelAr: 'حمى', labelEn: 'Fever', chronic: false },
  { code: 'pneumonia', icd: 'J18', labelAr: 'التهاب رئة', labelEn: 'Pneumonia', chronic: false, followUpDays: 14 },
  { code: 'gastroenteritis', icd: 'A09', labelAr: 'نزلة معوية', labelEn: 'Gastroenteritis', chronic: false },
  { code: 'viral', icd: 'B34', labelAr: 'عدوى فيروسية', labelEn: 'Viral infection', chronic: false },
  { code: 'myalgia', icd: 'M79', labelAr: 'ألم عضلي', labelEn: 'Myalgia', chronic: false },
  { code: 'conjunctivitis', icd: 'H10', labelAr: 'التهاب ملتحمة', labelEn: 'Conjunctivitis', chronic: false },
  { code: 'cellulitis', icd: 'L03', labelAr: 'التهاب نسيج خلوي', labelEn: 'Cellulitis', chronic: false, followUpDays: 7 },
];
export const conditionByCode = (code: string): Condition | undefined => CONDITIONS.find((c) => c.code === code);

// ---------- Follow-ups ----------
export function nextFollowUp(fromDate: string, conditionCodes: string[], customDays?: number): { due: string; intervalDays: number; reasonAr: string } | null {
  if (customDays && customDays > 0) return { due: addDays(fromDate, customDays), intervalDays: customDays, reasonAr: 'متابعة حسب طلب الطبيب' };
  let best: Condition | null = null;
  for (const code of conditionCodes) {
    const c = conditionByCode(code);
    if (c?.followUpDays && (!best || c.followUpDays < (best.followUpDays || Infinity))) best = c;
  }
  if (!best) return null;
  return { due: addDays(fromDate, best.followUpDays!), intervalDays: best.followUpDays!, reasonAr: `متابعة ${best.labelAr}` };
}
export function followUpStatus(due: string, today: string = todayISO()):
  { status: 'overdue' | 'due-soon' | 'upcoming'; days: number; labelAr: string } {
  const days = diffDays(today, due);
  if (days < 0) return { status: 'overdue', days, labelAr: `متأخرة ${Math.abs(days)} يوم` };
  if (days === 0) return { status: 'due-soon', days, labelAr: 'اليوم' };
  if (days <= 7) return { status: 'due-soon', days, labelAr: `خلال ${days} يوم` };
  return { status: 'upcoming', days, labelAr: `بعد ${days} يوم` };
}
