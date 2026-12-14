import { ConditionHandler } from './types';

export const neverHandler: ConditionHandler = () => false;
export const alwaysHandler: ConditionHandler = () => true;
