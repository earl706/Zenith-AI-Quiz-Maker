import { useCallback, useEffect, useRef, useState } from 'react';
import {
	Dices,
	GalleryVertical,
	Lightbulb,
	List,
	Shuffle
} from 'lucide-react';

import { put } from '../../lib/api';
import { cn } from '../../lib/format';
import { isExternalOrStaticImageUrl, resolveQuizImageSrc } from '../../lib/quizImages';
import { invalidateQuizQueries } from '../../lib/resources';
import { toast } from '../../stores/toastStore';
import { Button, Card, CardBody, IconChoice, Input, Modal } from '../ui';
import {
	QUIZ_TAG_COLORS,
	ImageDropzone,
	PerQuestionTimerToggle
} from './quizAuthoringUi';
import {
	PER_QUESTION_TIMER_DEFAULT,
	clampPerQuestionSeconds,
	getPerQuestionTimerError,
	parsePerQuestionSeconds
} from './quizHelpers';

async function fileToBase64(file) {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.readAsDataURL(file);
		reader.onload = () => resolve(reader.result);
		reader.onerror = reject;
	});
}

/**
 * Controlled quiz settings fields shared by inline panels on Create / Edit /
 * Quiz detail / Quizzes list / attempt retake. Title, cover image, and tag
 * swatches keep their existing inputs; type/options/timer use IconChoice.
 */
export function QuizSettingsFields({
	quizTitle,
	onQuizTitleChange,
	quizImagePreview,
	quizImageUrl = '',
	onQuizImageUpload,
	onQuizCoverUrlChange,
	onClearQuizImage,
	quizType,
	onQuizTypeChange,
	randomQuestionOrder,
	onRandomQuestionOrderChange,
	randomQuestionChoices,
	onRandomQuestionChoicesChange,
	perQuestionTimerEnabled,
	onPerQuestionTimerEnabledChange,
	perQuestionTimeSeconds,
	onPerQuestionTimeSecondsChange,
	answerSuggestionsEnabled,
	onAnswerSuggestionsEnabledChange,
	selectedColor,
	onSelectedColorChange,
	showTitle = true,
	disabled = false
}) {
	const [imagePreview, setImagePreview] = useState(null);

	const openImagePreview = (src, previewTitle = 'Image preview') => {
		if (!src) return;
		setImagePreview({ src: resolveQuizImageSrc(src) || src, title: previewTitle });
	};

	return (
		<>
			<div className="space-y-3 pt-6">
				{showTitle && (
					<Input
						label="Title"
						value={quizTitle}
						onChange={(e) => onQuizTitleChange?.(e.target.value)}
						className="py-1.5"
						disabled={disabled}
					/>
				)}

				<ImageDropzone
					preview={quizImagePreview}
					compact
					label="Cover image"
					onPreview={openImagePreview}
					urlValue={quizImageUrl}
					onUrlChange={onQuizCoverUrlChange}
					onClear={onClearQuizImage}
					onChange={onQuizImageUpload}
				/>

				<div className="flex flex-wrap items-start gap-3">
					<div>
						<p className="text-fg mb-1.5 text-xs font-medium">Type</p>
						<div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Quiz type">
							<IconChoice
								selected={quizType === 'list'}
								disabled={disabled}
								icon={List}
								label="List"
								onClick={() => onQuizTypeChange?.('list')}
							/>
							<IconChoice
								selected={quizType === 'flashcard'}
								disabled={disabled}
								icon={GalleryVertical}
								label="Flashcard"
								onClick={() => onQuizTypeChange?.('flashcard')}
							/>
						</div>
					</div>

					<div>
						<p className="text-fg mb-1.5 text-xs font-medium">Options</p>
						<div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Quiz options">
							<IconChoice
								selected={!!randomQuestionOrder}
								disabled={disabled}
								icon={Shuffle}
								label="Shuffle questions"
								ariaLabel="Shuffle questions"
								onClick={() => onRandomQuestionOrderChange?.(!randomQuestionOrder)}
							/>
							<IconChoice
								selected={!!randomQuestionChoices}
								disabled={disabled}
								icon={Dices}
								label="Shuffle choices"
								ariaLabel="Shuffle choices"
								onClick={() => onRandomQuestionChoicesChange?.(!randomQuestionChoices)}
							/>
							<IconChoice
								selected={!!answerSuggestionsEnabled}
								disabled={disabled}
								icon={Lightbulb}
								label="Answer suggestions"
								ariaLabel="Answer suggestions"
								onClick={() =>
									onAnswerSuggestionsEnabledChange?.(!answerSuggestionsEnabled)
								}
							/>
						</div>
					</div>

					<PerQuestionTimerToggle
						enabled={perQuestionTimerEnabled}
						onEnabledChange={onPerQuestionTimerEnabledChange}
						seconds={perQuestionTimeSeconds}
						onSecondsChange={onPerQuestionTimeSecondsChange}
						disabled={disabled}
					/>

					<div>
						<p className="text-fg mb-1.5 text-xs font-medium">Tag</p>
						<div className="grid grid-cols-15 gap-1.5">
							{QUIZ_TAG_COLORS.map((color) => (
								<button
									key={color.hex}
									type="button"
									title={color.name}
									aria-label={color.name}
									disabled={disabled}
									onClick={() => onSelectedColorChange?.(color.hex)}
									className={cn(
										'h-5 w-5 shrink-0 cursor-pointer rounded-full border transition',
										selectedColor === color.hex
											? 'border-fg ring-primary/40 scale-110 ring-2'
											: 'border-line hover:scale-105',
										disabled && 'cursor-not-allowed opacity-60'
									)}
									style={{ backgroundColor: color.hex }}
								/>
							))}
						</div>
					</div>
				</div>
			</div>

			<Modal
				open={!!imagePreview}
				onClose={() => setImagePreview(null)}
				title={imagePreview?.title || 'Image preview'}
				size="xl"
				bodyClassName="flex h-[min(70vh,calc(100dvh-8rem))] max-h-[min(70vh,calc(100dvh-8rem))] items-center justify-center overflow-hidden p-3"
			>
				{imagePreview?.src && (
					<img
						src={imagePreview.src}
						alt={imagePreview.title || 'Preview'}
						className="max-h-full max-w-full rounded-md object-contain"
					/>
				)}
			</Modal>
		</>
	);
}

