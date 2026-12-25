import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
	downloadQuizJsonDraft,
	downloadQuizSectionJsonDraft,
	mergeParsedIntoDraft,
	mergeParsedSectionIntoDraft,
	parseQuizJsonText,
	parseQuizSectionJsonText,
	persistableNumericId,
	serializeQuizJsonDraft,
	serializeQuizSectionJsonDraft
} from './quizJsonDraft';

function collectPersistableIds(items) {
	const set = new Set();
	for (const item of items || []) {
		const id = persistableNumericId(item?.id);
		if (id != null) set.add(id);
	}
	return set;
}

function sameDiagnostics(a, b) {
	if (a.length !== b.length) return false;
	return a.every(
		(d, i) => d.message === b[i].message && d.path === b[i].path && d.severity === b[i].severity
	);
}

/**
 * Live two-way JSON ↔ form draft. Does not persist; Save/Create still uses form state.
 * Pass `sectionKey` to scope the JSON editor to one section fragment; null = full quiz.
 */
export function useQuizJsonDraft({
	questions,
	sections,
	setQuestions,
	setSections,
	quizMeta,
	persistIds = false,
	disabled = false,
	sectionKey = null,
	active = true
}) {
	const questionsRef = useRef(questions);
	const sectionsRef = useRef(sections);

	const allowedQuestionIdsRef = useRef(new Set());
	const allowedSectionIdsRef = useRef(new Set());
	const graveyardQuestionsRef = useRef(new Map());
	const graveyardSectionsRef = useRef(new Map());
	const jsonFocusedRef = useRef(false);
	const applyingJsonRef = useRef(false);
	const lastScopeRef = useRef(sectionKey);

	const [jsonText, setJsonText] = useState('');
	const [diagnostics, setDiagnostics] = useState([]);
	const [jsonFocused, setJsonFocused] = useState(false);

	useEffect(() => {
		questionsRef.current = questions;
		sectionsRef.current = sections;
		for (const id of collectPersistableIds(questions)) {
			allowedQuestionIdsRef.current.add(id);
		}
		for (const id of collectPersistableIds(sections)) {
			allowedSectionIdsRef.current.add(id);
		}
	}, [questions, sections]);

	const serializeArgs = useMemo(
		() => ({
			quizMeta,
			questions,
			sections,
			persistIds,
			sectionKey
		}),
		[quizMeta, questions, sections, persistIds, sectionKey]
	);

	useEffect(() => {
		if (!active) {
			jsonFocusedRef.current = false;
			return;
		}
		const scopeChanged = lastScopeRef.current !== sectionKey;
		lastScopeRef.current = sectionKey;
		if (!scopeChanged && (jsonFocusedRef.current || applyingJsonRef.current)) {
			applyingJsonRef.current = false;
			return;
		}
		try {
			const next = sectionKey
				? serializeQuizSectionJsonDraft(serializeArgs)
				: serializeQuizJsonDraft(serializeArgs);
			// Intentional sync from the form into the editable JSON buffer.
			// eslint-disable-next-line react-hooks/set-state-in-effect
			setJsonText((prev) => (prev === next ? prev : next));
			setDiagnostics((prev) => (prev.length ? [] : prev));
		} catch {
			/* keep last JSON if serialize fails (e.g. empty draft or missing section) */
		}
	}, [active, sectionKey, serializeArgs]);

	const applyJsonText = useCallback(
		(value) => {
			setJsonText(value);
			if (disabled) return;
			const parsed = sectionKey
				? parseQuizSectionJsonText(value)
				: parseQuizJsonText(value);
			if (!parsed.ok) {
				setDiagnostics((prev) =>
					sameDiagnostics(prev, parsed.diagnostics) ? prev : parsed.diagnostics
				);
				return;
			}
			applyingJsonRef.current = true;
			const merged = sectionKey
				? mergeParsedSectionIntoDraft({
						data: parsed.data,
						sectionKey,
						prevQuestions: questionsRef.current,
						prevSections: sectionsRef.current,
						persistIds,
						allowedQuestionIds: allowedQuestionIdsRef.current,
						graveyardQuestions: graveyardQuestionsRef.current
					})
				: mergeParsedIntoDraft({
						data: parsed.data,
						prevQuestions: questionsRef.current,
						prevSections: sectionsRef.current,
						persistIds,
						allowedQuestionIds: allowedQuestionIdsRef.current,
						allowedSectionIds: allowedSectionIdsRef.current,
						graveyardQuestions: graveyardQuestionsRef.current,
						graveyardSections: graveyardSectionsRef.current
					});
			const nextDiagnostics = [...(parsed.diagnostics || []), ...(merged.diagnostics || [])];
			setDiagnostics((prev) =>
				sameDiagnostics(prev, nextDiagnostics) ? prev : nextDiagnostics
			);
			setQuestions(merged.questions);
			setSections(merged.sections);
			queueMicrotask(() => {
				applyingJsonRef.current = false;
			});
		},
		[disabled, persistIds, sectionKey, setQuestions, setSections]
	);

	const formatFromForm = useCallback(() => {
		try {
			const args = {
				quizMeta,
				questions: questionsRef.current,
				sections: sectionsRef.current,
				persistIds,
				sectionKey
			};
			const next = sectionKey
				? serializeQuizSectionJsonDraft(args)
				: serializeQuizJsonDraft(args);
			setJsonText(next);
			setDiagnostics([]);
		} catch (err) {
			setDiagnostics([
				{
					severity: 'error',
					fatal: true,
					path: '',
					message: err?.message || 'Could not format JSON from the form.'
				}
			]);
		}
	}, [persistIds, quizMeta, sectionKey]);

	const copyJson = useCallback(async () => {
		await navigator.clipboard.writeText(jsonText);
	}, [jsonText]);

	const downloadJson = useCallback(() => {
		const args = {
			quizMeta,
			questions: questionsRef.current,
			sections: sectionsRef.current,
			persistIds: false
		};
		if (sectionKey) {
			downloadQuizSectionJsonDraft({ ...args, sectionKey });
		} else {
			downloadQuizJsonDraft(args);
		}
	}, [quizMeta, sectionKey]);

	const onJsonFocus = useCallback(() => {
		jsonFocusedRef.current = true;
		setJsonFocused(true);
	}, []);

	const onJsonBlur = useCallback(() => {
		jsonFocusedRef.current = false;
		setJsonFocused(false);
		if (disabled) return;
		const parsed = sectionKey ? parseQuizSectionJsonText(jsonText) : parseQuizJsonText(jsonText);
		if (!parsed.ok) {
			formatFromForm();
		}
	}, [disabled, formatFromForm, jsonText, sectionKey]);

	const hasBlockingError = diagnostics.some((d) => d.severity === 'error');

	return {
		jsonText,
		diagnostics,
		jsonFocused,
		hasBlockingError,
		applyJsonText,
		formatFromForm,
		copyJson,
		downloadJson,
		onJsonFocus,
		onJsonBlur
	};
}
