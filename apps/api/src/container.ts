import type { Config } from './config';
import type { Clock } from './core/clock';
import type { Database } from './db/database';
import type { MessagingGateway } from './messaging/gateway';
import { CloudApiGateway, SimulatorGateway } from './messaging/gateway';
import { MessageService } from './services/messages';
import { StudentService } from './services/students';
import { RecoveryService } from './services/recovery';
import { LessonService } from './services/lessons';
import { WeatherService } from './services/weather';
import { DashboardService } from './services/dashboard';
import { WebhookService } from './services/webhook';
import { buildIntentClassifier } from './services/intent';
import { AuthService } from './services/auth';
import { JobScheduler, type JobLogger } from './jobs/scheduler';

export interface Services {
  auth: AuthService;
  messages: MessageService;
  students: StudentService;
  recovery: RecoveryService;
  lessons: LessonService;
  weather: WeatherService;
  dashboard: DashboardService;
  webhook: WebhookService;
}

export interface AppDeps {
  config: Config;
  db: Database;
  clock: Clock;
  gateway: MessagingGateway;
  services: Services;
  scheduler: JobScheduler;
}

export function buildGateway(config: Config): MessagingGateway {
  if (config.whatsappMode === 'cloud' && config.whatsappToken && config.whatsappPhoneNumberId) {
    return new CloudApiGateway({
      token: config.whatsappToken,
      phoneNumberId: config.whatsappPhoneNumberId,
      apiVersion: config.whatsappApiVersion,
    });
  }
  return new SimulatorGateway();
}

export function createContainer(
  config: Config,
  db: Database,
  clock: Clock,
  gateway: MessagingGateway = buildGateway(config),
  logger?: JobLogger,
): AppDeps {
  const messages = new MessageService({ db, clock, gateway, config });
  const students = new StudentService({ db, clock });
  const recovery = new RecoveryService({ db, clock, messages });
  const lessons = new LessonService({ db, clock, messages, recovery });
  const weather = new WeatherService({ db, clock, messages });
  const dashboard = new DashboardService({ db, clock, lessons, messages, recovery });
  const intent = buildIntentClassifier(config);
  const webhook = new WebhookService({ db, clock, messages, students, lessons, recovery, config, intent });
  const auth = new AuthService({ db, config });
  const services: Services = { auth, messages, students, recovery, lessons, weather, dashboard, webhook };
  const scheduler = new JobScheduler({ db, clock, messages, lessons, recovery, logger });
  return { config, db, clock, gateway, services, scheduler };
}
