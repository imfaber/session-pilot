import { tr, type Locale } from '../i18n/messages';

export interface WhatsAppTemplate {
  name: string;
  category: 'UTILITY' | 'MARKETING';
  description: string;
  bodyExample: string;
  buttons: string[];
}

const definitions: Array<{
  name: string;
  category: 'UTILITY' | 'MARKETING';
  description: string;
  bodyExample: string;
  buttons: string[];
}> = [
  {
    name: 'lesson_reminder',
    category: 'UTILITY',
    description: 'T-24h lesson confirmation request',
    bodyExample:
      'Hi {{1}}, quick check for your {{2}} on {{3}} at {{4}}. Reply Confirm or Cancel so we can free the spot if needed.',
    buttons: ['Confirm', 'Cancel'],
  },
  {
    name: 'slot_offer',
    category: 'UTILITY',
    description: 'First-come first-served recovery offer',
    bodyExample:
      'A court just opened for {{1}} on {{2}} at {{3}}. First to accept gets it — the offer expires in {{4}} minutes.',
    buttons: ['Accept', 'Decline'],
  },
  {
    name: 'weather_credit',
    category: 'UTILITY',
    description: 'Bad weather cancellation with automatic credit',
    bodyExample:
      'Hi {{1}}, {{2}} is unavailable for {{3}}. Your {{4}} on {{5}} at {{6}} was cancelled and 1 lesson credit is now in your wallet.',
    buttons: [],
  },
  {
    name: 'booking_confirmed',
    category: 'UTILITY',
    description: 'Recovery confirmation to the student who claimed the slot',
    bodyExample: 'You are in! {{1}} on {{2}} at {{3}} is confirmed. See you on court.',
    buttons: [],
  },
  {
    name: 'onboarding_welcome',
    category: 'UTILITY',
    description: 'Starts the conversational level assessment',
    bodyExample: 'Welcome to {{1}}! I can assess your level in 3 quick questions so we place you in the right group.',
    buttons: ['Start'],
  },
];

export function templateCatalog(locale: Locale = 'en'): WhatsAppTemplate[] {
  return definitions.map((template) => ({
    ...template,
    description: tr(locale, template.description),
    bodyExample: tr(locale, template.bodyExample),
    buttons: template.buttons.map((button) => tr(locale, button)),
  }));
}

export const templateByName = (name: string, locale: Locale = 'en'): WhatsAppTemplate | undefined =>
  templateCatalog(locale).find((template) => template.name === name);