/** Inline always-visible settings card used in page flow (never a modal). */
export function QuizSettingsPanel({ hint = null, footer = null, children, className }) {
	return (
		<Card className={cn('overflow-hidden', className)}>
			<CardBody className="space-y-3 p-4">
				{hint && (
					<p className="border-primary/20 bg-primary/5 text-fg rounded-md border px-3 py-2 text-xs leading-relaxed">
						{hint}
					</p>
				)}
				{children}
				{footer && (
					<div className="border-line flex flex-wrap items-center justify-end gap-2 border-t pt-3">
						{footer}
					</div>
				)}
			</CardBody>
		</Card>
	);
}

function draftFromQuiz(quiz, preferSettings = null) {
	const coverUrl = String(quiz?.quiz_image_url || '').trim();
	const coverDisplay = quiz?.quiz_image || coverUrl || null;
	const preview =
		resolveQuizImageSrc(coverDisplay) || resolveQuizImageSrc(coverUrl) || coverDisplay || null;
	const questions = Array.isArray(quiz?.questions) ? quiz.questions : [];
	const anyShuffleChoices =
		typeof quiz?.any_random_choices === 'boolean'
			? quiz.any_random_choices
			: questions.some((q) => !!q.random_choices);

	const preferFlashcard = !!preferSettings?.flashcard;
	const preferRandomOrder = !!preferSettings?.random_question_order;
	const preferTimer = !!preferSettings?.per_question_timer;

	return {
		quizTitle: quiz?.quiz_title || '',
		quizType: preferFlashcard || quiz?.flashcard_quiz ? 'flashcard' : 'list',
		randomQuestionOrder: preferRandomOrder || !!quiz?.random_question_order,
		randomQuestionChoices: anyShuffleChoices,
		perQuestionTimerEnabled: preferTimer || !!quiz?.per_question_timer_enabled,
		perQuestionTimeSeconds: clampPerQuestionSeconds(
			quiz?.per_question_time_seconds,
			PER_QUESTION_TIMER_DEFAULT
		),
		answerSuggestionsEnabled: quiz?.answer_suggestions_enabled !== false,
		selectedColor: quiz?.tag_color || QUIZ_TAG_COLORS[0].hex,
		quizImage: null,
		quizImageUrl: isExternalOrStaticImageUrl(coverUrl)
			? coverUrl
			: isExternalOrStaticImageUrl(coverDisplay)
				? coverDisplay
				: '',
		quizImagePreview: preview,
		originalCover: coverDisplay,
		imageCleared: false
	};
}

