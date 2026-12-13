import { BookOpen, CheckCircle2, XCircle } from 'lucide-react';

import { cn } from '../../lib/format';
import { answersEqual } from '../../lib/mathAnswersEqual';
import InlineLatexText from './InlineLatexText';
import MathRenderer from './MathRenderer';
import {
	isChessPuzzleQuestion,
	isCodeQuestion,
	isDiagramQuestion,
	isMathematical,
	resolveCorrectAnswer,
	chessPuzzleCredit,
	codeQuestionCredit,
	diagramCredit,
	diagramDiffForAnswer,
	formatScore
} from './quizHelpers';
import { formatUciList } from '../../lib/chessHelpers';
import CodeAnswerInput from './CodeAnswerInput';
import DiagramPreview from './DiagramPreview';
import { normalizeDiagramSpec } from '../../lib/diagramHelpers';

function ContentBlock({ label, value, mathematical = false }) {
	if (!String(value || '').trim()) return null;
	return (
		<div className="min-w-0">
			<p className="text-muted mb-1 text-[0.7rem] font-semibold tracking-wide uppercase">{label}</p>
			<InlineLatexText
				text={value}
				mathematical={mathematical}
				className="text-fg text-sm leading-relaxed"
			/>
		</div>
	);
}

export function StudyNotes({ question, bordered = false }) {
	if (!(question?.explanation || question?.worked_solution || question?.source_citation)) {
		return null;
	}
	return (
		<div className={cn('space-y-3', bordered && 'border-line border-t pt-3')}>
			<p className="text-primary flex items-center gap-1.5 text-xs font-semibold uppercase">
				<BookOpen size={14} aria-hidden />
				Study notes
			</p>
			<ContentBlock
				label="Explanation"
				value={question.explanation}
				mathematical={isMathematical(question?.question_type)}
			/>
			<ContentBlock
				label="Worked solution"
				value={question.worked_solution}
				mathematical={isMathematical(question?.question_type)}
			/>
			{question.source_citation && (
				<InlineLatexText
					text={`Source: ${question.source_citation}`}
					className="text-muted text-xs"
				/>
			)}
		</div>
	);
}

function SequenceSolution({ question }) {
	const items = question?.sequence_items || [];
	const math = isMathematical(question?.question_type);
	if (!items.length) return null;
	return (
		<div>
			<p className="text-muted mb-1 text-[0.7rem] font-semibold tracking-wide uppercase">
				Correct sequence
			</p>
			<ol className="space-y-1.5">
				{items.map((item, index) => (
					<li
						key={item.id ?? index}
						className="border-line bg-surface flex min-w-0 items-start rounded-md border px-2.5 py-1.5 text-sm"
					>
						<span className="text-muted mr-2 shrink-0 tabular-nums">{index + 1}.</span>
						<span className={cn('min-w-0 flex-1', !math && 'wrap-anywhere')}>
							{math ? (
								<MathRenderer expression={item.text} displayMode={false} />
							) : (
								<span className="text-fg break-words wrap-anywhere">{item.text}</span>
							)}
						</span>
						{item.role !== 'blank' && (
							<span className="text-muted ml-2 text-[0.65rem] uppercase">{item.role}</span>
						)}
					</li>
				))}
			</ol>
		</div>
	);
}

function CorrectAnswerBlock({ value, math }) {
	if (!String(value || '').trim()) return null;
	return (
		<div className="min-w-0">
			<p className="text-muted mb-1 text-[0.7rem] font-semibold tracking-wide uppercase">
				Correct answer
			</p>
			{math ? (
				<MathRenderer expression={value} displayMode />
			) : (
				<p className="text-fg text-sm font-medium break-words wrap-anywhere">{value}</p>
			)}
		</div>
	);
}

