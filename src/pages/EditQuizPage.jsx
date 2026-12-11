import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
	Check,
	ChevronDown,
	ChevronUp,
	Copy,
	Plus,
	X,
	Save,
	ArrowLeft,
	Pencil,
	SlidersHorizontal,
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
import DiagramSpecEditor from '../components/quiz/DiagramSpecEditor';
import CodeSpecEditor from '../components/quiz/CodeSpecEditor';
import {
	canUseSectionQuestionLayout,
	createSection,
	createQuestionClientId,
	flattenGroupedQuestions,
	lookupAuthoringSectionKey,
	normalizeQuizSections,
	questionTypeFromFlags,
	flagsFromQuestionType,
	authoringSequenceFields,
	authoringChessFields,
	authoringCodeFields,
	authoringDiagramFields,
	defaultSequenceItems,
	duplicateAuthoringQuestion,
	questionsGroupedBySection,
	resolveAuthoringSectionIndex,
	sortQuestionsBySectionOrder,
	stampAuthoringSectionKeys,
	transferQuestionToAdjacentSection,
	questionAuthoringMoveState,
	moveQuestionWithinSection,
	moveQuestionToSectionEdge,
	scrollAuthoringQuestionIntoView,
	questionAuthoringCardId,
	PER_QUESTION_TIMER_DEFAULT,
	clampPerQuestionSeconds,
	parseOptionalTimerSeconds
} from '../components/quiz/quizHelpers';
import {
	QUESTION_LAYOUT_SCROLL,
	QUESTION_LAYOUT_SECTION,
	useQuestionDisplayLayout,
	useSectionPageIndex
} from '../components/quiz/useQuestionDisplayLayout';
import QuestionDisplayLayoutToggle from '../components/quiz/QuestionDisplayLayoutToggle';
import SectionQuestionNavigator from '../components/quiz/SectionQuestionNavigator';
import {
	QUIZ_TAG_COLORS,
	ToggleChip,
	QuestionOrderControls,
	QuestionTypeFlagToggles,
	ImageDropzone,
	ChoiceImageControl,
	QuestionTimerOverrideField
} from '../components/quiz/quizAuthoringUi';
import QuizSettingsModal from '../components/quiz/QuizSettingsModal';
import { useQuizAiProposal } from '../components/quiz/useQuizAiProposal';
import QuizAiInstructionModal from '../components/quiz/QuizAiInstructionModal';
import QuizAiReviewBar, { QuizAiChangeControls } from '../components/quiz/QuizAiReviewBar';
import { reviewCardClassName } from '../components/quiz/quizAiDiff';
import { persistableNumericId } from '../components/quiz/quizJsonDraft';
import { useQuizJsonDraft } from '../components/quiz/useQuizJsonDraft';

const QuizJsonEditor = lazy(() => import('../components/quiz/QuizJsonEditor'));

