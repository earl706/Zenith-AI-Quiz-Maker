import { buildAttemptQuery } from '../components/quiz/quizHelpers';

/**
 * Attempt URL for a due-review queue group. Uses the existing Flashcard
 * attempt flow with the reviewed subset of due questions marked as review.
 */
export function buildDueReviewAttemptPath(item) {
	if (!item?.quiz_uuid || !Array.isArray(item.question_ids) || !item.question_ids.length) {
		return null;
	}
	const hasSection = item.section_id != null && item.section_id !== '';
	return `/quizzes/attempt/${item.quiz_uuid}${buildAttemptQuery({
		fullQuiz: !hasSection,
		sectionIds: hasSection ? [item.section_id] : [],
		questionIds: item.question_ids,
		reviewMode: true
	})}`;
}
