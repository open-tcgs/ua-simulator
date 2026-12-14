// The host supplies its logging policy once at application startup.
type EngineLogger = Pick<Console, 'debug' | 'warn' | 'error'>;
const silent = () => undefined;
export let logger: EngineLogger = { debug: silent, warn: silent, error: silent };

export function setEngineLogger(sink: EngineLogger): void {
  logger = sink;
}
