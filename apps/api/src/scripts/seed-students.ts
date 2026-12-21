import { loadConfig } from '../config';
import { createDatabase } from '../runtime';
import { migrate } from '../db/migrate';
import { newId } from '../core/crypto';
import { applyCreditDelta } from '../services/credits';

const FIRST_NAMES = [
  'Alejandro', 'Alba', 'Álvaro', 'Ana', 'Andrés', 'Beatriz', 'Carlos', 'Carmen',
  'Claudia', 'Daniel', 'David', 'Elena', 'Elisa', 'Emma', 'Enrique', 'Eva',
  'Fernando', 'Francisco', 'Gabriel', 'Gema', 'Gonzalo', 'Hugo', 'Inés', 'Irene',
  'Isabel', 'Javier', 'Jesús', 'Jorge', 'José', 'Juan', 'Laura', 'Lucía',
  'Luis', 'Manuel', 'María', 'Marta', 'Mateo', 'Miguel', 'Natalia', 'Nerea',
  'Nicolás', 'Nuria', 'Pablo', 'Paula', 'Pedro', 'Raquel', 'Raúl', 'Rocío',
  'Rosa', 'Rubén', 'Sara', 'Sergio', 'Silvia', 'Sofía', 'Sonia', 'Teresa',
  'Víctor', 'Yago',
];

const LAST_NAMES = [
  'Alonso', 'Álvarez', 'Arias', 'Benítez', 'Blanco', 'Cabrera', 'Calvo', 'Campos',
  'Cano', 'Carmona', 'Carrasco', 'Castillo', 'Castro', 'Cortés', 'Crespo', 'Cruz',
  'Delgado', 'Díaz', 'Domínguez', 'Díez', 'Esteban', 'Fernández', 'Ferrer', 'Flores',
  'Fuentes', 'Gallego', 'García', 'Garrido', 'Gil', 'Gómez', 'González', 'Guerrero',
  'Gutiérrez', 'Hernández', 'Herrera', 'Herrero', 'Hidalgo', 'Ibáñez', 'Iglesias',
  'Jiménez', 'Lara', 'León', 'López', 'Lorenzo', 'Lozano', 'Marín', 'Márquez',
  'Martín', 'Martínez', 'Medina', 'Méndez', 'Merino', 'Miranda', 'Molina', 'Montero',
  'Morales', 'Moreno', 'Moya', 'Muñoz', 'Navarro', 'Núñez', 'Ortega', 'Ortiz',
  'Otero', 'Pardo', 'Pascual', 'Pastor', 'Peña', 'Pérez', 'Prieto', 'Ramos',
  'Reyes', 'Rivas', 'Rodríguez', 'Román', 'Romero', 'Rubio', 'Ruiz', 'Sáez',
  'Sánchez', 'Santana', 'Santiago', 'Santos', 'Serrano', 'Soler', 'Suárez', 'Torres',
  'Vargas', 'Vázquez', 'Vega', 'Velasco', 'Vicente', 'Vidal', 'Villa', 'Zamora',
];

const PREFERRED_WINDOWS = [
  ['17:00', '20:00'],
  ['17:30', '20:00'],
  ['18:00', '21:00'],
  ['09:00', '12:00'],
  ['10:00', '13:00'],
] as const;

const DAYS = [1, 2, 3, 4, 5, 6];

interface SeedStudent {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  level: number;
  levelSource: string;
  preferredDays: number[];
  preferredStart: string | null;
  preferredEnd: string | null;
  status: 'active' | 'paused' | 'archived';
  credits: number;
  attendanceRate: number;
  optInAt: Date | null;
  consentSource: string | null;
  lastInboundAt: Date | null;
  createdAt: Date;
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick<T>(items: readonly T[]): T {
  return items[randomInt(0, items.length - 1)];
}

function randomDays(): number[] {
  const count = randomInt(1, 3);
  const shuffled = [...DAYS].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count).sort((a, b) => a - b);
}

function parseCount(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return 100;
  const count = Number(raw);
  if (!Number.isInteger(count) || count < 1 || count > 1000) {
    throw new Error('SEED_STUDENT_COUNT must be an integer between 1 and 1000');
  }
  return count;
}

function generatePhone(used: Set<string>): string {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const prefix = pick(['6', '7'] as const);
    const suffix = String(randomInt(0, 99_999_999)).padStart(8, '0');
    const phone = `+34${prefix}${suffix}`;
    if (!used.has(phone)) {
      used.add(phone);
      return phone;
    }
  }
  throw new Error('Could not generate a unique phone number');
}

