import { answersEqual } from '../../lib/mathAnswersEqual';
import { isExternalOrStaticImageUrl, resolveQuizImageSrc } from '../../lib/quizImages';
import {
	chessPuzzleAnswered,
	chessPuzzleCredit,
	CHESS_PUZZLE_TYPE,
	emptyChessSpec,
	hasChessBoard,
	isChessPuzzle,
	isChessPuzzleQuestion,
	normalizeChessSpec,
	userPliesFromSolution
} from '../../lib/chessHelpers';
import {
	CODE_QUESTION_TYPE,
	codeQuestionAnswered,
	codeQuestionCredit,
	emptyCodeSpec,
	isCodeQuestion,
	isCodeType,
	normalizeCodeSpec
} from '../../lib/codeHelpers';
import { formatCodeStyle } from '../../lib/codeAnswersEqual';
import {
	DIA_FULL_TYPE,
	diagramAnswered,
	diagramCredit,
	diagramDiffForAnswer,
	diagramGraphSummary,
	emptyDiagramSpec,
	expectedDiagramGraph,
	isDiagramFullType,
	isDiagramQuestion,
	normalizeDiagramSpec
} from '../../lib/diagramHelpers';

export {
	chessPuzzleAnswered,
	chessPuzzleCredit,
	CHESS_PUZZLE_TYPE,
	emptyChessSpec,
	hasChessBoard,
	isChessPuzzle,
	isChessPuzzleQuestion,
	normalizeChessSpec,
	userPliesFromSolution,
	CODE_QUESTION_TYPE,
	codeQuestionAnswered,
	codeQuestionCredit,
	emptyCodeSpec,
	isCodeQuestion,
	isCodeType,
	normalizeCodeSpec,
	formatCodeStyle,
	DIA_FULL_TYPE,
	diagramAnswered,
	diagramCredit,
	diagramDiffForAnswer,
	isDiagramFullType,
	isDiagramQuestion
};

const MATH_TYPES = new Set([
	'MUL-COM',
	'COM',
	'IDE-COM',
	'SEQ-FUL-COM',
	'SEQ-GAP-COM',
	'SEQ-NXT-COM'
]);
const ID_TYPES = new Set(['IDE', 'IDE-COM']);
const SEQ_TYPES = new Set([
	'SEQ-FUL',
	'SEQ-GAP',
	'SEQ-NXT',
	'SEQ-FUL-COM',
	'SEQ-GAP-COM',
	'SEQ-NXT-COM'
]);

/**
 * Disable OS/browser autocorrect, spellcheck, and form autocomplete on plain
 * IDE text fields. Does not affect in-app answer_suggestions_enabled UI.
 * Spread onto plain IDE <input> / <textarea> (not IDE-COM / MathLive).
 */
export const PLAIN_IDE_TEXT_INPUT_AUTO_OFF = {
	autoComplete: 'off',
	autoCorrect: 'off',
	autoCapitalize: 'off',
	spellCheck: false,
	inputMode: 'text',
	'data-1p-ignore': 'true',
	'data-lpignore': 'true',
	'data-form-type': 'other'
};

const QUESTION_TYPE_LABELS = {
	MUL: 'Multiple choice',
	IDE: 'Identification',
	'MUL-COM': 'Multiple choice · math',
	'IDE-COM': 'Identification · math',
	COM: 'Computational',
	'SEQ-FUL': 'Sequence · full list',
	'SEQ-GAP': 'Sequence · gap fill',
	'SEQ-NXT': 'Sequence · next step',
	'SEQ-FUL-COM': 'Sequence · full list · math',
	'SEQ-GAP-COM': 'Sequence · gap fill · math',
	'SEQ-NXT-COM': 'Sequence · next step · math',
	'CHS-PUZ': 'Chess puzzle',
	COD: 'Code',
	'DIA-FULL': 'Diagram · build by code'
};

export const SEQUENCE_ITEM_MIN = 2;
export const SEQUENCE_ITEM_MAX = 100;
export const SEQUENCE_PLACEHOLDER = /\{\{(\d+)\}\}/g;

let sectionKeyCounter = 0;
let questionClientIdCounter = 0;

export function createSectionKey() {
	sectionKeyCounter += 1;
	return `sec-${Date.now()}-${sectionKeyCounter}`;
}

export function createQuestionClientId() {
	questionClientIdCounter += 1;
	return `new-${Date.now()}-${questionClientIdCounter}`;
}

/** Coerce API section PK / nested object to a comparable id. */
export function canonicalSectionId(value) {
	if (value == null || value === '') return null;
	if (typeof value === 'object') return value.id ?? value.pk ?? null;
	return value;
}

export function createSection(overrides = {}) {
	return {
		clientKey: createSectionKey(),
		id: null,
		title: 'New section',
		order: 0,
		...overrides
	};
}

/**
 * Apply AI generate payload sections onto authoring state shapes.
 * Returns { sections, questions } ready for setState.
 * mapQuestion(q, index) must return a question object (may omit sectionKey).
 */
export function applyGeneratedSections(quizData, mapQuestion) {
	const questionsRaw = Array.isArray(quizData?.questions) ? quizData.questions : [];
	const sectionsRaw = Array.isArray(quizData?.sections) ? quizData.sections : [];

	if (!questionsRaw.length) {
		return { sections: [], questions: [] };
	}

	if (!sectionsRaw.length) {
		return {
			sections: [],
			questions: questionsRaw.map((q, i) => {
				const mapped = mapQuestion(q, i);
				return { ...mapped, sectionKey: null };
			})
		};
	}

	const sections = sectionsRaw.map((sec, index) =>
		createSection({
			title: sec.title || `Section ${index + 1}`,
			order: sec.order ?? index
		})
	);

	const questions = questionsRaw.map((q, i) => {
		const mapped = mapQuestion(q, i);
		let idx =
			typeof q.sectionIndex === 'number'
				? q.sectionIndex
				: typeof q.section_index === 'number'
					? q.section_index
					: -1;
		if (idx < 0 && q.section) {
			const key = String(q.section).toLowerCase();
			idx = sectionsRaw.findIndex((s) => String(s.title || '').toLowerCase() === key);
		}
		if (idx < 0 || idx >= sections.length) idx = 0;
		return { ...mapped, sectionKey: sections[idx].clientKey };
	});

	return { sections, questions };
}

export function getChoiceData(choice) {
	if (typeof choice === 'object' && choice !== null) {
		const text = choice.text == null ? '' : String(choice.text);
		const image =
			choice.image_display ||
			(typeof choice.image === 'string' ? choice.image : null) ||
			choice.image_url ||
			null;
		return {
			text,
			image: image || null,
			id: choice.id
		};
	}
	return { text: choice == null ? '' : String(choice), image: null, id: undefined };
}

/** Prefer stored correct_answer; fall back to choices[correct_answer_index]. */
export function resolveCorrectAnswer(question) {
	const stored = String(question?.correct_answer ?? '').trim();
	if (stored) return String(question.correct_answer);
	if (isDiagramQuestion(question)) {
		return diagramGraphSummary(expectedDiagramGraph(question));
	}
	if (isSequence(question?.question_type)) {
		const blanks = sequenceBlanks(question?.sequence_items);
		return blanks
			.map((item) => String(item.text ?? '').trim())
			.filter(Boolean)
			.join(' | ');
	}
	if (isChessPuzzleQuestion(question)) {
		const spec = normalizeChessSpec(question?.chess_spec);
		if (!spec) return stored;
		return userPliesFromSolution(spec.fen, spec.solution_uci).join(' | ');
	}
	if (isCodeQuestion(question)) {
		const spec = normalizeCodeSpec(question?.code_spec || question?.codeSpec);
		return spec?.solution ?? stored;
	}
	const choices = Array.isArray(question?.choices) ? question.choices : [];
	let idx = Number(question?.correct_answer_index);
	if (!Number.isInteger(idx) || idx < 0) idx = 0;
	if (choices.length === 0) return '';
	if (idx >= choices.length) idx = 0;
	return getChoiceData(choices[idx]).text;
}

