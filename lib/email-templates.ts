// Pure templates for every booking email. Sending lives in lib/notifications.ts.
// Styles are inline and layout uses tables because email clients ignore most CSS.

export type Email = { subject: string; html: string; text: string };

export type CustomerStatus = "pending" | "confirmed" | "rescheduled" | "declined" | "completed" | "cancelled";

export type StudioLocation = { address: string; entry: string; mapUrl: string };

export type BookingRequest = {
  name: string;
  phone: string;
  email: string;
  service: string;
  price?: number | null;
  date: string;
  time: string;
  notes: string;
  adminUrl: string;
};

export type CustomerBooking = Pick<BookingRequest, "name" | "email" | "service" | "price" | "date" | "time"> & {
  confirmedDate?: string | null;
  confirmedTime?: string | null;
};

type Row = [label: string, value: string];

const sans = "Arial,Helvetica,sans-serif";
const serif = "Georgia,'Times New Roman',serif";
const paymentLine = "Payment is due when you arrive for your appointment.";
const feeLine = "Cancelling with less than 24 hours’ notice or missing your appointment has a $10 fee, payable before your next booking.";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] || character);
}

function formatDate(date: string, style: "long" | "short" = "long") {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC", weekday: style, month: style, day: "numeric", ...(style === "long" ? { year: "numeric" } : {}),
  }).format(new Date(`${date}T12:00:00Z`));
}

/** Ten digits, or eleven starting with 1, read as a North American number. Anything else stays as typed. */
function phoneParts(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (local.length !== 10) return { label: phone, href: `tel:${phone.trim().startsWith("+") ? "+" : ""}${digits}` };
  return { label: `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`, href: `tel:+1${local}` };
}

function paragraph(html: string) {
  return `<p style="margin:0 0 16px;color:#5f5155;font-size:16px;line-height:1.6">${html}</p>`;
}

function detailsTable(rows: Row[]) {
  const cells = rows.map(([label, value], index) => {
    const border = index ? "border-top:1px solid #f0dfe3;" : "";
    return `<tr><td style="${border}padding:13px 12px 13px 18px;color:#74666a;font-size:14px;line-height:1.5;vertical-align:top;width:34%">${escapeHtml(label)}</td><td style="${border}padding:13px 18px 13px 0;color:#21171a;font-size:16px;font-weight:bold;line-height:1.4;vertical-align:top">${escapeHtml(value)}</td></tr>`;
  }).join("");
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:8px 0 24px;background:#fff6f7;border:1px solid #f0dfe3;border-radius:10px">${cells}</table>`;
}

function section(title: string, html: string) {
  return `<h2 style="margin:0 0 6px;color:#21171a;font-family:${sans};font-size:16px;line-height:1.4">${title}</h2>${paragraph(html)}`;
}

function button(label: string, href: string, primary = true) {
  const colors = primary
    ? "background:#21171a;border:1px solid #21171a;color:#ffffff"
    : "background:#fffdfb;border:1px solid #cfb3ba;color:#21171a";
  return `<a href="${escapeHtml(href)}" style="display:block;${colors};border-radius:8px;padding:14px 12px;font-family:${sans};font-size:16px;font-weight:bold;line-height:1.3;text-align:center;text-decoration:none">${escapeHtml(label)}</a>`;
}

function layout(preview: string, title: string, body: string, footer: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(title)}</title></head><body style="margin:0;padding:0;background:#fff3f4"><div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preview)}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#fff3f4"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffdfb;border:1px solid #ead8dc;border-radius:14px;font-family:${sans};text-align:left"><tr><td style="padding:22px 24px 0"><span style="display:inline-block;width:40px;height:40px;line-height:40px;text-align:center;border-radius:50%;background:#f5d5dc;color:#8f3f58;font-family:${serif};font-size:18px;font-style:italic;font-weight:bold">LD</span><span style="margin-left:10px;color:#21171a;font-size:15px;font-weight:bold">Lash by Doye</span></td></tr><tr><td style="padding:24px 24px 12px"><h1 style="margin:0 0 16px;color:#21171a;font-family:${serif};font-size:28px;font-weight:normal;line-height:1.25">${escapeHtml(title)}</h1>${body}</td></tr><tr><td style="padding:16px 24px 20px;border-top:1px solid #ead8dc;color:#74666a;font-size:13px;line-height:1.6">${footer}</td></tr></table></td></tr></table></body></html>`;
}

function priceRow(price?: number | null): Row[] {
  return price == null ? [] : [["Price", `$${price} CAD`]];
}

const asText = (rows: Row[]) => rows.map(([label, value]) => `${label}: ${value}`).join("\n");
const customerFooter = "Questions or changes? Just reply to this email.<br>Lash by Doye, London, Ontario";
const customerSignOff = ["With care,", "Doye", "", "Questions or changes? Just reply to this email.", "Lash by Doye, London, Ontario"];

