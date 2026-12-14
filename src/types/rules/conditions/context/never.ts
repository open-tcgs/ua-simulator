import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const NeverConditionSchema = shapedObject({ type: z.literal('never') });
