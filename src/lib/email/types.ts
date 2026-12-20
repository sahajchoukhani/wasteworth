export type EmailEventType =
  | 'CUSTOMIZATION_RECEIVED'
  | 'B2B_ENQUIRY_RECEIVED'
  | 'QUOTATION_PREPARED'
  | 'QUOTATION_UPDATED'
  | 'QUOTATION_ACCEPTED'
  | 'QUOTATION_DECLINED'
  | 'REQUEST_STATUS_UPDATED'
  | 'PRODUCTION_STARTED'
  | 'ORDER_READY'
  | 'REQUEST_COMPLETED'
  | 'REQUEST_CANCELLED';

export type OutboxStatus = 'QUEUED' | 'SENT' | 'DELIVERED' | 'FAILED' | 'SKIPPED';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
}

export interface SendEmailResult {
  status: 'SENT' | 'SKIPPED' | 'FAILED';
  provider: string;
  messageId?: string;
  reason?: string;
}

export interface EmailProvider {
  name: string;
  send(message: EmailMessage): Promise<SendEmailResult>;
}
