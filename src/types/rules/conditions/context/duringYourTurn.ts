import { z } from 'zod';
import { shapedObject } from '../../../primitives';

export const DuringYourTurnConditionSchema = shapedObject({ type: z.literal('duringYourTurn') });
