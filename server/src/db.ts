import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type Db = DatabaseSync;
// Every clinical table carries clinic_id; all queries are scoped by it so one
// clinic can never read another clinic's patients. Patient national IDs are
// stored as last-4 only.
const MIGRATIONS: string[] = [`
CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
 slug TEXT UNIQUE NOT NULL, city TEXT DEFAULT '', address TEXT DEFAULT '', phone TEXT DEFAULT '',
 currency TEXT DEFAULT 'ILS', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE doctors (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL,
 specialty TEXT DEFAULT 'طب عام', phone TEXT DEFAULT '', license_no TEXT DEFAULT '', active INTEGER DEFAULT 1,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE patients (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL REFERENCES users(id), code TEXT UNIQUE NOT NULL,
 name TEXT NOT NULL, phone TEXT DEFAULT '', phone_norm TEXT DEFAULT '', dob TEXT DEFAULT '', sex TEXT DEFAULT 'male',
 blood_type TEXT DEFAULT '', id_last4 TEXT DEFAULT '', address TEXT DEFAULT '',
 allergies_json TEXT DEFAULT '[]', chronic_json TEXT DEFAULT '[]', chronic_meds_json TEXT DEFAULT '[]',
 notes TEXT DEFAULT '', status TEXT DEFAULT 'active', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE visits (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL, patient_id INTEGER NOT NULL REFERENCES patients(id),
 doctor_id INTEGER, visit_date TEXT NOT NULL, complaint TEXT DEFAULT '',
 subjective TEXT DEFAULT '', objective TEXT DEFAULT '', assessment TEXT DEFAULT '', plan TEXT DEFAULT '',
 diagnosis_code TEXT DEFAULT '', diagnosis_text TEXT DEFAULT '', vitals_json TEXT DEFAULT '{}',
 fee_minor INTEGER DEFAULT 0, paid_minor INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE prescriptions (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL, patient_id INTEGER NOT NULL REFERENCES patients(id),
 visit_id INTEGER, doctor_id INTEGER, code TEXT UNIQUE NOT NULL, rx_date TEXT NOT NULL,
 warnings_json TEXT DEFAULT '[]', override_reason TEXT DEFAULT '', notes TEXT DEFAULT '',
 status TEXT DEFAULT 'active', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE prescription_items (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL,
 prescription_id INTEGER NOT NULL REFERENCES prescriptions(id), drug_name TEXT NOT NULL,
 strength TEXT DEFAULT '', form TEXT DEFAULT 'أقراص', dose_qty REAL DEFAULT 1, unit TEXT DEFAULT 'حبة',
 frequency TEXT DEFAULT 'QD', duration_days INTEGER DEFAULT 7, timing TEXT DEFAULT '',
 instructions_ar TEXT DEFAULT '', total_qty REAL, refill_due TEXT);
CREATE TABLE labs (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL, patient_id INTEGER NOT NULL REFERENCES patients(id),
 visit_id INTEGER, test_code TEXT NOT NULL, value REAL NOT NULL, unit TEXT DEFAULT '',
 taken_date TEXT NOT NULL, flag_level TEXT DEFAULT 'normal', notes TEXT DEFAULT '',
 created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE followups (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL, patient_id INTEGER NOT NULL REFERENCES patients(id),
 visit_id INTEGER, due_date TEXT NOT NULL, reason TEXT DEFAULT '', status TEXT DEFAULT 'pending',
 completed_date TEXT, notes TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE notifications (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL, channel TEXT DEFAULT 'log',
 recipient TEXT DEFAULT '', message TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE audit_log (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL, action TEXT NOT NULL, detail TEXT DEFAULT '',
 created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX idx_patients_clinic ON patients(clinic_id);
CREATE INDEX idx_visits_patient ON visits(patient_id);
CREATE INDEX idx_rx_patient ON prescriptions(patient_id);
CREATE INDEX idx_labs_patient ON labs(patient_id, test_code);
CREATE INDEX idx_fu_clinic ON followups(clinic_id, status, due_date);
`];

export function openDb(path: string): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY)');
  const row = db.prepare('SELECT COALESCE(MAX(version),0) AS v FROM schema_migrations').get() as { v: number };
  for (let i = row.v; i < MIGRATIONS.length; i++) {
    db.exec('BEGIN'); try { db.exec(MIGRATIONS[i]); db.prepare('INSERT INTO schema_migrations VALUES (?)').run(i + 1); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  return db;
}
export function audit(db: Db, clinicId: number, action: string, detail = ''): void {
  db.prepare('INSERT INTO audit_log (clinic_id,action,detail) VALUES (?,?,?)').run(clinicId, action, detail);
}
export function notify(db: Db, clinicId: number, recipient: string, message: string): void {
  // Channel abstraction: 'log' is implemented; WhatsApp/SMS are pluggable and
  // intentionally not wired in v0.1 (documented in README).
  db.prepare('INSERT INTO notifications (clinic_id,recipient,message) VALUES (?,?,?)').run(clinicId, recipient, message);
}
