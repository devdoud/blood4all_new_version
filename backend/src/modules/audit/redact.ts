/** Clés à ne JAMAIS journaliser (règle §9 du plan : pas de secret dans les logs). */
const SENSITIVE_KEY = /password|token|secret|authorization|credential/i;

/**
 * Copie récursive d'un objet en masquant les valeurs des clés sensibles.
 * Utilisé avant toute écriture dans AuditLog.
 */
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redact(item));
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SENSITIVE_KEY.test(key) ? '[MASQUÉ]' : redact(val);
    }
    return out;
  }
  return value;
}
