import { memo, useEffect, useMemo, useRef, useState } from 'react';

import { cn } from '../../lib/format';
import { answersEqual } from '../../lib/mathAnswersEqual';
import ChessPuzzleAnswerInput from './ChessPuzzleAnswerInput';
import CodeAnswerInput from './CodeAnswerInput';
import DiagramAnswerInput from './DiagramAnswerInput';
import IdentificationAnswerInput from './IdentificationAnswerInput';
import MathRenderer from './MathRenderer';
import QuestionChessBoard from './QuestionChessBoard';
import QuestionStudyFeedback from './QuestionStudyFeedback';
import QuestionTitle from './QuestionTitle';
import SequenceAnswerInput from './SequenceAnswerInput';
import { resolveQuestionImageSrc, resolveQuizImageSrc } from '../../lib/quizImages';
import {
	getChoiceData,
	isAttemptAnswerFullyCorrect,
	isChessPuzzleQuestion,
	isCodeQuestion,
	isDiagramQuestion,
	diagramAnswered,
	isMathematical,
	isSequence,
	chessPuzzleAnswered,
	codeQuestionAnswered,
	resolveCorrectAnswer,
	sequenceQuestionAnswered,
	shuffleSequenceItems
} from './quizHelpers';

function answerForQuestion(answers, questionId) {
	return answers.find((a) => a.id === questionId);
}

function questionCardPropsEqual(prev, next) {
	if (prev.question !== next.question) return false;
	if (prev.answerSuggestionsEnabled !== next.answerSuggestionsEnabled) return false;
	if (prev.autoFocus !== next.autoFocus) return false;
	if (prev.studyMode !== next.studyMode) return false;
	if (prev.suggestionCorpus !== next.suggestionCorpus) return false;
	const id = prev.question.id;
	return answerForQuestion(prev.answers, id) === answerForQuestion(next.answers, id);
}

