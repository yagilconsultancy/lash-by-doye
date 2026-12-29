import "server-only";
import { getServerEnv } from "@/lib/server-env";
import {
  bookingStatusEmail, requestReceivedEmail, studioRequestEmail,
  type BookingRequest, type CustomerBooking, type CustomerStatus, type Email, type StudioLocation,
} from "@/lib/email-templates";

type BookingNotification = Omit<BookingRequest, "adminUrl"> & { id: string };

type Delivery = "sent" | "skipped" | "failed";

async function sendEmail(
  to: string,
  { subject, html, text }: Email,
  recipientSetting: string,
  replyTo: string,
): Promise<Delivery> {
  const apiKey = getServerEnv("RESEND_API_KEY");
  const from = getServerEnv("RESEND_FROM_EMAIL");
  const missing = [
    !apiKey && "RESEND_API_KEY",
    !from && "RESEND_FROM_EMAIL",
    !to && recipientSetting,
  ].filter(Boolean);
  if (missing.length) {
    console.warn("Resend email skipped; missing configuration:", missing.join(", "));
    return "skipped";
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [to], subject, text, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
    signal: AbortSignal.timeout(8_000),
  });

  if (response.ok) return "sent";

  const errorBody = await response.json().catch(() => null) as { name?: unknown } | null;
  console.error("Resend rejected an email request.", {
    status: response.status,
    errorCode: typeof errorBody?.name === "string" ? errorBody.name : "unknown_error",
  });
  return "failed";
}

// Customer replies go to the studio inbox rather than the sending address.
function studioInbox() {
  return getServerEnv("BOOKING_NOTIFICATION_EMAIL") || getServerEnv("ADMIN_EMAIL")?.split(",")[0]?.trim() || "";
}

// The studio address and entry steps live in Worker secrets, never in this public repo.
// They are sent only in the confirmed-appointment email.
function studioLocation(): StudioLocation | null {
  const address = getServerEnv("STUDIO_ADDRESS")?.trim();
  if (!address) {
    console.warn("Studio address skipped; missing configuration: STUDIO_ADDRESS");
    return null;
  }
  return {
    address,
    entry: getServerEnv("STUDIO_ENTRY_NOTE")?.trim() || "",
    mapUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`,
  };
}

export async function notifyBookingStatus(booking: CustomerBooking, status: CustomerStatus): Promise<Delivery> {
  const location = status === "confirmed" ? studioLocation() : null;
  return sendEmail(booking.email, bookingStatusEmail(booking, status, location), "customer email", studioInbox());
}

async function sendWhatsAppTemplate(booking: BookingNotification): Promise<Delivery> {
    const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const recipient = process.env.WHATSAPP_BUSINESS_NUMBER;
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME;
  const language = process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en_US";
  const apiVersion = process.env.WHATSAPP_GRAPH_API_VERSION;

  if (!accessToken || !phoneNumberId || !recipient || !templateName || !apiVersion) {
    return "skipped";
  }
  if (!/^v\d+\.\d+$/.test(apiVersion)) return "failed";

  const response = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: recipient.replace(/\D/g, ""),
      type: "template",
      template: {
        name: templateName,
        language: { code: language },
        components: [{
          type: "body",
          parameters: [
            { type: "text", text: booking.name },
            { type: "text", text: booking.service },
            { type: "text", text: booking.date },
            { type: "text", text: booking.time },
            { type: "text", text: booking.phone },
            { type: "text", text: booking.email },
            { type: "text", text: booking.notes || "None" },
          ],
        }],
      },
    }),
    signal: AbortSignal.timeout(8_000),
  });

  return response.ok ? "sent" : "failed";
}

export async function notifyBooking(booking: BookingNotification) {
  const safely = async (channel: string, send: Promise<Delivery>): Promise<Delivery> => {
    try {
      return await send;
    } catch (error) {
      console.error(`${channel} notification request failed.`, error instanceof Error ? error.name : "UnknownError");
      return "failed";
    }
  };

  const [ownerEmail, customerEmail] = await Promise.all([
    safely("Studio Resend email", sendEmail(
      studioInbox(),
      studioRequestEmail({ ...booking, adminUrl: `https://lashbydoye.com/admin?booking=${booking.id}` }),
      "BOOKING_NOTIFICATION_EMAIL or ADMIN_EMAIL",
      booking.email,
    )),
    safely("Customer Resend email", sendEmail(
      booking.email, requestReceivedEmail(booking), "customer email", studioInbox(),
    )),
  ]);

  // WhatsApp stays paused; Resend is the only active notification channel.
  const whatsapp: Delivery = "skipped";

  return { ownerEmail, customerEmail, whatsapp } satisfies Record<string, Delivery>;
}
