/**
 * Customer Privacy & PII Masking Utilities
 * AY Pizza — Official Operations Application
 */

/**
 * Masks a customer phone number to protect customer PII on kitchen and internal displays.
 * Preserves the dialing prefix and trailing 4 digits for ticket/order verification,
 * masking intermediate digits with asterisks.
 *
 * Examples:
 * - "08012345678" -> "080****5678"
 * - "+2348012345678" -> "+234 80****5678"
 * - "+234 801 234 5678" -> "+234 80****5678"
 * - "0812345678" (10 digits) -> "081***5678"
 * - Handles short strings (< 7 chars), empty strings, null, and undefined safely without throwing.
 */
export function maskPhoneNumber(phone: string | null | undefined): string {
  if (!phone || typeof phone !== 'string') {
    return '';
  }

  const trimmed = phone.trim();
  if (trimmed.length === 0) {
    return '';
  }

  const digitsOnly = trimmed.replace(/\D/g, '');

  // International Nigerian number format (+234...)
  if (trimmed.startsWith('+234') || digitsOnly.startsWith('234')) {
    const rawDigits = digitsOnly.startsWith('234') ? digitsOnly.slice(3) : digitsOnly;
    if (rawDigits.length >= 7) {
      const prefix = rawDigits.slice(0, 2); // e.g. "80", "81", "90"
      const suffix = rawDigits.slice(-4);
      return `+234 ${prefix}****${suffix}`;
    }
  }

  // Standard Nigerian 11-digit local format: e.g. 08012345678
  if (digitsOnly.length === 11 && digitsOnly.startsWith('0')) {
    const prefix = digitsOnly.slice(0, 3);
    const suffix = digitsOnly.slice(-4);
    return `${prefix}****${suffix}`;
  }

  // Generic 10-12 digit numbers
  if (digitsOnly.length >= 7) {
    const prefix = digitsOnly.slice(0, 3);
    const suffix = digitsOnly.slice(-4);
    const maskLen = Math.max(3, digitsOnly.length - 7);
    return `${prefix}${'*'.repeat(maskLen)}${suffix}`;
  }

  // Short number fallback (< 7 digits)
  if (trimmed.length <= 6) {
    const visibleCount = Math.max(1, Math.floor(trimmed.length / 3));
    const prefix = trimmed.slice(0, visibleCount);
    const suffix = trimmed.slice(-visibleCount);
    return `${prefix}***${suffix}`;
  }

  // Fallback
  const prefix = trimmed.slice(0, 3);
  const suffix = trimmed.slice(-4);
  return `${prefix}****${suffix}`;
}

