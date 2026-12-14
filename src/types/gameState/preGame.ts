export interface PreGame {
  p1HighLow: 'high' | 'low';
  p1Roll?: number;
  p2Roll?: number;
  winner?: string;
  turnOrderConfigured?: boolean;
  firstPlayer?: string;
}