export function isMathematical(questionType) {
	return MATH_TYPES.has(questionType);
}

export function isIdentification(questionType) {
	return ID_TYPES.has(questionType);
}

export function isSequence(questionType) {
	return SEQ_TYPES.has(questionType) || String(questionType || '').startsWith('SEQ');
}

export function questionTypeLabel(questionType) {
	return QUESTION_TYPE_LABELS[questionType] || questionType || 'Question';
}

export function sequenceModeFromType(questionType) {
	const t = String(questionType || '');
	if (t.startsWith('SEQ-FUL')) return 'full';
	if (t.startsWith('SEQ-NXT')) return 'next';
	if (t.startsWith('SEQ')) return 'gap';
	return 'gap';
}

export function questionTypeFromFlags({
	mathematical,
	identification,
	sequence,
	sequenceMode,
	chessPuzzle,
	codeQuiz,
	diagramQuiz
}) {
	if (chessPuzzle) return CHESS_PUZZLE_TYPE;
	if (codeQuiz) return CODE_QUESTION_TYPE;
	if (diagramQuiz) return DIA_FULL_TYPE;
	if (sequence) {
		const mode =
			sequenceMode === 'full' ? 'SEQ-FUL' : sequenceMode === 'next' ? 'SEQ-NXT' : 'SEQ-GAP';
		return mathematical ? `${mode}-COM` : mode;
	}
	if (mathematical) return identification ? 'IDE-COM' : 'MUL-COM';
	return identification ? 'IDE' : 'MUL';
}

export function flagsFromQuestionType(questionType) {
	const t = String(questionType || 'MUL');
	const sequence = t.startsWith('SEQ');
	return {
		mathematical: MATH_TYPES.has(t) || t.endsWith('-COM'),
		identification: t === 'IDE' || t === 'IDE-COM',
		sequence,
		chessPuzzle: isChessPuzzle(t),
		codeQuiz: isCodeType(t),
		diagramQuiz: isDiagramFullType(t),
		sequenceMode: sequenceModeFromType(t)
	};
}

