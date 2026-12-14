import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const IsNotSourceConditionSchema = shapedObject({ type: z.literal('isNotSource') });
