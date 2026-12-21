export interface OutboundButton {
  id: string;
  title: string;
}

export interface OutboundWhatsApp {
  to: string;
  kind: 'text' | 'buttons' | 'template';
  body: string;
  buttons?: OutboundButton[];
  templateName?: string;
  templateParams?: string[];
  templateLanguage?: string;
  tenantPhoneNumberId?: string | null;
}

export interface SendResult {
  providerMessageId: string;
  status: 'sent' | 'simulated';
  provider: 'cloud' | 'simulator';
}

export interface MessagingGateway {
  readonly provider: 'cloud' | 'simulator';
  send(message: OutboundWhatsApp): Promise<SendResult>;
}

export class SimulatorGateway implements MessagingGateway {
  readonly provider = 'simulator' as const;

  async send(message: OutboundWhatsApp): Promise<SendResult> {
    return {
      providerMessageId: `sim_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      status: 'simulated',
      provider: this.provider,
    };
  }
}

interface CloudGatewayConfig {
  token: string;
  phoneNumberId: string;
  apiVersion: string;
}

export class CloudApiGateway implements MessagingGateway {
  readonly provider = 'cloud' as const;

  constructor(private readonly config: CloudGatewayConfig) {}

  async send(message: OutboundWhatsApp): Promise<SendResult> {
    const phoneNumberId = message.tenantPhoneNumberId || this.config.phoneNumberId;
    const payload = this.payload(message);
    const response = await fetch(
      `https://graph.facebook.com/${this.config.apiVersion}/${phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      },
    );
    const json = (await response.json().catch(() => null)) as
      | { messages?: Array<{ id: string }>; error?: { message?: string } }
      | null;
    if (!response.ok) {
      throw new Error(json?.error?.message ?? `WhatsApp Cloud API responded ${response.status}`);
    }
    return {
      providerMessageId: json?.messages?.[0]?.id ?? `cloud_${Date.now()}`,
      status: 'sent',
      provider: this.provider,
    };
  }

  private payload(message: OutboundWhatsApp): Record<string, unknown> {
    if (message.kind === 'template' && message.templateName) {
      return {
        messaging_product: 'whatsapp',
        to: message.to,
        type: 'template',
        template: {
          name: message.templateName,
          language: { code: message.templateLanguage ?? 'en' },
          components: [
            {
              type: 'body',
              parameters: (message.templateParams ?? []).map((text) => ({ type: 'text', text })),
            },
          ],
        },
      };
    }

    if (message.kind === 'buttons' && message.buttons?.length) {
      return {
        messaging_product: 'whatsapp',
        to: message.to,
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: message.body.slice(0, 1024) },
          action: {
            buttons: message.buttons.slice(0, 3).map((button) => ({
              type: 'reply',
              reply: { id: button.id, title: button.title.slice(0, 20) },
            })),
          },
        },
      };
    }

    return {
      messaging_product: 'whatsapp',
      to: message.to,
      type: 'text',
      text: { preview_url: false, body: message.body.slice(0, 4096) },
    };
  }
}
