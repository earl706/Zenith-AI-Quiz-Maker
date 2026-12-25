export const AUTHORING_QUESTIONS_PER_PAGE = 50;

/**
 * Slice section groups up to the first `loadedPages` pages of questions.
 * The All-questions view uses a cumulative "More" button: each click reveals
 * one additional page without discarding the questions already mounted.
 * Empty sections stay visible where they occur in the loaded range.
 */
export function sliceAuthoringGroups(
	groups,
	loadedPages = 1,
	pageSize = AUTHORING_QUESTIONS_PER_PAGE
) {
	const safeSize = Math.max(1, Math.floor(Number(pageSize)) || 1);
	const list = Array.isArray(groups) ? groups : [];
	let total = 0;
	for (const group of list) total += group.questions?.length || 0;
	const totalPages = Math.max(1, Math.ceil(total / safeSize));
	const requested = Math.floor(Number(loadedPages) || 1);
	const safeLoadedPages = Math.min(Math.max(1, requested), totalPages);
	const end = Math.min(total, safeLoadedPages * safeSize);

	const visibleGroups = [];
	let cursor = 0;
	for (const group of list) {
		const questions = group.questions || [];
		const groupStart = cursor;
		const groupEnd = cursor + questions.length;
		if (questions.length === 0) {
			const includeEmpty =
				total === 0 || groupStart < end || (end === total && groupStart === total);
			if (includeEmpty) {
				visibleGroups.push({
					...group,
					questions: [],
					isFirstSlice: true,
					isLastSlice: true
				});
			}
			continue;
		}
		cursor = groupEnd;
		if (groupStart >= end) continue;
		const sliceEnd = Math.min(end, groupEnd);
		visibleGroups.push({
			...group,
			questions: questions.slice(0, sliceEnd - groupStart),
			isFirstSlice: true,
			isLastSlice: sliceEnd === groupEnd
		});
	}

	return {
		groups: visibleGroups,
		loadedPages: safeLoadedPages,
		total,
		totalPages,
		visible: end,
		hasMore: end < total
	};
}

/** Page index containing a question id, or null when it is not in the groups. */
export function findAuthoringQuestionPage(
	groups,
	questionId,
	pageSize = AUTHORING_QUESTIONS_PER_PAGE
) {
	const safeSize = Math.max(1, Math.floor(Number(pageSize)) || 1);
	let index = 0;
	for (const group of groups || []) {
		for (const question of group.questions || []) {
			if (question.id === questionId) return Math.floor(index / safeSize);
			index += 1;
		}
	}
	return null;
}
