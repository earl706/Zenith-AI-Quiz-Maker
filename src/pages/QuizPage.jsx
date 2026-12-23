import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams, useNavigate } from 'react-router-dom';
import {
	BookOpen,
	Play,
	Pencil,
	Map as MapIcon,
	Merge,
	Download,
	Check
} from 'lucide-react';

import { get, put } from '../lib/api';
import { downloadQuizAsJson } from '../lib/exportQuizJson';
import { cn, formatDate, formatDurationSeconds, fromNow } from '../lib/format';
import { resolveQuizImageSrc } from '../lib/quizImages';
import { answersEqual } from '../lib/mathAnswersEqual';
import { invalidateQuizQueries, normalizeQuizList } from '../lib/resources';
import { roadmapsApi } from '../lib/studyResources';
import { toast } from '../stores/toastStore';
import { PageHeader } from '../components/layout/PageHeader';
import CreateRoadmapFromQuizModal from '../components/roadmap/CreateRoadmapFromQuizModal';
import {
	Badge,
	Button,
	Card,
	CardBody,
	EmptyState,
	LoadingScreen,
	Pagination,
	ProgressRing
} from '../components/ui';
import MathRenderer from '../components/quiz/MathRenderer';
import {
	QuestionFaces,
	QUESTION_CARD_GROUP_CLASS,
	QUESTION_CARD_HOVER_CLASS,
	usePinnedQuestions
} from '../components/quiz/QuestionReveal';
import MergeQuizzesModal from '../components/quiz/MergeQuizzesModal';
import CodeAnswerInput from '../components/quiz/CodeAnswerInput';
import DiagramPreview from '../components/quiz/DiagramPreview';
import { normalizeDiagramSpec } from '../lib/diagramHelpers';
import { ToggleChip } from '../components/quiz/quizAuthoringUi';
import QuestionChessBoard from '../components/quiz/QuestionChessBoard';
import QuestionTitle from '../components/quiz/QuestionTitle';
import { StudyNotes } from '../components/quiz/QuestionStudyFeedback';
import { PersistedQuizSettingsPanel } from '../components/quiz/QuizSettingsModal';
import QuizQuestionListLayout from '../components/quiz/QuizQuestionListLayout';
import QuestionEditModal from '../components/quiz/QuestionEditModal';
import {
	QUESTION_LAYOUT_SECTION,
	useQuestionDisplayLayout,
	useSectionPageIndex
} from '../components/quiz/useQuestionDisplayLayout';
import {
	accuracyTone,
	attemptScopeLabel,
	canUseSectionQuestionLayout,
	formatScore,
	getAttemptStats,
	getChoiceData,
	groupQuestionsByApiSection,
	isCodeQuestion,
	isDiagramQuestion,
	isIdentification,
	isMathematical,
	isSequence,
	normalizeCodeSpec,
	questionTypeLabel,
	resolveCorrectAnswer,
	sortQuestionsBySectionOrder
} from '../components/quiz/quizHelpers';
import { useAttemptLauncher } from '../components/quiz/useAttemptLauncher';
import SectionMasteryBadge, {
	nodeForSection,
	pickRoadmapForQuiz
} from '../components/quiz/SectionMasteryBadge';
import { paginateClient } from '../hooks/useListControls';

const ATTEMPTS_PAGE_SIZE = 5;
function parseQuizSummary(payload) {
	if (!payload || typeof payload !== 'object') {
		return { quiz: null, questions: [], attempts: [], meta: {} };
	}

	// Summary: { quiz, attempts, questions_length, ... }
	// Detail:   { data, questions }
	const quiz = payload.quiz || payload.data || (payload.quiz_title ? payload : null);
	const questions = payload.questions || quiz?.questions || [];
	const attempts = Array.isArray(payload.attempts) ? payload.attempts : [];

	return {
		quiz,
		questions: Array.isArray(questions) ? questions : [],
		attempts,
		meta: {
			questionsLength: payload.questions_length ?? questions.length,
			computational: payload.computational_questions,
			identification: payload.identification_questions,
			multipleChoice: payload.multiple_choice_questions
		}
	};
}