const colors = QUIZ_TAG_COLORS;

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
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [reviseOpen, setReviseOpen] = useState(false);
	const [jsonView, setJsonView] = useState(false);
	const [expandAll, setExpandAll] = useState(false);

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
		disabled: reviewing
	});

	const sectionGroups = useMemo(
		() => questionsGroupedBySection(authoringQuestions, authoringSections),
		[authoringQuestions, authoringSections]
	);
	const sectionLayoutAvailable = canUseSectionQuestionLayout(authoringSections);
	const [questionLayout, setQuestionLayout] = useQuestionDisplayLayout();
	const effectiveQuestionLayout =
		questionLayout === QUESTION_LAYOUT_SECTION && sectionLayoutAvailable
			? QUESTION_LAYOUT_SECTION
			: QUESTION_LAYOUT_SCROLL;
	const [sectionPage, setSectionPage, setActiveSectionKey] = useSectionPageIndex(sectionGroups);
	const visibleSectionGroups =
		effectiveQuestionLayout === QUESTION_LAYOUT_SECTION
			? sectionGroups[sectionPage]
				? [sectionGroups[sectionPage]]
				: []
			: sectionGroups;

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

				const transformedQuestions = orderedQuestions.map((question, index) => {
					const rawChoices = [...(question.choices || [])].sort((a, b) => {
						const aId = typeof a === 'object' && a !== null ? Number(a.id) || 0 : 0;
						const bId = typeof b === 'object' && b !== null ? Number(b.id) || 0 : 0;
						return aId - bId;
					});
					const transformedChoices = rawChoices.map((choice) =>
						typeof choice === 'object' && choice !== null ? choice.text || '' : choice
					);
					const choiceImageUrls = rawChoices.map((choice) => {
						if (typeof choice !== 'object' || choice === null) return '';
						if (choice.image_url) return choice.image_url;
						if (isExternalOrStaticImageUrl(choice.image)) return choice.image;
						return '';
					});
					const choiceImagePreviews = rawChoices.map((choice, i) => {
						const fromObj =
							typeof choice === 'object' && choice !== null
								? choice.image || choice.image_url || null
								: null;
						return resolveQuizImageSrc(fromObj || choiceImageUrls[i]) || fromObj || null;
					});
					const flags = flagsFromQuestionType(question.question_type);
					const mathematical = flags.mathematical;
					const identification = flags.identification;
					const padTo = Math.max(transformedChoices.length, identification ? 1 : 4);
					while (transformedChoices.length < padTo) transformedChoices.push('');
					while (choiceImagePreviews.length < padTo) choiceImagePreviews.push(null);
					while (choiceImageUrls.length < padTo) choiceImageUrls.push('');

					const storedIndex = Number(question.correct_answer_index);
					const matchedIndex = transformedChoices.findIndex(
						(choice) => choice === question.correct_answer
					);
					const correctAnswerIndex =
						Number.isInteger(storedIndex) &&
						storedIndex >= 0 &&
						storedIndex < transformedChoices.length
							? storedIndex
							: matchedIndex >= 0
								? matchedIndex
								: 0;
					const hasChoiceImages =
						!!question.has_choice_images ||
						choiceImagePreviews.some(Boolean) ||
						choiceImageUrls.some(Boolean);
					const qUrl =
						question.question_image_url ||
						(isExternalOrStaticImageUrl(question.question_image) ? question.question_image : '');

					return {
						id: question.id || index + 1,
						title: question.question,
						choices: transformedChoices,
						choiceImages: Array(padTo).fill(null),
						choiceImagePreviews,
						choiceImageUrls,
						correctAnswerIndex,
						mathematical,
						identification,
						...authoringSequenceFields(question, flags),
						...authoringChessFields(question, flags),
						...authoringCodeFields(question, flags),
						...authoringDiagramFields(question, flags),
						randomChoices: !!question.random_choices,
						hasChoiceImages,
						showChoiceImages: hasChoiceImages,
						question_image: null,
						question_image_preview:
							resolveQuizImageSrc(question.question_image || qUrl) ||
							question.question_image ||
							null,
						question_image_url: qUrl || '',
						explanation: question.explanation || '',
						workedSolution: question.worked_solution || '',
						sourceCitation: question.source_citation || '',
						sectionKey: lookupAuthoringSectionKey(question, loadedSections),
						perQuestionTimeSeconds: parseOptionalTimerSeconds(question.per_question_time_seconds)
					};
				});

				setQuestions(stampAuthoringSectionKeys(transformedQuestions, loadedSections));
				setRandomQuestionChoices(transformedQuestions.some((q) => q.randomChoices));
				setLoading(false);
			} catch {
				setLoading(false);
				toast.error('Could not load quiz.');
				navigate('/quizzes');
			}
		};
		loadQuizData();
	}, [id, navigate]);

	const handleInputChange = (qid, field, value) => {
		setQuestions((qs) =>
			qs.map((q) => {
				if (q.id !== qid) return q;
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
			requestAnimationFrame(() => scrollAuthoringQuestionIntoView(copy.id));
			return next;
		});
	};

	const removeChoice = (qid, index) => {
		setQuestions((qs) =>
			qs.map((q) =>
				q.id === qid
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

	const addChoice = (qid) => {
		setQuestions((qs) =>
			qs.map((q) =>
				q.id === qid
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

	const handleChoicesChange = (qid, index, value) => {
		setQuestions((qs) =>
			qs.map((q) =>
				q.id === qid ? { ...q, choices: q.choices.map((c, i) => (i === index ? value : c)) } : q
			)
		);
	};

	const addQuestion = (sectionKey = null) => {
		const key =
			sectionKey ?? (sections.length > 0 ? sections[sections.length - 1].clientKey : null);
		setQuestions((qs) => [
			...qs,
			getDefaultQuestion(createQuestionClientId(), randomQuestionChoices, key)
		]);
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
		scrollAuthoringQuestionIntoView(questionId);
	};

	const moveQuestionToEdge = (questionId, edge) => {
		setQuestions((qs) => moveQuestionToSectionEdge(qs, sectionsRef.current, questionId, edge));
		scrollAuthoringQuestionIntoView(questionId);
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
								(q.choiceImageUrls || []).some((u, i) => i !== choiceIndex && u) ||
								q.choiceImagePreviews.some((p, i) => i !== choiceIndex && p !== null)
						}
					: q
			)
		);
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
		try {
			setSaving(true);
			const quizData = {
				quiz_title: quizTitle,
				public: isPublic,
				random_question_order: randomQuestionOrder,
				tag_color: selectedColor,
				flashcard_quiz: quizType === 'flashcard',
				per_question_timer_enabled: perQuestionTimerEnabled,
				per_question_time_seconds: clampPerQuestionSeconds(
					perQuestionTimeSeconds,
					PER_QUESTION_TIMER_DEFAULT
				),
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
					const choices = question.choices || [];
					const correctIndex = Math.max(
						0,
						Math.min(question.correctAnswerIndex || 0, Math.max(choices.length - 1, 0))
					);
					const choiceImageUrls = [];
					const choiceImages = await Promise.all(
						choices.map(async (_c, i) => {
							const file = question.choiceImages?.[i];
							const url = question.choiceImageUrls?.[i] || '';
							const preview = question.choiceImagePreviews?.[i];
							if (file) {
								choiceImageUrls.push('');
								return toSaveableImage(file);
							}
							const stored = resolveStoredUrl(null, url, preview);
							choiceImageUrls.push(stored);
							return null;
						})
					);
					const hasChoiceImages =
						!!question.hasChoiceImages ||
						choiceImages.some(Boolean) ||
						choiceImageUrls.some(Boolean);

					const qData = {
						...(persistableNumericId(question.id) != null
							? { id: persistableNumericId(question.id) }
							: {}),
						question: question.title,
						question_type: questionTypeFromFlags(question),
						order: qi,
						choices_array:
							question.sequence || question.chessPuzzle || question.codeQuiz || question.diagramQuiz
								? []
								: choices,
						choice_images:
							question.sequence || question.chessPuzzle || question.codeQuiz || question.diagramQuiz
								? []
								: choiceImages,
						choice_image_urls:
							question.sequence || question.chessPuzzle || question.codeQuiz || question.diagramQuiz
								? []
								: choiceImageUrls,
						correct_answer: question.diagramQuiz
							? (
									question.diagramSpec?.expected_graph?.nodes || []
								)
									.map((n) => n.label || n.id)
									.join(' | ') ||
								question.diagramSpec?.expected_code ||
								''
							: question.chessPuzzle
							? (question.chessSpec?.solution_uci || []).join(' | ')
							: question.codeQuiz
								? question.codeSpec?.solution || ''
								: question.sequence
									? (question.sequenceItems || [])
											.filter((item) => item.role === 'blank')
											.map((item) => item.text)
											.join(' | ')
									: choices[correctIndex] || '',
						correct_answer_index: correctIndex,
						random_choices: !!question.randomChoices,
						sequence_order_matters: question.sequenceOrderMatters !== false,
						sequence_items: question.sequence
							? (question.sequenceItems || []).map((item, si) => ({
									text: item.text || '',
									role: item.role || 'blank',
									order: si
								}))
							: [],
						chess_spec:
							question.chessPuzzle || question.chessSpec?.fen
								? {
										fen: question.chessSpec?.fen || '',
										orientation: question.chessSpec?.orientation || 'white',
										solution_uci: question.chessSpec?.solution_uci || [],
										arrows: question.chessSpec?.arrows || []
									}
								: null,
						code_spec:
							question.codeQuiz || question.codeSpec?.solution
								? {
										language: question.codeSpec?.language || 'plaintext',
										solution: question.codeSpec?.solution || ''
									}
								: null,
						diagram_spec:
							question.diagramQuiz || question.diagramSpec?.expected_code
								? {
										format: question.diagramSpec?.format || 'auto',
										starter_code: question.diagramSpec?.starter_code || '',
										expected_code: question.diagramSpec?.expected_code || '',
										expected_graph: question.diagramSpec?.expected_graph || {
											format: 'unknown',
											nodes: [],
											edges: []
										}
									}
								: null,
						has_choice_images: hasChoiceImages,
						explanation: question.explanation || '',
						worked_solution: question.workedSolution || '',
						source_citation: question.sourceCitation || '',
						per_question_time_seconds:
							perQuestionTimerEnabled && question.perQuestionTimeSeconds != null
								? clampPerQuestionSeconds(question.perQuestionTimeSeconds)
								: null
					};
					if (sectionsForSave.length > 0) {
						const sectionIndex = resolveAuthoringSectionIndex(question, sectionsForSave);
						if (sectionIndex != null) {
							qData.section_index = sectionIndex;
							const sec = sectionsForSave[sectionIndex];
							if (sec.id) qData.section = sec.id;
						}
					}
					if (question.question_image) {
						qData.question_image = await toSaveableImage(question.question_image);
						qData.question_image_url = '';
					} else {
						const stored = resolveStoredUrl(
							null,
							question.question_image_url,
							question.question_image_preview
						);
						qData.question_image = null;
						qData.question_image_url = stored || '';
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
				(typeof data === 'string' ? data : null);
			toast.error(detail || 'Failed to update quiz.');
			console.error('Quiz update failed', data || error);
		} finally {
			setSaving(false);
		}
	};

	if (loading) return <LoadingScreen />;

	return (
		<div className={cn('pb-20', reviewing ? 'lg:pb-24' : 'lg:pb-0')}>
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
							aria-label="Quiz settings"
							title="Quiz settings"
							disabled={reviewing}
							onClick={() => setSettingsOpen(true)}
						>
							<SlidersHorizontal size={16} />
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
							onLayoutChange={setQuestionLayout}
						/>
					)}
				</div>

				{jsonView ? (
					<Suspense fallback={<Card className="text-muted p-5 text-sm">Loading JSON editor…</Card>}>
						<QuizJsonEditor
							jsonText={quizJson.jsonText}
							diagnostics={quizJson.diagnostics}
							disabled={reviewing}
							persistIds
							onChange={quizJson.applyJsonText}
							onFocus={quizJson.onJsonFocus}
							onBlur={quizJson.onJsonBlur}
							onFormat={quizJson.formatFromForm}
							onCopy={quizJson.copyJson}
							onDownload={quizJson.downloadJson}
						/>
					</Suspense>
				) : (
					<>
						{effectiveQuestionLayout === QUESTION_LAYOUT_SECTION && sectionLayoutAvailable && (
							<SectionQuestionNavigator
								groups={sectionGroups}
								sectionPage={sectionPage}
								onSectionPageChange={setSectionPage}
							/>
						)}

						{visibleSectionGroups.map(({ section, questions: groupQuestions }) => (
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
										const index = authoringQuestions.findIndex((q) => q.id === question.id);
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
																		{...questionAuthoringMoveState(
																			questions,
																			sections,
																			question.id
																		)}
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
																!reviewing &&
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
															onChange={(e) =>
																!reviewing && handleQuestionImageUpload(question.id, e)
															}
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
																		questionType={questionTypeFromFlags(question)}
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
																			disabled={reviewing}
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
																			value={question.choices[0] || ''}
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
																				disabled={reviewing}
																				className={cn(
																					'mt-2 flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 transition',
																					question.correctAnswerIndex === ci
																						? 'border-primary bg-primary'
																						: 'border-line bg-surface'
																				)}
																				onClick={() =>
																					handleInputChange(question.id, 'correctAnswerIndex', ci)
																				}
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
																						!reviewing && setChoiceImageUrl(question.id, ci, url)
																					}
																					onPreview={openImagePreview}
																					onChange={(e) =>
																						!reviewing &&
																						handleChoiceImageUpload(question.id, ci, e)
																					}
																					onClear={() =>
																						!reviewing && removeChoiceImage(question.id, ci)
																					}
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
								{section && !reviewing && (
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
						))}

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

			<QuizSettingsModal
				open={settingsOpen}
				onClose={() => setSettingsOpen(false)}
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
				footer={
					<Button
						className="w-full cursor-pointer sm:w-auto"
						loading={saving}
						disabled={reviewing}
						onClick={handleUpdateQuiz}
					>
						Save changes
					</Button>
				}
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
		</div>
	);
}
