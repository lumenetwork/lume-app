/**
 * Postmark multi-stream transactional and broadcast email client.
 * Every send requires an explicit `MessageStream`. Without a server token, local development and
 * tests record messages in a bounded in-memory outbox instead of sending them; a deployed Worker
 * without one fails each send, so a missing secret can't look like delivered email.
 */
import type { PostmarkStream } from "~/lib/email-choices";
import { normalizeEmail } from "~/lib/validation";

export type PostmarkMessage = {
  from: string;
  to: string;
  subject: string;
  textBody: string;
  htmlBody?: string;
  replyTo?: string;
  stream: PostmarkStream;
  tag?: string;
  attachments?: EmailAttachment[];
};

/** A file sent with a message. `content` is text, sent as UTF-8. */
export type EmailAttachment = { name: string; contentType: string; content: string };

/** Base64 of a string's UTF-8 bytes, as Postmark takes attachment content. */
function utf8Base64(text: string): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export type PostmarkConfig = {
  serverToken: string | null;
  /** Record messages in the dev outbox when there's no server token. Never true when deployed. */
  allowDevOutbox: boolean;
};

const MISSING_TOKEN: SendEmailResult = {
  ok: false,
  status: 503,
  error: "Email isn't configured: POSTMARK_SERVER_TOKEN is not set.",
};

export type SendEmailResult =
  | { ok: true; simulated: boolean; messageId: string }
  | { ok: false; status: number; error: string };

/**
 * A failed send as one log event. Postmark's own error messages can name recipients (an inactive
 * address, say), so from a Postmark error only its numeric `ErrorCode` is kept; the app's own
 * messages, such as a missing token or an invalid address, hold no member data and are kept whole.
 */
export function describeSendFailure(
  failure: { status: number; error: string },
  message: { stream: PostmarkStream; tag?: string },
) {
  const fromPostmark = failure.error.trimStart().startsWith("{");
  const code = /"ErrorCode"\s*:\s*(\d+)/.exec(failure.error)?.[1];
  return {
    email: "send failed",
    stream: message.stream,
    tag: message.tag ?? null,
    status: failure.status,
    ...(fromPostmark ? { postmarkErrorCode: code ? Number(code) : null } : { reason: failure.error }),
  };
}

export type RecordedDevEmail = PostmarkMessage & {
  messageId: string;
  recordedAt: string;
};

const MAX_DEV_OUTBOX = 100;
const devOutbox: RecordedDevEmail[] = [];

export function getDevOutbox(): readonly RecordedDevEmail[] {
  return devOutbox;
}

export function clearDevOutbox(): void {
  devOutbox.length = 0;
}

function recordDevEmail(message: PostmarkMessage): SendEmailResult {
  const messageId = crypto.randomUUID();
  devOutbox.push({
    ...message,
    messageId,
    recordedAt: new Date().toISOString(),
  });
  if (devOutbox.length > MAX_DEV_OUTBOX) {
    devOutbox.splice(0, devOutbox.length - MAX_DEV_OUTBOX);
  }
  return { ok: true, simulated: true, messageId };
}

function extractAddress(mailbox: string): string | null {
  const bracket = /<([^<>]+)>/.exec(mailbox);
  return normalizeEmail(bracket ? bracket[1] : mailbox);
}

function toPostmarkPayload(message: PostmarkMessage) {
  return {
    From: message.from,
    To: message.to,
    Subject: message.subject,
    TextBody: message.textBody,
    ...(message.htmlBody ? { HtmlBody: message.htmlBody } : {}),
    ...(message.replyTo ? { ReplyTo: message.replyTo } : {}),
    MessageStream: message.stream,
    ...(message.tag ? { Tag: message.tag } : {}),
    ...(message.attachments?.length
      ? {
          Attachments: message.attachments.map((a) => ({
            Name: a.name,
            Content: utf8Base64(a.content),
            ContentType: a.contentType,
          })),
        }
      : {}),
  };
}

function validateMessage(message: PostmarkMessage): string | null {
  if (!extractAddress(message.from)) return "Invalid sender address.";
  if (!normalizeEmail(message.to)) return "Invalid recipient email address.";
  if (message.replyTo && !extractAddress(message.replyTo)) return "Invalid reply-to address.";
  if (!message.subject.trim()) return "Email subject is required.";
  return null;
}

export async function sendPostmarkEmail(
  message: PostmarkMessage,
  config: PostmarkConfig,
  fetchFn: typeof fetch = fetch,
): Promise<SendEmailResult> {
  const validationError = validateMessage(message);
  if (validationError) return { ok: false, status: 400, error: validationError };

  if (!config.serverToken) {
    return config.allowDevOutbox ? recordDevEmail(message) : MISSING_TOKEN;
  }

  const res = await fetchFn("https://api.postmarkapp.com/email", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Postmark-Server-Token": config.serverToken,
    },
    body: JSON.stringify(toPostmarkPayload(message)),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return { ok: false, status: res.status, error: text || `Postmark error (${res.status})` };
  }

  const json = (await res.json()) as { MessageID?: string };
  return { ok: true, simulated: false, messageId: json.MessageID ?? "" };
}

export async function sendPostmarkBatch(
  messages: PostmarkMessage[],
  config: PostmarkConfig,
  fetchFn: typeof fetch = fetch,
): Promise<SendEmailResult[]> {
  if (messages.length === 0) return [];
  for (const msg of messages) {
    const err = validateMessage(msg);
    if (err) return messages.map(() => ({ ok: false, status: 400, error: err }));
  }

  if (!config.serverToken) {
    return messages.map((msg) => (config.allowDevOutbox ? recordDevEmail(msg) : MISSING_TOKEN));
  }

  const results: SendEmailResult[] = [];
  // Postmark's /email/batch accepts up to 500 messages per request.
  for (let i = 0; i < messages.length; i += 500) {
    const chunk = messages.slice(i, i + 500);
    const res = await fetchFn("https://api.postmarkapp.com/email/batch", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Postmark-Server-Token": config.serverToken,
      },
      body: JSON.stringify(chunk.map(toPostmarkPayload)),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      for (let j = 0; j < chunk.length; j++) {
        results.push({ ok: false, status: res.status, error: text || `Postmark batch error (${res.status})` });
      }
      continue;
    }
    const items = (await res.json()) as { ErrorCode?: number; Message?: string; MessageID?: string }[];
    for (const item of items) {
      if (item.ErrorCode && item.ErrorCode !== 0) {
        results.push({ ok: false, status: 422, error: item.Message ?? "Postmark rejected recipient" });
      } else {
        results.push({ ok: true, simulated: false, messageId: item.MessageID ?? "" });
      }
    }
  }
  return results;
}

/**
 * Verifies an HTTP Basic Authorization header against `expectedCredentials` (`user:password`)
 * by hashing both UTF-8 strings with SHA-256 and comparing digests in constant time.
 */
export async function verifyWebhookBasicAuth(
  authorizationHeader: string | null,
  expectedCredentials: string | null,
): Promise<boolean> {
  if (!authorizationHeader || !expectedCredentials) return false;
  const match = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(authorizationHeader.trim());
  if (!match) return false;

  let decoded: string;
  try {
    decoded = atob(match[1]!);
  } catch {
    return false;
  }

  const encoder = new TextEncoder();
  const [aHash, bHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(decoded)),
    crypto.subtle.digest("SHA-256", encoder.encode(expectedCredentials)),
  ]);
  const a = new Uint8Array(aHash);
  const b = new Uint8Array(bHash);
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}
