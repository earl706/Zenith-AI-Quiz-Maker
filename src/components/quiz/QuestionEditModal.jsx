import { useState } from 'react';

import { api } from '../../lib/api';
import { invalidateQuizQueries } from '../../lib/resources';
import { toast } from '../../stores/toastStore';
import { Button, Modal } from '../ui';
import {
	QuestionEditorPromptFields,
	QuestionEditorAnswerFields
} from './QuestionEditorFields';
import { QuestionTypeFlagToggles } from './quizAuthoringUi';
import {
	addAuthoringChoice,
	authoringQuestionFromApi,
	authoringQuestionToApi,
	getPerQuestionTimerError,
	removeAuthoringChoice,
	toggleAuthoringChoiceImages,
	updateAuthoringChoice,
	updateAuthoringQuestionField
} from './quizHelpers';

function firstNestedError(node) {
	if (node == null) return null;
	if (typeof node === 'string') return node;
	if (Array.isArray(node)) {
		for (const item of node) {
			const found = firstNestedError(item);
			if (found) return found;
		}
		return null;
	}
	if (typeof node === 'object') {
		for (const value of Object.values(node)) {
			const found = firstNestedError(value);
			if (found) return found;
		}
	}
	return null;
}

export default function QuestionEditModal({
	open,
	onClose,
	question,
	index = 0,
	quiz,
	onSaved
}) {
	const [draft, setDraft] = useState(() =>
		question ? authoringQuestionFromApi(question, index, []) : null
	);
	const [preview, setPreview] = useState(null);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState('');

	const handleRequestClose = () => {
		if (preview) {
			setPreview(null);
			return;
		}
		if (saving) return;
		onClose?.();
	};

	const handleFieldChange = (field, value) => {
		setDraft((prev) => (prev ? updateAuthoringQuestionField(prev, field, value) : prev));
	};

	const handleChoicesChange = (choiceIndex, value) => {
		setDraft((prev) => (prev ? updateAuthoringChoice(prev, choiceIndex, value) : prev));
	};

	const handleQuestionChange = (next) => {
		if (next) setDraft(next);
	};

	const handleSave = async () => {
		if (!draft || saving || !quiz?.uuid || question?.id == null) return;
		if (!String(draft.title || '').trim()) {
			const message = 'Question text is required.';
			setError(message);
			toast.error(message);
			return;
		}
		if (quiz?.per_question_timer_enabled) {
			const timerError = getPerQuestionTimerError(draft.perQuestionTimeSeconds, {
				allowEmpty: true
			});
			if (timerError) {
				setError(timerError);
				toast.error(timerError);
				return;
			}
		}
		setSaving(true);
		setError('');
		try {
			const payload = await authoringQuestionToApi(draft, {
				perQuestionTimerEnabled: !!quiz?.per_question_timer_enabled
			});
			const response = await api.patch(
				`/quizzes/quiz/${quiz.uuid}/question/${question.id}/`,
				payload
			);
			await invalidateQuizQueries();
			toast.success('Question saved for future attempts.');
			onSaved?.(response.data || { ...question, ...payload }, draft);
		} catch (err) {
			const data = err?.response?.data;
			const detail =
				typeof data === 'string'
					? data
					: firstNestedError(data) || err?.message || 'Failed to update question.';
			setError(detail);
			toast.error(detail);
		} finally {
			setSaving(false);
		}
	};

	const perQuestionTimerEnabled = !!quiz?.per_question_timer_enabled;
	const quizDefaultSeconds = quiz?.per_question_time_seconds ?? 30;

	return (
		<>
			<Modal
				open={open && !!draft}
				onClose={handleRequestClose}
				title={question ? `Edit question Q${index + 1}` : 'Edit question'}
				size="xl"
				footer={
					<>
						<Button variant="ghost" onClick={handleRequestClose} disabled={saving}>
							Cancel
						</Button>
						<Button onClick={handleSave} loading={saving}>
							Save changes
						</Button>
					</>
				}
			>
				{draft && (
					<div className="space-y-4">
						<QuestionEditorPromptFields
							question={draft}
							disabled={saving}
							onFieldChange={handleFieldChange}
							onQuestionChange={handleQuestionChange}
							onPreview={(src, title) => setPreview({ src, title })}
						/>
						<div
							className={
								saving ? 'pointer-events-none flex flex-wrap gap-1.5 opacity-60' : 'flex flex-wrap gap-1.5'
							}
						>
							<QuestionTypeFlagToggles
								question={draft}
								onToggle={handleFieldChange}
								onToggleImages={() =>
									setDraft((prev) => (prev ? toggleAuthoringChoiceImages(prev) : prev))
								}
							/>
						</div>
						<QuestionEditorAnswerFields
							question={draft}
							disabled={saving}
							onFieldChange={handleFieldChange}
							onChoicesChange={handleChoicesChange}
							onAddChoice={() =>
								setDraft((prev) => (prev ? addAuthoringChoice(prev) : prev))
							}
							onRemoveChoice={(choiceIndex) =>
								setDraft((prev) =>
									prev ? removeAuthoringChoice(prev, choiceIndex) : prev
								)
							}
							onQuestionChange={handleQuestionChange}
							onPreview={(src, title) => setPreview({ src, title })}
							perQuestionTimerEnabled={perQuestionTimerEnabled}
							quizDefaultSeconds={quizDefaultSeconds}
						/>
						{error && (
							<p className="text-danger text-sm" role="alert">
								{error}
							</p>
						)}
					</div>
				)}
			</Modal>
			<Modal
				open={!!preview}
				onClose={() => setPreview(null)}
				title={preview?.title || 'Image preview'}
				size="xl"
				bodyClassName="flex h-[min(70vh,calc(100dvh-8rem))] max-h-[min(70vh,calc(100dvh-8rem))] items-center justify-center overflow-hidden p-3"
			>
				{preview?.src && (
					<img
						src={preview.src}
						alt={preview.title || 'Preview'}
						className="max-h-full max-w-full rounded-md object-contain"
					/>
				)}
			</Modal>
		</>
	);
}