function QuestionCard({
	question,
	answers,
	handleAnswerChange,
	handleIdentificationAnswerChange,
	handleSequenceChange,
	handleChessMovesChange,
	handleDiagramCodeChange,
	answerSuggestionsEnabled = false,
	suggestionCorpus = [],
	autoFocus = false,
	onAnswered,
	onIdentificationRevealed,
	studyMode = false,
	inputRef = null
}) {
	const [revealed, setRevealed] = useState(false);
	const [peeked, setPeeked] = useState(false);

	useEffect(() => {
		if (!studyMode) return undefined;
		const onToggle = (event) => {
			if (String(event.detail?.questionId) !== String(question.id)) return;
			setPeeked((visible) => !visible);
		};
		window.addEventListener('zenith-study-peek-toggle', onToggle);
		return () => window.removeEventListener('zenith-study-peek-toggle', onToggle);
	}, [studyMode, question.id]);

	const answer = answers.find((a) => a.id === question.id);
	const questionImage = resolveQuestionImageSrc(question);
	const identification = question.question_type === 'IDE' || question.question_type === 'IDE-COM';
	const sequence = isSequence(question.question_type);
	const chessPuzzle = isChessPuzzleQuestion(question);
	const codeQuiz = isCodeQuestion(question);
	const diagramQuiz = isDiagramQuestion(question);
	const math = isMathematical(question.question_type);
	const displayItems = useMemo(() => {
		const items = question.sequence_items || [];
		if (!sequence) return items;
		if (question.random_choices) return shuffleSequenceItems(items);
		return items;
		// Shuffle once per question mount.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [question.id]);
	const hasAnswer = chessPuzzle
		? chessPuzzleAnswered(question, answer)
		: diagramQuiz
			? diagramAnswered(question, answer)
			: codeQuiz
				? codeQuestionAnswered(question, answer)
				: sequence
				? sequenceQuestionAnswered(question, answer)
				: String(answer?.userAnswer ?? '').trim() !== '';

	const showKey = peeked;
	const keyAnswer = String(answer?.correctAnswer ?? '').trim()
		? String(answer.correctAnswer).trim()
		: String(resolveCorrectAnswer(question) ?? '').trim();

	const notifyAnswered = (answerSnapshot) => {
		onAnswered?.(question.id, isAttemptAnswerFullyCorrect(question, answerSnapshot));
	};

	const revealIfAnswered = (committedText) => {
		if (chessPuzzle) {
			if (revealed) return;
			const patch = committedText && typeof committedText === 'object' ? committedText : null;
			const snapshot = { ...answer, ...(patch || {}) };
			if (!chessPuzzleAnswered(question, snapshot)) return;
			setRevealed(true);
			setPeeked(true);
			notifyAnswered(snapshot);
			onIdentificationRevealed?.(question.id);
			return;
		}
		if (diagramQuiz) {
			if (!hasAnswer || revealed) return;
			setRevealed(true);
			setPeeked(true);
			notifyAnswered(answer);
			onIdentificationRevealed?.(question.id);
			return;
		}
		if (sequence) {
			if (!hasAnswer || revealed) return;
			setRevealed(true);
			setPeeked(true);
			notifyAnswered(answer);
			onIdentificationRevealed?.(question.id);
			return;
		}
		const text = committedText != null ? committedText : answer?.userAnswer;
		if (!String(text ?? '').trim() || revealed) return;
		const nextAnswer = { ...answer, userAnswer: text };
		setRevealed(true);
		setPeeked(true);
		notifyAnswered(nextAnswer);
		onIdentificationRevealed?.(question.id);
	};

	const revealIfAnsweredRef = useRef(revealIfAnswered);
	useEffect(() => {
		revealIfAnsweredRef.current = revealIfAnswered;
	});

	useEffect(() => {
		if (!codeQuiz && !diagramQuiz) return undefined;
		const onCodeCheck = (event) => {
			if (String(event.detail?.questionId) !== String(question.id)) return;
			revealIfAnsweredRef.current();
		};
		window.addEventListener('zenith-code-check-answer', onCodeCheck);
		return () => window.removeEventListener('zenith-code-check-answer', onCodeCheck);
	}, [codeQuiz, diagramQuiz, question.id]);

	return (
		<div className="space-y-3">
			{chessPuzzle ? (
				<ChessPuzzleAnswerInput
					question={question}
					answer={answer}
					onChessMovesChange={handleChessMovesChange}
					onEnter={revealIfAnswered}
					disabled={revealed}
					revealed={revealed}
				/>
			) : codeQuiz ? (
				<>
					<QuestionTitle text={question.question} mathematical={false} className="mb-3 text-2xl" />
					{questionImage && (
						<div className="mb-4 flex w-full justify-center">
							<img
								src={questionImage}
								alt="Question"
								className="h-auto max-h-[200px] w-full max-w-md object-contain"
							/>
						</div>
					)}
					<CodeAnswerInput
						question={question}
						value={answer?.userAnswer || ''}
						disabled={revealed}
						autoFocus={autoFocus && !revealed}
						onChange={(text) => handleIdentificationAnswerChange(question.id, text)}
					/>
				</>
			) : diagramQuiz ? (
				<>
					<QuestionTitle text={question.question} mathematical={false} className="mb-3 text-2xl" />
					{questionImage && (
						<div className="mb-4 flex w-full justify-center">
							<img
								src={questionImage}
								alt="Question"
								className="h-auto max-h-[200px] w-full max-w-md object-contain"
							/>
						</div>
					)}
					<DiagramAnswerInput
						question={question}
						answer={answer}
						onDiagramCodeChange={handleDiagramCodeChange}
						disabled={revealed}
						revealed={revealed}
						autoFocus={autoFocus && !revealed}
					/>
				</>
			) : sequence ? (
				<SequenceAnswerInput
					question={question}
					answer={answer}
					displayItems={displayItems}
					onSequenceChange={handleSequenceChange}
					onEnter={revealIfAnswered}
					autoFocus={autoFocus && !revealed}
					disabled={revealed}
					revealed={revealed}
				/>
			) : identification ? (
				<>
					<QuestionChessBoard question={question} className="mb-3 flex justify-center" />
					<IdentificationAnswerInput
						answer={answer}
						question={question}
						handleIdentificationAnswerChange={handleIdentificationAnswerChange}
						onEnter={revealIfAnswered}
						autoFocus={autoFocus && !revealed}
						disabled={revealed}
						answerSuggestionsEnabled={answerSuggestionsEnabled}
						suggestionCorpus={suggestionCorpus}
						inputRef={inputRef}
					/>
				</>
			) : (
				<div className="border-line bg-surface flex w-full flex-col items-center rounded-md border p-6">
					<QuestionTitle
						text={question.question}
						mathematical={isMathematical(question.question_type)}
						className="mb-3 text-2xl"
					/>

					<QuestionChessBoard question={question} />

					{questionImage && (
						<div className="mb-4 flex w-full justify-center">
							<img
								src={questionImage}
								alt="Question"
								className="h-auto max-h-[200px] w-full max-w-md object-contain"
							/>
						</div>
					)}

					<div className="flex w-full flex-col gap-2">
						{(question.choices || []).map((choice, index) => {
							const choiceData = getChoiceData(choice);
							const choiceText = choiceData.text;
							const choiceImage = resolveQuizImageSrc(choiceData.image) || choiceData.image;
							const choiceId = choiceData.id || index;

							return (
								<button
									key={choiceId}
									type="button"
									disabled={revealed}
									onClick={() => {
										const nextAnswer = { ...answer, userAnswer: choiceText };
										handleAnswerChange(question.id, 'userAnswer', choiceText);
										if (revealed) return;
										setRevealed(true);
										setPeeked(true);
										notifyAnswered(nextAnswer);
									}}
									className={cn(
										'w-full min-w-0 cursor-pointer rounded-md p-3 font-semibold transition',
										math ? 'text-left' : 'text-center wrap-anywhere',
										answer.userAnswer === choiceText
											? 'bg-primary text-primary-fg'
											: showKey &&
												  answersEqual(choiceText, keyAnswer, {
														mathematical: math,
														questionType: question.question_type
												  })
												? 'border-success/40 bg-success/10 text-fg ring-success/30 ring-1'
												: 'bg-surface-2 text-fg hover:bg-primary/10'
									)}
								>
									<div
										className={cn('flex flex-col gap-2', math ? 'items-stretch' : 'items-center')}
									>
										{choiceImage && (
											<img
												src={choiceImage}
												alt={`Choice ${index + 1}`}
												className="h-auto max-h-[120px] w-full max-w-[12rem] object-contain"
											/>
										)}
										{math ? (
											<MathRenderer
												expression={choiceText}
												displayMode={false}
												className="text-xl"
											/>
										) : (
											<span className="text-xl break-words wrap-anywhere">{choiceText}</span>
										)}
									</div>
								</button>
							);
						})}
					</div>
				</div>
			)}
			{studyMode && (
				<button
					type="button"
					onClick={() => setPeeked((visible) => !visible)}
					title={peeked ? 'Hide answer (⌘P)' : 'Show answer (⌘P)'}
					className="border-line bg-surface text-fg hover:bg-surface-2 w-full cursor-pointer rounded-md border px-4 py-2 text-sm font-semibold"
				>
					{peeked ? 'Hide answer' : 'Show answer'}
				</button>
			)}
			{(identification || sequence || chessPuzzle || codeQuiz || diagramQuiz) && !revealed && (
				<button
					type="button"
					disabled={!hasAnswer}
					onClick={() => revealIfAnswered()}
					title={codeQuiz ? 'Check answer (⌘⇧↵)' : undefined}
					className="bg-primary text-primary-fg disabled:bg-muted/30 disabled:text-muted w-full cursor-pointer rounded-md px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed"
				>
					Check answer
				</button>
			)}
			{((!studyMode && revealed) || peeked) && (
				<QuestionStudyFeedback question={question} answer={answer} showSolution={showKey} />
			)}
		</div>
	);
}

export default memo(QuestionCard, questionCardPropsEqual);
