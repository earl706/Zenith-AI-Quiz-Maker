import { useLayoutEffect, useRef, useState } from 'react';

import { cn } from '../../lib/format';

/** Scope class for CSS hover states inside a question card. */
export const QUESTION_CARD_GROUP_CLASS = 'group/qcard';

/** Shared lift/accent transition applied to every question card. */
export const QUESTION_CARD_HOVER_CLASS =
	'transition-[border-color,box-shadow,transform] duration-200 hover:border-primary/40 hover:shadow-md hover:shadow-black/5 hover:-translate-y-px';

/**
 * True when an authoring question's answer area is plain multiple choice
 * (not identification, sequence, chess puzzle, or code).
 */
export function isMcqQuestion(question) {
	if (!question) return false;
	return (
		!question.identification &&
		!question.sequence &&
		!question.chessPuzzle &&
		!question.codeQuiz &&
		!question.diagramQuiz
	);
}

/** Controls inside a card that must not toggle the pin when clicked. */
const PIN_IGNORE_SELECTOR = [
	'input',
	'textarea',
	'select',
	'button',
	'a',
	'label',
	'summary',
	'details',
	'math-field',
	'[contenteditable="true"]',
	'[role="button"]',
	'[data-no-pin]'
].join(',');

/**
 * Ephemeral two-face card state: hover peeks the answer face, a click on the
 * card pins it, and focus keeps it open. Collapsed by default, no persistence.
 */
export function usePinnedQuestions() {
	const [pinnedIds, setPinnedIds] = useState(() => new Set());
	const [previewId, setPreviewId] = useState(null);
	const [focusId, setFocusId] = useState(null);

	const isPinned = (id) => pinnedIds.has(id);
	const isAnswerVisible = (id) => isPinned(id) || previewId === id || focusId === id;

	const togglePinned = (id) =>
		setPinnedIds((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});

	const pin = (id) =>
		setPinnedIds((prev) => {
			if (prev.has(id)) return prev;
			const next = new Set(prev);
			next.add(id);
			return next;
		});

	const cardProps = (id) => ({
		onMouseEnter: () => setPreviewId(id),
		onMouseLeave: () => setPreviewId((current) => (current === id ? null : current)),
		// Only focus inside the answer face keeps it open; editing the always-visible
		// question fields (title, image) should not force the answer side.
		onFocus: (event) => {
			if (event.target.closest?.('[data-question-face="answer"]')) setFocusId(id);
		},
		onBlur: (event) => {
			const next = event.relatedTarget;
			if (!next || !next.closest?.('[data-question-face="answer"]')) {
				setFocusId((current) => (current === id ? null : current));
			}
		},
		onClick: (event) => {
			if (event.target.closest?.(PIN_IGNORE_SELECTOR)) return;
			if (String(window.getSelection?.() ?? '').trim()) return;
			togglePinned(id);
		}
	});

	return { isPinned, isAnswerVisible, togglePinned, pin, cardProps };
}

/**
 * Two faces stacked in one slot. The active face is measured so the card's
 * height animates smoothly between the question and answer sides.
 */
export function QuestionFaces({
	showAnswer = false,
	showBoth = false,
	questionFace,
	answerFace,
	className
}) {
	const questionRef = useRef(null);
	const answerRef = useRef(null);
	const [height, setHeight] = useState(null);

	useLayoutEffect(() => {
		const el = showAnswer ? answerRef.current : questionRef.current;
		if (!el) return undefined;
		const update = () => setHeight(el.offsetHeight);
		update();
		const observer = new ResizeObserver(update);
		observer.observe(el);
		return () => observer.disconnect();
	}, [showAnswer]);

	if (showBoth) {
		// Expand-all mode: question and answer stacked, both interactive.
		return (
			<div className={cn('flex flex-col gap-3', className)}>
				<div ref={questionRef}>{questionFace}</div>
				<div ref={answerRef}>{answerFace}</div>
			</div>
		);
	}

	return (
		<div
			className={cn('relative overflow-hidden transition-[height] duration-300 ease-out', className)}
			style={height == null ? undefined : { height }}
		>
			<div
				ref={questionRef}
				aria-hidden={showAnswer}
				className={cn(
					'transition-opacity duration-200',
					showAnswer
						? 'pointer-events-none absolute inset-x-0 top-0 opacity-0'
						: 'opacity-100'
				)}
			>
				{questionFace}
			</div>
			<div
				ref={answerRef}
				aria-hidden={!showAnswer}
				className={cn(
					'transition-opacity duration-200',
					showAnswer
						? 'opacity-100'
						: 'pointer-events-none absolute inset-x-0 top-0 opacity-0'
				)}
			>
				{answerFace}
			</div>
		</div>
	);
}

/** Collapsed teaching disclosure; never opens on hover, only on click. */
export function TeachingContentDisclosure({ children, onOpen }) {
	return (
		<details
			className="border-line rounded-md border"
			onToggle={(event) => {
				if (event.currentTarget.open) onOpen?.();
			}}
		>
			<summary className="text-muted cursor-pointer px-3 py-2 text-xs font-semibold select-none">
				Teaching content
			</summary>
			<div className="space-y-3 px-3 pb-3">{children}</div>
		</details>
	);
}

/** Hover/focus reveal for header action rows; always visible on touch devices. */
export function QuestionHeaderActions({ className, children }) {
	return (
		<div
			className={cn(
				'flex items-center gap-1.5 opacity-0 transition-opacity duration-150',
				'group-focus-within/qcard:opacity-100 group-hover/qcard:opacity-100',
				'[@media(hover:none)]:opacity-100',
				className
			)}
		>
			{children}
		</div>
	);
}
