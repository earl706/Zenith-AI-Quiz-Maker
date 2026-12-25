import { useCallback, useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'app.quizQuestionLayout';
const SECTION_STORAGE_PREFIX = 'app.quizActiveSection:';
export const QUESTION_LAYOUT_SCROLL = 'scroll';
export const QUESTION_LAYOUT_SECTION = 'section';

/** Session-scoped key for remembering a quiz's active section page. */
export function quizActiveSectionStorageKey(quizId) {
	if (quizId == null) return null;
	const id = String(quizId).trim();
	return id ? `${SECTION_STORAGE_PREFIX}${id}` : null;
}

function readStoredSectionIndex(storageKey) {
	if (!storageKey) return null;
	try {
		const raw = sessionStorage.getItem(storageKey);
		if (raw == null) return null;
		const index = Number.parseInt(raw, 10);
		return Number.isFinite(index) && index >= 0 ? index : null;
	} catch {
		return null;
	}
}

function writeStoredSectionIndex(storageKey, index) {
	if (!storageKey) return;
	try {
		sessionStorage.setItem(storageKey, String(index));
	} catch {
		// ignore
	}
}

export function clearStoredSectionIndex(storageKey) {
	if (!storageKey) return;
	try {
		sessionStorage.removeItem(storageKey);
	} catch {
		// ignore
	}
}

function readStoredLayout() {
	try {
		const value = localStorage.getItem(STORAGE_KEY);
		if (value === QUESTION_LAYOUT_SECTION || value === QUESTION_LAYOUT_SCROLL) {
			return value;
		}
	} catch {
		// ignore
	}
	return QUESTION_LAYOUT_SCROLL;
}

export function useQuestionDisplayLayout() {
	const [layout, setLayoutState] = useState(readStoredLayout);

	const setLayout = useCallback((next) => {
		setLayoutState(next);
		try {
			localStorage.setItem(STORAGE_KEY, next);
		} catch {
			// ignore
		}
	}, []);

	return [layout, setLayout];
}

function sectionKeyOf(group, index) {
	return String(group?.section?.clientKey ?? group?.section?.id ?? `ungrouped-${index}`);
}

/**
 * Section pager index tracked by section key rather than position, so editing a
 * question (which rebuilds the group array) keeps the viewed section, and
 * reordering follows the section it was showing.
 *
 * Pass `{ storageKey }` to persist the active section position in sessionStorage
 * (matched by section order, so draft clientKeys map to saved API section ids).
 */
export function useSectionPageIndex(groups, options = {}) {
	const { storageKey = null } = options;
	const keys = useMemo(() => (groups || []).map(sectionKeyOf), [groups]);
	const [selection, setSelection] = useState(() => ({ storageKey, key: null }));
	const selectedKey = selection.storageKey === storageKey ? selection.key : null;

	const activeKey = useMemo(() => {
		if (keys.length === 0) return null;
		if (selectedKey && keys.includes(selectedKey)) return selectedKey;
		// Active section vanished (section removed) — fall back to the first.
		if (selectedKey) return keys[0];
		const stored = readStoredSectionIndex(storageKey);
		const index = stored == null ? 0 : Math.min(stored, keys.length - 1);
		return keys[index] ?? keys[0] ?? null;
	}, [keys, selectedKey, storageKey]);

	const sectionPage = useMemo(() => {
		const index = keys.indexOf(activeKey);
		return index >= 0 ? index : 0;
	}, [keys, activeKey]);

	const setActiveKey = useCallback(
		(next) => setSelection({ storageKey, key: next ?? null }),
		[storageKey]
	);

	const setSectionPage = useCallback(
		(next) => {
			const requested = typeof next === 'function' ? next(sectionPage) : next;
			const clamped = Math.min(Math.max(0, Number(requested) || 0), Math.max(0, keys.length - 1));
			setSelection({ storageKey, key: keys[clamped] ?? null });
		},
		[keys, sectionPage, storageKey]
	);

	useEffect(() => {
		// Only persist sections the user (or a page action) selected. Do not write the
		// restored/clamped placeholder while groups are still loading.
		if (!storageKey || !selectedKey || keys.length === 0 || !activeKey) return;
		writeStoredSectionIndex(storageKey, sectionPage);
	}, [storageKey, selectedKey, keys.length, activeKey, sectionPage]);

	return [sectionPage, setSectionPage, setActiveKey];
}
