type Level = 'debug' | 'info' | 'warn' | 'error';

type LogInput = Record<string, unknown> | undefined;

const SENSITIVE_KEY = /(authorization|token|password|secret|jwt|bearer|cookie|credential)/i;
const SENSITIVE_VALUE = /(Bearer\s+[A-Za-z0-9._-]+|eyJ[A-Za-z0-9._-]+)/g;

/** Removes credential-bearing keys and self-contained token strings from any payload (#1674). */
function redact(input: LogInput): LogInput {
  if (!input) return undefined;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (SENSITIVE_KEY.test(key)) {
      cleaned[key] = '[redacted]';
      continue;
    }
    cleaned[key] = typeof value === 'string' ? value.replace(SENSITIVE_VALUE, '[redacted-token]') : value;
  }
  return cleaned;
}

const emit = (level: Level, message: string, input?: LogInput): void => {
  const line = `[mixmatch][${level}] ${message}${input ? ` ${JSON.stringify(redact(input))}` : ''}`;
  if (level === 'warn') console.warn(line);
  else if (level === 'error') console.error(line);
  else if (process.env.EXPO_PUBLIC_DEBUG_LOGS === '1') console.log(line);
};

/**
 * Small logging layer with levels, redaction and a debug flag (#1674).
 * `warn`/`error` always emit; `debug`/`info` are dev-only through
 * `EXPO_PUBLIC_DEBUG_LOGS=1` so production builds stay quiet.
 */
export const logger = {
  debug: (message: string, input?: LogInput) => emit('debug', message, input),
  info: (message: string, input?: LogInput) => emit('info', message, input),
  warn: (message: string, input?: LogInput) => emit('warn', message, input),
  error: (message: string, input?: LogInput) => emit('error', message, input),
};