export default function QuestionStudyFeedback({ question, answer, showSolution = false }) {
	const sequence = String(question?.question_type || '').startsWith('SEQ');
	const chessPuzzle = isChessPuzzleQuestion(question);
	const codeQuiz = isCodeQuestion(question);
	const diagramQuiz = isDiagramQuestion(question);
	const selected = String(answer?.userAnswer ?? '').trim();
	const diagramCode = String(answer?.userDiagramCode || '');
	const correctAnswer = String(answer?.correctAnswer ?? '').trim()
		? String(answer.correctAnswer).trim()
		: String(resolveCorrectAnswer(question) ?? '').trim();
	const hasChessInput = (answer?.userChessMoves || []).length > 0;
	const unansweredPeek =
		showSolution &&
		((chessPuzzle && !hasChessInput) ||
			(codeQuiz && !selected) ||
			(diagramQuiz && !diagramCode.trim()) ||
			(sequence && !selected) ||
			(!chessPuzzle && !codeQuiz && !diagramQuiz && !sequence && !selected));
	if (!sequence && !chessPuzzle && !codeQuiz && !diagramQuiz && !selected && !showSolution)
		return null;
	const math = isMathematical(question?.question_type);
	const correct = chessPuzzle
		? chessPuzzleCredit(question, answer) === 1
		: diagramQuiz
			? diagramCredit(question, answer) === 1
			: codeQuiz
				? codeQuestionCredit(question, answer) === 1
				: sequence
				? false
				: answersEqual(correctAnswer, selected, {
						mathematical: math,
						questionType: question?.question_type ?? answer?.questionType
					});
	if (chessPuzzle) {
		if (unansweredPeek) {
			return (
				<div className="border-line bg-surface-2 w-full space-y-3 rounded-md border p-4 text-left">
					{correctAnswer && (
						<p className="text-muted text-sm">
							Solution: <span className="text-fg font-mono">{correctAnswer}</span>
						</p>
					)}
				</div>
			);
		}
		return (
			<div
				className={cn(
					'w-full space-y-3 rounded-md border p-4 text-left',
					correct ? 'border-success/25 bg-success/5' : 'border-danger/25 bg-danger/5'
				)}
			>
				<div
					className={cn(
						'flex items-center gap-2 text-sm font-semibold',
						correct ? 'text-success' : 'text-danger'
					)}
				>
					{correct ? <CheckCircle2 size={16} aria-hidden /> : <XCircle size={16} aria-hidden />}
					{correct ? 'Correct' : 'Review this line'}
				</div>
				{!correct && (
					<p className="text-muted text-sm">
						Solution: <span className="text-fg font-mono">{correctAnswer}</span>
					</p>
				)}
				{hasChessInput && (
					<p className="text-muted text-sm">
						You played:{' '}
						<span className="text-fg font-mono">{formatUciList(answer.userChessMoves)}</span>
					</p>
				)}
			</div>
		);
	}
	if (diagramQuiz) {
		const spec = normalizeDiagramSpec(question?.diagram_spec || question?.diagramSpec);
		const expectedCode = spec?.expected_code || '';
		const credit = diagramCredit(question, answer);
		const diff = diagramDiffForAnswer(question, answer);
		const diffLines = [
			...diff.missingNodes.map((label) => `Missing node: ${label}`),
			...diff.missingEdges.map((edge) => `Missing connection: ${edge}`),
			...diff.extraEdges.map((edge) => `Extra connection: ${edge}`)
		];
		if (unansweredPeek) {
			return (
				<div className="border-line bg-surface-2 w-full space-y-3 rounded-md border p-4 text-left">
					{expectedCode && (
						<div>
							<p className="text-muted mb-1 text-[0.7rem] font-semibold tracking-wide uppercase">
								Expected diagram
							</p>
							<DiagramPreview code={expectedCode} />
						</div>
					)}
					<StudyNotes question={question} bordered={!!expectedCode} />
				</div>
			);
		}
		return (
			<div
				className={cn(
					'w-full space-y-3 rounded-md border p-4 text-left',
					credit === 1
						? 'border-success/25 bg-success/5'
						: credit > 0
							? 'border-warning/30 bg-warning/5'
							: 'border-danger/25 bg-danger/5'
				)}
			>
				<div
					className={cn(
						'flex items-center gap-2 text-sm font-semibold',
						credit === 1 ? 'text-success' : credit > 0 ? 'text-warning' : 'text-danger'
					)}
				>
					{credit === 1 ? <CheckCircle2 size={16} aria-hidden /> : <XCircle size={16} aria-hidden />}
					{credit === 1
						? 'Correct'
						: credit > 0
							? `Partial credit: ${formatScore(credit)}`
							: 'Review this diagram'}
				</div>
				<DiagramPreview code={diagramCode} />
				{diffLines.length > 0 && (
					<ul className="text-muted list-inside list-disc space-y-1 text-sm">
						{diffLines.map((line, i) => (
							<li key={`${i}-${line}`}>{line}</li>
						))}
					</ul>
				)}
				{credit < 1 && expectedCode && (
					<div>
						<p className="text-muted mb-1 text-[0.7rem] font-semibold tracking-wide uppercase">
							Expected diagram
						</p>
						<DiagramPreview code={expectedCode} />
					</div>
				)}
				<StudyNotes question={question} bordered />
			</div>
		);
	}
	if (codeQuiz) {
		if (unansweredPeek) {
			return (
				<div className="border-line bg-surface-2 w-full space-y-3 rounded-md border p-4 text-left">
					{correctAnswer && (
						<div>
							<p className="text-muted mb-1 text-[0.7rem] font-semibold tracking-wide uppercase">
								Expected solution
							</p>
							<CodeAnswerInput question={question} value={correctAnswer} readOnly />
						</div>
					)}
					<StudyNotes question={question} bordered={!!correctAnswer} />
				</div>
			);
		}
		return (
			<div
				className={cn(
					'w-full space-y-3 rounded-md border p-4 text-left',
					correct ? 'border-success/25 bg-success/5' : 'border-danger/25 bg-danger/5'
				)}
			>
				<div
					className={cn(
						'flex items-center gap-2 text-sm font-semibold',
						correct ? 'text-success' : 'text-danger'
					)}
				>
					{correct ? <CheckCircle2 size={16} aria-hidden /> : <XCircle size={16} aria-hidden />}
					{correct ? 'Correct' : 'Review this code'}
				</div>
				{!correct && correctAnswer && (
					<div>
						<p className="text-muted mb-1 text-[0.7rem] font-semibold tracking-wide uppercase">
							Expected solution
						</p>
						<CodeAnswerInput question={question} value={correctAnswer} readOnly />
					</div>
				)}
				<StudyNotes question={question} bordered />
			</div>
		);
	}
	if (sequence) {
		const notes = question?.explanation || question?.worked_solution || question?.source_citation;
		if (!showSolution && !notes) return null;
		return (
			<div className="border-line bg-surface-2 w-full space-y-3 rounded-md border p-4 text-left">
				{showSolution && <SequenceSolution question={question} />}
				<StudyNotes question={question} bordered={showSolution} />
			</div>
		);
	}

	if (unansweredPeek) {
		return (
			<div className="border-line bg-surface-2 w-full space-y-3 rounded-md border p-4 text-left">
				<CorrectAnswerBlock value={correctAnswer} math={math} />
				<StudyNotes question={question} bordered={!!correctAnswer} />
			</div>
		);
	}

	return (
		<div
			className={cn(
				'w-full space-y-3 rounded-md border p-4 text-left',
				correct ? 'border-success/25 bg-success/5' : 'border-danger/25 bg-danger/5'
			)}
		>
			<div
				className={cn(
					'flex items-center gap-2 text-sm font-semibold',
					correct ? 'text-success' : 'text-danger'
				)}
			>
				{correct ? <CheckCircle2 size={16} aria-hidden /> : <XCircle size={16} aria-hidden />}
				{correct ? 'Correct' : 'Review this answer'}
			</div>

			{!correct && <CorrectAnswerBlock value={correctAnswer} math={math} />}

			<StudyNotes question={question} bordered />
		</div>
	);
}