export function formatScore(value) {
	const n = Number(value);
	if (!Number.isFinite(n)) return '0';
	return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

let sequenceItemKeyCounter = 0;
export function createSequenceItemClientKey() {
	sequenceItemKeyCounter += 1;
	return `seq-item-${Date.now()}-${sequenceItemKeyCounter}`;
}

export function defaultSequenceItems(mode = 'gap') {
	if (mode === 'full') {
		return [
			{ clientKey: createSequenceItemClientKey(), text: '', role: 'blank', order: 0 },
			{ clientKey: createSequenceItemClientKey(), text: '', role: 'blank', order: 1 },
			{ clientKey: createSequenceItemClientKey(), text: '', role: 'blank', order: 2 }
		];
	}
	if (mode === 'next') {
		return [
			{ clientKey: createSequenceItemClientKey(), text: '', role: 'given', order: 0 },
			{ clientKey: createSequenceItemClientKey(), text: '', role: 'given', order: 1 },
			{ clientKey: createSequenceItemClientKey(), text: '', role: 'blank', order: 2 }
		];
	}
	return [
		{ clientKey: createSequenceItemClientKey(), text: '', role: 'given', order: 0 },
		{ clientKey: createSequenceItemClientKey(), text: '', role: 'blank', order: 1 },
		{ clientKey: createSequenceItemClientKey(), text: '', role: 'given', order: 2 }
	];
}

export function normalizeSequenceItems(raw) {
	const list = Array.isArray(raw) ? raw : [];
	return list.map((item, i) => ({
		id: item.id,
		clientKey: item.clientKey || createSequenceItemClientKey(),
		text: item.text == null ? '' : String(item.text),
		role: item.role === 'given' || item.role === 'distractor' ? item.role : 'blank',
		order: typeof item.order === 'number' ? item.order : i
	}));
}

/** Clone an authoring question as a new unsaved row (insert after the original). */
export function duplicateAuthoringQuestion(question) {
	const sequenceItems = (question.sequenceItems || []).map((item, i) => ({
		text: item.text,
		role: item.role,
		order: i,
		clientKey: createSequenceItemClientKey()
	}));
	return {
		...question,
		id: createQuestionClientId(),
		choices: [...(question.choices || [])],
		choiceImages: [...(question.choiceImages || [])],
		choiceImagePreviews: [...(question.choiceImagePreviews || [])],
		choiceImageUrls: [...(question.choiceImageUrls || [])],
		sequenceItems,
		chessSpec: question.chessSpec ? { ...question.chessSpec } : emptyChessSpec(),
		codeSpec: question.codeSpec ? { ...question.codeSpec } : emptyCodeSpec(),
		diagramSpec: question.diagramSpec
			? JSON.parse(JSON.stringify(question.diagramSpec))
			: emptyDiagramSpec(),
		_jsonId: undefined,
		_jsonIndex: undefined,
		_reviewKind: undefined,
		_priorTitle: undefined
	};
}

export function sequenceBlanks(items) {
	return (items || []).filter((item) => item.role === 'blank');
}

export function shuffleSequenceItems(items) {
	const next = [...(items || [])];
	for (let i = next.length - 1; i > 0; i -= 1) {
		const j = Math.floor(Math.random() * (i + 1));
		[next[i], next[j]] = [next[j], next[i]];
	}
	return next;
}

export function interpolateSequenceStem(stem, items) {
	const list = items || [];
	return String(stem || '').replace(/\{\{(\d+)\}\}/g, (_, raw) => {
		const n = Number(raw);
		const item = list[n - 1];
		if (!item) return `{{${raw}}}`;
		if (item.role === 'blank') return '____';
		return String(item.text || '').trim() || `{{${raw}}}`;
	});
}

export function authoringChessFields(raw, flags = {}) {
	const spec = normalizeChessSpec(raw?.chess_spec || raw?.chessSpec);
	const chessPuzzle = !!(
		flags.chessPuzzle ||
		raw?.chessPuzzle ||
		isChessPuzzle(raw?.question_type) ||
		(spec?.solution_uci?.length ?? 0) > 0
	);
	return {
		chessPuzzle,
		chessSpec: spec || emptyChessSpec()
	};
}

export function authoringCodeFields(raw, flags = {}) {
	const spec = normalizeCodeSpec(raw?.code_spec || raw?.codeSpec);
	const codeQuiz = !!(
		flags.codeQuiz ||
		raw?.codeQuiz ||
		isCodeType(raw?.question_type) ||
		Boolean(spec?.solution?.trim())
	);
	return {
		codeQuiz,
		codeSpec: spec || emptyCodeSpec()
	};
}

export function authoringDiagramFields(raw, flags = {}) {
	const spec = normalizeDiagramSpec(raw?.diagram_spec || raw?.diagramSpec);
	const diagramQuiz = !!(
		flags.diagramQuiz ||
		raw?.diagramQuiz ||
		isDiagramFullType(raw?.question_type) ||
		Boolean(spec?.expected_code?.trim()) ||
		(spec?.expected_graph?.nodes?.length ?? 0) > 0
	);
	return {
		diagramQuiz,
		diagramSpec: spec || emptyDiagramSpec()
	};
}

export function authoringSequenceFields(raw, flags = {}) {
	const sequence = !!(flags.sequence || raw?.sequence);
	const sequenceMode =
		flags.sequenceMode || raw?.sequenceMode || sequenceModeFromType(raw?.question_type);
	const source = raw?.sequence_items || raw?.sequenceItems;
	return {
		sequence,
		sequenceMode,
		sequenceOrderMatters: raw?.sequence_order_matters ?? raw?.sequenceOrderMatters ?? true,
		sequenceItems: sequence
			? normalizeSequenceItems(source?.length ? source : defaultSequenceItems(sequenceMode))
			: []
	};
}

/** Map a quiz API question payload to the authoring state shape. */
export function authoringQuestionFromApi(question, index = 0, sections = []) {
	const raw = question || {};
	const rawChoices = [...(raw.choices || [])].sort((a, b) => {
		const aId = typeof a === 'object' && a !== null ? Number(a.id) || 0 : 0;
		const bId = typeof b === 'object' && b !== null ? Number(b.id) || 0 : 0;
		return aId - bId;
	});
	const choices = rawChoices.map((choice) =>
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
	const flags = flagsFromQuestionType(raw.question_type);
	const padTo = Math.max(choices.length, flags.identification ? 1 : 4);
	while (choices.length < padTo) choices.push('');
	while (choiceImagePreviews.length < padTo) choiceImagePreviews.push(null);
	while (choiceImageUrls.length < padTo) choiceImageUrls.push('');

	const storedIndex = Number(raw.correct_answer_index);
	const matchedIndex = choices.findIndex((choice) => choice === raw.correct_answer);
	const correctAnswerIndex =
		Number.isInteger(storedIndex) && storedIndex >= 0 && storedIndex < choices.length
			? storedIndex
			: matchedIndex >= 0
				? matchedIndex
				: 0;
	const hasChoiceImages =
		!!raw.has_choice_images ||
		choiceImagePreviews.some(Boolean) ||
		choiceImageUrls.some(Boolean);
	const questionUrl =
		raw.question_image_url ||
		(isExternalOrStaticImageUrl(raw.question_image) ? raw.question_image : '');

	return {
		id: raw.id || index + 1,
		title: raw.question || '',
		choices,
		choiceImages: Array(padTo).fill(null),
		choiceImagePreviews,
		choiceImageUrls,
		correctAnswerIndex,
		mathematical: flags.mathematical,
		identification: flags.identification,
		...authoringSequenceFields(raw, flags),
		...authoringChessFields(raw, flags),
		...authoringCodeFields(raw, flags),
		...authoringDiagramFields(raw, flags),
		randomChoices: !!raw.random_choices,
		hasChoiceImages,
		showChoiceImages: hasChoiceImages,
		question_image: null,
		question_image_preview:
			resolveQuizImageSrc(raw.question_image || questionUrl) || raw.question_image || null,
		question_image_url: questionUrl || '',
		explanation: raw.explanation || '',
		workedSolution: raw.worked_solution || '',
		sourceCitation: raw.source_citation || '',
		sectionKey: sections.length ? lookupAuthoringSectionKey(raw, sections) : null,
		perQuestionTimeSeconds: parseOptionalTimerSeconds(raw.per_question_time_seconds)
	};
}

/** Apply a single authoring field update while keeping question-type flags coherent. */
export function updateAuthoringQuestionField(question, field, value) {
	const next = { ...question, [field]: value };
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
		next.sequenceMode = question.sequenceMode || 'gap';
		if (!question.sequenceItems?.length) {
			next.sequenceItems = defaultSequenceItems(next.sequenceMode);
		}
	}
	if (field === 'sequenceMode' && question.sequence) {
		if (value === 'full') {
			next.sequenceItems = (question.sequenceItems || []).map((item) =>
				item.role === 'given' ? { ...item, role: 'blank' } : item
			);
		} else if (!(question.sequenceItems || []).length) {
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
		next.choiceImages = (question.choiceImages || []).map(() => null);
		next.choiceImagePreviews = (question.choiceImagePreviews || []).map(() => null);
		next.choiceImageUrls = (
			question.choiceImageUrls || (question.choices || []).map(() => '')
		).map(() => '');
	}
	return next;
}

export function toggleAuthoringChoiceImages(question) {
	const next = !question.showChoiceImages;
	if (next) return { ...question, showChoiceImages: true };
	return {
		...question,
		showChoiceImages: false,
		hasChoiceImages: false,
		choiceImages: (question.choiceImages || []).map(() => null),
		choiceImagePreviews: (question.choiceImagePreviews || []).map(() => null),
		choiceImageUrls: (
			question.choiceImageUrls || (question.choices || []).map(() => '')
		).map(() => '')
	};
}

export function removeAuthoringChoice(question, index) {
	return {
		...question,
		choices: (question.choices || []).filter((_, i) => i !== index),
		choiceImages: (question.choiceImages || []).filter((_, i) => i !== index),
		choiceImagePreviews: (question.choiceImagePreviews || []).filter((_, i) => i !== index),
		choiceImageUrls: (question.choiceImageUrls || []).filter((_, i) => i !== index)
	};
}

export function addAuthoringChoice(question) {
	return {
		...question,
		choices: [...(question.choices || []), ''],
		choiceImages: [...(question.choiceImages || []), null],
		choiceImagePreviews: [...(question.choiceImagePreviews || []), null],
		choiceImageUrls: [...(question.choiceImageUrls || []), '']
	};
}

export function updateAuthoringChoice(question, index, value) {
	return {
		...question,
		choices: (question.choices || []).map((choice, i) => (i === index ? value : choice))
	};
}

export function clearAuthoringQuestionImage(question) {
	return {
		...question,
		question_image: null,
		question_image_preview: null,
		question_image_url: ''
	};
}

export function setAuthoringQuestionImageFile(question, file, preview) {
	return {
		...question,
		question_image: file,
		question_image_preview: preview,
		question_image_url: ''
	};
}

export function setAuthoringQuestionImageUrl(question, url) {
	const trimmed = String(url || '').trim();
	return {
		...question,
		question_image: null,
		question_image_url: trimmed,
		question_image_preview: resolveQuizImageSrc(trimmed) || trimmed || null
	};
}

export function setAuthoringChoiceImageFile(question, choiceIndex, file, preview) {
	return {
		...question,
		choiceImages: (question.choiceImages || []).map((img, i) =>
			i === choiceIndex ? file : img
		),
		choiceImagePreviews: (question.choiceImagePreviews || []).map((p, i) =>
			i === choiceIndex ? preview : p
		),
		choiceImageUrls: (
			question.choiceImageUrls || (question.choices || []).map(() => '')
		).map((u, i) => (i === choiceIndex ? '' : u)),
		hasChoiceImages: true
	};
}

export function setAuthoringChoiceImageUrl(question, choiceIndex, url) {
	const trimmed = String(url || '').trim();
	const urls = [...(question.choiceImageUrls || (question.choices || []).map(() => ''))];
	while (urls.length < (question.choices || []).length) urls.push('');
	urls[choiceIndex] = trimmed;
	return {
		...question,
		choiceImages: (question.choiceImages || []).map((img, i) =>
			i === choiceIndex ? null : img
		),
		choiceImagePreviews: (question.choiceImagePreviews || []).map((p, i) =>
			i === choiceIndex ? resolveQuizImageSrc(trimmed) || trimmed || null : p
		),
		choiceImageUrls: urls,
		hasChoiceImages:
			urls.some(Boolean) ||
			(question.choiceImages || []).some((img, i) => i !== choiceIndex && img)
	};
}

export function removeAuthoringChoiceImage(question, choiceIndex) {
	return {
		...question,
		choiceImages: (question.choiceImages || []).map((img, i) =>
			i === choiceIndex ? null : img
		),
		choiceImagePreviews: (question.choiceImagePreviews || []).map((p, i) =>
			i === choiceIndex ? null : p
		),
		choiceImageUrls: (
			question.choiceImageUrls || (question.choices || []).map(() => '')
		).map((u, i) => (i === choiceIndex ? '' : u)),
		hasChoiceImages:
			(question.choiceImages || []).some((img, i) => i !== choiceIndex && img !== null) ||
			(question.choiceImageUrls || []).some((u, i) => i !== choiceIndex && u) ||
			(question.choiceImagePreviews || []).some((p, i) => i !== choiceIndex && p !== null)
	};
}

function imageToBase64(file) {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.readAsDataURL(file);
		reader.onload = () => resolve(reader.result);
		reader.onerror = reject;
	});
}

