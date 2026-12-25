import { useState, useRef, useEffect, useCallback, useMemo, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import {
	Check,
	ChevronDown,
	ChevronUp,
	Plus,
	X,
	Copy,
	Import,
	ListChecks,
	ListOrdered,
	Sparkles,
	FileUp,
	WandSparkles,
	LayoutTemplate,
	ScanLine,
	Minimize2,
	Maximize2,
	CircleDot,
	LayoutList,
	Scale,
	Type
} from 'lucide-react';

import { api } from '../lib/api';
import { cn } from '../lib/format';
import { resolveQuizImageSrc } from '../lib/quizImages';
import { invalidateQuizQueries } from '../lib/resources';
import {
	QUIZ_IMAGE_QUESTION_BUDGET_OPTIONS,
	QUIZ_IMAGE_SCAN_FIELDS,
	QUIZ_IMAGE_SCAN_JSON_SCHEMA,
	QUIZ_IMAGE_TYPE_MIX_OPTIONS,
	buildQuizImageScanPrompt,
	mergeQuizImageDrafts,
	normalizeQuizImageRecords,
	validateQuizImageDraft
} from '../lib/quizImageToData';
import { toast } from '../stores/toastStore';
import { ImageToDataPipeline } from '../components/imageToData/ImageToDataPipeline';
import { PageHeader } from '../components/layout/PageHeader';
import {
	Badge,
	Button,
	Card,
	CardBody,
	CardHeader,
	IconChoice,
	Input,
	Modal,
	MoveToTopButton,
	Select,
	Textarea
} from '../components/ui';
import MathInput from '../components/quiz/MathInput';
import {
	QuestionFaces,
	QuestionHeaderActions,
	QUESTION_CARD_GROUP_CLASS,
	QUESTION_CARD_HOVER_CLASS,
	TeachingContentDisclosure,
	isMcqQuestion,
	usePinnedQuestions
} from '../components/quiz/QuestionReveal';
import SequenceItemEditor from '../components/quiz/SequenceItemEditor';
import WrappingTextInput from '../components/quiz/WrappingTextInput';
import ChessSpecEditor from '../components/quiz/ChessSpecEditor';
import CodeSpecEditor from '../components/quiz/CodeSpecEditor';
import DiagramSpecEditor from '../components/quiz/DiagramSpecEditor';
import {
	canUseSectionQuestionLayout,
	createSection,
	createQuestionClientId,
	flattenGroupedQuestions,
	questionsGroupedBySection,
	resolveAuthoringSectionIndex,
	stampAuthoringSectionKeys,
	transferQuestionToAdjacentSection,
	buildQuestionAuthoringMoveStates,
	moveQuestionWithinSection,
	moveQuestionToSectionEdge,
	scrollAuthoringQuestionIntoView,
	questionAuthoringCardId,
	PER_QUESTION_TIMER_DEFAULT,
	clampPerQuestionSeconds,
	getPerQuestionTimerError,
	parseOptionalTimerSeconds,
	parsePerQuestionSeconds,
	flagsFromQuestionType,
	authoringSequenceFields,
	authoringChessFields,
	authoringCodeFields,
	authoringDiagramFields,
	defaultSequenceItems,
	duplicateAuthoringQuestion
} from '../components/quiz/quizHelpers';
import {
	QUESTION_LAYOUT_SCROLL,
	QUESTION_LAYOUT_SECTION,
	clearStoredSectionIndex,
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
import { useAuthoringBusy, waitForNextPaint } from '../components/quiz/useAuthoringBusy';
import {
	QUIZ_TAG_COLORS,
	ToggleChip,
	QuestionOrderControls,
	QuestionTypeFlagToggles,
	ImageDropzone,
	ChoiceImageControl,
	QuestionTimerOverrideField
} from '../components/quiz/quizAuthoringUi';
import { QuizSettingsFields, QuizSettingsPanel } from '../components/quiz/QuizSettingsModal';
import { useQuizAiProposal } from '../components/quiz/useQuizAiProposal';
import QuizAiInstructionModal from '../components/quiz/QuizAiInstructionModal';
import QuizAiReviewBar, { QuizAiChangeControls } from '../components/quiz/QuizAiReviewBar';
import { reviewCardClassName } from '../components/quiz/quizAiDiff';
import { mergeParsedIntoDraft, parseQuizJsonText } from '../components/quiz/quizJsonDraft';
import { useQuizJsonDraft } from '../components/quiz/useQuizJsonDraft';

const QuizJsonEditor = lazy(() => import('../components/quiz/QuizJsonEditor'));

const colors = QUIZ_TAG_COLORS;
const AI_TYPE_MIX_OPTIONS = QUIZ_IMAGE_TYPE_MIX_OPTIONS;

const IMAGE_BUDGET_ICONS = {
	minimum: Minimize2,
	default: CircleDot,
	maximum: Maximize2
};

const IMAGE_BUDGET_SHORT_LABELS = {
	minimum: 'Min',
	default: 'Default',
	maximum: 'Max'
};

const IMAGE_MIX_ICONS = {
	all_mc: LayoutList,
	mostly_mc: ListChecks,
	balanced: Scale,
	mostly_identification: Type,
	all_id: Type,
	with_sequence: ListOrdered,
	mostly_sequence: ListOrdered
};

const IMAGE_MIX_SHORT_LABELS = {
	all_mc: 'All MC',
	mostly_mc: 'MC',
	balanced: 'Bal',
	mostly_identification: 'ID',
	all_id: 'All ID',
	with_sequence: '+Seq',
	mostly_sequence: 'Seq'
};

function readFileText(file) {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = (e) => resolve(String(e.target?.result || ''));
		reader.onerror = () => reject(reader.error || new Error('Could not read file.'));
		reader.readAsText(file);
	});
}

