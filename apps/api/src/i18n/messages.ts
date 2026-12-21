import type { SectorPreset } from '../domain/sectors';

export type Locale = 'en' | 'es';

export function normalizeLocale(value: unknown): Locale {
  return value === 'es' ? 'es' : 'en';
}

export function localeTag(locale: Locale): string {
  return locale === 'es' ? 'es-ES' : 'en-GB';
}

const es: Record<string, string> = {
  // Cancellation & lessons
  'Hi {firstName}, your spot for {title} on {date} at {time} is cancelled.{creditLine}':
    'Hola {firstName}, tu plaza para {title} el {date} a las {time} está cancelada.{creditLine}',
  ' Your lesson credit is back in your wallet.':
    ' Tu crédito de clase ya está de vuelta en tu monedero.',
  ' As this was inside the {hours}h window, the credit is not refunded.':
    ' Como la cancelación se hizo dentro de la ventana de {hours} h, el crédito no se reembolsa.',
  'Cancelled inside the {hours}h window — the lesson credit is not refunded.':
    'Cancelada dentro de la ventana de {hours} h: el crédito de clase no se reembolsa.',
  'Cancelled on time — the lesson credit has been returned to the wallet.':
    'Cancelada a tiempo: el crédito de clase se ha devuelto al monedero.',
  'Cancelled on time.': 'Cancelada a tiempo.',
  '{student} cancelled {title}': '{student} canceló {title}',
  'Recovery engine is looking for a replacement for {date} at {time}.':
    'El motor de recuperación busca un reemplazo para el {date} a las {time}.',
  'Hi {firstName}, quick check for your {title} on {date} at {time} with {coach}. Can you make it?':
    'Hola {firstName}, confirmación rápida de tu {title} el {date} a las {time} con {coach}. ¿Puedes venir?',
  Confirm: 'Confirmar',
  Cancel: 'Cancelar',
  'How did {title} go?': '¿Cómo fue {title}?',
  'Calibrate the group with a 10-second level check for each student.':
    'Calibra el grupo con una comprobación de nivel de 10 segundos para cada alumno.',

  // Recovery
  'No matching students for the open slot': 'No hay alumnos compatibles para la plaza libre',
  'The waitlist has no eligible student. Add a student or retry later.':
    'La lista de espera no tiene alumnos elegibles. Añade un alumno o inténtalo más tarde.',
  'You are in, {firstName}! {title} on {date} at {time} is confirmed. See you there.':
    '¡Estás dentro, {firstName}! {title} el {date} a las {time} está confirmada. Nos vemos allí.',
  'Slot recovered: {student}': 'Plaza recuperada: {student}',
  '{title} on {date} at {time} is full again. Value saved: {value}.':
    '{title} el {date} a las {time} vuelve a estar completa. Valor recuperado: {value}.',
  'Recovery list exhausted': 'Lista de recuperación agotada',
  'No eligible student accepted {title}. The slot is still open.':
    'Ningún alumno elegible aceptó {title}. La plaza sigue libre.',
  'Hi {firstName}, a spot just opened for {title} on {date} at {time}. First to accept gets it — the offer expires in {ttl} minutes.':
    'Hola {firstName}, se acaba de abrir una plaza para {title} el {date} a las {time}. El primero en aceptar se la queda: la oferta caduca en {ttl} minutos.',
  Accept: 'Aceptar',
  Decline: 'Rechazar',
  'Recovery offer sent to {name}': 'Oferta de recuperación enviada a {name}',
  '{title} · {date} at {time} · offer #{rank}': '{title} · {date} a las {time} · oferta #{rank}',

  // Status labels used inside outbound messages
  'status.pending': 'pendiente',
  'status.confirmed': 'confirmada',
  'status.cancelled': 'cancelada',
  'status.attended': 'asistida',
  'status.no_show': 'no presentado',
  '• {title} — {date} at {time} ({status})': '• {title} — {date} a las {time} ({status})',
  'there': 'amigo/a',
  'WhatsApp lead {last4}': 'Contacto de WhatsApp {last4}',

  // Webhook / WhatsApp flows
  'You are unsubscribed. You will not receive automated lesson messages. Reply START at any time to opt back in.':
    'Te has dado de baja. No recibirás mensajes automáticos de clases. Responde START en cualquier momento para volver a suscribirte.',
  "Hi {firstName}! You're through to {name} on WhatsApp. I can confirm lessons, manage credits and assess your level in under a minute.":
    '¡Hola {firstName}! Has contactado con {name} por WhatsApp. Puedo confirmar clases, gestionar créditos y evaluar tu nivel en menos de un minuto.',
  'Start assessment': 'Empezar evaluación',
  'Great — 3 quick questions. 1/3: How many years have you been playing? (reply with a number from 0 to 20)':
    'Genial: 3 preguntas rápidas. 1/3: ¿Cuántos años llevas jugando? (responde con un número del 0 al 20)',
  'Please reply with a number between 0 and 20.': 'Responde con un número entre 0 y 20.',
  '2/3: How many times per week do you want to play? (1–7)':
    '2/3: ¿Cuántas veces por semana quieres jugar? (1–7)',
  'Please reply with a number between 1 and 7.': 'Responde con un número entre 1 y 7.',
  '3/3: How would you rate your current level? 1 = beginner · 3 = intermediate · 5 = advanced':
    '3/3: ¿Cómo valorarías tu nivel actual? 1 = principiante · 3 = intermedio · 5 = avanzado',
  'Please reply with a rating between 1 and 5.': 'Responde con una valoración entre 1 y 5.',
  "Assessment complete — your level is {level}/5. I'll now match you with groups around that level. Reply LESSONS for your next sessions or HELP for options.":
    'Evaluación completada: tu nivel es {level}/5. Ahora te emparejaré con grupos de ese nivel. Responde LESSONS para tus próximas clases o HELP para ver opciones.',
  'I can help with: confirm or cancel a lesson, claim a last-minute opening, check your credit wallet, or run a 3-question level assessment. What would you like to do?':
    'Puedo ayudarte a: confirmar o cancelar una clase, reclamar una plaza de última hora, consultar tu monedero de créditos o hacer una evaluación de nivel de 3 preguntas. ¿Qué te gustaría hacer?',
  'Assess level': 'Evaluar nivel',
  'Next lessons': 'Próximas clases',
  'You have {count} lesson credit{plural} in your wallet.':
    'Tienes {count} crédito{plural} de clase en tu monedero.',
  "Thanks! Your coach can log today's level feedback from the SessionPilot dashboard.":
    '¡Gracias! Tu entrenador puede registrar la valoración de nivel de hoy desde el panel de SessionPilot.',
  'I could not find a pending lesson to confirm. Reply LESSONS to see your upcoming sessions.':
    'No encontré ninguna clase pendiente por confirmar. Responde LESSONS para ver tus próximas clases.',
  'Confirmed! {title} · {date} at {time}. See you there.':
    '¡Confirmado! {title} · {date} a las {time}. Nos vemos allí.',
  '{student} confirmed': '{student} confirmó',
  '{title} · {date} at {time}': '{title} · {date} a las {time}',
  'I could not find an active booking to cancel. Reply LESSONS to see your upcoming sessions.':
    'No encontré ninguna reserva activa para cancelar. Responde LESSONS para ver tus próximas clases.',
  'That offer is no longer available. You will stay on the list for the next opening.':
    'Esa oferta ya no está disponible. Seguirás en la lista para la próxima plaza.',
  'That offer is no longer active.': 'Esa oferta ya no está activa.',
  'No problem — you are still on the list for the next opening.':
    'Sin problema: sigues en la lista para la próxima plaza.',
  'You have no upcoming sessions right now.': 'No tienes próximas clases en este momento.',
  'Your next sessions:\n{lines}\n\nReply to a reminder with Confirm or Cancel.':
    'Tus próximas clases:\n{lines}\n\nResponde a un recordatorio con Confirmar o Cancelar.',
  'Reminder: your spot for {title} on {date} at {time} is still open. It expires {expires}.':
    'Recordatorio: tu plaza para {title} el {date} a las {time} sigue libre. Caduca {expires}.',
  now: 'ahora',
  'in {minutes}m': 'en {minutes} min',
  '{minutes}m ago': 'hace {minutes} min',
  'in {hours}h': 'en {hours} h',
  '{hours}h ago': 'hace {hours} h',
  'in {days}d': 'en {days} días',
  '{days}d ago': 'hace {days} días',

  // Natural-language intent confirmation
  'Reply YES to confirm {title} on {date} at {time}.':
    'Responde YES para confirmar {title} el {date} a las {time}.',
  'Reply YES to cancel {title} on {date} at {time}.':
    'Responde YES para cancelar {title} el {date} a las {time}.',
  'Reply YES to accept the spot for {title} on {date} at {time}.':
    'Responde YES para aceptar la plaza de {title} el {date} a las {time}.',
  'Reply YES to decline the spot for {title} on {date} at {time}.':
    'Responde YES para rechazar la plaza de {title} el {date} a las {time}.',
  'Reply YES to start the 3-question assessment.':
    'Responde YES para empezar la evaluación de 3 preguntas.',
  'Okay — I did not make any changes.': 'De acuerdo, no he hecho ningún cambio.',
  'That request has timed out. Nothing was changed.':
    'Esa solicitud ha caducado. No se ha cambiado nada.',
  'Which session do you mean? Reply with a number:\n{options}':
    '¿A qué clase te refieres? Responde con un número:\n{options}',
  'Please reply with a number between 1 and {count}.':
    'Responde con un número entre 1 y {count}.',

  // Weather
  'Hi {firstName}, {location} is unavailable for {reason}. Your {title} on {date} at {time} was cancelled and 1 lesson credit is now in your wallet.':
    'Hola {firstName}, {location} no está disponible por {reason}. Tu {title} del {date} a las {time} se ha cancelado y ya tienes 1 crédito de clase en tu monedero.',
  '{label}: {count} sessions cancelled': '{label}: {count} sesiones canceladas',
  '{students} students notified · {credits} credits issued automatically.':
    '{students} alumnos avisados · {credits} créditos emitidos automáticamente.',
  'Rain — courts unplayable': 'Lluvia: pistas impracticables',
  'Studio unavailable': 'Estudio no disponible',
  'Room unavailable': 'Aula no disponible',
  'Bad weather': 'Mal tiempo',

  // Sector vocabulary
  Court: 'Pista',
  Courts: 'Pistas',
  Lesson: 'Clase',
  Match: 'Partido',
  Studio: 'Estudio',
  Studios: 'Estudios',
  Class: 'Clase',
  Room: 'Aula',
  Rooms: 'Aulas',

  // Level balance
  'No players assigned yet.': 'Aún no hay jugadores asignados.',
  'Group is well homogenized.': 'El grupo está bien homogéneo.',
  'Slight spread. Pair the strongest and weakest players for drills.':
    'Diferencia leve. Empareja a los más fuertes con los más débiles en los ejercicios.',
  'Large spread. Consider moving a player to a better-matched group.':
    'Diferencia grande. Considera mover a un jugador a un grupo más adecuado.',

  // WhatsApp template catalog
  'T-24h lesson confirmation request': 'Solicitud de confirmación de clase T-24h',
  'Hi {{1}}, quick check for your {{2}} on {{3}} at {{4}}. Reply Confirm or Cancel so we can free the spot if needed.':
    'Hola {{1}}, confirmación rápida de tu {{2}} el {{3}} a las {{4}}. Responde Confirmar o Cancelar para que podamos liberar la plaza si hace falta.',
  'First-come first-served recovery offer': 'Oferta de recuperación por orden de llegada',
  'A court just opened for {{1}} on {{2}} at {{3}}. First to accept gets it — the offer expires in {{4}} minutes.':
    'Se acaba de abrir una pista para {{1}} el {{2}} a las {{3}}. El primero en aceptar se la queda: la oferta caduca en {{4}} minutos.',
  'Bad weather cancellation with automatic credit':
    'Cancelación por mal tiempo con crédito automático',
  'Hi {{1}}, {{2}} is unavailable for {{3}}. Your {{4}} on {{5}} at {{6}} was cancelled and 1 lesson credit is now in your wallet.':
    'Hola {{1}}, {{2}} no está disponible por {{3}}. Tu {{4}} del {{5}} a las {{6}} se ha cancelado y ya tienes 1 crédito de clase en tu monedero.',
  'Recovery confirmation to the student who claimed the slot':
    'Confirmación de recuperación para el alumno que reclamó la plaza',
  'You are in! {{1}} on {{2}} at {{3}} is confirmed. See you on court.':
    '¡Estás dentro! {{1}} el {{2}} a las {{3}} está confirmada. Nos vemos en la pista.',
  'Starts the conversational level assessment': 'Inicia la evaluación de nivel conversacional',
  'Welcome to {{1}}! I can assess your level in 3 quick questions so we place you in the right group.':
    '¡Bienvenido a {{1}}! Puedo evaluar tu nivel con 3 preguntas rápidas para colocarte en el grupo adecuado.',
  Start: 'Empezar',
};

