import { EmailEventType } from './types';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeHeader(value: unknown, maxLen = 140): string {
  return String(value ?? '')
    .replace(/[\r\n\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

const EVENT_COPY: Record<
  EmailEventType,
  { heading: string; lead: string; subjectPrefix: string }
> = {
  CUSTOMIZATION_RECEIVED: {
    subjectPrefix: 'We received your WasteWorth creation request',
    heading: 'Your Waste. Your Design. Received.',
    lead: 'Thank you for submitting your discarded material creation request. Our studio will review material suitability and respond with feasibility and an itemized quote.',
  },
  B2B_ENQUIRY_RECEIVED: {
    subjectPrefix: 'We received your WasteWorth Form enquiry',
    heading: 'Institutional Enquiry Received',
    lead: 'Thank you for reaching out to WasteWorth Form. Our studio desk will review your quantity, design preferences, and timeline and prepare a tailored proposal.',
  },
  QUOTATION_PREPARED: {
    subjectPrefix: 'Your WasteWorth quotation is ready',
    heading: 'Studio Quotation Prepared',
    lead: 'We have prepared an itemized INR quotation for your project. Review the breakdown, validity date, and accept or decline securely via your private order tracker.',
  },
  QUOTATION_UPDATED: {
    subjectPrefix: 'Your WasteWorth quotation was updated',
    heading: 'Updated Quotation Ready',
    lead: 'A revised version of your quotation is now available. Please review the updated total and validity date securely via your private order tracker.',
  },
  QUOTATION_ACCEPTED: {
    subjectPrefix: 'Quotation accepted — thank you',
    heading: 'Quotation Accepted',
    lead: 'We have recorded your approval of the quotation. No online payment has been charged; our studio will contact you regarding material dispatch and next steps.',
  },
  QUOTATION_DECLINED: {
    subjectPrefix: 'Quotation declined — recorded',
    heading: 'Quotation Declined',
    lead: 'We have recorded your decision on the quotation. Thank you for sharing feedback — reply anytime if you would like to explore an alternative design or budget.',
  },
  REQUEST_STATUS_UPDATED: {
    subjectPrefix: 'Status update on your WasteWorth request',
    heading: 'Creation Request Updated',
    lead: 'There is a new customer-visible update on your WasteWorth request.',
  },
  PRODUCTION_STARTED: {
    subjectPrefix: 'Crafting has begun on your WasteWorth piece',
    heading: 'In Production',
    lead: 'Our makers have begun transforming your materials into your custom creation.',
  },
  ORDER_READY: {
    subjectPrefix: 'Your WasteWorth creation is ready',
    heading: 'Ready for Dispatch / Pickup',
    lead: 'Your finished piece has passed studio inspection and is ready for handover.',
  },
  REQUEST_COMPLETED: {
    subjectPrefix: 'Your WasteWorth creation is complete',
    heading: 'Trash → Treasure Complete',
    lead: 'Your custom WasteWorth order is now marked complete. Thank you for giving discarded materials a second life.',
  },
  REQUEST_CANCELLED: {
    subjectPrefix: 'Update: WasteWorth request cancelled',
    heading: 'Request Cancelled',
    lead: 'Your request has been cancelled. Reach out to studio@wasteworth.in if you would like to reopen it or submit a new creation.',
  },
};

export function renderWasteWorthEmail(input: {
  eventType: EmailEventType;
  referenceNumber: string;
  customerName?: string;
  statusLabel?: string;
  quotedTotalInr?: number | null;
  validUntil?: string | null;
  customerNote?: string;
  trackUrl?: string;
}): { subject: string; html: string; text: string } {
  const copy = EVENT_COPY[input.eventType];
  const ref = sanitizeHeader(input.referenceNumber, 40);
  const subject = sanitizeHeader(`${copy.subjectPrefix} (${ref})`, 160);

  const safeName = input.customerName ? escapeHtml(input.customerName) : 'there';
  const safeRef = escapeHtml(ref);
  const safeStatus = input.statusLabel ? escapeHtml(input.statusLabel) : null;
  const safeNote = input.customerNote ? escapeHtml(input.customerNote) : null;
  const safeValid = input.validUntil ? escapeHtml(input.validUntil) : null;
  const quoteLine =
    typeof input.quotedTotalInr === 'number' && Number.isFinite(input.quotedTotalInr)
      ? `₹${input.quotedTotalInr.toFixed(2)} INR`
      : null;

  const safeTrackUrl =
    input.trackUrl && /^https?:\/\//i.test(input.trackUrl)
      ? escapeHtml(input.trackUrl)
      : null;

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:0;background:#F6F1E7;font-family:Arial,sans-serif;color:#121B1F;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width:580px;background:#FAF7F2;border:1px solid #C69D52;padding:32px;">
          <tr>
            <td style="border-bottom:1px solid #E2C37D;padding-bottom:16px;">
              <div style="font-size:11px;letter-spacing:3px;color:#8A6525;text-transform:uppercase;">WasteWorth · Trash → Treasure</div>
              <h1 style="margin:10px 0 0;font-family:Georgia,serif;font-size:28px;font-weight:normal;color:#07222B;">${escapeHtml(copy.heading)}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 0;font-size:14px;line-height:1.6;color:#273439;">
              <p style="margin:0 0 12px;">Hi ${safeName},</p>
              <p style="margin:0 0 16px;">${escapeHtml(copy.lead)}</p>
              <table role="presentation" width="100%" style="background:#F6F1E7;border:1px solid #D8CEB8;padding:14px;margin:16px 0;font-size:13px;">
                <tr>
                  <td style="color:#526066;padding:4px 0;">Reference</td>
                  <td align="right" style="font-family:monospace;color:#07222B;font-weight:bold;">${safeRef}</td>
                </tr>
                ${safeStatus ? `<tr><td style="color:#526066;padding:4px 0;">Status</td><td align="right" style="color:#0B3948;">${safeStatus}</td></tr>` : ''}
                ${quoteLine ? `<tr><td style="color:#526066;padding:4px 0;">Quoted Total</td><td align="right" style="color:#07222B;font-weight:bold;">${escapeHtml(quoteLine)}</td></tr>` : ''}
                ${safeValid ? `<tr><td style="color:#526066;padding:4px 0;">Valid Until</td><td align="right" style="color:#526066;">${safeValid}</td></tr>` : ''}
              </table>
              ${safeNote ? `<div style="border-left:3px solid #C69D52;padding:8px 12px;margin:16px 0;background:#F6F1E7;font-size:13px;"><strong>Studio Note:</strong> ${safeNote}</div>` : ''}
              ${safeTrackUrl ? `<p style="margin:24px 0 8px;"><a href="${safeTrackUrl}" style="display:inline-block;background:#0B3948;color:#F6F1E7;text-decoration:none;padding:12px 22px;font-size:12px;letter-spacing:2px;text-transform:uppercase;">View Secure Tracker</a></p>` : ''}
              <p style="margin:20px 0 0;font-size:12px;color:#526066;">Questions? Reply or contact studio@wasteworth.in.</p>
            </td>
          </tr>
          <tr>
            <td style="border-top:1px solid #E2C37D;padding-top:14px;font-size:11px;color:#526066;">
              WasteWorth Studio — Giving discarded materials a second life. No payment is charged through email links.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textParts = [
    `WasteWorth — ${copy.heading}`,
    `Hi ${input.customerName || 'there'},`,
    '',
    copy.lead,
    '',
    `Reference: ${ref}`,
  ];
  if (input.statusLabel) textParts.push(`Status: ${input.statusLabel}`);
  if (quoteLine) textParts.push(`Quoted Total: ${quoteLine}`);
  if (input.validUntil) textParts.push(`Valid Until: ${input.validUntil}`);
  if (input.customerNote) textParts.push(`Studio Note: ${input.customerNote}`);
  if (input.trackUrl && /^https?:\/\//i.test(input.trackUrl)) {
    textParts.push(`Track securely: ${input.trackUrl}`);
  }

  return { subject, html, text: textParts.join('\n') };
}
