export type ActionTone = 'primary' | 'positive' | 'danger' | 'accent' | 'warning' | 'rose';

export interface ActionDescriptor<TIntent> {
  id: string;
  intent: TIntent;
  label: string;
  compactLabel?: string;
  tone: ActionTone;
  enabled: boolean;
  explanation?: string;
}

export const actionToneClasses: Record<ActionTone, string> = {
  primary: 'bg-blue-600',
  positive: 'bg-green-600',
  danger: 'bg-red-600',
  accent: 'bg-purple-600',
  warning: 'bg-yellow-500',
  rose: 'bg-rose-500',
};
