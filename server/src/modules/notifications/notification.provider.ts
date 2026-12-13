export interface NotificationMessagePayload {
  recipientName: string;
  recipientContact: string;
  channel: 'WHATSAPP' | 'SMS';
  templateKey: string;
  templateVersion: string;
  variables: Record<string, string>;
  upiLink?: string;
}

export interface NotificationDeliveryResult {
  provider: string;
  status: 'SENT' | 'SKIPPED_DRY_RUN' | 'FAILED';
  providerReference?: string;
  errorMessage?: string;
}

/**
 * Provider abstraction decoupling Keyspex Tutorials business logic from
 * undecided WhatsApp / SMS vendors (Context.md §5.9 & §14).
 */
export interface NotificationProvider {
  readonly name: string;
  send(payload: NotificationMessagePayload): Promise<NotificationDeliveryResult>;
}

export class StubDryRunNotificationProvider implements NotificationProvider {
  public readonly name = 'stub-dry-run';

  async send(payload: NotificationMessagePayload): Promise<NotificationDeliveryResult> {
    // Provider integration intentionally deferred per Context.md §5.9.
    // Never fabricate live delivery: explicitly report SKIPPED_DRY_RUN.
    return {
      provider: `${this.name}:${payload.channel.toLowerCase()}`,
      status: 'SKIPPED_DRY_RUN',
      providerReference: `DRYRUN-${Date.now()}`
    };
  }
}

export class WhatsAppProvider implements NotificationProvider {
  public readonly name = 'whatsapp-provider-unconfigured';

  async send(_payload: NotificationMessagePayload): Promise<NotificationDeliveryResult> {
    // TODO — product decision required: select WhatsApp BSP & approved templates (Context.md §14)
    return {
      provider: this.name,
      status: 'FAILED',
      errorMessage:
        'TODO — product decision required: live WhatsApp provider is not yet configured'
    };
  }
}

export class SmsProvider implements NotificationProvider {
  public readonly name = 'sms-provider-unconfigured';

  async send(_payload: NotificationMessagePayload): Promise<NotificationDeliveryResult> {
    // TODO — product decision required: select SMS gateway & DLT templates (Context.md §14)
    return {
      provider: this.name,
      status: 'FAILED',
      errorMessage: 'TODO — product decision required: live SMS provider is not yet configured'
    };
  }
}

export function resolveNotificationProvider(mode: 'stub' | 'whatsapp' | 'sms'): NotificationProvider {
  switch (mode) {
    case 'whatsapp':
      return new WhatsAppProvider();
    case 'sms':
      return new SmsProvider();
    default:
      return new StubDryRunNotificationProvider();
  }
}