function slugName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, '');
}

function generateStudents(count: number, usedPhones: Set<string>): SeedStudent[] {
  const now = Date.now();
  const generated: SeedStudent[] = [];
  for (let i = 0; i < count; i += 1) {
    const first = pick(FIRST_NAMES);
    const last = pick(LAST_NAMES);
    const fullName = `${first} ${last}`;
    const level = Math.round((1.2 + Math.random() * 3.7) * 100) / 100;
    const [start, end] = pick(PREFERRED_WINDOWS);
    const days = randomDays();
    const optedIn = Math.random() < 0.85;
    const statusRoll = Math.random();
    const status: SeedStudent['status'] = statusRoll < 0.92 ? 'active' : statusRoll < 0.97 ? 'paused' : 'archived';
    const optInAt = optedIn ? new Date(now - randomInt(1, 180) * 86_400_000) : null;
    generated.push({
      id: newId(),
      fullName,
      phone: generatePhone(usedPhones),
      email: `${slugName(first)}.${slugName(last)}.${i + 1}@example.com`,
      level,
      levelSource: Math.random() < 0.2 ? 'onboarding' : 'manual',
      preferredDays: days,
      preferredStart: start,
      preferredEnd: end,
      status,
      credits: Math.random() < 0.75 ? randomInt(0, 20) : 0,
      attendanceRate: Math.round((0.65 + Math.random() * 0.34) * 1000) / 1000,
      optInAt,
      consentSource: optedIn ? 'whatsapp_inbound' : null,
      lastInboundAt: optedIn ? new Date(now - randomInt(1, 30) * 86_400_000) : null,
      createdAt: new Date(now - randomInt(1, 120) * 86_400_000),
    });
  }
  return generated;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const count = parseCount(process.env.SEED_STUDENT_COUNT);
  const slug = process.env.SEED_TENANT_SLUG?.trim();
  const db = await createDatabase(config);

  try {
    await migrate(db);

    const tenants = await db.query<{ id: string; slug: string; timezone: string }>(
      'SELECT id, slug, timezone FROM tenants ORDER BY created_at ASC',
    );
    if (tenants.rows.length === 0) {
      throw new Error('No workspace exists yet. Run bootstrap first or use the API once with BOOTSTRAP_* set.');
    }

    let tenant: { id: string; slug: string; timezone: string };
    if (slug) {
      const match = tenants.rows.find((row) => row.slug === slug);
      if (!match) {
        throw new Error(`Workspace "${slug}" not found. Available: ${tenants.rows.map((row) => row.slug).join(', ')}`);
      }
      tenant = match;
    } else if (tenants.rows.length === 1) {
      tenant = tenants.rows[0];
    } else {
      throw new Error(
        `Multiple workspaces found (${tenants.rows.map((row) => row.slug).join(', ')}). Set SEED_TENANT_SLUG.`,
      );
    }

    const existingPhones = await db.query<{ phone_e164: string }>(
      'SELECT phone_e164 FROM students WHERE tenant_id = $1',
      [tenant.id],
    );
    const usedPhones = new Set(existingPhones.rows.map((row) => row.phone_e164));
    const students = generateStudents(count, usedPhones);

    let totalCredits = 0;
    await db.transaction(async (tx) => {
      for (const student of students) {
        await tx.query(
          `INSERT INTO students
            (id, tenant_id, full_name, phone_e164, email, level, level_source, preferred_days,
             preferred_time_start, preferred_time_end, status, credit_balance, attendance_rate,
             opt_in_at, consent_source, last_inbound_at, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,0,$12,$13,$14,$15,$16,$16)`,
          [
            student.id,
            tenant.id,
            student.fullName,
            student.phone,
            student.email,
            student.level,
            student.levelSource,
            JSON.stringify(student.preferredDays),
            student.preferredStart,
            student.preferredEnd,
            student.status,
            student.attendanceRate,
            student.optInAt,
            student.consentSource,
            student.lastInboundAt,
            student.createdAt,
          ],
        );
        if (student.credits > 0) {
          await applyCreditDelta(tx, {
            tenantId: tenant.id,
            studentId: student.id,
            delta: student.credits,
            reason: 'package_purchase',
            metadata: { package: student.credits >= 12 ? '10+2 bundle' : '5-lesson pack', seed: true },
          });
          totalCredits += student.credits;
        }
      }
    });

    console.log(`Created ${students.length} students in workspace "${tenant.slug}".`);
    console.log(`  Credits added: ${totalCredits}`);
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
