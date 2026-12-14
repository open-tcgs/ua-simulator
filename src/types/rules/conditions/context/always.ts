import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const AlwaysConditionSchema = shapedObject({ type: z.literal('always') });