/** Studio alert: who, what and when, with one tap to review, call or email. */
export function studioRequestEmail(booking: BookingRequest): Email {
  const phone = phoneParts(booking.phone);
  const rows: Row[] = [
    ["Service", booking.service],
    ...priceRow(booking.price),
    ["Preferred date", formatDate(booking.date)],
    ["Preferred time", booking.time],
    ["Phone", phone.label],
    ["Email", booking.email],
  ];
  const note = booking.notes
    ? section("Client note", escapeHtml(booking.notes).replace(/\r?\n/g, "<br>"))
    : "";
  const contact = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:12px 0 16px"><tr><td width="50%" style="padding-right:6px">${button("Call", phone.href, false)}</td><td width="50%" style="padding-left:6px">${button("Email", `mailto:${booking.email}`, false)}</td></tr></table>`;
  return {
    subject: `New request: ${booking.name}, ${booking.service}, ${formatDate(booking.date, "short")}`,
    html: layout(
      `${booking.time} preferred. Review the request and confirm a time.`,
      `${booking.name} wants to book ${booking.service}`,
      `${paragraph("Choose a time and confirm, or decline, in your dashboard. The client is emailed either way.")}${detailsTable(rows)}${note}${button("Review request", booking.adminUrl)}${contact}`,
      `Replying to this email writes to ${escapeHtml(booking.name)} directly.`,
    ),
    text: [
      `${booking.name} wants to book ${booking.service}.`, "", asText(rows),
      ...(booking.notes ? ["", `Client note: ${booking.notes}`] : []),
      "", `Review request: ${booking.adminUrl}`,
      "", `Replying to this email writes to ${booking.name} directly.`,
    ].join("\n"),
  };
}

/** Client receipt, sent as soon as a request is saved. */
export function requestReceivedEmail(booking: CustomerBooking): Email {
  const rows: Row[] = [
    ["Service", booking.service],
    ...priceRow(booking.price),
    ["Preferred date", formatDate(booking.date)],
    ["Preferred time", booking.time],
  ];
  const intro = "Thanks for your request. Your appointment isn’t confirmed yet.";
  const next = "Doye will review your request and email you. Once your appointment is confirmed, that email will have your exact time and the studio address.";
  return {
    subject: "We received your Lash by Doye booking request",
    html: layout(
      "It isn’t confirmed yet. Here’s what happens next.",
      "We’ve got your request",
      `${paragraph(`Hi ${escapeHtml(booking.name)},`)}${paragraph(intro)}${detailsTable(rows)}${section("What happens next", next)}${section("Payment and cancellations", `${paymentLine} ${feeLine}`)}${paragraph("With care,<br>Doye")}`,
      customerFooter,
    ),
    text: [
      `Hi ${booking.name},`, "", intro, "", asText(rows),
      "", `What happens next: ${next}`,
      "", `Payment and cancellations: ${paymentLine} ${feeLine}`,
      "", ...customerSignOff,
    ].join("\n"),
  };
}

type StatusContent = { subject: string; title: string; copy: string; preferred?: boolean; policy?: boolean };

const statusContent: Record<CustomerStatus, StatusContent> = {
  pending: {
    subject: "Your Lash by Doye request is under review",
    title: "Your request is under review",
    copy: "Your appointment request is back under review, so it isn’t confirmed right now. We’ll email you once the studio has looked at the details.",
    preferred: true,
    policy: true,
  },
  confirmed: {
    subject: "Your Lash by Doye appointment is confirmed",
    title: "Your appointment is confirmed",
    copy: "You’re all set. We look forward to seeing you.",
    policy: true,
  },
  rescheduled: {
    subject: "Your Lash by Doye appointment has a new time",
    title: "Your appointment has a new time",
    copy: "Your appointment has been rescheduled. Here are the updated details.",
    policy: true,
  },
  declined: {
    subject: "An update about your Lash by Doye request",
    title: "We couldn’t confirm this appointment",
    copy: "We’re sorry, we can’t take this appointment request. Reply to this email if you’d like to try another time.",
    preferred: true,
  },
  completed: {
    subject: "Thank you for visiting Lash by Doye",
    title: "Thank you for coming in",
    copy: "We hope you love your lashes, and we’d be happy to see you again.",
  },
  cancelled: {
    subject: "Your Lash by Doye appointment was cancelled",
    title: "Your appointment was cancelled",
    copy: "This appointment has been cancelled. Reply to this email if you’d like help finding another time.",
  },
};

/** Client update for each dashboard status. Pass a location only for confirmed appointments. */
export function bookingStatusEmail(booking: CustomerBooking, status: CustomerStatus, location: StudioLocation | null = null): Email {
  const content = statusContent[status];
  const date = formatDate(booking.confirmedDate || booking.date);
  const time = booking.confirmedTime || booking.time;
  const rows: Row[] = [
    ["Service", booking.service],
    ...(content.policy ? priceRow(booking.price) : []),
    [content.preferred ? "Preferred date" : "Date", date],
    [content.preferred ? "Preferred time" : "Time", time],
  ];
  const where = location
    ? `${section("Where to find us", `${escapeHtml(location.address)}${location.entry ? `<br>${escapeHtml(location.entry)}` : ""}`)}<div style="margin:0 0 24px">${button("Get directions", location.mapUrl)}</div>`
    : "";
  const policy = content.policy ? section("Payment and cancellations", `${paymentLine} ${feeLine}`) : "";
  return {
    subject: content.subject,
    html: layout(
      `${booking.service}, ${date}, ${time}`,
      content.title,
      `${paragraph(`Hi ${escapeHtml(booking.name)},`)}${paragraph(content.copy)}${detailsTable(rows)}${where}${policy}${paragraph("With care,<br>Doye")}`,
      customerFooter,
    ),
    text: [
      `Hi ${booking.name},`, "", content.copy, "", asText(rows),
      ...(location ? ["", `Address: ${location.address}`, ...(location.entry ? [`Getting in: ${location.entry}`] : []), `Directions: ${location.mapUrl}`] : []),
      ...(content.policy ? ["", `Payment and cancellations: ${paymentLine} ${feeLine}`] : []),
      "", ...customerSignOff,
    ].join("\n"),
  };
}