async function uploadableImageValue(value) {
	if (!value) return null;
	if (typeof value === 'string') {
		if (value.startsWith('data:image')) return value;
		return null;
	}
	return imageToBase64(value);
}

function storedImageUrl(urlField, preview) {
	if (urlField) return urlField;
	if (isExternalOrStaticImageUrl(preview)) return preview;
	return '';
}

function persistableQuestionId(value) {
	if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
	if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
		const n = Number(value.trim());
		if (Number.isInteger(n) && n > 0) return n;
	}
	return null;
}

/** Serialize an authoring question for PUT/PATCH; images become base64 or URLs. */
export async function authoringQuestionToApi(
	question,
	{ order, includeOrder = false, perQuestionTimerEnabled = false } = {}
) {
	const choices = question.choices || [];
	const correctIndex = Math.max(
		0,
		Math.min(question.correctAnswerIndex || 0, Math.max(choices.length - 1, 0))
	);
	const choiceImageUrls = [];
	const choiceImages = await Promise.all(
		choices.map(async (_choice, i) => {
			const file = question.choiceImages?.[i];
			const url = question.choiceImageUrls?.[i] || '';
			const preview = question.choiceImagePreviews?.[i];
			if (file) {
				choiceImageUrls.push('');
				return uploadableImageValue(file);
			}
			const stored = storedImageUrl(url, preview);
			choiceImageUrls.push(stored);
			return null;
		})
	);
	const hasChoiceImages =
		!!question.hasChoiceImages ||
		choiceImages.some(Boolean) ||
		choiceImageUrls.some(Boolean);
	const special = question.sequence || question.chessPuzzle || question.codeQuiz || question.diagramQuiz;

	const numericId = persistableQuestionId(question.id);
	const payload = {
		...(includeOrder && numericId != null ? { id: numericId } : {}),
		question: question.title || '',
		question_type: questionTypeFromFlags(question),
		...(includeOrder ? { order: order ?? 0 } : {}),
		choices_array: special ? [] : choices,
		choice_images: special ? [] : choiceImages,
		choice_image_urls: special ? [] : choiceImageUrls,
		correct_answer: question.diagramQuiz
			? (question.diagramSpec?.expected_graph?.nodes || [])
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
			perQuestionTimerEnabled &&
			question.perQuestionTimeSeconds != null &&
			question.perQuestionTimeSeconds !== ''
				? parsePerQuestionSeconds(question.perQuestionTimeSeconds)
				: null
	};

	if (question.question_image) {
		payload.question_image = await uploadableImageValue(question.question_image);
		payload.question_image_url = '';
	} else {
		payload.question_image = null;
		payload.question_image_url =
			storedImageUrl(question.question_image_url, question.question_image_preview) || '';
	}
	return payload;
}

export function accuracyTone(accuracy) {
	const value = Number.parseFloat(accuracy);
	if (Number.isNaN(value)) return 'primary';
	if (value >= 80) return 'success';
	if (value >= 50) return 'warning';
	return 'danger';
}

/** Normalize attempt list payloads from GET /quizzes/quiz/attempts/. */
export function normalizeAttemptList(payload) {
	if (!payload) return [];
	if (Array.isArray(payload)) return payload;
	if (Array.isArray(payload.data)) return payload.data;
	if (Array.isArray(payload.results)) return payload.results;
	return [];
}

/**
 * Derive score / total / accuracy from an attempt API object.
 * Prefers score_accuracy_data; falls back to legacy flat fields.
 */
export function getAttemptStats(attempt) {
	const sa = attempt?.score_accuracy_data;
	if (sa && typeof sa === 'object') {
		const score = Number(sa.score) || 0;
		const total = Number(sa.total_score) || 0;
		const accuracy =
			sa.accuracy != null
				? Number(sa.accuracy)
				: total > 0
					? Math.round((score / total) * 10000) / 100
					: 0;
		const sectionScores = Array.isArray(sa.section_scores) ? sa.section_scores : [];
		return { score, total, accuracy, complete: true, sectionScores };
	}

	const score = Number(attempt?.score) || 0;
	const total =
		Number(attempt?.total_score) || Number(attempt?.total) || Number(attempt?.total_questions) || 0;
	const accuracyRaw = attempt?.accuracy ?? attempt?.percentage;
	const accuracy =
		accuracyRaw != null
			? Number.parseFloat(accuracyRaw) || 0
			: total > 0
				? Math.round((score / total) * 10000) / 100
				: 0;

	return {
		score,
		total,
		accuracy,
		complete: Boolean(attempt?.score_accuracy || attempt?.score != null),
		sectionScores: []
	};
}

export function attemptScopeLabel(attempt) {
	if (!attempt) return 'All';
	if (attempt.full_quiz !== false) return 'All';
	const sections = Array.isArray(attempt.sections) ? attempt.sections : [];
	if (sections.length === 0) return 'All';
	return sections.map((s) => s.title || `Section ${s.id}`).join(', ');
}

export function attemptQuizMeta(attempt) {
	const quiz = attempt?.quiz_data || attempt?.quiz || {};
	const title =
		attempt?.quiz_title || (typeof quiz === 'object' ? quiz.quiz_title : null) || 'Quiz';
	const id =
		(typeof quiz === 'object' ? quiz.uuid || quiz.quiz_id : null) ||
		(typeof attempt?.quiz === 'string' || typeof attempt?.quiz === 'number' ? attempt.quiz : null);
	return { title, id };
}

/** Normalize sections from quiz API payload into authoring shape. */
export function normalizeQuizSections(quizOrSections) {
	const raw = Array.isArray(quizOrSections) ? quizOrSections : quizOrSections?.sections || [];
	if (!Array.isArray(raw) || raw.length === 0) return [];
	return raw
		.slice()
		.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.id ?? 0) - (b.id ?? 0))
		.map((sec, index) =>
			createSection({
				id: sec.id ?? null,
				title: sec.title || `Section ${index + 1}`,
				order: sec.order ?? index
			})
		);
}

/**
 * Map an API question onto an authoring section clientKey.
 * Tries section PK (number/string/nested object) then section_index.
 */
export function lookupAuthoringSectionKey(question, sections) {
	if (!sections?.length) return null;
	const byId = new Map();
	for (const section of sections) {
		if (section?.id == null) continue;
		byId.set(section.id, section.clientKey);
		byId.set(String(section.id), section.clientKey);
		const asNum = Number(section.id);
		if (Number.isFinite(asNum)) byId.set(asNum, section.clientKey);
	}
	const rawId = canonicalSectionId(question?.section ?? question?.section_id);
	if (rawId != null) {
		if (byId.has(rawId)) return byId.get(rawId);
		if (byId.has(String(rawId))) return byId.get(String(rawId));
		const asNum = Number(rawId);
		if (Number.isFinite(asNum) && byId.has(asNum)) return byId.get(asNum);
	}
	const idx =
		typeof question?.section_index === 'number'
			? question.section_index
			: typeof question?.sectionIndex === 'number'
				? question.sectionIndex
				: null;
	if (idx != null && idx >= 0 && idx < sections.length) return sections[idx].clientKey;
	return null;
}

/** Persistable section index; quizzes with sections never omit membership. */
export function resolveAuthoringSectionIndex(question, sections) {
	if (!sections?.length) return null;
	if (question?.sectionKey) {
		const idx = sections.findIndex((s) => s.clientKey === question.sectionKey);
		if (idx >= 0) return idx;
	}
	return 0;
}

/**
 * Re-attach questions whose sectionKey is missing or stale.
 * Prevents the unlabeled trailing "Questions" orphan group.
 */
