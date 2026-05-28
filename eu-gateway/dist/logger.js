function log(level, entry) {
    const line = { level, ts: new Date().toISOString(), ...entry };
    process.stdout.write(JSON.stringify(line) + '\n');
}
export const logger = {
    info: (entry) => log('info', entry),
    warn: (entry) => log('warn', entry),
    error: (entry) => log('error', entry),
};