async function buildPersistedPayload(draft) {
	const timerError = draft.perQuestionTimerEnabled
		? getPerQuestionTimerError(draft.perQuestionTimeSeconds)
		: '';
	if (timerError) throw new Error(timerError);
	const payload = {
		quiz_title: String(draft.quizTitle || '').trim() || 'Untitled quiz',
		tag_color: draft.selectedColor,
		flashcard_quiz: draft.quizType === 'flashcard',
		random_question_order: !!draft.randomQuestionOrder,
		per_question_timer_enabled: !!draft.perQuestionTimerEnabled,
		per_question_time_seconds:
			parsePerQuestionSeconds(draft.perQuestionTimeSeconds) ?? PER_QUESTION_TIMER_DEFAULT,
		answer_suggestions_enabled: !!draft.answerSuggestionsEnabled,
		random_choices_all: !!draft.randomQuestionChoices
	};

	if (draft.quizImage) {
		payload.quiz_image = await fileToBase64(draft.quizImage);
		payload.quiz_image_url = '';
	} else if (draft.quizImageUrl) {
		payload.quiz_image = null;
		payload.quiz_image_url = draft.quizImageUrl;
	} else if (draft.imageCleared) {
		payload.quiz_image = null;
		payload.quiz_image_url = '';
	} else if (draft.originalCover && isExternalOrStaticImageUrl(draft.originalCover)) {
		payload.quiz_image = null;
		payload.quiz_image_url = draft.originalCover;
	}
	return payload;
}

/**
 * Inline persisted quiz settings panel. Every change auto-saves immediately
 * via PUT and invalidates quiz queries, reporting save errors via toast.
 * Optional footer continue button flushes any pending save first.
 */
export function PersistedQuizSettingsPanel(props) {
	const quizKey = props.quiz?.uuid || props.quiz?.quiz_id || props.quiz?.id || '';
	return <PersistedQuizSettingsPanelInner key={quizKey} {...props} />;
}

