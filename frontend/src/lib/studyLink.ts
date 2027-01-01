import type { StudyMode } from '@/lib/api/flashcard';

export const MAX_STUDY_LIMIT = 1000;

/**
 * What a link such as /flashcard/review?limit=20 or /flashcard/<id>/study?mode=due&limit=20 asks for.
 * null when it asks for nothing (or nothing valid): the page then shows the usual choices.
 */
export function parseStudyLink(params: URLSearchParams): { mode: StudyMode; size: number | null } | null {
  const mode = params.get('mode');
  const limit = params.get('limit') ?? '';
  const size = /^\d{1,4}$/.test(limit) ? Number(limit) : 0;
  const hasSize = size > 0 && size <= MAX_STUDY_LIMIT;
  const hasMode = mode === 'due' || mode === 'all';
  if (!hasMode && !hasSize) return null;
  return { mode: hasMode ? mode : 'due', size: hasSize ? size : null };
}
