import z from 'zod';

export const shapedObject = <T extends z.ZodRawShape>(shape: T) => z.object(shape).strict();
