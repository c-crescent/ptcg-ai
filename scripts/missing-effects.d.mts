export interface MissingEffect {
  kind: 'Attack' | 'Ability' | 'Trainer' | 'Energy';
  card: string;
  id: string;
  key: string;
  text: string;
  sub: string;
  group: string;
}
export const ALLOW_FILE: string;
export function scanMissing(): MissingEffect[];
export function allowlist(): string[];
export function entryId(entry: MissingEffect): string;
