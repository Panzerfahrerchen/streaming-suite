import type { SetupCheckResult } from '../../../shared/types';

const ROWS = ['twitch', 'obs', 'camera'] as const;

// Boils the /api/setup/check answer down. null (failed fetch) means "could not check", not "all fine".
export function summarize(result: SetupCheckResult | null | undefined): { problems: (typeof ROWS)[number][]; count: number; blocking: boolean; allOk: boolean } {
  if (!result) return { problems: [], count: 0, blocking: false, allOk: false };
  const problems = ROWS.filter((k) => result[k] && result[k].status === 'problem');
  return {
    problems,
    count: problems.length,
    // A Twitch-only problem never blocks the way into the panel.
    blocking: problems.includes('obs') || problems.includes('camera'),
    allOk: problems.length === 0
  };
}
