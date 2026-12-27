/**
 * Map server 422 validation `details.fieldErrors` onto react-hook-form fields.
 * Returns true if at least one allowed field error was set.
 */
export function applyServerFieldErrors(err, setError, allowedFields) {
  const fieldErrors = err?.status === 422 ? err?.details?.fieldErrors : null;
  if (!fieldErrors || typeof fieldErrors !== 'object') return false;

  let applied = false;
  for (const field of allowedFields) {
    const messages = fieldErrors[field];
    const message = Array.isArray(messages) ? messages[0] : messages;
    if (typeof message === 'string' && message.trim()) {
      setError(field, { type: 'server', message });
      applied = true;
    }
  }
  return applied;
}
