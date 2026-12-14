import type { CardInstance as RuntimeCardInstance } from '@core-types';

/**
 * Transitional seam for runtime-mutated card objects.
 * Keep shared game helpers anchored on the explicit runtime instance type,
 * even while some engine files still import the broader `Card` alias.
 */
export type CardInstance = RuntimeCardInstance;