export default function QuizPage() {
	const { id } = useParams();
	const navigate = useNavigate();
	const { launchAttempt, attemptModal } = useAttemptLauncher();
	const [questionLayout, setQuestionLayout] = useQuestionDisplayLayout();
	const { isAnswerVisible, cardProps } = usePinnedQuestions();
	const [roadmapOpen, setRoadmapOpen] = useState(false);
	const [mergeOpen, setMergeOpen] = useState(false);
	const [attemptsPager, setAttemptsPager] = useState({ quizId: id, page: 1 });
	const attemptsPage = attemptsPager.quizId === id ? attemptsPager.page : 1;
	const setAttemptsPage = (page) => setAttemptsPager({ quizId: id, page });
	const [expandAll, setExpandAll] = useState(true);
	const [titleDraft, setTitleDraft] = useState(null);

	const { data, isLoading, isError, refetch } = useQuery({
		queryKey: ['quizzes', 'summary', id],
		queryFn: async () => {
			try {
				return await get(`/quizzes/quiz/summary/${id}/`);
			} catch {
				return await get(`/quizzes/quiz/${id}/`);
			}
		},
		staleTime: 0,
		refetchOnMount: 'always',
		retry: false
	});

	const { data: quizListData } = useQuery({
		queryKey: ['quizzes', 'list'],
		queryFn: () => get('/quizzes/quiz/'),
		staleTime: 60_000,
		enabled: mergeOpen
	});

	const { quiz, questions, attempts, meta } = parseQuizSummary(data);
const [editedIds, setEditedIds] = useState(() => new Set());
const [savedQuestionsById, setSavedQuestionsById] = useState(() => new Map());
const [editing, setEditing] = useState(null);
const canEditQuestions = !!quiz?.uuid;

const handleOpenEdit = (question, index) => {
    if (question?.id == null || !canEditQuestions) return;
    const latest = savedQuestionsById.get(question.id) || question;
    setEditing({ question: latest, index });
};

const handleQuestionSaved = (savedQuestion) => {
    const id = savedQuestion?.id ?? editing?.question?.id;
    if (id != null && savedQuestion) {
        setSavedQuestionsById((prev) => {
            const next = new Map(prev);
            next.set(id, savedQuestion);
            return next;
        });
        setEditedIds((prev) => {
            const next = new Set(prev);
            next.add(id);
            return next;
        });
    }
    setEditing(null);
};
	const pagedAttempts = useMemo(
		() => paginateClient(attempts, attemptsPage, ATTEMPTS_PAGE_SIZE),
		[attempts, attemptsPage]
	);
	if (pagedAttempts.page !== attemptsPage) setAttemptsPage(pagedAttempts.page);
	const mergeCandidates = useMemo(() => {
		const list = normalizeQuizList(quizListData);
		if (list.length) return list;
		return quiz ? [quiz] : [];
	}, [quizListData, quiz]);
	const settingsQuiz = useMemo(() => {
		if (!quiz) return null;
		const nested = Array.isArray(quiz.questions) ? quiz.questions : [];
		if (nested.length) return quiz;
		return { ...quiz, questions };
	}, [quiz, questions]);
	const sections = quiz?.sections || [];
	const { data: roadmapListData } = roadmapsApi.useList(
		{ page_size: 100 },
		{ staleTime: 60_000, enabled: Boolean(id) && sections.length > 0 }
	);
	const matchedRoadmap = useMemo(
		() => pickRoadmapForQuiz(roadmapListData, id),
		[roadmapListData, id]
	);
	const { data: roadmapDetail } = roadmapsApi.useDetail(matchedRoadmap?.id, {
		staleTime: 60_000
	});
	const sectionNodes = useMemo(
		() => (Array.isArray(roadmapDetail?.nodes) ? roadmapDetail.nodes : []),
		[roadmapDetail]
	);
	const orderedQuestions = useMemo(
		() => sortQuestionsBySectionOrder(questions, sections),
		[questions, sections]
	);
	const sectionGroups = useMemo(
		() => groupQuestionsByApiSection(orderedQuestions, sections),
		[orderedQuestions, sections]
	);
	const sectionLayoutAvailable = canUseSectionQuestionLayout(sections) && sectionGroups.length >= 2;
	const viewingSectionLayout = questionLayout === QUESTION_LAYOUT_SECTION && sectionLayoutAvailable;
	const [sectionPage, setSectionPage] = useSectionPageIndex(sectionGroups);
	const questionNumberById = useMemo(() => {
		const map = new Map();
		orderedQuestions.forEach((q, i) => {
			if (q?.id != null) map.set(q.id, i + 1);
		});
		return map;
	}, [orderedQuestions]);

	const handleHeaderAttempt = () => {
		if (!viewingSectionLayout) {
			launchAttempt(quiz, { questions: orderedQuestions });
			return;
		}
		const group = sectionGroups[sectionPage];
		const sectionId = group?.section?.id;
		const count = group?.questions?.length ?? 0;
		if (!sectionId || count === 0) {
			toast.error('This section has no questions to attempt.');
			return;
		}
		launchAttempt(quiz, {
			initialSectionIds: [sectionId],
			highlightedSectionId: sectionId,
			questions: orderedQuestions
		});
	};

	const handleExportJson = () => {
		try {
			const { filename } = downloadQuizAsJson(quiz, orderedQuestions);
			toast.success(`Exported ${filename}`);
		} catch (error) {
			toast.error(error?.message || 'Could not export quiz JSON.');
		}
	};

	const startTitleEdit = () => {
		if (!quiz) return;
		setTitleDraft(quiz.quiz_title || '');
	};

	const saveTitleEdit = async () => {
		if (titleDraft == null) return;
		const next = titleDraft.trim();
		setTitleDraft(null);
		if (!next || next === quiz?.quiz_title) return;
		const uuid = quiz?.uuid || quiz?.quiz_id || id;
		if (!uuid) return;
		try {
			await put(`/quizzes/quiz/${uuid}/`, { quiz_title: next });
			await invalidateQuizQueries();
			toast.success('Quiz title updated.');
		} catch {
			toast.error('Could not update quiz title.');
		}
	};

	if (isLoading) return <LoadingScreen />;

	if (isError || !quiz) {
		return (
			<div>
				{attemptModal}
				<PageHeader title="Quiz" icon={BookOpen} />
				<EmptyState
					icon={BookOpen}
					title="Quiz not found"
					description="This quiz may have been deleted or you no longer have access."
					action={
						<Button size="sm" onClick={() => navigate('/quizzes')}>
							Back to quizzes
						</Button>
					}
				/>
			</div>
		);
	}

	const questionCount = meta.questionsLength || questions.length;
	const createdAt = quiz.created_at || quiz.date_created;
	const createdLabel = createdAt
		? formatDate(
				createdAt,
				new Date(createdAt).getFullYear() === new Date().getFullYear()
					? 'MMM d'
					: 'MMM d, yyyy'
			)
		: '';

	return (
		<div>
			{attemptModal}
			<PageHeader
				title={
					<span className="flex w-full min-w-0 items-center gap-2.5">
						{quiz.tag_color && (
							<span
								className="inline-block h-3 w-3 shrink-0 rounded-full"
								style={{ backgroundColor: quiz.tag_color }}
								aria-hidden
							/>
						)}
						{titleDraft == null ? (
							<span
								className="cursor-text"
								title="Double-click to rename"
								onDoubleClick={startTitleEdit}
							>
								{quiz.quiz_title}
							</span>
						) : (
							<input
								autoFocus
								value={titleDraft}
								aria-label="Quiz title"
								onChange={(e) => setTitleDraft(e.target.value)}
								onBlur={saveTitleEdit}
								onFocus={(e) => e.currentTarget.select()}
								onKeyDown={(e) => {
									if (e.key === 'Enter') {
										e.preventDefault();
										e.currentTarget.blur();
									} else if (e.key === 'Escape') {
										e.preventDefault();
										setTitleDraft(null);
									}
								}}
								style={{ font: 'inherit' }}
								className="text-fg min-w-0 flex-1 bg-transparent p-0 outline-none"
							/>
						)}
					</span>
				}
				icon={BookOpen}
				description={
					<span className="flex flex-wrap items-center gap-2">
						<span>
							{`${questionCount} question${questionCount === 1 ? '' : 's'}${
								attempts.length > 0
									? ` · ${attempts.length} attempt${attempts.length === 1 ? '' : 's'}`
									: ''
							}${createdLabel ? ` · ${createdLabel}` : ''}`}
						</span>
						{(quiz.sections?.length ?? 0) > 0 && (
							<Badge tone="neutral">
								{quiz.sections.length} section{quiz.sections.length === 1 ? '' : 's'}
							</Badge>
						)}
						{meta.multipleChoice > 0 && (
							<Badge tone="primary">{meta.multipleChoice} multiple choice</Badge>
						)}
						{meta.identification > 0 && (
							<Badge tone="accent">{meta.identification} identification</Badge>
						)}
						{meta.computational > 0 && (
							<Badge tone="warning">{meta.computational} computational</Badge>
						)}
					</span>
				}
				actions={
					<div className="flex items-center gap-1.5 sm:gap-2">
						<Button
							variant="ghost"
							size="icon"
							className="cursor-pointer"
							aria-label="Export JSON"
							title="Export JSON"
							onClick={handleExportJson}
						>
							<Download size={16} />
						</Button>
						{sections.length > 0 && (
							<Button
								variant="ghost"
								size="icon"
								className="cursor-pointer"
								aria-label="Create mastery roadmap from this quiz"
								title="Create mastery roadmap from this quiz"
								onClick={() => setRoadmapOpen(true)}
							>
								<MapIcon size={16} />
							</Button>
						)}
						<Button
							variant="ghost"
							size="icon"
							className="cursor-pointer"
							aria-label="Merge this quiz into another"
							title="Merge this quiz into another"
							onClick={() => setMergeOpen(true)}
						>
							<Merge size={16} />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							className="cursor-pointer"
							aria-label="Edit quiz"
							title="Edit quiz"
							onClick={() => navigate(`/quizzes/edit/${id}`)}
						>
							<Pencil size={16} />
						</Button>
						<Button
							size="icon"
							className="cursor-pointer"
							aria-label="Attempt quiz"
							title="Attempt quiz"
							onClick={handleHeaderAttempt}
						>
							<Play size={16} />
						</Button>
					</div>
				}
			/>

			<PersistedQuizSettingsPanel
				quiz={settingsQuiz}
				onSaved={() => refetch()}
				className="mb-8"
			/>
			<CreateRoadmapFromQuizModal
				open={roadmapOpen}
				onClose={() => setRoadmapOpen(false)}
				quiz={quiz}
				navigateOnSuccess
			/>
			<MergeQuizzesModal
				open={mergeOpen}
				onClose={() => setMergeOpen(false)}
				quizzes={mergeCandidates}
				initialSourceUuid={id}
				onMerged={(result) => {
					refetch();
					if (result?.target_uuid) {
						navigate(`/quizzes/${result.target_uuid}`);
					}
				}}
			/>
			{quiz.quiz_image && (
				<div className="border-line bg-surface mb-6 overflow-hidden rounded-md border">
					<img
						src={resolveQuizImageSrc(quiz.quiz_image) || quiz.quiz_image}
						alt=""
						className="max-h-56 w-full object-cover"
					/>
				</div>
			)}

			<div className="flex flex-col gap-8 lg:flex-row lg:items-start">
				<section className="min-w-0 flex-1">
					<div className="mb-4 flex items-center justify-between gap-2">
						<h2 className="text-fg text-lg font-bold tracking-tight">Questions</h2>
						<ToggleChip active={expandAll} onClick={() => setExpandAll((v) => !v)}>
							{expandAll ? 'Collapse all' : 'Expand all'}
						</ToggleChip>
					</div>

					{questions.length === 0 ? (
						<Card className="p-8 text-center">
							<p className="text-muted text-sm">This quiz has no questions yet.</p>
						</Card>
					) : (
						<QuizQuestionListLayout
							questions={orderedQuestions}
							sections={sections}
							layout={questionLayout}
							onLayoutChange={setQuestionLayout}
							sectionPage={sectionPage}
							onSectionPageChange={setSectionPage}
							listClassName="space-y-4"
							sectionNavigatorExtra={(group) => (
								<SectionMasteryBadge node={nodeForSection(sectionNodes, group?.section)} />
							)}
							renderSectionHeader={(group) => (
								<div className="flex flex-wrap items-center justify-between gap-2">
									<h3 className="text-fg min-w-0 truncate text-sm font-semibold">
										{group.section?.title || 'Section'}
									</h3>
									<SectionMasteryBadge node={nodeForSection(sectionNodes, group.section)} />
								</div>
							)}
							renderQuestion={(question, index) => {
								const questionNumber =
									(question?.id != null && questionNumberById.get(question.id)) || index + 1;
								const choices = Array.isArray(question.choices) ? question.choices : [];
								const math = isMathematical(question.question_type);
								const codeQuiz = isCodeQuestion(question);
								const diagramQuiz = isDiagramQuestion(question);
								const diagramSpec = normalizeDiagramSpec(
									question.diagram_spec || question.diagramSpec
								);
								const codeSpec = normalizeCodeSpec(question.code_spec || question.codeSpec);
								const codeSolution =
									codeSpec?.solution || (codeQuiz ? resolveCorrectAnswer(question) : '');

								const isMcq =
									!codeQuiz &&
									!diagramQuiz &&
									!isSequence(question.question_type) &&
									!isIdentification(question.question_type);

								return (
									<Card
										key={question.id ?? index}
										{...cardProps(question.id ?? index)}
										className={cn(
											QUESTION_CARD_GROUP_CLASS,
											QUESTION_CARD_HOVER_CLASS,
											'overflow-hidden'
										)}
									>
										<div className="border-line flex items-center justify-between gap-3 border-b px-5 py-3">
											<span className="text-muted text-xs font-medium tracking-wide uppercase">
												Question {questionNumber}
											</span>
											<div className="flex items-center gap-1.5">
												{editedIds.has(question.id) && (
													<Badge tone="accent" title="Saved for future attempts">
														<Pencil size={10} aria-hidden /> Edited
													</Badge>
												)}
												<Badge tone="neutral">{questionTypeLabel(question.question_type)}</Badge>
												{canEditQuestions && (
													<Button
														type="button"
														variant="ghost"
														size="sm"
														className="cursor-pointer"
														onClick={() => handleOpenEdit(question, index)}
													>
														<Pencil size={13} />
													</Button>
												)}
											</div>
										</div>
										<CardBody className="space-y-4 p-5">
											<QuestionFaces
												showBoth={expandAll}
												showAnswer={isAnswerVisible(question.id ?? index)}
												questionFace={
													<div className="space-y-4">
											<QuestionTitle
												text={question.question}
												mathematical={math}
												className="min-w-0 pt-5 text-base"
											/>

											{!codeQuiz && !diagramQuiz && (
												<QuestionChessBoard question={question} />
											)}

											{question.question_image && (
												<div className="flex justify-center">
													<img
														src={
															resolveQuizImageSrc(question.question_image) ||
															question.question_image
														}
														alt=""
														className="max-h-40 rounded-md object-cover"
													/>
												</div>
											)}

											{codeQuiz && (
												<CodeAnswerInput question={question} value={codeSolution} readOnly />
											)}
											{diagramQuiz && diagramSpec?.starter_code?.trim() && (
												<DiagramPreview code={diagramSpec.starter_code} />
											)}
											{!codeQuiz && !diagramQuiz &&
												!isSequence(question.question_type) &&
												!isIdentification(question.question_type) &&
												choices.length > 0 && (
													<div
														className={
															math
																? 'flex w-full flex-col items-stretch gap-3'
																: 'flex flex-wrap justify-center gap-2'
														}
													>
														{choices.map((choice, ci) => {
															const {
																text: choiceText,
																image: choiceImage,
																id: choiceId
															} = getChoiceData(choice);
															if (!choiceText && !choiceImage) return null;

															return (
																<div
																	key={choiceId ?? ci}
																	className={cn(
																		'bg-surface-2 flex flex-col gap-2 rounded-md',
																		math
																			? 'w-full max-w-full min-w-0 items-stretch px-5 py-4'
																			: 'max-w-full min-w-30 items-center px-4 py-2.5 wrap-anywhere sm:max-w-3xl'
																	)}
																>
																	{choiceImage && (
																		<img
																			src={resolveQuizImageSrc(choiceImage) || choiceImage}
																			alt=""
																			className="mx-auto max-h-20 rounded-md object-cover"
																		/>
																	)}
																	{choiceText &&
																		(math ? (
																			<div className="w-full min-w-0 py-1 text-left">
																				<MathRenderer expression={choiceText} displayMode />
																			</div>
																		) : (
																			<span className="text-fg text-center text-sm font-medium break-words wrap-anywhere">
																				{choiceText}
																			</span>
																		))}
																</div>
															);
														})}
													</div>
												)}

													</div>
												}
												answerFace={
													<div className="space-y-4" data-question-face="answer">
												{isIdentification(question.question_type) && (
													<div className="border-line bg-surface-2 rounded-md px-3 py-2">
														<p className="text-muted mb-1 text-[0.65rem] font-medium tracking-wider uppercase">
															Correct answer
														</p>
														{math ? (
															<MathRenderer expression={resolveCorrectAnswer(question)} displayMode />
														) : (
															<p className="text-fg text-sm">{resolveCorrectAnswer(question)}</p>
														)}
													</div>
												)}

												{isMcq && choices.length > 0 && (
													<div>
														<p className="text-muted mb-1.5 text-[0.65rem] font-medium tracking-wider uppercase">
															Correct answer
														</p>
														<ul className="space-y-1.5">
															{choices.map((choice, ci) => {
																const {
																	text: choiceText,
																	image: choiceImage,
																	id: choiceId
																} = getChoiceData(choice);
																const isCorrectChoice = answersEqual(
																	choiceText,
																	resolveCorrectAnswer(question),
																	{
																		mathematical: math,
																		questionType: question.question_type
																	}
																);
																return (
																	<li
																		key={choiceId ?? ci}
																		className={cn(
																			'flex max-w-full min-w-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium',
																			isCorrectChoice
																				? 'bg-success/15 text-success'
																				: 'bg-surface-2 text-muted',
																			math ? 'text-left' : 'text-center'
																		)}
																	>
																		{isCorrectChoice && (
																			<Check size={14} className="shrink-0" aria-hidden />
																		)}
																		<div
																			className={cn(
																				'min-w-0 flex-1',
																				math && 'overflow-x-auto'
																			)}
																		>
																			{choiceImage && (
																				<img
																					src={
																						resolveQuizImageSrc(choiceImage) ||
																						choiceImage
																					}
																					alt=""
																					className="mx-auto mb-2 max-h-20 rounded-md object-cover"
																				/>
																			)}
																			{math ? (
																				<MathRenderer
																					expression={choiceText}
																					displayMode={false}
																				/>
																			) : (
																				<span className="break-words wrap-anywhere">
																					{choiceText}
																				</span>
																			)}
																		</div>
																	</li>
																);
															})}
														</ul>
													</div>
												)}

											{diagramQuiz && diagramSpec?.expected_code?.trim() && (
												<div className="space-y-2">
													<DiagramPreview code={diagramSpec.expected_code} />
													<pre className="border-line bg-surface-2 text-fg overflow-x-auto rounded-md border p-3 font-mono text-xs whitespace-pre">
														{diagramSpec.expected_code}
													</pre>
												</div>
											)}

											{isSequence(question.question_type) &&
												Array.isArray(question.sequence_items) &&
												question.sequence_items.length > 0 && (
													<ol className="space-y-1.5 text-sm">
														{question.sequence_items.map((item, si) => (
															<li key={item.id ?? si} className="text-fg flex gap-2">
																<span className="text-muted w-6 text-right tabular-nums">
																	{si + 1}.
																</span>
																<span
																	className={cn(
																		'min-w-0 flex-1',
																		!math && 'break-words wrap-anywhere'
																	)}
																>
																	{math ? (
																		<MathRenderer expression={item.text} displayMode={false} />
																	) : (
																		item.text
																	)}
																	<span className="text-muted ml-2 text-[0.65rem] uppercase">
																		{item.role}
																	</span>
																</span>
															</li>
														))}
													</ol>
												)}

											<StudyNotes
												question={question}
												bordered={
													isIdentification(question.question_type) ||
													diagramQuiz ||
													isSequence(question.question_type)
												}
											/>
													</div>
												}
											/>
										</CardBody>
									</Card>
								);
							}}
						/>
					)}
				</section>

				<aside className="w-full shrink-0 lg:sticky lg:top-6 lg:w-72 lg:self-start">
					<h2 className="text-fg mb-3 text-lg font-bold tracking-tight">Attempts</h2>

					{attempts.length === 0 ? (
						<Card className="p-6 text-center">
							<p className="text-muted text-sm">No attempts yet.</p>
							<Button
								size="sm"
								className="mt-3"
								onClick={() => launchAttempt(quiz, { questions: orderedQuestions })}
							>
								<Play size={14} /> Start one
							</Button>
						</Card>
					) : (
						<div className="space-y-3">
							{pagedAttempts.results.map((attempt) => {
								const key = attempt.uuid || attempt.id;
								const { score, total, accuracy, complete, sectionScores } =
									getAttemptStats(attempt);
								const tone = complete ? accuracyTone(accuracy) : 'primary';
								const when = attempt.attempt_datetime;
								const scope = attemptScopeLabel(attempt);

								return (
									<Card key={key} className="flex flex-col gap-3 p-4">
										<div className="flex items-center gap-3">
											{complete ? (
												<ProgressRing
													value={accuracy}
													size={56}
													stroke={5}
													tone={tone}
													label={`${Math.round(accuracy)}`}
												/>
											) : (
												<div className="bg-surface-2 text-muted flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-xs font-medium">
													—
												</div>
											)}
											<div className="min-w-0 flex-1 space-y-1 text-xs">
												<div className="flex justify-between gap-2">
													<span className="text-muted">When</span>
													<span
														className="text-fg truncate"
														title={formatDate(when, 'MMM d, yyyy · h:mm a')}
													>
														{when ? fromNow(when) : '—'}
													</span>
												</div>
												<div className="flex justify-between gap-2">
													<span className="text-muted">Score</span>
													<span className="text-fg font-medium">
														{complete ? `${formatScore(score)} / ${total}` : 'Incomplete'}
													</span>
												</div>
												<div className="flex justify-between gap-2">
													<span className="text-muted">Scope</span>
													<span className="flex min-w-0 items-center gap-1.5">
														{attempt.practice && (
															<Badge tone="accent" className="shrink-0 text-[10px]">
																Practice
															</Badge>
														)}
														<span className="text-fg truncate" title={scope}>
															{scope}
														</span>
													</span>
												</div>
												<div className="flex justify-between gap-2">
													<span className="text-muted">Duration</span>
													<span className="text-fg">
														{formatDurationSeconds(Number(attempt.duration) || 0)}
													</span>
												</div>
											</div>
										</div>
										{sectionScores.length > 0 && (
											<ul className="border-line space-y-1 border-t pt-2 text-[0.7rem]">
												{sectionScores.map((ss) => (
													<li
														key={`${ss.section ?? ss.section_title}-${ss.id ?? ss.section_title}`}
														className="text-muted flex justify-between gap-2"
													>
														<span className="truncate">{ss.section_title}</span>
														<span className="text-fg shrink-0">
															{formatScore(ss.score)}/{ss.total_score} · {Math.round(ss.accuracy)}%
														</span>
													</li>
												))}
											</ul>
										)}
									</Card>
								);
							})}
							<Pagination
								page={pagedAttempts.page}
								totalPages={pagedAttempts.total_pages}
								count={pagedAttempts.count}
								pageSize={pagedAttempts.page_size}
								onPageChange={setAttemptsPage}
							/>
						</div>
					)}
				</aside>
			{editing && (
				<QuestionEditModal
					open
					onClose={() => setEditing(null)}
					question={editing.question}
					index={editing.index ?? 0}
					quiz={quiz}
					onSaved={handleQuestionSaved}
				/>
			)}
			</div>
	</div>
	);
}
