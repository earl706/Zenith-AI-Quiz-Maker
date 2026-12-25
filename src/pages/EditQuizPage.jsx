import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
	ChevronDown,
	ChevronUp,
	Copy,
	Plus,
	X,
	Save,
	ArrowLeft,
	Pencil,
	WandSparkles
} from 'lucide-react';

import { api } from '../lib/api';
import { cn } from '../lib/format';
import { isExternalOrStaticImageUrl, resolveQuizImageSrc } from '../lib/quizImages';
import { invalidateQuizQueries } from '../lib/resources';
import { toast } from '../stores/toastStore';
import { PageHeader } from '../components/layout/PageHeader';
import {
	Button,
	Card,
	CardBody,
	CardHeader,
	Input,
	LoadingScreen,
	Modal,
	MoveToTopButton
} from '../components/ui';
import {
	QuestionFaces,
	QuestionHeaderActions,
	QUESTION_CARD_GROUP_CLASS,
	QUESTION_CARD_HOVER_CLASS,
	usePinnedQuestions
} from '../components/quiz/QuestionReveal';
import {
	QuestionEditorPromptFields,
	QuestionEditorAnswerFields
} from '../components/quiz/QuestionEditorFields';
import {
	addAuthoringChoice,
	authoringQuestionFromApi,
	authoringQuestionToApi,
	canUseSectionQuestionLayout,
	createSection,
	createQuestionClientId,
	flattenGroupedQuestions,
	normalizeQuizSections,
	duplicateAuthoringQuestion,
	questionsGroupedBySection,
	removeAuthoringChoice,
	resolveAuthoringSectionIndex,
	sortQuestionsBySectionOrder,
	stampAuthoringSectionKeys,
	toggleAuthoringChoiceImages,
	transferQuestionToAdjacentSection,
	buildQuestionAuthoringMoveStates,
	moveQuestionWithinSection,
	moveQuestionToSectionEdge,
	scrollAuthoringQuestionIntoView,
	questionAuthoringCardId,
	updateAuthoringChoice,
	updateAuthoringQuestionField,
	PER_QUESTION_TIMER_DEFAULT,
	clampPerQuestionSeconds,
	getPerQuestionTimerError,
	parsePerQuestionSeconds
} from '../components/quiz/quizHelpers';
import {
	QUESTION_LAYOUT_SCROLL,
	QUESTION_LAYOUT_SECTION,
	quizActiveSectionStorageKey,
	useQuestionDisplayLayout,
	useSectionPageIndex
} from '../components/quiz/useQuestionDisplayLayout';
import {
	AUTHORING_QUESTIONS_PER_PAGE,
	findAuthoringQuestionPage,
	sliceAuthoringGroups
} from '../components/quiz/quizAuthoringPaging';
import QuestionDisplayLayoutToggle from '../components/quiz/QuestionDisplayLayoutToggle';
import SectionQuestionNavigator from '../components/quiz/SectionQuestionNavigator';
import AuthoringBusyOverlay from '../components/quiz/AuthoringBusyOverlay';
import { useAuthoringBusy } from '../components/quiz/useAuthoringBusy';
import {
	QUIZ_TAG_COLORS,
	ToggleChip,
	QuestionOrderControls,
	QuestionTypeFlagToggles
} from '../components/quiz/quizAuthoringUi';
import { QuizSettingsFields, QuizSettingsPanel } from '../components/quiz/QuizSettingsModal';
import { useQuizAiProposal } from '../components/quiz/useQuizAiProposal';
import QuizAiInstructionModal from '../components/quiz/QuizAiInstructionModal';
import QuizAiReviewBar, { QuizAiChangeControls } from '../components/quiz/QuizAiReviewBar';
import { reviewCardClassName } from '../components/quiz/quizAiDiff';
import { useQuizJsonDraft } from '../components/quiz/useQuizJsonDraft';

const QuizJsonEditor = lazy(() => import('../components/quiz/QuizJsonEditor'));

const colors = QUIZ_TAG_COLORS;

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

function getDefaultQuestion(id, randomChoices = false, sectionKey = null) {
	return {
		id,
		title: '',
		choices: ['', '', '', ''],
		choiceImages: [null, null, null, null],
		choiceImagePreviews: [null, null, null, null],
		choiceImageUrls: ['', '', '', ''],
		correctAnswerIndex: 0,
		mathematical: false,
		identification: false,
		sequence: false,
		sequenceMode: 'gap',
		sequenceOrderMatters: true,
		sequenceItems: [],
		chessPuzzle: false,
		chessSpec: { fen: '', orientation: 'white', solution_uci: [], arrows: [] },
		codeQuiz: false,
		codeSpec: { language: 'plaintext', solution: '' },
		diagramQuiz: false,
		diagramSpec: {
			format: 'auto',
			starter_code: '',
			expected_code: '',
			expected_graph: { format: 'unknown', nodes: [], edges: [] }
		},
		randomChoices,
		hasChoiceImages: false,
		showChoiceImages: false,
		question_image: null,
		question_image_preview: null,
		question_image_url: '',
		explanation: '',
		workedSolution: '',
		sourceCitation: '',
		sectionKey,
		perQuestionTimeSeconds: null
	};
}

