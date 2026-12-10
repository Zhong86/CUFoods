// Sending WhatsApp messages from the server through our WA harness
// (github.com/Zhong86/WA-harness): POST /sessions/<session>/messages { to, text }.
import { whatsappNumber } from "./whatsapp";

const url = process.env.WA_URL?.replace(/\/+$/, "");
const apiKey = process.env.WA_API_KEY;
const session = process.env.WA_SESSION || "default";

export const waConfigured = Boolean(url && apiKey);

/** Send one text; false (and a log line) when it couldn't be sent. Never throws. */
export async function sendWhatsApp(
  phone: string | null | undefined,
  text: string,
): Promise<boolean> {
  const to = whatsappNumber(phone);
  if (!waConfigured || !to) return false;
  try {
    const res = await fetch(`${url}/sessions/${encodeURIComponent(session)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ to, text }),
      // the harness answers once WhatsApp took the message; don't hang on a dead harness
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return true;
    console.error("WhatsApp send failed", res.status, await res.text().catch(() => ""));
  } catch (error) {
    console.error("WhatsApp send failed", (error as Error).message);
  }
  return false;
}
