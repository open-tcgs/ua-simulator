import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const IsSourceConditionSchema = shapedObject({ type: z.literal('isSource') });
