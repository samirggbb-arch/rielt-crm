export type LogLevel = 'info' | 'warn' | 'error'

interface LogEntry {
  level: LogLevel
  ts: string
  method?: string
  path?: string
  status?: number
  latencyMs?: number
  ip?: string
  msg?: string
  errorCategory?: string
}

function log(level: LogLevel, entry: Omit<LogEntry, 'level' | 'ts'>): void {
  const line: LogEntry = { level, ts: new Date().toISOString(), ...entry }
  process.stdout.write(JSON.stringify(line) + '\n')
}

export const logger = {
  info: (entry: Omit<LogEntry, 'level' | 'ts'>) => log('info', entry),
  warn: (entry: Omit<LogEntry, 'level' | 'ts'>) => log('warn', entry),
  error: (entry: Omit<LogEntry, 'level' | 'ts'>) => log('error', entry),
}
