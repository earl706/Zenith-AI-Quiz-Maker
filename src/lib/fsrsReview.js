import { buildAttemptQuery } from '../components/quiz/quizHelpers';

/**
 * Attempt URL for a due-review queue group. Uses the existing Flashcard
 * attempt flow with the reviewed subset of due questions marked as review.
 *
 * Gate settings (flashcard / shuffle / timer) are passed through so the
 * attempt applies them before starting (Option B hybrid: FSRS reviews for
 * mastered questions honor configured gates).
 */
export function buildDueReviewAttemptPath(item, gateSettings = {}) {
	if (!item?.quiz_uuid || !Array.isArray(item.question_ids) || !item.question_ids.length) {
		return null;
	}
	const hasSection = item.section_id != null && item.section_id !== '';
	return `/quizzes/attempt/${item.quiz_uuid}${buildAttemptQuery({
		fullQuiz: !hasSection,
		sectionIds: hasSection ? [item.section_id] : [],
		questionIds: item.question_ids,
		reviewMode: true,
		requireFlashcard: gateSettings.requireFlashcard,
		requireRandomOrder: gateSettings.requireRandomOrder,
		requireTimer: gateSettings.requireTimer
	})}`;
}