function PersistedQuizSettingsPanelInner({
	quiz,
	hint = null,
	preferSettings = null,
	onSaved,
	onContinue = null,
	continueLabel = 'Save & continue',
	disabled = false,
	className
}) {
	const [draft, setDraft] = useState(() => draftFromQuiz(quiz, preferSettings));
	const [saving, setSaving] = useState(false);
	const draftRef = useRef(draft);
	const lastSavedKeyRef = useRef('');
	const pendingDraftRef = useRef(null);
	const loopRef = useRef(null);
	const savedPayloadRef = useRef(null);
	const onSavedRef = useRef(onSaved);
	const quizRef = useRef(quiz);

	useEffect(() => {
		onSavedRef.current = onSaved;
		quizRef.current = quiz;
	}, [onSaved, quiz]);

	const persistSnapshot = useCallback(async (snapshot) => {
		const currentQuiz = quizRef.current;
		const uuid = currentQuiz?.uuid || currentQuiz?.quiz_id;
		if (!uuid) return null;
		const payload = await buildPersistedPayload(snapshot);
		const key = JSON.stringify({
			...payload,
			quiz_image: payload.quiz_image ? '[img]' : null
		});
		if (key === lastSavedKeyRef.current) return payload;
		await put(`/quizzes/quiz/${uuid}/`, payload);
		lastSavedKeyRef.current = key;
		savedPayloadRef.current = payload;
		await invalidateQuizQueries();
		onSavedRef.current?.(payload);
		return payload;
	}, []);

	const queueSave = useCallback(
		(snapshot) => {
			if (!snapshot) {
				return Promise.resolve({ ok: true, payload: savedPayloadRef.current });
			}
			if (
				snapshot.perQuestionTimerEnabled &&
				getPerQuestionTimerError(snapshot.perQuestionTimeSeconds)
			) {
				return Promise.resolve({ ok: false, payload: savedPayloadRef.current });
			}
			pendingDraftRef.current = snapshot;
			if (loopRef.current) return loopRef.current;
			const run = (async () => {
				setSaving(true);
				let ok = true;
				try {
					while (pendingDraftRef.current) {
						const next = pendingDraftRef.current;
						pendingDraftRef.current = null;
						try {
							await persistSnapshot(next);
						} catch {
							ok = false;
							pendingDraftRef.current = null;
							toast.error('Could not save quiz settings.');
							break;
						}
					}
					return { ok, payload: savedPayloadRef.current };
				} finally {
					loopRef.current = null;
					setSaving(false);
				}
			})();
			loopRef.current = run;
			return run;
		},
		[persistSnapshot]
	);

	const updateDraft = useCallback(
		(updater, { save = true } = {}) => {
			const prev = draftRef.current;
			const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
			draftRef.current = next;
			setDraft(next);
			const timerInvalid =
				next.perQuestionTimerEnabled &&
				!!getPerQuestionTimerError(next.perQuestionTimeSeconds);
			if (save && !timerInvalid) queueSave(next);
		},
		[queueSave]
	);

	const handleQuizImageUpload = (event) => {
		const file = event.target.files?.[0];
		if (!file) return;
		const reader = new FileReader();
		reader.onload = (e) => {
			updateDraft((d) => ({
				...d,
				quizImage: file,
				quizImageUrl: '',
				quizImagePreview: e.target.result,
				imageCleared: false
			}));
		};
		reader.readAsDataURL(file);
	};

	const setQuizCoverUrl = (url) => {
		const trimmed = String(url || '').trim();
		updateDraft((d) => ({
			...d,
			quizImage: null,
			quizImageUrl: trimmed,
			quizImagePreview: resolveQuizImageSrc(trimmed) || trimmed || null,
			originalCover: null,
			imageCleared: !trimmed
		}));
	};

	const clearQuizImage = () => {
		updateDraft((d) => ({
			...d,
			quizImage: null,
			quizImageUrl: '',
			quizImagePreview: null,
			originalCover: null,
			imageCleared: true
		}));
	};

	const handleContinue = async () => {
		const timerError = draftRef.current.perQuestionTimerEnabled
			? getPerQuestionTimerError(draftRef.current.perQuestionTimeSeconds)
			: '';
		if (timerError) {
			toast.error(timerError);
			return;
		}
		const result = await queueSave(draftRef.current);
		if (!result?.ok) return;
		onContinue?.(result.payload ?? savedPayloadRef.current);
	};

	const footer = onContinue ? (
		<Button className="w-full cursor-pointer sm:w-auto" loading={saving} onClick={handleContinue}>
			{continueLabel}
		</Button>
	) : null;

	return (
		<QuizSettingsPanel hint={hint} footer={footer} className={className}>
			<QuizSettingsFields
				showTitle={false}
				quizTitle={draft.quizTitle}
				onQuizTitleChange={(v) => updateDraft((d) => ({ ...d, quizTitle: v }))}
				quizImagePreview={draft.quizImagePreview}
				quizImageUrl={draft.quizImageUrl}
				onQuizImageUpload={handleQuizImageUpload}
				onQuizCoverUrlChange={setQuizCoverUrl}
				onClearQuizImage={clearQuizImage}
				quizType={draft.quizType}
				onQuizTypeChange={(v) => updateDraft((d) => ({ ...d, quizType: v }))}
				randomQuestionOrder={draft.randomQuestionOrder}
				onRandomQuestionOrderChange={(v) =>
					updateDraft((d) => ({ ...d, randomQuestionOrder: v }))
				}
				randomQuestionChoices={draft.randomQuestionChoices}
				onRandomQuestionChoicesChange={(v) =>
					updateDraft((d) => ({ ...d, randomQuestionChoices: v }))
				}
				perQuestionTimerEnabled={draft.perQuestionTimerEnabled}
				onPerQuestionTimerEnabledChange={(v) =>
					updateDraft((d) => ({ ...d, perQuestionTimerEnabled: v }))
				}
				perQuestionTimeSeconds={draft.perQuestionTimeSeconds}
				onPerQuestionTimeSecondsChange={(v) =>
					updateDraft((d) => ({ ...d, perQuestionTimeSeconds: v }))
				}
				answerSuggestionsEnabled={draft.answerSuggestionsEnabled}
				onAnswerSuggestionsEnabledChange={(v) =>
					updateDraft((d) => ({ ...d, answerSuggestionsEnabled: v }))
				}
				selectedColor={draft.selectedColor}
				onSelectedColorChange={(v) => updateDraft((d) => ({ ...d, selectedColor: v }))}
				disabled={disabled}
			/>
		</QuizSettingsPanel>
	);
}