export default function EditQuizPage() {
	const navigate = useNavigate();
	const { id } = useParams();

	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [randomQuestionOrder, setRandomQuestionOrder] = useState(false);
	const [randomQuestionChoices, setRandomQuestionChoices] = useState(false);
	const [quizType, setQuizType] = useState('list');
	const [perQuestionTimerEnabled, setPerQuestionTimerEnabled] = useState(false);
	const [perQuestionTimeSeconds, setPerQuestionTimeSeconds] = useState(PER_QUESTION_TIMER_DEFAULT);
	const [answerSuggestionsEnabled, setAnswerSuggestionsEnabled] = useState(true);
	const [quizTitle, setQuizTitle] = useState('');
	const [selectedColor, setSelectedColor] = useState(colors[0].hex);
	const [quizImage, setQuizImage] = useState(null);
	const [quizImagePreview, setQuizImagePreview] = useState(null);
	const [quizImageUrl, setQuizImageUrl] = useState('');
	const [originalQuizImage, setOriginalQuizImage] = useState(null);
	const [questions, setQuestions] = useState([]);
	const [sections, setSections] = useState([]);
	const sectionsRef = useRef(sections);
	useEffect(() => {
		sectionsRef.current = sections;
	}, [sections]);
	const { isAnswerVisible, pin, cardProps } = usePinnedQuestions();
	const [isPublic, setIsPublic] = useState(false);
	const [imagePreview, setImagePreview] = useState(null);
	const [reviseOpen, setReviseOpen] = useState(false);
	const [jsonView, setJsonView] = useState(false);
	const [jsonAllSections, setJsonAllSections] = useState(true);
	const [expandAll, setExpandAll] = useState(true);

	const getDraft = useCallback(
		() => ({
			questions,
			sections,
			quizTitle,
			randomChoices: randomQuestionChoices
		}),
		[questions, sections, quizTitle, randomQuestionChoices]
	);

	const aiProposal = useQuizAiProposal({
		getDraft,
		onCommit: ({ questions: nextQuestions, sections: nextSections }) => {
			setQuestions(nextQuestions);
			setSections(nextSections);
		},
		onQuizTitle: (title) => {
			if (title?.trim()) setQuizTitle(title.trim());
		}
	});

	const reviewing = aiProposal.isReviewing;
	const authoringQuestions = reviewing ? aiProposal.displayQuestions || [] : questions;
	const authoringSections = reviewing ? aiProposal.displaySections || [] : sections;

	const sectionGroups = useMemo(
		() => questionsGroupedBySection(authoringQuestions, authoringSections),
		[authoringQuestions, authoringSections]
	);
	const moveStateByQuestionId = useMemo(
		() => buildQuestionAuthoringMoveStates(authoringQuestions, authoringSections),
		[authoringQuestions, authoringSections]
	);
	const questionIndexById = useMemo(
		() => new Map(authoringQuestions.map((question, index) => [question.id, index])),
		[authoringQuestions]
	);
	const sectionLayoutAvailable = canUseSectionQuestionLayout(authoringSections);
	const [questionLayout, setQuestionLayout] = useQuestionDisplayLayout();
	const [viewBusyLabel, runViewBusy] = useAuthoringBusy();
	const [loadedQuestionPages, setLoadedQuestionPages] = useState(1);
	const pendingRevealQuestionIdRef = useRef(null);
	const effectiveQuestionLayout =
		questionLayout === QUESTION_LAYOUT_SECTION && sectionLayoutAvailable
			? QUESTION_LAYOUT_SECTION
			: QUESTION_LAYOUT_SCROLL;
	const [sectionPage, setSectionPage, setActiveSectionKey] = useSectionPageIndex(sectionGroups, {
		storageKey: quizActiveSectionStorageKey(id)
	});
	const activeJsonSectionGroup =
		authoringSections.length > 0 ? sectionGroups[sectionPage] ?? sectionGroups[0] : null;
	const activeJsonSection = activeJsonSectionGroup?.section || null;
	const jsonSectionKey =
		!jsonAllSections && activeJsonSection?.clientKey ? activeJsonSection.clientKey : null;

	const quizJsonMeta = useMemo(
		() => ({
			title: quizTitle,
			tagColor: selectedColor,
			coverImageUrl: quizImageUrl,
			flashcardQuiz: quizType === 'flashcard',
			randomQuestionOrder,
			perQuestionTimerEnabled,
			perQuestionTimeSeconds,
			answerSuggestionsEnabled
		}),
		[
			quizTitle,
			selectedColor,
			quizImageUrl,
			quizType,
			randomQuestionOrder,
			perQuestionTimerEnabled,
			perQuestionTimeSeconds,
			answerSuggestionsEnabled
		]
	);
	const quizJson = useQuizJsonDraft({
		questions,
		sections,
		setQuestions,
		setSections,
		quizMeta: quizJsonMeta,
		persistIds: true,
		disabled: reviewing,
		sectionKey: jsonSectionKey,
		active: jsonView
	});
	const allQuestionsLayout = effectiveQuestionLayout === QUESTION_LAYOUT_SCROLL;
	const loadedSectionGroups = useMemo(
		() =>
			allQuestionsLayout
				? sliceAuthoringGroups(sectionGroups, loadedQuestionPages)
				: { groups: [], loadedPages: 0, total: 0, totalPages: 1, visible: 0, hasMore: false },
		[allQuestionsLayout, sectionGroups, loadedQuestionPages]
	);
	const visibleSectionGroups = allQuestionsLayout
		? loadedSectionGroups.groups
		: sectionGroups[sectionPage]
			? [{ ...sectionGroups[sectionPage], isFirstSlice: true, isLastSlice: true }]
			: [];

	useEffect(() => {
		const questionId = pendingRevealQuestionIdRef.current;
		if (questionId == null) return;
		if (allQuestionsLayout) {
			const page = findAuthoringQuestionPage(
				sectionGroups,
				questionId,
				AUTHORING_QUESTIONS_PER_PAGE
			);
			if (page == null) {
				pendingRevealQuestionIdRef.current = null;
				return;
			}
			if (page >= loadedSectionGroups.loadedPages) {
				setLoadedQuestionPages(page + 1);
				return;
			}
		}
		pendingRevealQuestionIdRef.current = null;
		requestAnimationFrame(() =>
			requestAnimationFrame(() => scrollAuthoringQuestionIntoView(questionId))
		);
	}, [sectionGroups, allQuestionsLayout, loadedSectionGroups.loadedPages]);

	const loadMoreQuestions = () => {
		if (!loadedSectionGroups.hasMore) return;
		runViewBusy('Loading more questions…', () => {
			setLoadedQuestionPages((count) => count + 1);
		});
	};

	const switchQuestionLayout = (nextLayout) => {
		if (nextLayout === questionLayout) return;
		runViewBusy(
			nextLayout === QUESTION_LAYOUT_SECTION ? 'Loading section view…' : 'Loading all questions…',
			() => setQuestionLayout(nextLayout)
		);
	};

	const switchSectionPage = (nextPage, { json = false } = {}) => {
		if (!json && nextPage === sectionPage) return;
		runViewBusy(json ? 'Loading section JSON…' : 'Loading section…', () => {
			if (json) setJsonAllSections(false);
			setSectionPage(nextPage);
		});
	};

	const showAllJsonSections = () => {
		if (jsonAllSections) return;
		runViewBusy('Loading all sections JSON…', () => setJsonAllSections(true));
	};

	const openImagePreview = (src, title = 'Image preview') => {
		if (!src) return;
		setImagePreview({ src: resolveQuizImageSrc(src) || src, title });
	};

	const closeImagePreview = () => setImagePreview(null);

	useEffect(() => {
		const loadQuizData = async () => {
			try {
				setLoading(true);
				const response = await api.get(`/quizzes/quiz/${id}/`);
				const quizData = response.data.data || response.data;
				const questionsData = response.data.questions || quizData.questions || [];

				setQuizTitle(quizData.quiz_title);
				setSelectedColor(quizData.tag_color);
				setRandomQuestionOrder(!!quizData.random_question_order);
				setIsPublic(!!quizData.public);
				setQuizType(quizData.flashcard_quiz ? 'flashcard' : 'list');
				setPerQuestionTimerEnabled(!!quizData.per_question_timer_enabled);
				setPerQuestionTimeSeconds(
					clampPerQuestionSeconds(quizData.per_question_time_seconds, PER_QUESTION_TIMER_DEFAULT)
				);
				setAnswerSuggestionsEnabled(quizData.answer_suggestions_enabled !== false);
				setOriginalQuizImage(quizData.quiz_image);
				const coverUrl = quizData.quiz_image_url || '';
				const coverDisplay = quizData.quiz_image || coverUrl;
				setQuizImageUrl(
					isExternalOrStaticImageUrl(coverUrl)
						? coverUrl
						: isExternalOrStaticImageUrl(coverDisplay)
							? coverDisplay
							: ''
				);
				setQuizImagePreview(resolveQuizImageSrc(coverDisplay) || coverDisplay);

				const loadedSections = normalizeQuizSections(quizData);
				setSections(loadedSections);

				const orderedQuestions = sortQuestionsBySectionOrder(questionsData, loadedSections);

				const transformedQuestions = orderedQuestions.map((question, index) =>
					authoringQuestionFromApi(question, index, loadedSections)
				);

				setQuestions(stampAuthoringSectionKeys(transformedQuestions, loadedSections));
				setRandomQuestionChoices(transformedQuestions.some((q) => q.randomChoices));
				setLoadedQuestionPages(1);
				pendingRevealQuestionIdRef.current = null;
				setLoading(false);
			} catch {
				setLoading(false);
				toast.error('Could not load quiz.');
				navigate('/quizzes');
			}
		};
		loadQuizData();
	}, [id, navigate]);

	const handleQuestionChange = (qid, next) => {
		setQuestions((qs) => qs.map((q) => (q.id === qid ? next : q)));
	};

	const handleInputChange = (qid, field, value) => {
		setQuestions((qs) =>
			qs.map((q) => (q.id === qid ? updateAuthoringQuestionField(q, field, value) : q))
		);
	};

	const toggleChoiceImages = (questionId) => {
		setQuestions((qs) =>
			qs.map((q) => (q.id === questionId ? toggleAuthoringChoiceImages(q) : q))
		);
	};

	const removeQuestion = (qid) => {
		setQuestions((qs) => qs.filter((q) => q.id !== qid));
	};

	const duplicateQuestion = (qid) => {
		setQuestions((qs) => {
			const idx = qs.findIndex((q) => q.id === qid);
			if (idx < 0) return qs;
			const copy = duplicateAuthoringQuestion(qs[idx]);
			const next = [...qs];
			next.splice(idx + 1, 0, copy);
			pendingRevealQuestionIdRef.current = copy.id;
			return next;
		});
	};

	const removeChoice = (qid, index) => {
		setQuestions((qs) =>
			qs.map((q) => (q.id === qid ? removeAuthoringChoice(q, index) : q))
		);
	};

	const addChoice = (qid) => {
		setQuestions((qs) => qs.map((q) => (q.id === qid ? addAuthoringChoice(q) : q)));
	};

	const handleChoicesChange = (qid, index, value) => {
		setQuestions((qs) =>
			qs.map((q) => (q.id === qid ? updateAuthoringChoice(q, index, value) : q))
		);
	};

	const addQuestion = (sectionKey = null) => {
		const key =
			sectionKey ?? (sections.length > 0 ? sections[sections.length - 1].clientKey : null);
		const question = getDefaultQuestion(
			createQuestionClientId(),
			randomQuestionChoices,
			key
		);
		setQuestions((qs) => [...qs, question]);
		pendingRevealQuestionIdRef.current = question.id;
	};

	const addSection = () => {
		const next = createSection({
			title: `Section ${sections.length + 1}`,
			order: sections.length
		});
		setSections((prev) => {
			if (prev.length === 0) {
				setQuestions((qs) => qs.map((q) => ({ ...q, sectionKey: next.clientKey })));
			}
			return [...prev, next];
		});
		setActiveSectionKey(next.clientKey);
		if (allQuestionsLayout) setLoadedQuestionPages(loadedSectionGroups.totalPages);
	};

	const updateSectionTitle = (clientKey, title) => {
		setSections((prev) => prev.map((s) => (s.clientKey === clientKey ? { ...s, title } : s)));
	};

	const removeSection = (clientKey) => {
		const remaining = sections.filter((s) => s.clientKey !== clientKey);
		setSections(remaining);
		const fallback = remaining[0]?.clientKey ?? null;
		setQuestions((qs) =>
			qs.map((q) => (q.sectionKey === clientKey ? { ...q, sectionKey: fallback } : q))
		);
	};

	const moveSection = (clientKey, direction) => {
		setSections((prev) => {
			const idx = prev.findIndex((s) => s.clientKey === clientKey);
			if (idx < 0) return prev;
			const swapWith = idx + direction;
			if (swapWith < 0 || swapWith >= prev.length) return prev;
			const next = [...prev];
			[next[idx], next[swapWith]] = [next[swapWith], next[idx]];
			return next.map((s, order) => ({ ...s, order }));
		});
	};

	const moveQuestionInSection = (questionId, direction) => {
		setQuestions((qs) => moveQuestionWithinSection(qs, sectionsRef.current, questionId, direction));
		pendingRevealQuestionIdRef.current = questionId;
	};

	const moveQuestionToEdge = (questionId, edge) => {
		setQuestions((qs) => moveQuestionToSectionEdge(qs, sectionsRef.current, questionId, edge));
		pendingRevealQuestionIdRef.current = questionId;
	};

	const transferQuestion = (questionId, direction) => {
		setQuestions((qs) => {
			const { questions: next, targetKey } = transferQuestionToAdjacentSection(
				qs,
				sectionsRef.current,
				questionId,
				direction
			);
			if (targetKey) setActiveSectionKey(targetKey);
			pendingRevealQuestionIdRef.current = questionId;
			return next;
		});
	};

	const handleQuizImageUpload = (event) => {
		const file = event.target.files[0];
		if (file) {
			setQuizImage(file);
			setQuizImageUrl('');
			const reader = new FileReader();
			reader.onload = (e) => setQuizImagePreview(e.target.result);
			reader.readAsDataURL(file);
		}
	};

	const setQuizCoverUrl = (url) => {
		const trimmed = String(url || '').trim();
		setQuizImageUrl(trimmed);
		setQuizImage(null);
		setOriginalQuizImage(null);
		setQuizImagePreview(resolveQuizImageSrc(trimmed) || trimmed || null);
	};

	const clearQuizImage = () => {
		setQuizImage(null);
		setQuizImagePreview(null);
		setQuizImageUrl('');
		setOriginalQuizImage(null);
	};

	const fileToBase64 = (file) =>
		new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.readAsDataURL(file);
			reader.onload = () => resolve(reader.result);
			reader.onerror = reject;
		});

	/** Keep URL strings as URLs; only convert Files / data URLs for upload fields. */
	const toSaveableImage = async (value) => {
		if (!value) return null;
		if (typeof value === 'string') {
			if (value.startsWith('data:image')) return value;
			if (isExternalOrStaticImageUrl(value)) return null;
			return null;
		}
		return fileToBase64(value);
	};

	const resolveStoredUrl = (fileOrNull, urlField, preview) => {
		if (urlField) return urlField;
		if (isExternalOrStaticImageUrl(preview)) return preview;
		return '';
	};

	const handleUpdateQuiz = async (e) => {
		e?.preventDefault?.();
		if (perQuestionTimerEnabled) {
			const timerError = getPerQuestionTimerError(perQuestionTimeSeconds);
			if (timerError) {
				toast.error(timerError);
				return;
			}
			const overrideError = questions
				.map((q) => getPerQuestionTimerError(q.perQuestionTimeSeconds, { allowEmpty: true }))
				.find(Boolean);
			if (overrideError) {
				toast.error(overrideError);
				return;
			}
		}
		try {
			setSaving(true);
			const quizData = {
				quiz_title: quizTitle,
				public: isPublic,
				random_question_order: randomQuestionOrder,
				tag_color: selectedColor,
				flashcard_quiz: quizType === 'flashcard',
				per_question_timer_enabled: perQuestionTimerEnabled,
				per_question_time_seconds:
					parsePerQuestionSeconds(perQuestionTimeSeconds) ?? PER_QUESTION_TIMER_DEFAULT,
				answer_suggestions_enabled: answerSuggestionsEnabled,
				sections: sections.map((section, si) => ({
					...(section.id ? { id: section.id } : {}),
					title: section.title || `Section ${si + 1}`,
					order: section.order ?? si
				}))
			};

			if (quizImage) {
				quizData.quiz_image = await toSaveableImage(quizImage);
				quizData.quiz_image_url = '';
			} else if (quizImageUrl) {
				quizData.quiz_image = null;
				quizData.quiz_image_url = quizImageUrl;
			} else if (originalQuizImage || quizImagePreview) {
				const asUrl = resolveStoredUrl(null, '', originalQuizImage || quizImagePreview);
				if (asUrl) {
					quizData.quiz_image = null;
					quizData.quiz_image_url = asUrl;
				} else {
					quizData.quiz_image = await toSaveableImage(originalQuizImage || quizImagePreview);
					quizData.quiz_image_url = '';
				}
			} else {
				quizData.quiz_image = null;
				quizData.quiz_image_url = '';
			}

			const sectionsForSave = sectionsRef.current;
			const questionsForSave = flattenGroupedQuestions(
				questionsGroupedBySection(
					stampAuthoringSectionKeys(questions, sectionsForSave),
					sectionsForSave
				)
			);

			quizData.questions = await Promise.all(
				questionsForSave.map(async (question, qi) => {
					const qData = await authoringQuestionToApi(question, {
						order: qi,
						includeOrder: true,
						perQuestionTimerEnabled
					});
					if (sectionsForSave.length > 0) {
						const sectionIndex = resolveAuthoringSectionIndex(question, sectionsForSave);
						if (sectionIndex != null) {
							qData.section_index = sectionIndex;
							const sec = sectionsForSave[sectionIndex];
							if (sec.id) qData.section = sec.id;
						}
					}
					return qData;
				})
			);

			const response = await api.put(`/quizzes/quiz/${id}/`, quizData);
			if (response.status === 200) {
				await invalidateQuizQueries();
				toast.success('Quiz updated!');
				navigate(`/quizzes/${id}`);
			}
		} catch (error) {
			const data = error?.response?.data;
			const detail =
				(typeof data?.detail === 'string' && data.detail) ||
				(typeof data?.error === 'string' && data.error) ||
				(typeof data === 'string' ? data : firstNestedError(data));
			toast.error(detail || 'Failed to update quiz.');
			console.error('Quiz update failed', data || error);
		} finally {
			setSaving(false);
		}
	};

	if (loading) return <LoadingScreen />;

	return (
		<div
			className={cn('pb-20', reviewing ? 'lg:pb-24' : 'lg:pb-0')}
			aria-busy={viewBusyLabel ? true : undefined}
		>
			<PageHeader
				title="Edit Quiz"
				icon={Pencil}
				description={`${authoringQuestions.length} question${authoringQuestions.length === 1 ? '' : 's'}${
					quizTitle ? ` · ${quizTitle}` : ''
				}${reviewing ? ' · reviewing AI' : ''}`}
				actions={
					<div className="flex items-center gap-1.5 sm:gap-2">
						<Button
							variant="ghost"
							size="icon"
							className="cursor-pointer"
							aria-label="Back to quiz"
							title="Back"
							onClick={() => navigate(`/quizzes/${id}`)}
						>
							<ArrowLeft size={16} />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							className="cursor-pointer"
							aria-label="Edit quiz with AI"
							title="Edit quiz with AI"
							disabled={reviewing || aiProposal.isLoading}
							onClick={() => setReviseOpen(true)}
						>
							<WandSparkles size={16} />
						</Button>
						<Button
							size="sm"
							className="cursor-pointer"
							loading={saving}
							disabled={reviewing}
							title={reviewing ? 'Accept or reject AI changes first' : undefined}
							onClick={handleUpdateQuiz}
						>
							<Save size={14} /> Save
						</Button>
					</div>
				}
			/>

			<QuizSettingsPanel className="mb-6">
				<QuizSettingsFields
					quizTitle={quizTitle}
					onQuizTitleChange={setQuizTitle}
					quizImagePreview={quizImagePreview}
					quizImageUrl={quizImageUrl}
					onQuizImageUpload={handleQuizImageUpload}
					onQuizCoverUrlChange={setQuizCoverUrl}
					onClearQuizImage={clearQuizImage}
					quizType={quizType}
					onQuizTypeChange={setQuizType}
					randomQuestionOrder={randomQuestionOrder}
					onRandomQuestionOrderChange={setRandomQuestionOrder}
					randomQuestionChoices={randomQuestionChoices}
					onRandomQuestionChoicesChange={(next) => {
						setRandomQuestionChoices(next);
						setQuestions((qs) => qs.map((q) => ({ ...q, randomChoices: next })));
					}}
					perQuestionTimerEnabled={perQuestionTimerEnabled}
					onPerQuestionTimerEnabledChange={setPerQuestionTimerEnabled}
					perQuestionTimeSeconds={perQuestionTimeSeconds}
					onPerQuestionTimeSecondsChange={setPerQuestionTimeSeconds}
					answerSuggestionsEnabled={answerSuggestionsEnabled}
					onAnswerSuggestionsEnabledChange={setAnswerSuggestionsEnabled}
					selectedColor={selectedColor}
					onSelectedColorChange={setSelectedColor}
					disabled={reviewing}
				/>
			</QuizSettingsPanel>

			<div className="flex min-w-0 flex-col gap-3">
				<div className="flex flex-wrap items-center gap-2">
					{!jsonView && (
						<Button
							type="button"
							variant="secondary"
							size="sm"
							disabled={reviewing}
							onClick={addSection}
						>
							<Plus size={14} /> Add section
						</Button>
					)}
					{!jsonView && authoringSections.length > 0 && (
						<p className="text-muted text-xs">Questions must belong to a section.</p>
					)}
					<div className={cn('flex flex-wrap items-center gap-1.5', jsonView ? '' : 'ml-auto')}>
						<ToggleChip active={!jsonView} onClick={() => setJsonView(false)}>
							Form
						</ToggleChip>
						<ToggleChip active={jsonView} onClick={() => setJsonView(true)}>
							JSON
						</ToggleChip>
						{!jsonView && (
							<ToggleChip active={expandAll} onClick={() => setExpandAll((v) => !v)}>
								{expandAll ? 'Collapse all' : 'Expand all'}
							</ToggleChip>
						)}
					</div>
					{!jsonView && sectionLayoutAvailable && (
						<QuestionDisplayLayoutToggle
							layout={questionLayout}
							onLayoutChange={switchQuestionLayout}
						/>
					)}
				</div>

				{jsonView ? (
					<>
						{authoringSections.length > 0 && (
							<SectionQuestionNavigator
								groups={sectionGroups}
								sectionPage={sectionPage}
								onSectionPageChange={(next) => switchSectionPage(next, { json: true })}
								showAllOption
								allActive={jsonAllSections}
								onAllSelect={showAllJsonSections}
								className="mb-3"
							/>
						)}
						<Suspense
							fallback={<Card className="text-muted p-5 text-sm">Loading JSON editor…</Card>}
						>
							<QuizJsonEditor
								jsonText={quizJson.jsonText}
								diagnostics={quizJson.diagnostics}
								disabled={reviewing}
								persistIds
								scopeTitle={
									jsonSectionKey
										? activeJsonSection?.title || 'Untitled section'
										: null
								}
								onChange={quizJson.applyJsonText}
								onFocus={quizJson.onJsonFocus}
								onBlur={quizJson.onJsonBlur}
								onFormat={quizJson.formatFromForm}
								onCopy={quizJson.copyJson}
								onDownload={quizJson.downloadJson}
							/>
						</Suspense>
					</>
				) : (
					<>
						{effectiveQuestionLayout === QUESTION_LAYOUT_SECTION && sectionLayoutAvailable && (
							<SectionQuestionNavigator
								groups={sectionGroups}
								sectionPage={sectionPage}
								onSectionPageChange={(next) => switchSectionPage(next)}
							/>
						)}

						{visibleSectionGroups.map(
							({ section, questions: groupQuestions, isLastSlice = true }) => (
							<div key={section?.clientKey || 'ungrouped'} className="space-y-3">
								{section && (
									<div
										className={cn(
											'border-line bg-surface-2 flex flex-wrap items-center gap-2 rounded-md border px-3 py-2',
											reviewCardClassName(aiProposal.metaFor(section.clientKey)),
											section._reviewKind === 'removed' && 'line-through opacity-60'
										)}
									>
										<Input
											value={section.title}
											onChange={(e) => updateSectionTitle(section.clientKey, e.target.value)}
											placeholder="Section title"
											className="min-w-[10rem] flex-1 py-1.5"
											disabled={reviewing}
										/>
										{reviewing ? (
											<QuizAiChangeControls
												meta={aiProposal.metaFor(section.clientKey)}
												onAccept={() => aiProposal.accept(String(section.clientKey))}
												onReject={() => aiProposal.reject(String(section.clientKey))}
											/>
										) : (
											<>
												<Button
													type="button"
													variant="ghost"
													size="icon"
													onClick={() => moveSection(section.clientKey, -1)}
													aria-label="Move section up"
													title="Move section up"
												>
													<ChevronUp size={15} />
												</Button>
												<Button
													type="button"
													variant="ghost"
													size="icon"
													onClick={() => moveSection(section.clientKey, 1)}
													aria-label="Move section down"
													title="Move section down"
												>
													<ChevronDown size={15} />
												</Button>
												<Button
													type="button"
													variant="ghost"
													size="icon"
													onClick={() => removeSection(section.clientKey)}
													aria-label="Remove section"
												>
													<X size={15} />
												</Button>
											</>
										)}
									</div>
								)}
								<div className="space-y-3">
									{groupQuestions.map((question) => {
										const index = questionIndexById.get(question.id) ?? 0;
										const reviewMeta = aiProposal.metaFor(question.id);
										const isRemoved = question._reviewKind === 'removed';
										const answerSummary = question.diagramQuiz
											? 'Diagram code answer'
											: question.codeQuiz
											? 'Code answer'
											: question.sequence
												? `${question.sequenceItems?.length || 0} sequence items`
												: question.chessPuzzle
													? 'Chess puzzle line'
													: question.identification
														? 'Short answer'
														: `${question.choices?.length || 0} choices`;
										return (
											<Card
												key={question.id}
												id={questionAuthoringCardId(question.id)}
												{...cardProps(question.id)}
												className={cn(
													QUESTION_CARD_GROUP_CLASS,
													QUESTION_CARD_HOVER_CLASS,
													'overflow-hidden',
													reviewCardClassName(reviewMeta)
												)}
											>
												<CardHeader
													className="px-4 py-3"
													title={`Q${index + 1}`}
													action={
														<div className="flex items-center gap-1.5">
															{reviewing ? (
																<QuizAiChangeControls
																	meta={reviewMeta}
																	onAccept={() => aiProposal.accept(String(question.id))}
																	onReject={() => aiProposal.reject(String(question.id))}
																/>
															) : (
																<>
																	<QuestionHeaderActions>
																	<QuestionOrderControls
																		{...(moveStateByQuestionId.get(question.id) || {})}
																		showTransfer={sections.length >= 2}
																		onMoveToStart={() => moveQuestionToEdge(question.id, 'start')}
																		onMoveUp={() => moveQuestionInSection(question.id, -1)}
																		onMoveDown={() => moveQuestionInSection(question.id, 1)}
																		onMoveToEnd={() => moveQuestionToEdge(question.id, 'end')}
																		onTransferPrev={() => transferQuestion(question.id, -1)}
																		onTransferNext={() => transferQuestion(question.id, 1)}
																	/>
																	<QuestionTypeFlagToggles
																		question={question}
																		onToggle={(field, value) =>
																			handleInputChange(question.id, field, value)
																		}
																		onToggleImages={() => toggleChoiceImages(question.id)}
																	/>
																	<Button
																		variant="ghost"
																		size="icon"
																		className="cursor-pointer"
																		aria-label={`Duplicate question ${index + 1}`}
																		title="Duplicate question"
																		onClick={() => duplicateQuestion(question.id)}
																	>
																		<Copy size={15} />
																	</Button>
																	<Button
																		variant="ghost"
																		size="icon"
																		className="cursor-pointer"
																		aria-label={`Remove question ${index + 1}`}
																		onClick={() => removeQuestion(question.id)}
																	>
																		<X size={15} />
																	</Button>
																	</QuestionHeaderActions>
																</>
															)}
														</div>
													}
												/>
												<CardBody
													className={cn('space-y-3 px-4 pb-4', isRemoved && 'pointer-events-none')}
												>
													{question._priorTitle && question._reviewKind === 'modified' && (
														<p className="text-muted text-[0.65rem]">Was: {question._priorTitle}</p>
													)}
													<QuestionEditorPromptFields
														question={question}
														disabled={reviewing}
														hideImage={isRemoved}
														strikeTitle={isRemoved}
														onFieldChange={(field, value) => handleInputChange(question.id, field, value)}
														onQuestionChange={(next) => handleQuestionChange(question.id, next)}
														onPreview={openImagePreview}
													/>
													<QuestionFaces
														showBoth={expandAll}
														showAnswer={reviewing || isAnswerVisible(question.id)}
														questionFace={
															<p className="text-muted text-xs">
																{answerSummary}
															</p>
														}
														answerFace={
															<div className="space-y-3" data-question-face="answer">
																{!isRemoved && (
																	<QuestionEditorAnswerFields
																		question={question}
																		disabled={reviewing}
																		onFieldChange={(field, value) => handleInputChange(question.id, field, value)}
																		onChoicesChange={(index, value) => handleChoicesChange(question.id, index, value)}
																		onAddChoice={() => addChoice(question.id)}
																		onRemoveChoice={(index) => removeChoice(question.id, index)}
																		onQuestionChange={(next) => handleQuestionChange(question.id, next)}
																		onPreview={openImagePreview}
																		perQuestionTimerEnabled={perQuestionTimerEnabled}
																		quizDefaultSeconds={perQuestionTimeSeconds}
																		onTeachingOpen={() => pin(question.id)}
																		hideErrors={true}
																	/>
																)}
															</div>
														}
													/>
												</CardBody>
											</Card>
										);
									})}
								</div>
								{section && !reviewing && isLastSlice && (
									<Button
										type="button"
										variant="ghost"
										size="sm"
										className="w-full"
										onClick={() => addQuestion(section.clientKey)}
									>
										<Plus size={14} /> Add question to section
									</Button>
								)}
							</div>
						)
						)}

						{authoringSections.length === 0 && !reviewing && (
							<Button
								variant="secondary"
								size="sm"
								className="w-full cursor-pointer"
								onClick={() => addQuestion()}
							>
								<Plus size={14} /> Add question
							</Button>
						)}
						{allQuestionsLayout &&
							loadedSectionGroups.total > AUTHORING_QUESTIONS_PER_PAGE && (
								<div className="border-line mt-6 flex flex-col items-center gap-3 border-t pt-4">
									<p className="text-muted text-sm" role="status" aria-live="polite">
										Showing {loadedSectionGroups.visible} of {loadedSectionGroups.total}{' '}
										questions
									</p>
									{loadedSectionGroups.hasMore && (
										<Button
											type="button"
											variant="secondary"
											size="sm"
											className="min-w-24 cursor-pointer"
											onClick={loadMoreQuestions}
										>
											More
										</Button>
									)}
								</div>
							)}
					</>
				)}
			</div>

			{!reviewing && (
				<div className="border-line bg-bg/95 fixed inset-x-0 bottom-0 z-20 border-t p-3 backdrop-blur lg:hidden">
					<Button className="w-full cursor-pointer" loading={saving} onClick={handleUpdateQuiz}>
						Save changes
					</Button>
				</div>
			)}

			{reviewing && (
				<QuizAiReviewBar
					summaryLabel={aiProposal.summaryLabel}
					instruction={aiProposal.instruction}
					pendingCount={aiProposal.pendingCount}
					onAcceptAll={aiProposal.acceptAll}
					onRejectAll={aiProposal.rejectAll}
					onDone={aiProposal.done}
				/>
			)}

			<QuizAiInstructionModal
				open={reviseOpen}
				onClose={() => setReviseOpen(false)}
				loading={aiProposal.isLoading}
				onSubmit={(instruction, model) => aiProposal.runRevise(instruction, model)}
			/>

			<Modal
				open={!!imagePreview}
				onClose={closeImagePreview}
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

			<AuthoringBusyOverlay label={viewBusyLabel} />
			<MoveToTopButton
				className={reviewing ? 'max-lg:bottom-32 lg:bottom-24' : 'max-lg:bottom-20'}
			/>
		</div>
	);
}