export function stampAuthoringSectionKeys(questions, sections) {
	if (!sections?.length) {
		return (questions || []).map((q) => ({ ...q, sectionKey: null }));
	}
	const keys = new Set(sections.map((s) => s.clientKey));
	const fallback = sections[0].clientKey;
	return (questions || []).map((q) => ({
		...q,
		sectionKey: q.sectionKey && keys.has(q.sectionKey) ? q.sectionKey : fallback
	}));
}

export function questionsGroupedBySection(questions, sections) {
	if (!sections?.length) {
		return [{ section: null, questions: questions || [] }];
	}
	const byKey = new Map(sections.map((s) => [s.clientKey, []]));
	const fallbackKey = sections[0].clientKey;
	for (const q of questions || []) {
		const key = q.sectionKey && byKey.has(q.sectionKey) ? q.sectionKey : fallbackKey;
		byKey.get(key).push(q);
	}
	return sections.map((section) => ({
		section,
		questions: byKey.get(section.clientKey) || []
	}));
}

/** Stable quiz display/attempt order: section.order, then question.order, then id. */
export function sortQuestionsBySectionOrder(questions = [], sections = []) {
	const sectionOrder = new Map([...(sections || [])].map((s) => [String(s.id), s.order ?? 0]));
	return [...(questions || [])].sort((a, b) => {
		const aSid = canonicalSectionId(a.section ?? a.section_id);
		const bSid = canonicalSectionId(b.section ?? b.section_id);
		const aSecOrder =
			aSid == null
				? Number.POSITIVE_INFINITY
				: (sectionOrder.get(String(aSid)) ?? Number.POSITIVE_INFINITY);
		const bSecOrder =
			bSid == null
				? Number.POSITIVE_INFINITY
				: (sectionOrder.get(String(bSid)) ?? Number.POSITIVE_INFINITY);
		if (aSecOrder !== bSecOrder) return aSecOrder - bSecOrder;
		const aOrder = a.order ?? 0;
		const bOrder = b.order ?? 0;
		if (aOrder !== bOrder) return aOrder - bOrder;
		return (Number(a.id) || 0) - (Number(b.id) || 0);
	});
}

/** Group API quiz questions by section id (attempt / detail payloads). */
export function groupQuestionsByApiSection(questions, sections) {
	if (!sections?.length) {
		return [
			{
				section: null,
				questions: sortQuestionsBySectionOrder(questions || [], sections)
			}
		];
	}
	const sorted = [...sections].sort(
		(a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.id ?? 0) - (b.id ?? 0)
	);
	const byId = new Map(sorted.map((s) => [String(s.id), []]));
	const orphan = [];
	for (const q of questions || []) {
		const sid = canonicalSectionId(q.section ?? q.section_id);
		if (sid != null && byId.has(String(sid))) byId.get(String(sid)).push(q);
		else orphan.push(q);
	}
	const sortWithin = (list) =>
		[...list].sort(
			(a, b) => (a.order ?? 0) - (b.order ?? 0) || (Number(a.id) || 0) - (Number(b.id) || 0)
		);
	const groups = sorted.map((section) => ({
		section,
		questions: sortWithin(byId.get(String(section.id)) || [])
	}));
	if (orphan.length) {
		groups.push({ section: null, questions: sortWithin(orphan) });
	}
	return groups.filter((g) => g.questions.length > 0);
}

export function canUseSectionQuestionLayout(sections) {
	return Array.isArray(sections) && sections.length >= 2;
}

/** Flat question list from section groups (preserves within-group order). */
export function flattenGroupedQuestions(groups) {
	return (groups || []).flatMap((g) => g.questions || []);
}

/**
 * Swap a question with its neighbor inside the same section (or the single
 * ungrouped list when there are no sections). direction: -1 up, +1 down.
 */
export function moveQuestionWithinSection(questions, sections, questionId, direction) {
	const groups = questionsGroupedBySection(questions, sections);
	for (const group of groups) {
		const idx = group.questions.findIndex((q) => q.id === questionId);
		if (idx < 0) continue;
		const swapWith = idx + direction;
		if (swapWith < 0 || swapWith >= group.questions.length) return questions;
		const next = [...group.questions];
		[next[idx], next[swapWith]] = [next[swapWith], next[idx]];
		const sectionKey = group.section?.clientKey ?? null;
		group.questions = sectionKey ? next.map((q) => ({ ...q, sectionKey })) : next;
		return flattenGroupedQuestions(groups);
	}
	return questions;
}

/**
 * Move a question to the first (`start`) or last (`end`) slot in its section.
 */
export function moveQuestionToSectionEdge(questions, sections, questionId, edge) {
	const groups = questionsGroupedBySection(questions, sections);
	for (const group of groups) {
		const idx = group.questions.findIndex((q) => q.id === questionId);
		if (idx < 0) continue;
		const last = group.questions.length - 1;
		const target = edge === 'end' ? last : 0;
		if (idx === target || last < 0) return questions;
		const next = [...group.questions];
		const [moved] = next.splice(idx, 1);
		next.splice(target, 0, moved);
		const sectionKey = group.section?.clientKey ?? null;
		group.questions = sectionKey ? next.map((q) => ({ ...q, sectionKey })) : next;
		return flattenGroupedQuestions(groups);
	}
	return questions;
}

export function questionAuthoringCardId(questionId) {
	return `authoring-q-${questionId}`;
}

/** App main scroller used by attempt + authoring scroll-to-center helpers. */
export function getAttemptScroller() {
	if (typeof document === 'undefined') return null;
	return document.getElementById('main-content');
}

/**
 * Center an element in #main-content (nested overflow; works in Tauri WebKit).
 * Falls back to scrollIntoView when the scroller is missing.
 */
export function scrollAttemptElementToCenter(el, { behavior = 'smooth' } = {}) {
	if (!el) return;
	const scroller = getAttemptScroller();
	if (!scroller) {
		el.scrollIntoView?.({ behavior, block: 'center', inline: 'nearest' });
		return;
	}
	const scrollerRect = scroller.getBoundingClientRect();
	const elRect = el.getBoundingClientRect();
	const delta = elRect.top + elRect.height / 2 - (scrollerRect.top + scrollerRect.height / 2);
	if (Math.abs(delta) < 1) return;
	scroller.scrollBy({ top: delta, behavior });
}

/** True when el is a sequence blank input / math-field under [data-sequence-answer]. */
export function isSequenceBlankControl(el) {
	if (!el || typeof el.closest !== 'function') return false;
	if (!el.closest('[data-sequence-answer]')) return false;
	const tag = el.tagName?.toLowerCase?.();
	return tag === 'input' || tag === 'textarea' || tag === 'math-field';
}

/** Center a question card in #main-content after in-section reorder. */
export function scrollAuthoringQuestionIntoView(questionId) {
	if (questionId == null || typeof document === 'undefined') return;
	const run = () => {
		const el = document.getElementById(questionAuthoringCardId(questionId));
		if (!el) return;
		scrollAttemptElementToCenter(el);
	};
	requestAnimationFrame(() => requestAnimationFrame(run));
}

/**
 * Move a question to the previous/next section (appends to destination).
 * Empty source sections are allowed. Returns { questions, targetKey }.
 */
