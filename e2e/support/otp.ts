import fs from "node:fs";
import { BACKEND_LOG } from "./env";

const strip = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "");

/** Every plaintext OTP the backend has logged for `email`, oldest first. */
export function loggedOtps(email: string): string[] {
  const text = strip(fs.existsSync(BACKEND_LOG) ? fs.readFileSync(BACKEND_LOG, "utf8") : "");
  const re = /Dev OTP \([^)]*\) for (\S+): (\d{6})/g; // "[OtpService] Dev OTP (register) for a@b.c: 123456"
  const found: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) if (m[1].toLowerCase() === email.toLowerCase()) found.push(m[2]);
  return found;
}

/**
 * Newest plaintext OTP the backend logged for `email` (OTP_LOG_PLAINTEXT=1 in the E2E env). Polls the log until found.
 * When the same e-mail already got a code earlier, pass `seen = loggedOtps(email).length` taken before the request,
 * otherwise the old code can be returned while the new line is still on its way to the log file.
 */
export async function latestOtp(email: string, timeoutMs = 10_000, seen = 0): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = loggedOtps(email);
    if (found.length > seen) return found[found.length - 1];
    if (Date.now() > deadline) throw new Error(`no OTP in backend log for ${email}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}
