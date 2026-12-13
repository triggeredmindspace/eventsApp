export const EVENT_FIELD_LIMITS = Object.freeze({
  title: Object.freeze({ label: 'Title', maxLength: 100, allowLineBreaks: false }),
  description: Object.freeze({ label: 'Description', maxLength: 1000, allowLineBreaks: true }),
});

// C0/C1 control characters, optionally allowing tab, LF and CR.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_EXCEPT_WHITESPACE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/;

/**
 * Validates an untrusted payload for creating an event.
 *
 * Only known fields are read (unknown fields are ignored, never copied), so
 * callers cannot smuggle extra properties into stored records.
 *
 * @returns {{ ok: true, value: { title: string, description: string } }
 *         | { ok: false, errors: Array<{ field: string, message: string }> }}
 */
export function validateNewEvent(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: [{ field: 'body', message: 'Request body must be a JSON object' }] };
  }

  const errors = [];
  const value = {};
  for (const [field, rules] of Object.entries(EVENT_FIELD_LIMITS)) {
    const result = validateText(Object.hasOwn(input, field) ? input[field] : undefined, rules);
    if (result.error) {
      errors.push({ field, message: result.error });
    } else {
      value[field] = result.value;
    }
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, value };
}

function validateText(raw, { label, maxLength, allowLineBreaks }) {
  if (typeof raw !== 'string') return { error: `${label} is required` };

  const value = raw.normalize('NFC').trim();
  if (value.length === 0) return { error: `${label} is required` };
  if (value.length > maxLength) return { error: `${label} must be at most ${maxLength} characters` };

  const forbidden = allowLineBreaks ? CONTROL_CHARS_EXCEPT_WHITESPACE : CONTROL_CHARS;
  if (forbidden.test(value)) return { error: `${label} contains characters that are not allowed` };

  return { value };
}
