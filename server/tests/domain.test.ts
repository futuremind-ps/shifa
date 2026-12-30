import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../src/domain.js';

test('arabic normalization unifies variants and digits', () => {
  assert.equal(D.normalizeArabic('فَاطِمَة'), D.normalizeArabic('فاطمه'));
  assert.equal(D.normalizeArabic('إبراهيم'), D.normalizeArabic('ابراهيم'));
  assert.equal(D.normalizeArabic('٠٥٩٩'), '0599');
});
test('phone normalization to +970', () => {
  assert.equal(D.normalizePhone('0599100001'), '+970599100001');
  assert.equal(D.normalizePhone('+970 599 100 001'), '+970599100001');
  assert.equal(D.normalizePhone('00970599100001'), '+970599100001');
});
test('age years and labels incl infant months', () => {
  assert.equal(D.ageYears('2000-06-15', '2026-06-14'), 25);
  assert.equal(D.ageYears('2000-06-15', '2026-06-15'), 26);
  assert.equal(D.ageLabel('2026-01-01', '2026-07-01'), '5 شهر');
  assert.equal(D.isPediatric('2020-01-01', '2026-01-01'), true);
  assert.equal(D.isPediatric('2000-01-01', '2026-01-01'), false);
});
test('bmi value and classes', () => {
  assert.equal(D.bmi(70, 175)?.value, 22.9);
  assert.equal(D.bmi(70, 175)?.classAr, 'وزن طبيعي');
  assert.equal(D.bmi(120, 170)?.level, 'alert');
  assert.equal(D.bmi(0, 170), null);
});
test('bp categories across thresholds', () => {
  assert.equal(D.bpCategory(110, 70).code, 'normal');
  assert.equal(D.bpCategory(125, 75).code, 'elevated');
  assert.equal(D.bpCategory(135, 85).code, 'stage1');
  assert.equal(D.bpCategory(150, 95).code, 'stage2');
  assert.equal(D.bpCategory(185, 110).code, 'crisis');
  assert.equal(D.bpCategory(85, 55).code, 'low');
});
test('vitals flags: fever, spo2, glucose fasting bands', () => {
  const flags = D.vitalsFlags({ tempC: 39.2, spo2: 90, glucoseMgDl: 130, glucoseFasting: true }, '1990-01-01', '2026-01-01');
  assert.equal(flags.find((f) => f.key === 'temp')?.level, 'alert');
  assert.equal(flags.find((f) => f.key === 'spo2')?.level, 'alert');
  assert.equal(flags.find((f) => f.key === 'glucose')?.level, 'alert');
  const pre = D.vitalsFlags({ glucoseMgDl: 110, glucoseFasting: true });
  assert.equal(pre[0].level, 'warn');
  const low = D.vitalsFlags({ glucoseMgDl: 60 });
  assert.equal(low[0].level, 'alert');
});
test('vitals pulse ranges differ for children', () => {
  const child = D.vitalsFlags({ pulse: 115 }, '2020-01-01', '2026-01-01');
  assert.equal(child[0].level, 'normal');
  const adult = D.vitalsFlags({ pulse: 115 }, '1990-01-01', '2026-01-01');
  assert.equal(adult[0].level, 'warn');
});
test('rx schedule quantity, refill and arabic instruction', () => {
  const s = D.rxSchedule({ frequency: 'BID', durationDays: 7, startDate: '2026-01-01', timingAr: 'بعد الأكل' });
  assert.equal(s.totalQty, 14);
  assert.equal(s.refillDue, '2026-01-08');
  assert.ok(s.instructionAr.includes('مرتين يوميًا'));
  assert.ok(s.instructionAr.includes('بعد الأكل'));
});
test('rx schedule q8h, weekly, prn, dose qty', () => {
  assert.equal(D.rxSchedule({ frequency: 'Q8H', durationDays: 5 }).totalQty, 15);
  assert.equal(D.rxSchedule({ frequency: 'WEEKLY', durationDays: 28 }).totalQty, 4);
  assert.equal(D.rxSchedule({ frequency: 'PRN', durationDays: 30 }).totalQty, null);
  assert.equal(D.rxSchedule({ frequency: 'TID', durationDays: 10, doseQty: 2, unit: 'مل' }).totalQty, 60);
});
test('drug classification english and arabic names', () => {
  assert.ok(D.classifyDrug('Amoxicillin 500mg').includes('penicillin'));
  assert.ok(D.classifyDrug('أموكسيسيلين').includes('penicillin'));
  assert.ok(D.classifyDrug('Warfarin 5mg').includes('anticoagulant'));
  assert.deepEqual(D.classifyDrug('Vitamin C'), []);
});
test('allergy warning: penicillin allergy vs amoxicillin high', () => {
  const w = D.allergyWarnings(['بنسلين'], 'Amoxicillin 500mg');
  assert.equal(w.length, 1);
  assert.equal(w[0].severity, 'high');
  assert.equal(w[0].type, 'allergy');
});
test('cross-allergy penicillin vs cephalosporin moderate', () => {
  const w = D.allergyWarnings(['penicillin'], 'Cephalexin 500mg');
  assert.equal(w[0].type, 'cross-allergy');
  assert.equal(w[0].severity, 'moderate');
});
test('allergy direct name match for uncatalogued drug', () => {
  const w = D.allergyWarnings(['latex-cream'], 'Latex-Cream 1%');
  assert.equal(w[0].severity, 'high');
  assert.equal(D.allergyWarnings(['بنسلين'], 'Paracetamol').length, 0);
});
test('interaction warfarin + ibuprofen high', () => {
  const w = D.interactionWarnings(['Warfarin 5mg', 'Ibuprofen 400mg']);
  assert.ok(w.some((x) => x.severity === 'high' && x.type === 'interaction'));
});
test('interaction opioid + benzo high, ace+arb high', () => {
  assert.ok(D.interactionWarnings(['Tramadol', 'Diazepam']).some((x) => x.severity === 'high'));
  assert.ok(D.interactionWarnings(['Lisinopril', 'Losartan']).some((x) => x.severity === 'high'));
});
test('duplicate therapy same class flagged', () => {
  const w = D.interactionWarnings(['Ibuprofen', 'Diclofenac']);
  assert.ok(w.some((x) => x.type === 'duplicate'));
});
test('checkPrescription only warns about new drugs', () => {
  const w = D.checkPrescription({ allergies: [], currentMeds: ['Warfarin', 'Aspirin'], newDrugs: ['Paracetamol'] });
  assert.equal(w.length, 0);
  const w2 = D.checkPrescription({ allergies: ['بنسلين'], currentMeds: ['Warfarin'], newDrugs: ['Amoxicillin', 'Ibuprofen'] });
  assert.ok(w2.some((x) => x.type === 'allergy'));
  assert.ok(w2.some((x) => x.type === 'interaction'));
});
test('lab flags by sex: hb female vs male', () => {
  assert.equal(D.labFlag('hb', 12.5, 'female', 30).level, 'normal');
  assert.equal(D.labFlag('hb', 12.5, 'male', 30).level, 'low');
  assert.equal(D.labFlag('hb', 6.5, 'male', 30).level, 'critical');
});
test('lab flags child ranges and critical potassium', () => {
  assert.equal(D.labFlag('hb', 11.5, 'male', 6).level, 'normal');
  assert.equal(D.labFlag('potassium', 6.4, 'female', 60).level, 'critical');
  assert.equal(D.labFlag('hba1c', 8.4, 'male', 58).level, 'high');
  assert.equal(D.labFlag('unknown_test', 1).range, null);
});
test('lab trend delta pct direction', () => {
  const t = D.labTrend(7.9, 8.4);
  assert.equal(t.direction, 'up');
  assert.equal(t.delta, 0.5);
  assert.equal(D.labTrend(100, 100).direction, 'flat');
  assert.equal(D.labTrend(0, 5).pct, null);
});
test('condition catalog has chronic follow-up intervals', () => {
  assert.ok(D.CONDITIONS.length >= 30);
  assert.equal(D.conditionByCode('diabetes')?.followUpDays, 90);
  assert.equal(D.conditionByCode('diabetes')?.icd, 'E11');
});
test('next follow-up picks shortest chronic interval', () => {
  const n = D.nextFollowUp('2026-01-01', ['hypothyroid', 'diabetes']);
  assert.equal(n?.intervalDays, 90);
  assert.equal(n?.due, '2026-04-01');
  assert.equal(D.nextFollowUp('2026-01-01', ['uri']), null);
  assert.equal(D.nextFollowUp('2026-01-01', [], 14)?.due, '2026-01-15');
});
test('follow-up status overdue due-soon upcoming', () => {
  assert.equal(D.followUpStatus('2026-01-01', '2026-01-10').status, 'overdue');
  assert.equal(D.followUpStatus('2026-01-10', '2026-01-10').labelAr, 'اليوم');
  assert.equal(D.followUpStatus('2026-02-01', '2026-01-10').status, 'upcoming');
});
test('csv doc has BOM and escaping', () => {
  const csv = D.csvDoc([['a', 'b,c'], ['x"y', 1]]);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.ok(csv.includes('"b,c"'));
  assert.ok(csv.includes('"x""y"'));
});
test('mask id and slug', () => {
  assert.equal(D.maskId('123456789'), '••••6789');
  assert.equal(D.slugify('Shifa Clinic!'), 'shifa-clinic');
});
