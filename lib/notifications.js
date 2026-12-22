/**
 * Email & SMS notification helper.
 * Supports optional webhook/provider URLs via environment variables
 * (EMAIL_WEBHOOK_URL, SMS_WEBHOOK_URL) with safe fallback logging so
 * API requests never fail when external gateways are not configured.
 */

export async function sendEmail({ to, subject, text, html } = {}) {
  if (!to || !subject) {
    return { ok: false, channel: 'email', error: 'Recipient email and subject are required' };
  }

  const webhookUrl = (process.env.EMAIL_WEBHOOK_URL || '').trim();
  if (!webhookUrl) {
    console.log(`[Email Fallback] To: ${to} | Subject: ${subject}`);
    return {
      ok: true,
      channel: 'email',
      mode: 'fallback',
      to,
      subject,
    };
  }

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.EMAIL_API_KEY
          ? { Authorization: `Bearer ${process.env.EMAIL_API_KEY}` }
          : {}),
      },
      body: JSON.stringify({ to, subject, text, html }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { ok: false, channel: 'email', mode: 'webhook', status: res.status, error: errText };
    }
    return { ok: true, channel: 'email', mode: 'webhook', to, subject };
  } catch (err) {
    return { ok: false, channel: 'email', mode: 'webhook', error: err.message };
  }
}

export async function sendSms({ to, message, templateId } = {}) {
  if (!to || !message) {
    return { ok: false, channel: 'sms', error: 'Recipient phone and message are required' };
  }

  const webhookUrl = (process.env.SMS_WEBHOOK_URL || '').trim();
  if (!webhookUrl) {
    console.log(`[SMS Fallback] To: ${to} | Message: ${message}`);
    return {
      ok: true,
      channel: 'sms',
      mode: 'fallback',
      to,
    };
  }

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.SMS_API_KEY
          ? { Authorization: `Bearer ${process.env.SMS_API_KEY}` }
          : {}),
      },
      body: JSON.stringify({ to, message, templateId }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return { ok: false, channel: 'sms', mode: 'webhook', status: res.status, error: errText };
    }
    return { ok: true, channel: 'sms', mode: 'webhook', to };
  } catch (err) {
    return { ok: false, channel: 'sms', mode: 'webhook', error: err.message };
  }
}

export async function notifyGuest({ email, phone, subject, message, html, templateId } = {}) {
  const tasks = [];
  if (email && subject) {
    tasks.push(sendEmail({ to: email, subject, text: message, html }));
  }
  if (phone && message) {
    tasks.push(sendSms({ to: phone, message, templateId }));
  }
  if (tasks.length === 0) return [];
  const results = await Promise.allSettled(tasks);
  return results.map((r) => (r.status === 'fulfilled' ? r.value : { ok: false, error: r.reason?.message }));
}
