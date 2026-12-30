import { afterEach } from 'vitest';
import { disposeActiveIntegrationMatches } from './driver/matchLifecycle';

afterEach(() => {
  disposeActiveIntegrationMatches();
});