/** Mirror backend auto heuristic for timeout/preview (chars ≈ words*5). */
function estimateAutoQuestionCount(topic, referenceMarkdown) {
	const autoMin = 5;
	const autoMax = 200;
	const charsPer = 2500;
	const topicOnly = 10;
	const reference = String(referenceMarkdown || '').trim();
	if (reference) {
		let estimate = Math.max(1, Math.round(reference.length / charsPer));
		const headings = reference
			.split('\n')
			.filter((line) => line.trimStart().startsWith('#')).length;
		estimate += Math.min(8, Math.floor(headings / 3));
		return Math.min(autoMax, Math.max(autoMin, estimate));
	}
	const topicText = String(topic || '').trim();
	if (topicText.length >= 80) return Math.min(autoMax, Math.max(autoMin, topicOnly + 2));
	if (topicText.length <= 12) return Math.min(autoMax, Math.max(autoMin, topicOnly - 2));
	return topicOnly;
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

export default function CreateQuizPage() {
	const navigate = useNavigate();
	const [topic, setTopic] = useState('');
	const [questionNumber, setQuestionNumber] = useState(5);
	const [autoQuestionCount, setAutoQuestionCount] = useState(false);
	const [aiTypeMix, setAiTypeMix] = useState('balanced');
	const [ollamaModels, setOllamaModels] = useState([]);
	const [ollamaModel, setOllamaModel] = useState('');
	const [ollamaMode, setOllamaMode] = useState('local');
	const [modelsLoading, setModelsLoading] = useState(true);
	const [modelsError, setModelsError] = useState('');
	const [creating, setCreating] = useState(false);
	const [generating, setGenerating] = useState(false);
	const [randomQuestionOrder, setRandomQuestionOrder] = useState(false);
	const [randomQuestionChoices, setRandomQuestionChoices] = useState(false);
	const [quizType, setQuizType] = useState('list');
	const [perQuestionTimerEnabled, setPerQuestionTimerEnabled] = useState(false);
	const [perQuestionTimeSeconds, setPerQuestionTimeSeconds] = useState(PER_QUESTION_TIMER_DEFAULT);
	const [answerSuggestionsEnabled, setAnswerSuggestionsEnabled] = useState(true);
	const [quizTitle, setQuizTitle] = useState('Quiz Title');
	const [selectedColor, setSelectedColor] = useState(colors[0].hex);
	const [quizImage, setQuizImage] = useState(null);
	const [quizImagePreview, setQuizImagePreview] = useState(null);
	const [questions, setQuestions] = useState([getDefaultQuestion(1)]);
	const [sections, setSections] = useState([]);
	const sectionsRef = useRef(sections);
	useEffect(() => {
		sectionsRef.current = sections;
	}, [sections]);
	const { isAnswerVisible, pin, cardProps } = usePinnedQuestions();
	const [importError, setImportError] = useState('');
	const [importing, setImporting] = useState(false);
	const fileInputRef = useRef(null);
	const referenceInputRef = useRef(null);
	const [referenceMarkdown, setReferenceMarkdown] = useState('');
	const [referenceMeta, setReferenceMeta] = useState(null);
	const [referenceLoading, setReferenceLoading] = useState(false);
	const [referenceError, setReferenceError] = useState('');
	const [referencePendingFile, setReferencePendingFile] = useState(false);
	const [imagePreview, setImagePreview] = useState(null);
	const [aiOpen, setAiOpen] = useState(false);
	const [imageScanOpen, setImageScanOpen] = useState(false);
	const [imageTypeMix, setImageTypeMix] = useState('balanced');
	const [imageQuestionBudget, setImageQuestionBudget] = useState('default');
	const [reviseOpen, setReviseOpen] = useState(false);
	const [jsonView, setJsonView] = useState(false);
	const [jsonAllSections, setJsonAllSections] = useState(true);
	const [expandAll, setExpandAll] = useState(true);
	const [templatesOpen, setTemplatesOpen] = useState(false);
	const [templates, setTemplates] = useState([]);
	const [templatesLoading, setTemplatesLoading] = useState(false);
	const [templateLoadingSlug, setTemplateLoadingSlug] = useState('');
	const [aiTemplateSlug, setAiTemplateSlug] = useState('');
	const [quizImageUrl, setQuizImageUrl] = useState('');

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
		onQuizTitle: setQuizTitle
	});

	const reviewing = aiProposal.isReviewing;
	const authoringQuestions = reviewing ? aiProposal.displayQuestions || [] : questions;
	const authoringSections = reviewing ? aiProposal.displaySections || [] : sections;
	const [questionLayout, setQuestionLayout] = useQuestionDisplayLayout();
	const [viewBusyLabel, runViewBusy] = useAuthoringBusy();
	const [loadedQuestionPages, setLoadedQuestionPages] = useState(1);
	const pendingRevealQuestionIdRef = useRef(null);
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
	const effectiveQuestionLayout =
		questionLayout === QUESTION_LAYOUT_SECTION && sectionLayoutAvailable
			? QUESTION_LAYOUT_SECTION
			: 'scroll';
	const [sectionPage, setSectionPage, setActiveSectionKey] = useSectionPageIndex(sectionGroups);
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
		persistIds: false,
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
	const busyLabel = importing ? 'Importing quiz…' : viewBusyLabel;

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

	const loadTemplateCatalog = useCallback(async () => {
		setTemplatesLoading(true);
		try {
			const { data } = await api.get('/quizzes/templates/');
			setTemplates(Array.isArray(data?.templates) ? data.templates : []);
		} catch {
			toast.error('Could not load templates.');
			setTemplates([]);
		} finally {
			setTemplatesLoading(false);
		}
	}, []);

	const applyTemplate = async (slug) => {
		if (!slug) return;
		setTemplateLoadingSlug(slug);
		try {
			const { data } = await api.get(`/quizzes/templates/${slug}/`);
			const sectionList = Array.isArray(data.sections) ? data.sections : [];
			const nextSections = sectionList.map((sec, i) =>
				createSection({
					title: sec.title || `Section ${i + 1}`,
					order: sec.order ?? i
				})
			);
			const questionsRaw = Array.isArray(data.questions) ? data.questions : [];
			const mapped = questionsRaw.map((q, idx) => {
				const flags = flagsFromQuestionType(q.question_type);
				const rawChoices = Array.isArray(q.choices) ? q.choices : [];
				const choices = rawChoices.map((c) =>
					typeof c === 'object' && c !== null ? c.text || '' : String(c || '')
				);
				const choiceImageUrls = rawChoices.map((c) =>
					typeof c === 'object' && c !== null ? c.image_url || '' : ''
				);
				while (choices.length < (flags.identification ? 1 : 4)) choices.push('');
				while (choiceImageUrls.length < choices.length) choiceImageUrls.push('');
				const qUrl = q.question_image_url || '';
				const hasChoiceImages = !!q.has_choice_images || choiceImageUrls.some(Boolean);
				const sectionIndex = typeof q.section_index === 'number' ? q.section_index : null;
				return {
					id: idx + 1,
					title: q.title || '',
					choices,
					choiceImages: choices.map(() => null),
					choiceImagePreviews: choiceImageUrls.map((u) => resolveQuizImageSrc(u) || u || null),
					choiceImageUrls,
					correctAnswerIndex:
						typeof q.correct_answer_index === 'number' ? q.correct_answer_index : 0,
					mathematical: flags.mathematical,
					identification: flags.identification,
					...authoringSequenceFields(q, flags),
					...authoringChessFields(q, flags),
					...authoringCodeFields(q, flags),
					...authoringDiagramFields(q, flags),
					randomChoices: !!q.random_choices,
					hasChoiceImages,
					showChoiceImages: hasChoiceImages,
					question_image: null,
					question_image_preview: resolveQuizImageSrc(qUrl) || qUrl || null,
					question_image_url: qUrl,
					explanation: q.explanation || '',
					workedSolution: q.worked_solution || '',
					sourceCitation: q.source_citation || '',
					sectionKey:
						sectionIndex != null && nextSections[sectionIndex]
							? nextSections[sectionIndex].clientKey
							: nextSections[0]?.clientKey || null,
					perQuestionTimeSeconds: parseOptionalTimerSeconds(q.per_question_time_seconds)
				};
			});
			setQuizTitle(data.title || 'Quiz Title');
			if (data.tag_color) setSelectedColor(data.tag_color);
			setPerQuestionTimerEnabled(!!data.per_question_timer_enabled);
			setPerQuestionTimeSeconds(
				clampPerQuestionSeconds(data.per_question_time_seconds, PER_QUESTION_TIMER_DEFAULT)
			);
			setAnswerSuggestionsEnabled(data.answer_suggestions_enabled !== false);
			setQuizImage(null);
			const cover = data.cover_image_url || '';
			setQuizImageUrl(cover);
			setQuizImagePreview(resolveQuizImageSrc(cover) || cover || null);
			setSections(nextSections);
			setQuestions(
				mapped.length
					? mapped
					: [getDefaultQuestion(1, randomQuestionChoices, nextSections[0]?.clientKey || null)]
			);
			setAiTemplateSlug(slug);
			setTemplatesOpen(false);
			toast.success(`Loaded template: ${data.title || slug}`);
		} catch {
			toast.error('Failed to load template.');
		} finally {
			setTemplateLoadingSlug('');
		}
	};

	useEffect(() => {
		let cancelled = false;

		(async () => {
			setModelsLoading(true);
			setModelsError('');
			try {
				const { data } = await api.get('/quizzes/quiz/ollama/models/');
				if (cancelled) return;
				const models = Array.isArray(data?.models) ? data.models : [];
				const mode = data?.mode === 'cloud' ? 'cloud' : 'local';
				setOllamaMode(mode);
				setOllamaModels(models);
				const preferred =
					(data?.default && models.includes(data.default) && data.default) ||
					models[0] ||
					data?.default ||
					'';
				setOllamaModel(preferred);
				if (models.length === 0) {
					setModelsError(
						mode === 'cloud'
							? 'No free-tier Ollama Cloud models available. Check your API key or Settings provider.'
							: 'No Ollama models found. Pull a model locally (e.g. ollama pull llama3.1:8b).'
					);
				}
			} catch (error) {
				if (cancelled) return;
				const message =
					error?.response?.data?.error ||
					(ollamaMode === 'cloud'
						? 'Cannot reach Ollama Cloud. Check your API key in Settings.'
						: 'Cannot reach Ollama to list models. Start Ollama and refresh.');
				setModelsError(message);
				setOllamaModels([]);
				setOllamaModel('');
			} finally {
				if (!cancelled) setModelsLoading(false);
			}
		})();

		return () => {
			cancelled = true;
		};
	}, []);

	const handleImportQuiz = async (event) => {
		const file = event.target.files?.[0];
		setImportError('');
		if (!file) return;
		setImporting(true);
		try {
			await waitForNextPaint();
			const text = await readFileText(file);
			const parsed = parseQuizJsonText(text);
			if (!parsed.ok) {
				setImportError(parsed.diagnostics?.[0]?.message || 'Invalid quiz JSON structure.');
				return;
			}
			const data = parsed.data;
			const title = data.quiz_title || data.title;
			if (!title) {
				setImportError('Invalid quiz JSON structure.');
				return;
			}
			setQuizTitle(title);
			setSelectedColor(data.tag_color || colors[0].hex);
			setQuizType(
				data.quizType ||
					(data.flashcard_quiz === true || data.flashcard_quiz === 'true' ? 'flashcard' : 'list')
			);
			setRandomQuestionOrder(!!(data.randomQuestions ?? data.random_question_order));
			setPerQuestionTimerEnabled(!!(data.perQuestionTimer ?? data.per_question_timer_enabled));
			setPerQuestionTimeSeconds(
				clampPerQuestionSeconds(
					data.perQuestionTimeSeconds ?? data.per_question_time_seconds,
					PER_QUESTION_TIMER_DEFAULT
				)
			);
			setAnswerSuggestionsEnabled(
				(data.answerSuggestions ?? data.answer_suggestions_enabled) !== false
			);
			setQuizImage(null);
			const cover = data.cover_image_url || data.quiz_image_url || '';
			if (cover) {
				setQuizImageUrl(cover);
				setQuizImagePreview(resolveQuizImageSrc(cover) || cover || null);
			} else {
				setQuizImageUrl('');
				setQuizImagePreview(null);
			}
			const merged = mergeParsedIntoDraft({
				data,
				prevQuestions: [],
				prevSections: [],
				persistIds: false
			});
			setRandomQuestionChoices(merged.questions.some((q) => q.randomChoices === true));
			setSections(merged.sections);
			setQuestions(merged.questions);
			setLoadedQuestionPages(1);
			pendingRevealQuestionIdRef.current = null;
		} catch {
			setImportError('Could not read quiz JSON file.');
		} finally {
			setImporting(false);
		}
	};

	const handleInputChange = (id, field, value) => {
		setQuestions((qs) =>
			qs.map((q) => {
				if (q.id !== id) return q;
				const next = { ...q, [field]: value };
				if (field === 'chessPuzzle' && value === true) {
					next.sequence = false;
					next.codeQuiz = false;
					next.diagramQuiz = false;
					next.identification = false;
					next.showChoiceImages = false;
					next.hasChoiceImages = false;
				}
				if (field === 'codeQuiz' && value === true) {
					next.sequence = false;
					next.chessPuzzle = false;
					next.diagramQuiz = false;
					next.identification = false;
					next.mathematical = false;
					next.showChoiceImages = false;
					next.hasChoiceImages = false;
				}
				if (field === 'diagramQuiz' && value === true) {
					next.sequence = false;
					next.chessPuzzle = false;
					next.codeQuiz = false;
					next.identification = false;
					next.mathematical = false;
					next.showChoiceImages = false;
					next.hasChoiceImages = false;
				}
				if (field === 'sequence' && value === true) {
					next.chessPuzzle = false;
					next.codeQuiz = false;
					next.diagramQuiz = false;
					next.identification = false;
					next.showChoiceImages = false;
					next.hasChoiceImages = false;
					next.sequenceMode = q.sequenceMode || 'gap';
					if (!q.sequenceItems?.length) {
						next.sequenceItems = defaultSequenceItems(next.sequenceMode);
					}
				}
				if (field === 'sequenceMode' && q.sequence) {
					if (value === 'full') {
						next.sequenceItems = (q.sequenceItems || []).map((item) =>
							item.role === 'given' ? { ...item, role: 'blank' } : item
						);
					} else if (!(q.sequenceItems || []).length) {
						next.sequenceItems = defaultSequenceItems(value);
					}
				}
				if (field === 'identification' && value === true) {
					next.sequence = false;
					next.chessPuzzle = false;
					next.codeQuiz = false;
					next.diagramQuiz = false;
				}
				if ((field === 'identification' || field === 'mathematical') && value === true) {
					next.codeQuiz = false;
					next.diagramQuiz = false;
					next.showChoiceImages = false;
					next.hasChoiceImages = false;
					next.choiceImages = q.choiceImages.map(() => null);
					next.choiceImagePreviews = q.choiceImagePreviews.map(() => null);
					next.choiceImageUrls = (q.choiceImageUrls || q.choices.map(() => '')).map(() => '');
				}
				return next;
			})
		);
	};

	const toggleChoiceImages = (questionId) => {
		setQuestions((qs) =>
			qs.map((q) => {
				if (q.id !== questionId) return q;
				const next = !q.showChoiceImages;
				if (next) {
					return { ...q, showChoiceImages: true };
				}
				return {
					...q,
					showChoiceImages: false,
					hasChoiceImages: false,
					choiceImages: q.choiceImages.map(() => null),
					choiceImagePreviews: q.choiceImagePreviews.map(() => null),
					choiceImageUrls: (q.choiceImageUrls || q.choices.map(() => '')).map(() => '')
				};
			})
		);
	};

	const removeQuestion = (questionID) => {
		setQuestions((qs) => qs.filter((q) => q.id !== questionID));
	};

	const duplicateQuestion = (questionID) => {
		setQuestions((qs) => {
			const idx = qs.findIndex((q) => q.id === questionID);
			if (idx < 0) return qs;
			const copy = duplicateAuthoringQuestion(qs[idx]);
			const next = [...qs];
			next.splice(idx + 1, 0, copy);
			pendingRevealQuestionIdRef.current = copy.id;
			return next;
		});
	};

	const removeChoice = (id, index) => {
		setQuestions((qs) =>
			qs.map((q) =>
				q.id === id
					? {
							...q,
							choices: q.choices.filter((_, i) => i !== index),
							choiceImages: q.choiceImages.filter((_, i) => i !== index),
							choiceImagePreviews: q.choiceImagePreviews.filter((_, i) => i !== index),
							choiceImageUrls: (q.choiceImageUrls || []).filter((_, i) => i !== index)
						}
					: q
			)
		);
	};

	const addChoice = (id) => {
		setQuestions((qs) =>
			qs.map((q) =>
				q.id === id
					? {
							...q,
							choices: [...q.choices, ''],
							choiceImages: [...q.choiceImages, null],
							choiceImagePreviews: [...q.choiceImagePreviews, null],
							choiceImageUrls: [...(q.choiceImageUrls || []), '']
						}
					: q
			)
		);
	};

	const handleChoicesChange = (id, index, value) => {
		setQuestions((qs) =>
			qs.map((q) =>
				q.id === id ? { ...q, choices: q.choices.map((c, i) => (i === index ? value : c)) } : q
			)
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
		setQuizImagePreview(resolveQuizImageSrc(trimmed) || trimmed || null);
	};

	const handleQuestionImageUpload = (questionId, event) => {
		const file = event.target.files[0];
		if (file) {
			const reader = new FileReader();
			reader.onload = (e) => {
				setQuestions((qs) =>
					qs.map((q) =>
						q.id === questionId
							? {
									...q,
									question_image: file,
									question_image_preview: e.target.result,
									question_image_url: ''
								}
							: q
					)
				);
			};
			reader.readAsDataURL(file);
		}
	};

	const setQuestionImageUrl = (questionId, url) => {
		const trimmed = String(url || '').trim();
		setQuestions((qs) =>
			qs.map((q) =>
				q.id === questionId
					? {
							...q,
							question_image: null,
							question_image_url: trimmed,
							question_image_preview: resolveQuizImageSrc(trimmed) || trimmed || null
						}
					: q
			)
		);
	};

	const handleChoiceImageUpload = (questionId, choiceIndex, event) => {
		const file = event.target.files[0];
		if (file) {
			const reader = new FileReader();
			reader.onload = (e) => {
				setQuestions((qs) =>
					qs.map((q) =>
						q.id === questionId
							? {
									...q,
									choiceImages: q.choiceImages.map((img, i) => (i === choiceIndex ? file : img)),
									choiceImagePreviews: q.choiceImagePreviews.map((p, i) =>
										i === choiceIndex ? e.target.result : p
									),
									choiceImageUrls: (q.choiceImageUrls || q.choices.map(() => '')).map((u, i) =>
										i === choiceIndex ? '' : u
									),
									hasChoiceImages: true
								}
							: q
					)
				);
			};
			reader.readAsDataURL(file);
		}
	};

	const setChoiceImageUrl = (questionId, choiceIndex, url) => {
		const trimmed = String(url || '').trim();
		setQuestions((qs) =>
			qs.map((q) => {
				if (q.id !== questionId) return q;
				const urls = [...(q.choiceImageUrls || q.choices.map(() => ''))];
				while (urls.length < q.choices.length) urls.push('');
				urls[choiceIndex] = trimmed;
				return {
					...q,
					choiceImages: q.choiceImages.map((img, i) => (i === choiceIndex ? null : img)),
					choiceImagePreviews: q.choiceImagePreviews.map((p, i) =>
						i === choiceIndex ? resolveQuizImageSrc(trimmed) || trimmed || null : p
					),
					choiceImageUrls: urls,
					hasChoiceImages:
						urls.some(Boolean) || q.choiceImages.some((img, i) => i !== choiceIndex && img)
				};
			})
		);
	};

	const removeChoiceImage = (questionId, choiceIndex) => {
		setQuestions((qs) =>
			qs.map((q) =>
				q.id === questionId
					? {
							...q,
							choiceImages: q.choiceImages.map((img, i) => (i === choiceIndex ? null : img)),
							choiceImagePreviews: q.choiceImagePreviews.map((p, i) =>
								i === choiceIndex ? null : p
							),
							choiceImageUrls: (q.choiceImageUrls || q.choices.map(() => '')).map((u, i) =>
								i === choiceIndex ? '' : u
							),
							hasChoiceImages:
								q.choiceImages.some((img, i) => i !== choiceIndex && img !== null) ||
								(q.choiceImageUrls || []).some((u, i) => i !== choiceIndex && u)
						}
					: q
			)
		);
	};

	const handleCreateQuiz = async (e) => {
		e.preventDefault();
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
			setCreating(true);
			const formData = new FormData();
			formData.append('quiz_title', quizTitle);
			formData.append('public', false);
			formData.append('randomQuestions', randomQuestionOrder);
			formData.append('perQuestionTimer', perQuestionTimerEnabled);
			formData.append(
				'perQuestionTimeSeconds',
				parsePerQuestionSeconds(perQuestionTimeSeconds) ?? PER_QUESTION_TIMER_DEFAULT
			);
			formData.append('answerSuggestions', answerSuggestionsEnabled);
			formData.append('tag_color', selectedColor);
			formData.append('quizType', quizType);
			if (quizImage) formData.append('quiz_image', quizImage);
			else if (quizImageUrl) formData.append('quiz_image_url', quizImageUrl);

			const sectionsForSave = sectionsRef.current;
			const questionsForSave = flattenGroupedQuestions(
				questionsGroupedBySection(
					stampAuthoringSectionKeys(questions, sectionsForSave),
					sectionsForSave
				)
			);

			questionsForSave.forEach((question, qi) => {
				formData.append(`questions[${qi}][title]`, question.title);
				formData.append(`questions[${qi}][correctAnswerIndex]`, question.correctAnswerIndex);
				formData.append(
					`questions[${qi}][randomChoices]`,
					question.randomChoices ? 'true' : 'false'
				);
				formData.append(
					`questions[${qi}][identification]`,
					question.identification ? 'true' : 'false'
				);
				formData.append(`questions[${qi}][mathematical]`, question.mathematical ? 'true' : 'false');
				formData.append(`questions[${qi}][chessPuzzle]`, question.chessPuzzle ? 'true' : 'false');
				formData.append(`questions[${qi}][codeQuiz]`, question.codeQuiz ? 'true' : 'false');
				formData.append(
					`questions[${qi}][diagramQuiz]`,
					question.diagramQuiz ? 'true' : 'false'
				);
				formData.append(`questions[${qi}][sequence]`, question.sequence ? 'true' : 'false');
				formData.append(`questions[${qi}][sequenceMode]`, question.sequenceMode || 'gap');
				formData.append(
					`questions[${qi}][sequenceOrderMatters]`,
					question.sequenceOrderMatters !== false ? 'true' : 'false'
				);
				(question.sequenceItems || []).forEach((item, si) => {
					formData.append(`questions[${qi}][sequence_items][${si}][text]`, item.text || '');
					formData.append(`questions[${qi}][sequence_items][${si}][role]`, item.role || 'blank');
				});
				const spec = question.chessSpec;
				if (spec?.fen) {
					formData.append(`questions[${qi}][chess_spec][fen]`, spec.fen);
					formData.append(`questions[${qi}][chess_spec][orientation]`, spec.orientation || 'white');
					(spec.solution_uci || []).forEach((move, mi) => {
						formData.append(`questions[${qi}][chess_spec][solution_uci][${mi}]`, move);
					});
				}
				const diagramSpec = question.diagramSpec;
				if (question.diagramQuiz || diagramSpec?.expected_code) {
					formData.append(
						`questions[${qi}][diagram_spec_json]`,
						JSON.stringify(diagramSpec || {})
					);
				}
				const codeSpec = question.codeSpec;
				if (question.codeQuiz || codeSpec?.solution) {
					formData.append(
						`questions[${qi}][code_spec][language]`,
						codeSpec?.language || 'plaintext'
					);
					formData.append(`questions[${qi}][code_spec][solution]`, codeSpec?.solution || '');
				}
				formData.append(`questions[${qi}][order]`, String(qi));
				formData.append(`questions[${qi}][explanation]`, question.explanation || '');
				formData.append(`questions[${qi}][worked_solution]`, question.workedSolution || '');
				formData.append(`questions[${qi}][source_citation]`, question.sourceCitation || '');
				if (
					perQuestionTimerEnabled &&
					question.perQuestionTimeSeconds != null &&
					question.perQuestionTimeSeconds !== ''
				) {
					const overrideSeconds = parsePerQuestionSeconds(question.perQuestionTimeSeconds);
					if (overrideSeconds != null) {
						formData.append(`questions[${qi}][perQuestionTimeSeconds]`, overrideSeconds);
					}
				}
				const choiceUrls = question.choiceImageUrls || [];
				const hasChoiceImages =
					!!question.hasChoiceImages ||
					question.choiceImages.some(Boolean) ||
					choiceUrls.some(Boolean);
				formData.append(`questions[${qi}][hasChoiceImages]`, hasChoiceImages ? 'true' : 'false');
				if (sectionsForSave.length > 0) {
					const sectionIndex = resolveAuthoringSectionIndex(question, sectionsForSave);
					if (sectionIndex != null) {
						formData.append(`questions[${qi}][section_index]`, sectionIndex);
					}
				}
				question.choices.forEach((choice, ci) => {
					formData.append(`questions[${qi}][choices][${ci}]`, choice);
				});
				if (question.question_image) {
					formData.append(`questions[${qi}][question_image]`, question.question_image);
				} else if (question.question_image_url) {
					formData.append(`questions[${qi}][question_image_url]`, question.question_image_url);
				}
				question.choices.forEach((_, ci) => {
					const choiceImage = question.choiceImages?.[ci];
					const choiceUrl = choiceUrls[ci];
					if (choiceImage) {
						formData.append(`questions[${qi}][choice_images][${ci}]`, choiceImage);
					} else if (choiceUrl) {
						formData.append(`questions[${qi}][choice_image_urls][${ci}]`, choiceUrl);
					}
				});
			});

			sectionsForSave.forEach((section, si) => {
				formData.append(`sections[${si}][title]`, section.title || `Section ${si + 1}`);
				formData.append(`sections[${si}][order]`, section.order ?? si);
			});

			const response = await api.post('/quizzes/quiz/', formData);
			if (response.status === 200 || response.status === 201) {
				const quizId =
					response.data?.quiz?.uuid || response.data?.quiz?.quiz_id || response.data?.uuid;
				await invalidateQuizQueries();
				toast.success('Quiz created!');
				clearStoredSectionIndex(quizActiveSectionStorageKey(quizId));
				navigate(`/quizzes/${quizId}`);
			}
		} catch (error) {
			const data = error?.response?.data;
			const walk = (node) => {
				if (node == null) return null;
				if (typeof node === 'string') return node;
				if (Array.isArray(node)) {
					for (const item of node) {
						const found = walk(item);
						if (found) return found;
					}
					return null;
				}
				if (typeof node === 'object') {
					for (const value of Object.values(node)) {
						const found = walk(value);
						if (found) return found;
					}
				}
				return null;
			};
			const detail =
				(typeof data?.detail === 'string' && data.detail) ||
				(typeof data?.error === 'string' && data.error) ||
				(typeof data === 'string' ? data : walk(data));
			toast.error(detail || 'Failed to create quiz.');
		} finally {
			setCreating(false);
		}
	};

	const MAX_AI_QUESTIONS = 200;
	const AI_BATCH_SIZE = 4;

	const clampQuestionCount = (value) => {
		const parsed = Number.parseInt(String(value), 10);
		if (Number.isNaN(parsed)) return 5;
		return Math.min(MAX_AI_QUESTIONS, Math.max(1, parsed));
	};

	const getGenerateErrorMessage = (error) => {
		const apiError = error?.response?.data?.error || error?.response?.data?.detail;
		if (apiError) return apiError;
		if (error?.response?.status === 403) {
			return 'Ollama Cloud denied access to this model. It may require a paid plan — try another model.';
		}
		if (error?.response?.status === 401) {
			return 'Ollama Cloud rejected your API key. Update it in Settings.';
		}
		if (error?.response?.status === 503) {
			return ollamaMode === 'cloud'
				? 'Cannot reach Ollama Cloud. Check your API key in Settings.'
				: 'Cannot reach Ollama. Start Ollama locally and try again.';
		}
		return 'Failed to generate quiz.';
	};

	const clearReference = () => {
		setReferenceMarkdown('');
		setReferenceMeta(null);
		setReferenceError('');
		setReferencePendingFile(false);
		if (referenceInputRef.current) {
			referenceInputRef.current.value = '';
		}
	};

	const handleReferenceFile = async (event) => {
		const file = event.target.files?.[0];
		if (!file) return;

		setReferencePendingFile(true);
		setReferenceLoading(true);
		setReferenceError('');
		setReferenceMarkdown('');
		setReferenceMeta(null);

		const formData = new FormData();
		formData.append('file', file);

		try {
			const { data } = await api.post('/quizzes/quiz/reference/extract/', formData, {
				timeout: 120_000
			});
			setReferenceMarkdown(data.markdown || '');
			setReferenceMeta({
				filename: data.filename || file.name,
				charCount: data.char_count ?? (data.markdown || '').length,
				truncated: Boolean(data.truncated),
				sourceType: data.source_type || '',
				warnings: Array.isArray(data.warnings) ? data.warnings : []
			});
			if (data.truncated) {
				toast.info('Reference was truncated for model context.');
			} else {
				toast.success('Reference ready for generation.');
			}
		} catch (error) {
			const message =
				error?.response?.data?.error ||
				error?.response?.data?.detail ||
				'Failed to convert reference file.';
			setReferenceError(message);
			toast.error(message);
			if (referenceInputRef.current) {
				referenceInputRef.current.value = '';
			}
		} finally {
			setReferenceLoading(false);
			setReferencePendingFile(false);
		}
	};

	const generateAIQuiz = async () => {
		if (generating) return;
		const trimmedTopic = topic.trim();
		const trimmedReference = referenceMarkdown.trim();
		if (!trimmedTopic && !trimmedReference && !aiTemplateSlug) {
			toast.error('Enter a topic, attach a reference, or pick a base template.');
			return;
		}
		if (!ollamaModel.trim()) {
			toast.error('Select an Ollama model before generating.');
			return;
		}
		if (referenceLoading || referencePendingFile) {
			toast.error('Wait for the reference file to finish converting.');
			return;
		}

		const autoCount = autoQuestionCount;
		const count = autoCount
			? estimateAutoQuestionCount(trimmedTopic, trimmedReference)
			: clampQuestionCount(questionNumber);
		if (!autoCount) {
			setQuestionNumber(count);
		}

		try {
			setGenerating(true);
			const batchCount = Math.max(1, Math.ceil(count / AI_BATCH_SIZE));
			const body = {
				topic: trimmedTopic,
				model: ollamaModel.trim(),
				typeMix: aiTypeMix,
				randomChoices: randomQuestionChoices
			};
			if (autoCount) {
				body.autoQuestionCount = true;
			} else {
				body.questionNumber = count;
			}
			if (trimmedReference) {
				body.referenceMarkdown = referenceMarkdown;
			}
			if (aiTemplateSlug) {
				body.templateSlug = aiTemplateSlug;
			}
			const response = await api.post('/quizzes/quiz/generate/', body, {
				// Small batches + retries; allow ~6 minutes per batch of ~4.
				timeout: Math.max(300_000, batchCount * 6 * 60 * 1000)
			});
			const questionsPayload = response.data?.quiz_data?.questions;
			if (!Array.isArray(questionsPayload) || questionsPayload.length === 0) {
				toast.error('Ollama returned an empty quiz. Try again with a different topic.');
				return;
			}

			const resolvedCount =
				typeof response.data?.questionNumber === 'number'
					? response.data.questionNumber
					: questionsPayload.length;
			if (autoCount) {
				setQuestionNumber(clampQuestionCount(resolvedCount));
			}
			const warning = response.data?.warning;
			if (warning) {
				toast.info(warning);
			} else {
				toast.success(
					response.data?.autoQuestionCount
						? `Auto-generated ${questionsPayload.length} questions — review to accept.`
						: `Generated ${questionsPayload.length} questions — review to accept.`
				);
			}
			setAiOpen(false);
			aiProposal.runGenerateAsProposal(response.data.quiz_data, {
				instructionText: trimmedTopic ? `Generate: ${trimmedTopic}` : 'Generate from reference'
			});
		} catch (error) {
			toast.error(getGenerateErrorMessage(error));
		} finally {
			setGenerating(false);
		}
	};

	const handleImageScanCommit = async (draftPayloads) => {
		const quizData = mergeQuizImageDrafts(draftPayloads);
		const count = quizData.questions?.length || 0;
		if (!count) {
			throw new Error('No questions found in scanned images.');
		}
		const started = aiProposal.runGenerateAsProposal(quizData, {
			instructionText: `Image → quiz (${count} question${count === 1 ? '' : 's'})`
		});
		if (started) {
			toast.success(
				`Scanned ${count} question${count === 1 ? '' : 's'} — review to accept (replaces current draft).`
			);
		}
	};

	const imageScanControls = (
		<div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-3">
			<div className="min-w-0 flex-1 space-y-1.5">
				<p className="text-fg text-xs font-medium">Questions</p>
				<div className="flex gap-1.5" role="group" aria-label="Question budget">
					{QUIZ_IMAGE_QUESTION_BUDGET_OPTIONS.map(({ value, label }) => {
						const Icon = IMAGE_BUDGET_ICONS[value] || CircleDot;
						return (
							<IconChoice
								key={value}
								icon={Icon}
								label={IMAGE_BUDGET_SHORT_LABELS[value] || label}
								ariaLabel={label}
								selected={imageQuestionBudget === value}
								onClick={() => setImageQuestionBudget(value)}
							/>
						);
					})}
				</div>
			</div>
			<div className="min-w-0 flex-[1.6] space-y-1.5">
				<p className="text-fg text-xs font-medium">Mix</p>
				<div className="flex gap-1.5" role="group" aria-label="Question mix">
					{QUIZ_IMAGE_TYPE_MIX_OPTIONS.map(({ value, label }) => {
						const Icon = IMAGE_MIX_ICONS[value] || ListChecks;
						return (
							<IconChoice
								key={value}
								icon={Icon}
								label={IMAGE_MIX_SHORT_LABELS[value] || label}
								ariaLabel={label}
								selected={imageTypeMix === value}
								onClick={() => setImageTypeMix(value)}
							/>
						);
					})}
				</div>
			</div>
		</div>
	);

	return (
		<div
			className={cn('pb-20', reviewing ? 'lg:pb-24' : 'lg:pb-0')}
			aria-busy={busyLabel ? true : undefined}
		>
			<PageHeader
				title="Create Quiz"
				icon={ListChecks}
				description={`${authoringQuestions.length} question${authoringQuestions.length === 1 ? '' : 's'}${
					reviewing ? ' · reviewing AI' : ''
				}`}
				actions={
					<div className="flex items-center gap-1.5 sm:gap-2">
						<input
							type="file"
							accept="application/json"
							ref={fileInputRef}
							onChange={handleImportQuiz}
							className="hidden"
						/>
						<Button
							variant="ghost"
							size="icon"
							className="cursor-pointer"
							aria-label="Quiz templates"
							title="Quiz templates"
							disabled={reviewing}
							onClick={() => {
								setTemplatesOpen(true);
								if (templates.length === 0) loadTemplateCatalog();
							}}
						>
							<LayoutTemplate size={16} />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							className="cursor-pointer"
							aria-label="Image to quiz"
							title="Image to quiz"
							disabled={reviewing || aiProposal.isLoading}
							onClick={() => setImageScanOpen(true)}
						>
							<ScanLine size={16} />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							className="cursor-pointer"
							aria-label="AI quiz generation"
							title="AI quiz generation"
							disabled={reviewing || aiProposal.isLoading}
							onClick={() => setAiOpen(true)}
						>
							<Sparkles size={16} />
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
							variant="secondary"
							size="sm"
							className="cursor-pointer"
							disabled={reviewing || importing}
							loading={importing}
							onClick={() => {
								fileInputRef.current.value = '';
								fileInputRef.current.click();
							}}
						>
							<Import size={14} /> Import
						</Button>
						<Button
							size="sm"
							className="cursor-pointer"
							loading={creating}
							disabled={reviewing || importing}
							title={reviewing ? 'Accept or reject AI changes first' : undefined}
							onClick={handleCreateQuiz}
						>
							Create
						</Button>
					</div>
				}
			/>
			{importError && <p className="text-danger mb-3 text-xs">{importError}</p>}

			<QuizSettingsPanel className="mb-6">
				<QuizSettingsFields
					quizTitle={quizTitle}
					onQuizTitleChange={setQuizTitle}
					quizImagePreview={quizImagePreview}
					quizImageUrl={quizImageUrl}
					onQuizImageUpload={handleQuizImageUpload}
					onQuizCoverUrlChange={setQuizCoverUrl}
					onClearQuizImage={() => {
						setQuizImage(null);
						setQuizImageUrl('');
						setQuizImagePreview(null);
					}}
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
								persistIds={false}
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
													<WrappingTextInput
														value={question.title}
														onChange={(e) =>
															handleInputChange(question.id, 'title', e.target.value)
														}
														placeholder={
															question.sequence
																? 'Question text (use {{1}}, {{2}} for items)'
																: 'Question text'
														}
														disabled={reviewing}
														className={cn(
															'border-line bg-surface text-fg focus:border-primary w-full rounded-md border px-3 py-1.5 text-sm focus:outline-none',
															isRemoved && 'line-through'
														)}
													/>
													{!isRemoved && (
														<ImageDropzone
															preview={question.question_image_preview}
															compact
															aspectRatio="3/2"
															label="Question image"
															onPreview={openImagePreview}
															urlValue={question.question_image_url || ''}
															onUrlChange={(url) => setQuestionImageUrl(question.id, url)}
															onClear={() =>
																setQuestions((qs) =>
																	qs.map((q) =>
																		q.id === question.id
																			? {
																					...q,
																					question_image: null,
																					question_image_preview: null,
																					question_image_url: ''
																				}
																			: q
																	)
																)
															}
															onChange={(e) => handleQuestionImageUpload(question.id, e)}
														/>
													)}
													<QuestionFaces
														showBoth={expandAll}
														showAnswer={reviewing || isAnswerVisible(question.id)}
														questionFace={
															<p className="text-muted text-xs">
																{answerSummary} · hover or click to edit
															</p>
														}
														answerFace={
															<div className="space-y-3" data-question-face="answer">
													{!isRemoved && (
														<>

															{question.chessPuzzle && (
																	<ChessSpecEditor
																		value={question.chessSpec}
																		recordMode
																		onChange={(spec) =>
																			handleInputChange(question.id, 'chessSpec', spec)
																		}
																	/>
															)}

															{question.codeQuiz && (
																	<CodeSpecEditor
																		value={question.codeSpec}
																		onChange={(spec) =>
																			handleInputChange(question.id, 'codeSpec', spec)
																		}
																	/>
															)}

															{question.diagramQuiz && (
																	<DiagramSpecEditor
																		value={question.diagramSpec}
																		onChange={(spec) =>
																			handleInputChange(question.id, 'diagramSpec', spec)
																		}
																		hideErrors={true}
																	/>
															)}

															<div className="space-y-1.5">
																{question.sequence ? (
																	<>
																		<div className="flex flex-wrap gap-1.5">
																			<select
																				value={question.sequenceMode || 'gap'}
																				onChange={(e) =>
																					handleInputChange(
																						question.id,
																						'sequenceMode',
																						e.target.value
																					)
																				}
																				disabled={reviewing}
																				className="border-line bg-surface text-fg rounded-md border px-2 py-1 text-xs"
																			>
																				<option value="full">Full list</option>
																				<option value="gap">Gap fill</option>
																				<option value="next">Next step</option>
																			</select>
																			<ToggleChip
																				active={question.sequenceOrderMatters !== false}
																				onClick={() =>
																					handleInputChange(
																						question.id,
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
																					handleInputChange(
																						question.id,
																						'randomChoices',
																						!question.randomChoices
																					)
																				}
																			>
																				Shuffle
																			</ToggleChip>
																		</div>
																		<SequenceItemEditor
																			question={question}
																			disabled={reviewing}
																			onItemsChange={(items) =>
																				handleInputChange(question.id, 'sequenceItems', items)
																			}
																		/>
																	</>
																) : question.chessPuzzle ? (
																		<p className="text-muted text-xs">
																			Record the solution line on the board above. For single-move
																			tactics, play one move; for opening drills, play the full line.
																		</p>
																) : question.codeQuiz ? (
																		<p className="text-muted text-xs">
																			Author the expected solution in the editor above. Attempts use
																			the same editor; grading is text-to-text after stripping
																			comments and blanks.
																		</p>
																) : question.diagramQuiz ? (
																		<p className="text-muted text-xs">
																			Author the expected diagram in the editor above and preview it
																			live. Attempts start from your starter code (or blank) and
																			grade parsed nodes/connections with partial credit.
																		</p>
																) : question.mathematical ? (
																	isMcqQuestion(question) ? (
																		<MathInput
																			handleChoicesChange={handleChoicesChange}
																			handleInputChange={handleInputChange}
																			question={question}
																			removeChoice={removeChoice}
																		/>
																	) : (
																			<MathInput
																				handleChoicesChange={handleChoicesChange}
																				handleInputChange={handleInputChange}
																				question={question}
																				removeChoice={removeChoice}
																			/>
																	)
																) : question.identification ? (
																	<div className="flex items-start gap-2">
																		<button
																			type="button"
																			aria-label="Mark as correct"
																			className={cn(
																				'mt-2 flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 transition',
																				question.correctAnswerIndex === 0
																					? 'border-primary bg-primary'
																					: 'border-line bg-surface'
																			)}
																			onClick={() =>
																				handleInputChange(question.id, 'correctAnswerIndex', 0)
																			}
																		>
																			{question.correctAnswerIndex === 0 && (
																				<Check size={10} className="text-primary-fg" />
																			)}
																		</button>
																		<WrappingTextInput
																			name={`ide-correct-${question.id}`}
																			value={question.choices[0]}
																			onChange={(e) =>
																				handleChoicesChange(question.id, 0, e.target.value)
																			}
																			placeholder="Answer"
																			plainIde
																			required
																			disabled={reviewing}
																			className="border-line bg-surface text-fg focus:border-primary flex-1 rounded-md border px-2.5 py-1.5 text-sm focus:outline-none"
																		/>
																	</div>
																) : (
																	question.choices.map((choice, ci) => (
																		<div className="flex items-start gap-1.5" key={ci}>
																			<button
																				type="button"
																				aria-label={`Mark choice ${ci + 1} correct`}
																				className={cn(
																					'mt-2 flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 transition',
																					question.correctAnswerIndex === ci
																						? 'border-primary bg-primary'
																						: 'border-line bg-surface'
																				)}
																				onClick={() =>
																					handleInputChange(question.id, 'correctAnswerIndex', ci)
																				}
																				disabled={reviewing}
																			>
																				{question.correctAnswerIndex === ci && (
																					<Check size={10} className="text-primary-fg" />
																				)}
																			</button>
																			<WrappingTextInput
																				value={choice}
																				onChange={(e) =>
																					handleChoicesChange(question.id, ci, e.target.value)
																				}
																				placeholder={`Choice ${ci + 1}`}
																				required
																				disabled={reviewing}
																				className="border-line bg-surface text-fg focus:border-primary min-w-0 flex-1 rounded-md border px-2.5 py-1.5 text-sm focus:outline-none"
																			/>
																			{question.showChoiceImages && (
																				<ChoiceImageControl
																					preview={question.choiceImagePreviews[ci]}
																					urlValue={(question.choiceImageUrls || [])[ci] || ''}
																					onUrlChange={(url) =>
																						setChoiceImageUrl(question.id, ci, url)
																					}
																					onPreview={openImagePreview}
																					onChange={(e) =>
																						handleChoiceImageUpload(question.id, ci, e)
																					}
																					onClear={() => removeChoiceImage(question.id, ci)}
																				/>
																			)}
																			{!reviewing && (
																				<Button
																					variant="ghost"
																					size="icon"
																					className="mt-0.5 h-7 w-7 shrink-0 cursor-pointer"
																					aria-label={`Remove choice ${ci + 1}`}
																					onClick={() => removeChoice(question.id, ci)}
																				>
																					<X size={13} className="text-danger" />
																				</Button>
																			)}
																		</div>
																	))
																)}
															</div>

															{isMcqQuestion(question) && !reviewing && (
																<Button
																	variant="ghost"
																	size="sm"
																	className="w-full"
																	onClick={() => addChoice(question.id)}
																>
																	<Plus size={13} /> Add choice
																</Button>
															)}
															<TeachingContentDisclosure onOpen={() => pin(question.id)}>
																{perQuestionTimerEnabled && (
																	<QuestionTimerOverrideField
																		value={question.perQuestionTimeSeconds}
																		quizDefaultSeconds={perQuestionTimeSeconds}
																		disabled={reviewing}
																		onChange={(seconds) =>
																			handleInputChange(
																				question.id,
																				'perQuestionTimeSeconds',
																				seconds
																			)
																		}
																	/>
																)}
																<Textarea
																	label="Explanation"
																	rows={3}
																	value={question.explanation || ''}
																	onChange={(e) =>
																		handleInputChange(question.id, 'explanation', e.target.value)
																	}
																	disabled={reviewing}
																/>
																<Textarea
																	label="Worked solution"
																	rows={5}
																	value={question.workedSolution || ''}
																	onChange={(e) =>
																		handleInputChange(
																			question.id,
																			'workedSolution',
																			e.target.value
																		)
																	}
																	disabled={reviewing}
																/>
																<Textarea
																	label="Source citation"
																	rows={2}
																	value={question.sourceCitation || ''}
																	onChange={(e) =>
																		handleInputChange(
																			question.id,
																			'sourceCitation',
																			e.target.value
																		)
																	}
																	disabled={reviewing}
																/>
															</TeachingContentDisclosure>
														</>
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

			{/* Mobile sticky create */}
			{!reviewing && (
				<div className="border-line bg-bg/95 fixed inset-x-0 bottom-0 z-20 border-t p-3 backdrop-blur lg:hidden">
					<Button className="w-full cursor-pointer" loading={creating} onClick={handleCreateQuiz}>
						Create quiz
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
				initialModel={ollamaModel}
				onSubmit={(instruction, model) => aiProposal.runRevise(instruction, model)}
			/>

			<ImageToDataPipeline
				open={imageScanOpen}
				onClose={() => setImageScanOpen(false)}
				title="Image to quiz"
				emptyTitle="Image to quiz"
				emptyDescription="Photograph worksheets, slides, or notes. Crop optional, then review extracted questions."
				prompt={buildQuizImageScanPrompt(imageTypeMix, imageQuestionBudget)}
				jsonSchema={QUIZ_IMAGE_SCAN_JSON_SCHEMA}
				recordsPath="questions"
				fields={QUIZ_IMAGE_SCAN_FIELDS}
				normalizeRecordsFn={(data) => normalizeQuizImageRecords(data)}
				validateDraft={validateQuizImageDraft}
				commitLabel="Apply to draft"
				controls={imageScanControls}
				onCommit={handleImageScanCommit}
			/>

			<Modal
				open={aiOpen}
				onClose={() => setAiOpen(false)}
				title="AI quiz generation"
				size="md"
				footer={
					<Button
						variant="secondary"
						className="w-full cursor-pointer sm:w-auto"
						loading={generating}
						disabled={
							(!topic.trim() && !referenceMarkdown.trim() && !aiTemplateSlug) ||
							!ollamaModel.trim() ||
							generating ||
							modelsLoading ||
							referenceLoading ||
							referencePendingFile
						}
						onClick={generateAIQuiz}
					>
						{generating || modelsLoading ? (
							'Generating'
						) : (
							<>
								<Sparkles size={13} /> Generate
							</>
						)}
					</Button>
				}
			>
				<div className="space-y-2.5">
					<div className="flex items-center gap-2">
						<Badge tone="primary">Ollama</Badge>
						<Badge tone={ollamaMode === 'cloud' ? 'primary' : 'default'}>
							{ollamaMode === 'cloud' ? 'Cloud' : 'Local'}
						</Badge>
						<span className="text-muted text-xs">
							{ollamaMode === 'cloud'
								? 'Using your Ollama Cloud key from Settings'
								: 'Using server local Ollama'}
						</span>
					</div>
					<Select
						label={ollamaMode === 'cloud' ? 'Model (free tier)' : 'Model'}
						value={ollamaModel}
						disabled={modelsLoading || ollamaModels.length === 0}
						onChange={(e) => setOllamaModel(e.target.value)}
						error={modelsError || undefined}
						className="py-1.5"
					>
						{modelsLoading && <option value="">Loading…</option>}
						{!modelsLoading && ollamaModels.length === 0 && <option value="">No models</option>}
						{ollamaModels.map((name) => (
							<option key={name} value={name}>
								{name}
							</option>
						))}
					</Select>

					<Input
						label={referenceMarkdown.trim() ? 'Topic (optional)' : 'Topic'}
						value={topic}
						onChange={(e) => setTopic(e.target.value)}
						placeholder={
							referenceMarkdown.trim() ? 'Optional focus, e.g. key dates' : 'e.g. World History'
						}
						className="py-1.5"
					/>

					<div className="grid grid-cols-2 gap-2">
						<div className="space-y-1.5">
							<Input
								label="Count"
								type="number"
								min={1}
								max={MAX_AI_QUESTIONS}
								value={
									autoQuestionCount
										? estimateAutoQuestionCount(topic, referenceMarkdown)
										: questionNumber
								}
								onChange={(e) => setQuestionNumber(clampQuestionCount(e.target.value))}
								disabled={autoQuestionCount}
								className={cn('py-1.5', autoQuestionCount && 'cursor-not-allowed opacity-60')}
							/>
							<label className="text-fg flex cursor-pointer items-center gap-2 text-xs">
								<input
									type="checkbox"
									checked={autoQuestionCount}
									onChange={(e) => setAutoQuestionCount(e.target.checked)}
									className="border-line text-primary focus-visible:ring-primary/40 size-3.5 rounded accent-[var(--primary)]"
								/>
								Auto (from topic / reference)
							</label>
						</div>
						<Select
							label="Mix"
							value={aiTypeMix}
							onChange={(e) => setAiTypeMix(e.target.value)}
							className="py-1.5"
						>
							{AI_TYPE_MIX_OPTIONS.map(({ value, label }) => (
								<option key={value} value={value}>
									{label}
								</option>
							))}
						</Select>
					</div>
					<Select
						label="Base template (optional)"
						value={aiTemplateSlug}
						onChange={(e) => setAiTemplateSlug(e.target.value)}
						className="py-1.5"
						onFocus={() => {
							if (templates.length === 0) loadTemplateCatalog();
						}}
					>
						<option value="">None</option>
						{templates.map((t) => (
							<option key={t.slug} value={t.slug}>
								{t.title}
							</option>
						))}
					</Select>
					{autoQuestionCount && (
						<p className="text-muted text-[0.65rem]">
							Auto sizes count from the reference (or topic). Preview:{' '}
							{estimateAutoQuestionCount(topic, referenceMarkdown)}.
						</p>
					)}

					<div className="space-y-1.5">
						<label className="text-fg text-xs font-medium">Reference (optional)</label>
						<label className="border-line hover:border-primary/40 text-muted flex cursor-pointer items-center gap-2 rounded-md border border-dashed px-2.5 py-2 text-xs transition">
							<input
								type="file"
								accept=".txt,.md,.pdf,text/plain,text/markdown,application/pdf"
								ref={referenceInputRef}
								onChange={handleReferenceFile}
								className="hidden"
							/>
							<FileUp size={13} />
							<span className="truncate">{referenceMeta?.filename || 'TXT / MD / PDF'}</span>
						</label>
						{referenceLoading && <p className="text-muted text-[0.65rem]">Converting…</p>}
						{referenceError && <p className="text-danger text-[0.65rem]">{referenceError}</p>}
						{referenceMeta && !referenceLoading && (
							<div className="flex flex-wrap items-center gap-1.5 text-[0.65rem]">
								<span className="text-muted">{referenceMeta.charCount.toLocaleString()} chars</span>
								{referenceMeta.truncated && <Badge tone="warning">Truncated</Badge>}
								<button
									type="button"
									className="text-primary cursor-pointer hover:underline"
									onClick={clearReference}
								>
									Clear
								</button>
							</div>
						)}
					</div>
				</div>
			</Modal>

			<Modal
				open={templatesOpen}
				onClose={() => setTemplatesOpen(false)}
				title="Quiz templates"
				size="xl"
			>
				<div className="space-y-3">
					{templatesLoading && <p className="text-muted text-sm">Loading templates…</p>}
					{!templatesLoading && templates.length === 0 && (
						<p className="text-muted text-sm">No templates found. Run seed_quiz_templates.</p>
					)}
					<div className="grid max-h-[min(60vh,28rem)] gap-2 overflow-y-auto sm:grid-cols-3">
						{templates.map((t) => (
							<button
								key={t.slug}
								type="button"
								disabled={!!templateLoadingSlug}
								onClick={() => applyTemplate(t.slug)}
								className="border-line bg-surface hover:border-primary/40 flex cursor-pointer flex-col items-start gap-1 rounded-md border p-3 text-left transition disabled:opacity-60"
							>
								<span className="text-fg flex items-center gap-2 text-sm font-semibold">
									{t.tag_color && (
										<span
											className="inline-block h-2.5 w-2.5 rounded-full"
											style={{ backgroundColor: t.tag_color }}
											aria-hidden
										/>
									)}
									{t.title}
								</span>
								<span className="text-muted text-[0.7rem] capitalize">
									{String(t.topic || '').replace(/_/g, ' ')} · {t.question_count ?? 0} questions
								</span>
								{t.description && (
									<span className="text-muted line-clamp-2 text-[0.65rem]">{t.description}</span>
								)}
								{templateLoadingSlug === t.slug && (
									<span className="text-primary text-[0.65rem]">Loading…</span>
								)}
							</button>
						))}
					</div>
				</div>
			</Modal>

			<Modal
				open={Boolean(imagePreview)}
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

			<AuthoringBusyOverlay label={busyLabel} />
			<MoveToTopButton
				className={reviewing ? 'max-lg:bottom-32 lg:bottom-24' : 'max-lg:bottom-20'}
			/>
		</div>
	);
}