export function transferQuestionToAdjacentSection(questions, sections, questionId, direction) {
	if (!sections?.length) return { questions, targetKey: null };

	const groups = questionsGroupedBySection(questions, sections);
	let fromGi = -1;
	let fromQi = -1;
	for (let gi = 0; gi < groups.length; gi += 1) {
		const qi = groups[gi].questions.findIndex((q) => q.id === questionId);
		if (qi >= 0) {
			fromGi = gi;
			fromQi = qi;
			break;
		}
	}
	if (fromGi < 0) return { questions, targetKey: null };

	const sectionKeys = sections.map((s) => s.clientKey);
	const fromKey =
		groups[fromGi].section?.clientKey ?? groups[fromGi].questions[fromQi]?.sectionKey ?? null;
	const fromSecIdx = fromKey != null ? sectionKeys.indexOf(fromKey) : -1;
	const toSecIdx =
		fromSecIdx >= 0 ? fromSecIdx + direction : direction > 0 ? 0 : sectionKeys.length - 1;
	if (toSecIdx < 0 || toSecIdx >= sectionKeys.length) {
		return { questions, targetKey: null };
	}

	const targetKey = sectionKeys[toSecIdx];
	const [moved] = groups[fromGi].questions.splice(fromQi, 1);
	const updated = { ...moved, sectionKey: targetKey };
	const toGi = groups.findIndex((g) => g.section?.clientKey === targetKey);
	if (toGi >= 0) groups[toGi].questions.push(updated);
	else return { questions, targetKey: null };

	return { questions: flattenGroupedQuestions(groups), targetKey };
}

/** Button enablement for in-section up/down and adjacent-section transfer. */
export function questionAuthoringMoveState(questions, sections, questionId) {
	return (
		buildQuestionAuthoringMoveStates(questions, sections).get(questionId) || {
			canMoveUp: false,
			canMoveDown: false,
			canTransferPrev: false,
			canTransferNext: false
		}
	);
}

/** Compute every question's reorder/transfer button state in one grouped pass. */
export function buildQuestionAuthoringMoveStates(questions, sections) {
	const groups = questionsGroupedBySection(questions, sections);
	const sectionKeys = (sections || []).map((s) => s.clientKey);
	const hasSections = sectionKeys.length >= 2;
	const sectionIndexByKey = new Map(sectionKeys.map((key, index) => [key, index]));
	const states = new Map();
	for (const group of groups) {
		const fromKey = group.section?.clientKey ?? null;
		const fromSecIdx = fromKey != null ? (sectionIndexByKey.get(fromKey) ?? -1) : -1;
		const lastIndex = group.questions.length - 1;
		group.questions.forEach((question, index) => {
			states.set(question.id, {
				canMoveUp: index > 0,
				canMoveDown: index < lastIndex,
				canTransferPrev: hasSections && (fromSecIdx > 0 || fromSecIdx < 0),
				canTransferNext:
					hasSections && (fromSecIdx >= 0 ? fromSecIdx < sectionKeys.length - 1 : true)
			});
		});
	}
	return states;
}

export function buildAnswerRecords(questions) {
	return questions.map((q) => ({
		id: q.id,
		question: q.question,
		correctAnswer: resolveCorrectAnswer(q),
		questionType: q.question_type,
		userAnswer: '',
		userSequence: [],
		userChessMoves: [],
		userDiagramCode: ''
	}));
}

/** Strip attempt rows to the fields the submit API grades (avoids oversized / non-JSON payloads). */
export function serializeAnswersForSubmit(answers) {
	return (answers || []).map((row) => {
		const userSequence = Array.isArray(row?.userSequence)
			? row.userSequence.map((item) => {
					if (!item || typeof item !== 'object') return item;
					return {
						id: item.id,
						text: item.text ?? ''
					};
				})
			: [];
		const userChessMoves = Array.isArray(row?.userChessMoves)
			? row.userChessMoves
					.map((move) => {
						if (typeof move === 'string') return move.trim();
						if (move && typeof move === 'object') {
							const uci = move.uci || move.move;
							if (uci) return String(uci).trim();
							if (move.from && move.to) {
								return `${move.from}${move.to}${move.promotion || ''}`.trim();
							}
						}
						return '';
					})
					.filter(Boolean)
			: [];
		return {
			id: row?.id,
			userAnswer: row?.userAnswer ?? '',
			userSequence,
			userChessMoves,
			userDiagramCode: typeof row?.userDiagramCode === 'string' ? row.userDiagramCode : ''
		};
	});
}

export function extractSubmitError(err, fallback = 'Failed to submit answers.') {
	const data = err?.response?.data;
	if (!data) {
		return err?.message || fallback;
	}
	if (typeof data.error === 'string' && data.error.trim()) {
		return data.error;
	}
	if (typeof data.detail === 'string' && data.detail.trim()) {
		return data.detail;
	}
	if (Array.isArray(data.detail)) {
		return data.detail
			.map((item) => {
				if (typeof item === 'string') return item;
				if (item && typeof item === 'object') {
					return String(item.string || item.message || item);
				}
				return String(item);
			})
			.filter(Boolean)
			.join('; ');
	}
	return fallback;
}

export function sequenceQuestionAnswered(question, answer) {
	const blanks = sequenceBlanks(question?.sequence_items);
	if (!blanks.length) return false;
	const byId = new Map(
		(answer?.userSequence || []).map((row) => [row.id, String(row.text ?? '').trim()])
	);
	return blanks.every((item) => byId.get(item.id));
}

export function sequenceSlotCredit(question, answer) {
	const blanks = sequenceBlanks(question?.sequence_items);
	if (!blanks.length) return 0;
	const qtype = question?.question_type;
	const userSeq = answer?.userSequence || [];
	const byId = new Map(userSeq.map((row) => [row.id, row.text ?? '']));
	const orderMatters = question?.sequence_order_matters !== false;
	let hits = 0;
	if (orderMatters) {
		for (const item of blanks) {
			if (answersEqual(item.text, byId.get(item.id) ?? '', { questionType: qtype })) hits += 1;
		}
	} else {
		const remaining = userSeq.map((row) => row.text ?? '');
		for (const item of blanks) {
			const idx = remaining.findIndex((text) =>
				answersEqual(item.text, text, { questionType: qtype })
			);
			if (idx >= 0) {
				hits += 1;
				remaining.splice(idx, 1);
			}
		}
	}
	return Math.round((hits / blanks.length) * 100) / 100;
}

/**
 * Per-blank correct/incorrect for attempt cues.
 * itemIds: only grade these blank ids (progressive Enter checks); omit for all blanks.
 * order_matters false → bag-match (each checked blank consumes one matching correct text).
 */
export function sequenceBlankVerdicts(question, answer, { itemIds, items } = {}) {
	const blanks = sequenceBlanks(items || question?.sequence_items);
	const verdicts = new Map();
	if (!blanks.length) return verdicts;

	const qtype = question?.question_type;
	const byId = new Map((answer?.userSequence || []).map((row) => [row.id, row.text ?? '']));
	const orderMatters = question?.sequence_order_matters !== false;
	const idFilter = itemIds == null ? null : new Set(itemIds);

	if (orderMatters) {
		for (const item of blanks) {
			if (idFilter && !idFilter.has(item.id)) continue;
			verdicts.set(
				item.id,
				answersEqual(item.text, byId.get(item.id) ?? '', { questionType: qtype })
			);
		}
		return verdicts;
	}

	const remainingCorrect = blanks.map((item) => item.text);
	for (const item of blanks) {
		if (idFilter && !idFilter.has(item.id)) continue;
		const userText = byId.get(item.id) ?? '';
		const idx = remainingCorrect.findIndex((text) =>
			answersEqual(text, userText, { questionType: qtype })
		);
		if (idx >= 0) {
			verdicts.set(item.id, true);
			remainingCorrect.splice(idx, 1);
		} else {
			verdicts.set(item.id, false);
		}
	}
	return verdicts;
}

/** Full credit only (sequences: credit === 1; partial counts as incorrect). */
export function isAttemptAnswerFullyCorrect(question, answer) {
	if (!question) return false;
	if (isChessPuzzleQuestion(question)) {
		return chessPuzzleCredit(question, answer) === 1;
	}
	if (isCodeQuestion(question)) {
		return codeQuestionCredit(question, answer) === 1;
	}
	if (isDiagramQuestion(question)) {
		return diagramCredit(question, answer) === 1;
	}
	if (isSequence(question.question_type)) {
		return sequenceSlotCredit(question, answer) === 1;
	}
	const selected = String(answer?.userAnswer ?? '').trim();
	if (!selected) return false;
	const stored = String(answer?.correctAnswer ?? '').trim();
	const correctAnswer = stored || String(resolveCorrectAnswer(question) ?? '').trim();
	if (!correctAnswer) return false;
	return answersEqual(correctAnswer, selected, {
		mathematical: isMathematical(question.question_type),
		questionType: question.question_type ?? answer?.questionType
	});
}

