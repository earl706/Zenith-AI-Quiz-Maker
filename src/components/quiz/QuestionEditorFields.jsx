import { Check, Plus, X } from 'lucide-react';

import { cn } from '../../lib/format';
import { Button, Textarea } from '../ui';
import MathInput from './MathInput';
import SequenceItemEditor from './SequenceItemEditor';
import WrappingTextInput from './WrappingTextInput';
import ChessSpecEditor from './ChessSpecEditor';
import DiagramSpecEditor from './DiagramSpecEditor';
import CodeSpecEditor from './CodeSpecEditor';
import { isMcqQuestion, TeachingContentDisclosure } from './QuestionReveal';
import {
	ImageDropzone,
	ChoiceImageControl,
	QuestionTimerOverrideField,
	ToggleChip
} from './quizAuthoringUi';
import {
	questionTypeFromFlags,
	clearAuthoringQuestionImage,
	setAuthoringQuestionImageFile,
	setAuthoringQuestionImageUrl,
	setAuthoringChoiceImageFile,
	setAuthoringChoiceImageUrl,
	removeAuthoringChoiceImage
} from './quizHelpers';

function readImageFile(file, onLoad) {
	if (!file) return;
	const reader = new FileReader();
	reader.onload = (event) => onLoad(event.target.result);
	reader.readAsDataURL(file);
}

/** Question stem and stem image. Shared by Edit Quiz and the review edit modal. */
export function QuestionEditorPromptFields({
	question,
	disabled = false,
	hideImage = false,
	strikeTitle = false,
	onFieldChange,
	onQuestionChange,
	onPreview
}) {
	const handleImageUpload = (event) => {
		const file = event.target.files?.[0];
		if (!file) return;
		readImageFile(file, (preview) => {
			onQuestionChange?.(setAuthoringQuestionImageFile(question, file, preview));
		});
	};

	return (
		<div className="space-y-3">
			<WrappingTextInput
				value={question.title || ''}
				onChange={(e) => onFieldChange?.('title', e.target.value)}
				placeholder={
					question.sequence
						? 'Question text (use {{1}}, {{2}} for items)'
						: 'Question text'
				}
				disabled={disabled}
				className={cn(
					'border-line bg-surface text-fg focus:border-primary w-full rounded-md border px-3 py-1.5 text-sm focus:outline-none',
					strikeTitle && 'line-through'
				)}
			/>
			{!hideImage && (
				<ImageDropzone
					preview={question.question_image_preview}
					compact
					aspectRatio="3/2"
					label="Question image"
					onPreview={onPreview}
					urlValue={question.question_image_url || ''}
					onUrlChange={(url) => {
						if (disabled) return;
						onQuestionChange?.(setAuthoringQuestionImageUrl(question, url));
					}}
					onClear={() => {
						if (disabled) return;
						onQuestionChange?.(clearAuthoringQuestionImage(question));
					}}
					onChange={(e) => !disabled && handleImageUpload(e)}
				/>
			)}
		</div>
	);
}