export function localizeSectorPreset(preset: SectorPreset, locale: Locale): SectorPreset {
  return {
    ...preset,
    resourceLabel: tr(locale, preset.resourceLabel),
    resourcePlural: tr(locale, preset.resourcePlural),
    sessionLabel: tr(locale, preset.sessionLabel),
    weatherLabel: tr(locale, preset.weatherLabel),
    weatherReason: tr(locale, preset.weatherReason),
  };
}

export function formatMoney(cents: number, currency: string, locale: Locale): string {
  return new Intl.NumberFormat(localeTag(locale), {
    style: 'currency',
    currency,
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

const en: Record<string, string> = {
  'status.pending': 'pending',
  'status.confirmed': 'confirmed',
  'status.cancelled': 'cancelled',
  'status.attended': 'attended',
  'status.no_show': 'no-show',
};

export function tr(locale: Locale, key: string, vars?: Record<string, string | number>): string {
  const template = locale === 'es' ? (es[key] ?? key) : (en[key] ?? key);
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    vars[name] !== undefined ? String(vars[name]) : `{${name}}`,
  );
}

/** Keywords that map to intents regardless of the tenant locale. */
export const keywords = {
  optOut: ['STOP', 'UNSUBSCRIBE', 'OPT OUT', 'OPTOUT', 'BAJA', 'DARSE DE BAJA', 'CANCELAR SUSCRIPCIÓN'],
  optIn: ['START', 'OPT IN', 'OPTIN', 'CIAO', 'HELLO', 'HI', 'ALTA', 'HOLA', 'SUSCRIBIR'],
  confirm: ['CONFIRM', 'CONFIRMAR', 'CONFIRMO'],
  cancel: ['CANCEL', 'CANCELAR', 'ANULAR'],
  accept: ['ACCEPT', 'ACEPTAR'],
  decline: ['DECLINE', 'DECLINAR', 'RECHAZAR'],
  onboarding: ['ONBOARDING', 'ASSESSMENT', 'LEVEL TEST', 'START ASSESSMENT', 'EVALUACIÓN', 'EVALUACION', 'TEST DE NIVEL'],
  help: ['HELP', 'AIUTO', 'MENU', 'AYUDA', 'MENÚ'],
  upcoming: ['LESSONS', 'NEXT', 'UPCOMING', 'PROSSIME', 'CLASES', 'PRÓXIMAS', 'PROXIMAS', 'SIGUIENTE'],
  wallet: ['CREDITS', 'WALLET', 'SALDO', 'CRÉDITOS', 'CREDITOS', 'MONEDERO'],
  done: ['DONE', 'FEEDBACK', 'HECHO', 'LISTO'],
  natural: {
    wallet: ['CREDIT', 'WALLET', 'SALDO', 'CRÉDITO', 'CREDITO', 'MONEDERO'],
    cancel: ['CANCEL', 'DISDETTA', 'DISDICI', 'CANCELAR', 'ANULAR'],
    upcoming: ['LESSON', 'UPCOMING', 'WHAT TIME', 'WHEN IS', 'ORARIO', 'NEXT SESSION', 'CLASE', 'HORARIO', 'CUÁNDO', 'CUANDO'],
    onboarding: ['NEW HERE', 'PLACE ME', 'START ASSESSMENT', 'LEVEL TEST', 'BEGINNER', 'NUEVO', 'NUEVA', 'EVALUACIÓN', 'EVALUACION', 'PRINCIPIANTE', 'COLOCARME'],
  },
} as const;