export const ADVANCE_DELAY_CORRECT_MS = 500;
export const ADVANCE_DELAY_WRONG_MS = 3000;

export function advanceDelayForAnswer(question, answer) {
	return isAttemptAnswerFullyCorrect(question, answer)
		? ADVANCE_DELAY_CORRECT_MS
		: ADVANCE_DELAY_WRONG_MS;
}

export function countAnswered(answers, questions = []) {
	const byId = new Map((questions || []).map((q) => [q.id, q]));
	return answers.filter((a) => {
		const q = byId.get(a.id);
		if (q && isChessPuzzleQuestion(q)) return chessPuzzleAnswered(q, a);
		if (q && isCodeQuestion(q)) return codeQuestionAnswered(q, a);
		if (q && isDiagramQuestion(q)) return diagramAnswered(q, a);
		if (q && isSequence(q.question_type)) return sequenceQuestionAnswered(q, a);
		return String(a.userAnswer ?? '').trim() !== '';
	}).length;
}

export function answersById(answers) {
	const map = new Map();
	for (const answer of answers) {
		map.set(answer.id, answer);
	}
	return map;
}

/** Stable unique question ids from an array or comma-separated query value. */
export function normalizeQuestionIds(ids) {
	if (ids == null || ids === '') return [];
	const raw = Array.isArray(ids)
		? ids
		: String(ids)
				.split(',')
				.map((part) => part.trim());
	const out = [];
	const seen = new Set();
	for (const id of raw) {
		if (id == null || id === '') continue;
		const n = Number.parseInt(String(id), 10);
		if (!Number.isFinite(n) || seen.has(n)) continue;
		seen.add(n);
		out.push(n);
	}
	return out;
}

/** Compact picker rows: id, stem, section, order, type. */
export function slimQuestionCatalog(questions) {
	return (questions || [])
		.filter((q) => q?.id != null)
		.map((q) => {
			const stored = String(q.correct_answer ?? '').trim();
			const fromChoices = stored ? stored : String(resolveCorrectAnswer(q) ?? '').trim();
			return {
				id: q.id,
				question: String(q.question ?? ''),
				section: canonicalSectionId(q.section ?? q.section_id ?? q.sectionId),
				order: q.order ?? 0,
				question_type: q.question_type ?? null,
				correct_answer: fromChoices
			};
		});
}

/** Filter to picked ids and restore section / quiz order. */
export function questionsInScopeOrder(questions, questionIds, sections = []) {
	const ids = new Set(normalizeQuestionIds(questionIds));
	if (!ids.size) return [];
	return sortQuestionsBySectionOrder(
		(questions || []).filter((q) => ids.has(q.id) || ids.has(Number(q.id))),
		sections
	);
}

export function buildAttemptQuery({
	fullQuiz,
	sectionIds,
	shuffle = false,
	sample = null,
	questionIds = null,
	studyMode = false,
	reverse = false,
	asMultipleChoice = false,
	practice = false,
	reviewMode = false,
	roadmapId = null,
	nodeId = null,
	requireFlashcard = false,
	requireRandomOrder = false,
	requireTimer = false
}) {
	const params = new URLSearchParams();
	if (fullQuiz || !sectionIds?.length) {
		params.set('full', '1');
	} else {
		params.set('sections', sectionIds.join(','));
	}
	if (shuffle) params.set('shuffle', '1');
	if (reverse) params.set('reverse', '1');
	if (asMultipleChoice) params.set('mc', '1');
	const picked = normalizeQuestionIds(questionIds);
	if (picked.length) {
		params.set('questions', picked.join(','));
	} else {
		const sampleN = Number(sample);
		if (Number.isFinite(sampleN) && sampleN > 0) {
			params.set('sample', String(Math.floor(sampleN)));
		}
	}
	if (studyMode) params.set('study', '1');
	if (practice) params.set('practice', '1');
	if (reviewMode) params.set('review', '1');
	if (roadmapId) params.set('roadmap_id', String(roadmapId));
	if (nodeId) params.set('node_id', String(nodeId));
	if (requireFlashcard) params.set('rf', '1');
	if (requireRandomOrder) params.set('ro', '1');
	if (requireTimer) params.set('rt', '1');
	const qs = params.toString();
	return qs ? `?${qs}` : '';
}

export function parseAttemptScopeFromSearch(search) {
	const params = new URLSearchParams(search || '');
	const full = params.get('full') === '1' || params.get('full') === 'true';
	const sectionsRaw = params.get('sections') || '';
	const sectionIds = sectionsRaw
		.split(',')
		.map((p) => Number.parseInt(p.trim(), 10))
		.filter((n) => Number.isFinite(n));
	const sampleRaw = Number.parseInt(params.get('sample') || '', 10);
	return {
		fullQuiz: full || sectionIds.length === 0,
		sectionIds,
		shuffle: params.get('shuffle') === '1' || params.get('shuffle') === 'true',
		sample: Number.isFinite(sampleRaw) && sampleRaw > 0 ? sampleRaw : null,
		questionIds: normalizeQuestionIds(params.get('questions') || ''),
		studyMode: params.get('study') === '1' || params.get('study') === 'true',
		reverse: params.get('reverse') === '1' || params.get('reverse') === 'true',
		asMultipleChoice: params.get('mc') === '1' || params.get('mc') === 'true',
		practice: params.get('practice') === '1' || params.get('practice') === 'true',
		reviewMode: params.get('review') === '1' || params.get('review') === 'true',
		roadmapId: params.get('roadmap_id') || null,
		nodeId: params.get('node_id') || null,
		requireFlashcard: params.get('rf') === '1',
		requireRandomOrder: params.get('ro') === '1',
		requireTimer: params.get('rt') === '1'
	};
}

/** Unique plain-text identification answers (excludes IDE-COM) for autocomplete. */
export function identificationAnswerCorpus(questions) {
	const seen = new Set();
	const corpus = [];
	for (const question of questions || []) {
		if (question?.question_type !== 'IDE') continue;
		const answer = String(resolveCorrectAnswer(question) ?? '').trim();
		if (!answer) continue;
		const key = answer.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		corpus.push(answer);
	}
	return corpus;
}

function identificationAnswerText(question) {
	const stored = String(question?.correct_answer ?? '').trim();
	if (stored) return stored;
	return String(resolveCorrectAnswer(question) ?? '').trim();
}

/** Unique identification answers in the pool (case-insensitive), original text kept. */
export function uniqueIdentificationAnswers(questions) {
	const seen = new Set();
	const answers = [];
	for (const question of questions || []) {
		if (!isIdentification(question?.question_type)) continue;
		const answer = identificationAnswerText(question);
		if (!answer) continue;
		const key = answer.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		answers.push(answer);
	}
	return answers;
}

/** True when every item is IDE/IDE-COM, each has an answer, and there are ≥4 unique answers. */
export function canConvertIdentificationPoolToMc(questions) {
	const list = questions || [];
	if (!list.length) return false;
	if (!list.every((q) => isIdentification(q?.question_type))) return false;
	const answered = list.filter((q) => identificationAnswerText(q));
	if (answered.length !== list.length) return false;
	return uniqueIdentificationAnswers(list).length >= 4;
}

/**
 * Client-only presentation: identification stems become 4-choice MC (1 correct + 3
 * unique distractors from the pool, shuffled). Grading still uses stored ID answers.
 */