/** Type-specific answer/spec editor and teaching content. */
export function QuestionEditorAnswerFields({
	question,
	disabled = false,
	onFieldChange,
	onChoicesChange,
	onAddChoice,
	onRemoveChoice,
	onQuestionChange,
	onPreview,
	perQuestionTimerEnabled = false,
	quizDefaultSeconds,
	onTeachingOpen,
	hideErrors = false
}) {
	const handleInputChange = (_id, field, value) => onFieldChange?.(field, value);
	const handleChoicesChange = (_id, index, value) => onChoicesChange?.(index, value);
	const handleRemoveChoice = (_id, index) => onRemoveChoice?.(index);

	const handleChoiceImageUpload = (choiceIndex, event) => {
		const file = event.target.files?.[0];
		if (!file) return;
		readImageFile(file, (preview) => {
			onQuestionChange?.(setAuthoringChoiceImageFile(question, choiceIndex, file, preview));
		});
	};

	return (
		<div className="space-y-3" data-question-face="answer">
			{question.chessPuzzle && (
				<ChessSpecEditor
					value={question.chessSpec}
					recordMode
					questionType={questionTypeFromFlags(question)}
					onChange={(spec) => onFieldChange?.('chessSpec', spec)}
				/>
			)}

			{question.codeQuiz && (
				<CodeSpecEditor
					value={question.codeSpec}
					onChange={(spec) => onFieldChange?.('codeSpec', spec)}
				/>
			)}

			{question.diagramQuiz && (
				<DiagramSpecEditor
					value={question.diagramSpec}
					onChange={(spec) => onFieldChange?.('diagramSpec', spec)}
					hideErrors={hideErrors}
				/>
			)}

			<div className="space-y-1.5">
				{question.sequence ? (
					<>
						<div className="flex flex-wrap gap-1.5">
							<select
								value={question.sequenceMode || 'gap'}
								onChange={(e) => onFieldChange?.('sequenceMode', e.target.value)}
								disabled={disabled}
								className="border-line bg-surface text-fg rounded-md border px-2 py-1 text-xs"
							>
								<option value="full">Full list</option>
								<option value="gap">Gap fill</option>
								<option value="next">Next step</option>
							</select>
							<ToggleChip
								active={question.sequenceOrderMatters !== false}
								onClick={() =>
									!disabled &&
									onFieldChange?.(
										'sequenceOrderMatters',
										question.sequenceOrderMatters === false
									)
								}
							>
								Order
							</ToggleChip>
							<ToggleChip
								active={!!question.randomChoices}
								onClick={() =>
									!disabled && onFieldChange?.('randomChoices', !question.randomChoices)
								}
							>
								Shuffle
							</ToggleChip>
						</div>
						<SequenceItemEditor
							question={question}
							disabled={disabled}
							onItemsChange={(items) => onFieldChange?.('sequenceItems', items)}
						/>
					</>
				) : question.chessPuzzle ? (
					<p className="text-muted text-xs">
						Record the solution line on the board above. For single-move tactics, play one
						move; for opening drills, play the full line.
					</p>
				) : question.codeQuiz ? (
					<p className="text-muted text-xs">
						Author the expected solution in the editor above. Attempts use the same editor;
						grading is text-to-text after stripping comments and blanks.
					</p>
				) : question.diagramQuiz ? (
					<p className="text-muted text-xs">
						Author the expected diagram in the editor above and preview it live. Attempts
						start from your starter code (or blank) and grade parsed nodes/connections with
						partial credit.
					</p>
				) : question.mathematical ? (
					<MathInput
						handleChoicesChange={handleChoicesChange}
						handleInputChange={handleInputChange}
						question={question}
						removeChoice={handleRemoveChoice}
					/>
				) : question.identification ? (
					<div className="flex items-start gap-2">
						<button
							type="button"
							aria-label="Mark as correct"
							disabled={disabled}
							className={cn(
								'mt-2 flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 transition',
								question.correctAnswerIndex === 0
									? 'border-primary bg-primary'
									: 'border-line bg-surface'
							)}
							onClick={() => onFieldChange?.('correctAnswerIndex', 0)}
						>
							{question.correctAnswerIndex === 0 && (
								<Check size={10} className="text-primary-fg" />
							)}
						</button>
						<WrappingTextInput
							name={`ide-correct-${question.id}`}
							value={question.choices?.[0] || ''}
							onChange={(e) => onChoicesChange?.(0, e.target.value)}
							placeholder="Answer"
							plainIde
							required
							disabled={disabled}
							className="border-line bg-surface text-fg focus:border-primary flex-1 rounded-md border px-2.5 py-1.5 text-sm focus:outline-none"
						/>
					</div>
				) : (
					(question.choices || []).map((choice, ci) => (
						<div className="flex items-start gap-1.5" key={ci}>
							<button
								type="button"
								aria-label={`Mark choice ${ci + 1} correct`}
								disabled={disabled}
								className={cn(
									'mt-2 flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 transition',
									question.correctAnswerIndex === ci
										? 'border-primary bg-primary'
										: 'border-line bg-surface'
								)}
								onClick={() => onFieldChange?.('correctAnswerIndex', ci)}
							>
								{question.correctAnswerIndex === ci && (
									<Check size={10} className="text-primary-fg" />
								)}
							</button>
							<WrappingTextInput
								value={choice}
								onChange={(e) => onChoicesChange?.(ci, e.target.value)}
								placeholder={`Choice ${ci + 1}`}
								required
								disabled={disabled}
								className="border-line bg-surface text-fg focus:border-primary min-w-0 flex-1 rounded-md border px-2.5 py-1.5 text-sm focus:outline-none"
							/>
							{question.showChoiceImages && (
								<ChoiceImageControl
									preview={question.choiceImagePreviews?.[ci]}
									urlValue={(question.choiceImageUrls || [])[ci] || ''}
									onUrlChange={(url) => {
										if (disabled) return;
										onQuestionChange?.(setAuthoringChoiceImageUrl(question, ci, url));
									}}
									onPreview={onPreview}
									onChange={(e) => !disabled && handleChoiceImageUpload(ci, e)}
									onClear={() => {
										if (disabled) return;
										onQuestionChange?.(removeAuthoringChoiceImage(question, ci));
									}}
								/>
							)}
							{!disabled && (
								<Button
									variant="ghost"
									size="icon"
									className="mt-0.5 h-7 w-7 shrink-0 cursor-pointer"
									aria-label={`Remove choice ${ci + 1}`}
									onClick={() => onRemoveChoice?.(ci)}
								>
									<X size={13} className="text-danger" />
								</Button>
							)}
						</div>
					))
				)}
			</div>

			{isMcqQuestion(question) && !disabled && (
				<Button variant="ghost" size="sm" className="w-full" onClick={() => onAddChoice?.()}>
					<Plus size={13} /> Add choice
				</Button>
			)}

			<TeachingContentDisclosure onOpen={onTeachingOpen}>
				{perQuestionTimerEnabled && (
					<QuestionTimerOverrideField
						value={question.perQuestionTimeSeconds}
						quizDefaultSeconds={quizDefaultSeconds}
						disabled={disabled}
						onChange={(seconds) => onFieldChange?.('perQuestionTimeSeconds', seconds)}
					/>
				)}
				<Textarea
					label="Explanation"
					rows={3}
					value={question.explanation || ''}
					onChange={(e) => onFieldChange?.('explanation', e.target.value)}
					disabled={disabled}
				/>
				<Textarea
					label="Worked solution"
					rows={5}
					value={question.workedSolution || ''}
					onChange={(e) => onFieldChange?.('workedSolution', e.target.value)}
					disabled={disabled}
				/>
				<Textarea
					label="Source citation"
					rows={2}
					value={question.sourceCitation || ''}
					onChange={(e) => onFieldChange?.('sourceCitation', e.target.value)}
					disabled={disabled}
				/>
			</TeachingContentDisclosure>
		</div>
	);
}
