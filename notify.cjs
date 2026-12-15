// Email notifications for reporters, sent through Brevo's transactional email API (free plan: 300 emails/day).
// If it is not configured it only logs, so the rest of the app keeps working.
const API_URL = process.env.BREVO_API_URL || 'https://api.brevo.com/v3/smtp/email';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const MSG = {
  volunteer: { subject: 'A neighbour is working on your CivicLens report', body: 'Good news: a neighbour has volunteered to fix this issue. Its status is now <b>In Progress</b>.' },
  fix:       { subject: 'A fix was reported on your CivicLens issue', body: 'Volunteers say this issue has been fixed. Please check the spot and confirm it, or tell us it is still broken.' },
  resolved:  { subject: 'Your CivicLens issue is resolved', body: 'Neighbours confirmed the fix, so this issue is now <b>Resolved</b>. Thank you for reporting it.' },
  reopened:  { subject: 'Your CivicLens issue was reopened', body: 'Someone reported that the problem is still there, so the issue is back to <b>In Progress</b>.' }
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const validEmail = e => EMAIL_RE.test(e) && e.length <= 120;

async function statusChange(issue, event, siteUrl) {
  const m = MSG[event];
  if (!m || !issue.email) return { sent: false, reason: 'nothing to send' };
  const key = process.env.BREVO_API_KEY, from = process.env.NOTIFY_FROM_EMAIL;
  if (!key || !from) {
    console.log('[notify] email not configured; would send "' + m.subject + '" for issue #' + issue.id);
    return { sent: false, reason: 'not configured' };
  }
  const link = siteUrl + '/#issue-' + issue.id;
  const html = '<div style="font-family:Arial,sans-serif;max-width:520px;color:#231a33">' +
    '<h2 style="margin:0 0 8px">' + esc(issue.t) + '</h2>' +
    '<p>' + m.body + '</p>' +
    '<p><a href="' + esc(link) + '" style="background:#f2a900;color:#2a1745;padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:bold">View the issue</a></p>' +
    '<p style="color:#6b6280;font-size:12px">You are getting this because you asked for updates when you reported this issue on CivicLens Bengaluru.</p></div>';
  try {
    const r = await fetch(API_URL, {
      method: 'POST',
      headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: process.env.NOTIFY_FROM_NAME || 'CivicLens Bengaluru', email: from }, to: [{ email: issue.email }], subject: m.subject, htmlContent: html }),
      signal: AbortSignal.timeout(6000)
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    console.log('[notify] sent "' + event + '" email for issue #' + issue.id);
    return { sent: true };
  } catch (e) {
    console.log('[notify] failed for issue #' + issue.id + ': ' + e.message);
    return { sent: false, reason: e.message };
  }
}

module.exports = { statusChange, validEmail };