export function convertIdentificationQuestionsToMc(questions) {
	const list = Array.isArray(questions) ? questions : [];
	const pool = uniqueIdentificationAnswers(list);
	if (pool.length < 4) return list;
	return list.map((question) => {
		const correct = identificationAnswerText(question);
		if (!correct || !isIdentification(question?.question_type)) return question;
		const correctKey = correct.toLowerCase();
		const distractors = shuffleArray(
			pool.filter((text) => text.toLowerCase() !== correctKey)
		).slice(0, 3);
		if (distractors.length < 3) return question;
		const texts = shuffleArray([correct, ...distractors]);
		const correctIndex = texts.findIndex((text) => text.toLowerCase() === correctKey);
		const math = question.question_type === 'IDE-COM';
		return {
			...question,
			question_type: math ? 'MUL-COM' : 'MUL',
			identification: false,
			correct_answer: correct,
			correct_answer_index: correctIndex < 0 ? 0 : correctIndex,
			choices: texts.map((text, index) => ({
				id: `mc-${question.id}-${index}`,
				text,
				image: null,
				image_url: '',
				image_display: null
			}))
		};
	});
}

/** Prefix matches ranked by length (closer), then alphabetically. Max 5. */
export function rankPrefixSuggestions(typed, corpus, max = 5) {
	const query = String(typed ?? '')
		.trim()
		.toLowerCase();
	if (!query || !corpus?.length) return [];
	const limit = Math.max(1, Math.min(5, Math.floor(Number(max) || 5)));
	return [...corpus]
		.filter((entry) => String(entry).toLowerCase().startsWith(query))
		.sort((a, b) => {
			const lengthDelta = a.length - b.length;
			if (lengthDelta !== 0) return lengthDelta;
			return a.localeCompare(b, undefined, { sensitivity: 'base' });
		})
		.slice(0, limit);
}

/** Fisher–Yates shuffle (mutates copy). */
export function shuffleArray(items) {
	const next = [...(items || [])];
	for (let i = next.length - 1; i > 0; i -= 1) {
		const j = Math.floor(Math.random() * (i + 1));
		[next[i], next[j]] = [next[j], next[i]];
	}
	return next;
}

/** Random sample of up to `count` items without replacement (order unchanged). */
export function pickRandomQuestions(items, count) {
	const pool = items || [];
	const n = Math.min(Math.max(0, Math.floor(Number(count) || 0)), pool.length);
	if (!pool.length || n <= 0) return [];
	if (n >= pool.length) return [...pool];
	const indices = pool.map((_, i) => i);
	for (let i = 0; i < n; i += 1) {
		const j = i + Math.floor(Math.random() * (indices.length - i));
		[indices[i], indices[j]] = [indices[j], indices[i]];
	}
	return indices.slice(0, n).map((i) => pool[i]);
}

/** Random sample of up to `count` items without replacement, shuffled. */
export function sampleArray(items, count) {
	return shuffleArray(pickRandomQuestions(items, count));
}

/** Badge label for attempt scope (subset, sections, full quiz). */
export function formatAttemptScopeLabel({ scope, sections, questionCount, questionPoolSize }) {
	const pickedCount = Array.isArray(scope?.questionIds) ? scope.questionIds.length : 0;
	const sampleCount = scope?.sample || 0;
	let label;
	if (pickedCount || sampleCount) {
		const takenHint = pickedCount || sampleCount;
		const pool = questionPoolSize ?? questionCount ?? takenHint;
		const taken = Math.min(takenHint, questionCount ?? takenHint);
		const sectionList = resolveAttemptSectionTitles(scope, sections);
		const sectionPart = sectionList.length ? ` · Sections ${sectionList.join(', ')}` : '';
		label = `${taken} / ${pool} questions${sectionPart}`;
	} else if (scope?.fullQuiz) {
		label = scope.shuffle ? 'All sections (shuffled)' : 'All sections';
	} else {
		const sectionList = resolveAttemptSectionTitles(scope, sections);
		label = sectionList.length
			? sectionList.join(', ')
			: `${scope?.sectionIds?.length ?? 0} section${scope?.sectionIds?.length === 1 ? '' : 's'}`;
	}
	return withAttemptPresentationLabels(label, scope);
}

function withAttemptPresentationLabels(label, scope) {
	const extras = [];
	if (scope?.asMultipleChoice) extras.push('multiple choice');
	if (scope?.reverse) extras.push('reversed');
	if (scope?.practice) extras.push('practice');
	if (!extras.length) return label;
	return `${label} · ${extras.join(' · ')}`;
}

function resolveAttemptSectionTitles(scope, sections) {
	const list = Array.isArray(sections) ? sections : [];
	const byId = new Map(list.map((s) => [s.id, s.title]));
	if (scope?.fullQuiz) {
		return list.map((s) => s.title).filter(Boolean);
	}
	return (scope?.sectionIds || [])
		.map((id) => byId.get(id) || byId.get(Number(id)))
		.filter(Boolean);
}

export const PER_QUESTION_TIMER_MIN = 1;
export const PER_QUESTION_TIMER_MAX_MINUTES = 60;
export const PER_QUESTION_TIMER_MAX = PER_QUESTION_TIMER_MAX_MINUTES * 60;
export const PER_QUESTION_TIMER_DEFAULT = 30;

/** Inline validation error for a timer value in seconds (empty allowed when optional). */
export function getPerQuestionTimerError(value, { allowEmpty = false } = {}) {
	if (value == null || value === '') {
		return allowEmpty ? '' : 'Enter a time per question.';
	}
	const n = Number(value);
	if (!Number.isFinite(n)) return 'Enter a valid number.';
	if (n <= 0) return 'Timer must be greater than 0.';
	if (Math.round(n) < PER_QUESTION_TIMER_MIN) return 'Timer must be at least 1 second.';
	if (n > PER_QUESTION_TIMER_MAX) {
		return `Cannot exceed ${PER_QUESTION_TIMER_MAX_MINUTES} mins`;
	}
	return '';
}

/** Strict parse: rounded integer seconds when valid, else null. */
export function parsePerQuestionSeconds(value) {
	if (getPerQuestionTimerError(value)) return null;
	return Math.round(Number(value));
}

/** Clamp to 1–3600 seconds for display/import; invalid → fallback. */
export function clampPerQuestionSeconds(value, fallback = PER_QUESTION_TIMER_DEFAULT) {
	if (value == null || value === '') return fallback;
	const n = Number(value);
	if (!Number.isFinite(n)) return fallback;
	const rounded = Math.round(n);
	if (rounded < PER_QUESTION_TIMER_MIN) return fallback;
	return Math.min(PER_QUESTION_TIMER_MAX, Math.max(PER_QUESTION_TIMER_MIN, rounded));
}

function sequenceItemCount(question) {
	const items = question?.sequence_items || question?.sequenceItems || [];
	return Array.isArray(items) ? items.length : 0;
}

/**
 * Resolve seconds for a question: per-question override, else quiz default.
 * Sequence questions use (effective seconds) × (sequence item count), uncapped.
 * Accepts API snake_case or authoring camelCase on the question.
 */
export function resolveQuestionTimerSeconds(question, quizDefaultSeconds) {
	const raw = question?.per_question_time_seconds ?? question?.perQuestionTimeSeconds ?? null;
	const base =
		raw == null || raw === ''
			? clampPerQuestionSeconds(quizDefaultSeconds)
			: clampPerQuestionSeconds(raw);
	if (!isSequence(question?.question_type) && !question?.sequence) return base;
	const count = sequenceItemCount(question);
	if (count < 1) return base;
	return base * count;
}

/** Parse optional override from import/API (empty/invalid → null). */
export function parseOptionalTimerSeconds(raw) {
	if (raw == null || raw === '') return null;
	const n = Number(raw);
	if (!Number.isFinite(n) || n <= 0) return null;
	return clampPerQuestionSeconds(n);
}
