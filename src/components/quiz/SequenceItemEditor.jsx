import { Fragment, useRef, useState } from 'react';
import { Ban, ChevronDown, ChevronUp, Eye, Pencil, Plus, X } from 'lucide-react';

import { cn } from '../../lib/format';
import { Button } from '../ui';
import MathFieldInput, { tryFocusMathField } from './MathFieldInput';
import WrappingTextInput from './WrappingTextInput';
import { SEQUENCE_ITEM_MAX, SEQUENCE_ITEM_MIN, createSequenceItemClientKey } from './quizHelpers';

const ROLES = [
	{ id: 'given', label: 'Shown to student', icon: Eye },
	{ id: 'blank', label: 'Must answer', icon: Pencil },
	{ id: 'distractor', label: 'Distractor', icon: Ban }
];

const MIRROR_STYLE_PROPERTIES = [
	'direction',
	'fontFamily',
	'fontSize',
	'fontStyle',
	'fontWeight',
	'letterSpacing',
	'lineHeight',
	'tabSize',
	'textAlign',
	'textIndent',
	'textTransform',
	'whiteSpace',
	'wordBreak',
	'wordSpacing',
	'overflowWrap'
];

function isComposingEvent(event) {
	return Boolean(event?.isComposing || event?.nativeEvent?.isComposing);
}

function isEnterKey(event) {
	return event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter';
}

function isInsertItemChord(event) {
	return (
		!isComposingEvent(event) &&
		isEnterKey(event) &&
		(event.metaKey || event.ctrlKey) &&
		!event.altKey
	);
}

function isDeleteItemChord(event) {
	return (
		!isComposingEvent(event) &&
		event.shiftKey &&
		!event.altKey &&
		!event.metaKey &&
		!event.ctrlKey &&
		(event.key === 'Delete' ||
			event.key === 'Backspace' ||
			event.code === 'Delete' ||
			event.code === 'Backspace')
	);
}

/**
 * Whether the collapsed textarea caret sits on its first or last visual line.
 * Mirrors the textarea's soft-wrapped layout because textarea has no caret rect API.
 */
function isCaretOnVisualEdge(textarea, edge) {
	const start = textarea.selectionStart;
	const end = textarea.selectionEnd;
	if (start == null || end == null || start !== end) return false;
	const value = textarea.value || '';
	if (!value) return true;

	const style = window.getComputedStyle(textarea);
	const mirror = document.createElement('div');
	for (const property of MIRROR_STYLE_PROPERTIES) {
		mirror.style[property] = style[property];
	}
	mirror.setAttribute('aria-hidden', 'true');
	mirror.style.position = 'absolute';
	mirror.style.top = '0';
	mirror.style.left = '-9999px';
	mirror.style.visibility = 'hidden';
	mirror.style.pointerEvents = 'none';
	mirror.style.boxSizing = 'border-box';
	mirror.style.width = `${textarea.clientWidth}px`;
	mirror.style.paddingTop = style.paddingTop;
	mirror.style.paddingRight = style.paddingRight;
	mirror.style.paddingBottom = style.paddingBottom;
	mirror.style.paddingLeft = style.paddingLeft;
	mirror.style.border = '0';
	mirror.style.height = 'auto';
	mirror.style.minHeight = '0';
	mirror.style.maxHeight = 'none';
	mirror.style.overflow = 'visible';

	const firstMarker = document.createElement('span');
	firstMarker.textContent = '\u200b';
	const caretMarker = document.createElement('span');
	caretMarker.textContent = '\u200b';
	const lastMarker = document.createElement('span');
	lastMarker.textContent = '\u200b';
	mirror.append(
		firstMarker,
		value.slice(0, start),
		caretMarker,
		value.slice(start),
		lastMarker
	);

	document.body.appendChild(mirror);
	try {
		const firstTop = firstMarker.getBoundingClientRect().top;
		const caretTop = caretMarker.getBoundingClientRect().top;
		const lastTop = lastMarker.getBoundingClientRect().top;
		const lineHeight =
			Number.parseFloat(style.lineHeight) ||
			Number.parseFloat(style.fontSize) * 1.2 ||
			16;
		const tolerance = Math.max(1, lineHeight / 2);
		return edge === 'first'
			? Math.abs(caretTop - firstTop) <= tolerance
			: Math.abs(caretTop - lastTop) <= tolerance;
	} finally {
		mirror.remove();
	}
}

export default function SequenceItemEditor({ question, onItemsChange, disabled = false }) {
	const items = Array.isArray(question.sequenceItems) ? question.sequenceItems : [];
	const math = !!question.mathematical;
	const mode = question.sequenceMode || 'gap';
	const [focusKey, setFocusKey] = useState(null);
	const editorRef = useRef(null);

	const updateItems = (next) => {
		onItemsChange(
			next.map((item, i) => ({
				...item,
				order: i,
				role:
					mode === 'full' && item.role === 'given'
						? 'blank'
						: item.role === 'distractor'
							? 'distractor'
							: item.role === 'given'
								? 'given'
								: 'blank'
			}))
		);
	};

	const setRole = (index, role) => {
		if (mode === 'full' && role === 'given') return;
		updateItems(items.map((item, i) => (i === index ? { ...item, role } : item)));
	};

	const setText = (index, text) => {
		updateItems(items.map((item, i) => (i === index ? { ...item, text } : item)));
	};

	const move = (index, delta) => {
		const next = [...items];
		const dest = index + delta;
		if (dest < 0 || dest >= next.length) return;
		[next[index], next[dest]] = [next[dest], next[index]];
		updateItems(next);
	};

	const remove = (index) => {
		if (items.length <= SEQUENCE_ITEM_MIN) return;
		updateItems(items.filter((_, i) => i !== index));
	};

	const add = () => {
		if (items.length >= SEQUENCE_ITEM_MAX) return;
		updateItems([
			...items,
			{
				clientKey: createSequenceItemClientKey(),
				text: '',
				role: 'blank',
				order: items.length
			}
		]);
	};

	/** Insert an empty "must answer" item at `index` and focus its text input. */
	const insertAt = (index) => {
		if (items.length >= SEQUENCE_ITEM_MAX) return;
		const item = {
			clientKey: createSequenceItemClientKey(),
			text: '',
			role: 'blank',
			order: index
		};
		setFocusKey(item.clientKey);
		const next = [...items];
		next.splice(index, 0, item);
		updateItems(next);
	};

	const itemKey = (item, index) => item.clientKey || item.id || `index-${index}`;

	const focusItemAt = (targetIndex, edge) => {
		const target = items[targetIndex];
		if (!target) return false;
		const key = itemKey(target, targetIndex);
		const rows = editorRef.current?.querySelectorAll('[data-sequence-item-key]') || [];
		const row = Array.from(rows).find((el) => el.dataset.sequenceItemKey === key);
		const field = row?.querySelector('textarea, math-field');
		if (!field) return false;
		if (field.tagName === 'MATH-FIELD' || typeof field.executeCommand === 'function') {
			if (!tryFocusMathField(field)) return false;
			field.executeCommand?.(
				edge === 'end' ? 'moveToMathfieldEnd' : 'moveToMathfieldStart'
			);
			return true;
		}
		field.focus();
		if (typeof field.setSelectionRange === 'function') {
			const caret = edge === 'end' ? (field.value || '').length : 0;
			try {
				field.setSelectionRange(caret, caret);
			} catch {
				// Non-text inputs do not expose selection ranges.
			}
		}
		return true;
	};

	const focusAdjacentItem = (index, delta) => {
		if (items.length <= 1) return false;
		const targetIndex = (index + delta + items.length) % items.length;
		return focusItemAt(targetIndex, 'end');
	};

	const insertSibling = (index, above) => {
		if (disabled || items.length >= SEQUENCE_ITEM_MAX) return;
		insertAt(above ? index : index + 1);
	};

	const handleInsertChord = (event, index) => {
		if (!isInsertItemChord(event)) return false;
		event.preventDefault();
		event.stopPropagation();
		insertSibling(index, event.shiftKey);
		return true;
	};

	const handleDeleteChord = (event, index) => {
		if (!isDeleteItemChord(event)) return false;
		event.preventDefault();
		event.stopPropagation();
		if (disabled || items.length <= SEQUENCE_ITEM_MIN) return true;
		const nextIndex = index + 1 < items.length ? index + 1 : index - 1;
		focusItemAt(nextIndex, 'end');
		remove(index);
		return true;
	};

	const handleTextKeyDown = (event, index) => {
		if (handleInsertChord(event, index)) return;
		if (handleDeleteChord(event, index)) return;
		if (isComposingEvent(event)) return;
		if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		const el = event.target;
		if (!el || el.tagName !== 'TEXTAREA') return;
		const edge = event.key === 'ArrowUp' ? 'first' : 'last';
		if (!isCaretOnVisualEdge(el, edge)) return;
		const delta = event.key === 'ArrowUp' ? -1 : 1;
		if (!focusAdjacentItem(index, delta)) return;
		event.preventDefault();
		event.stopPropagation();
	};

	const handleMathKeyDown = (event, index) => {
		if (handleInsertChord(event, index)) return;
		handleDeleteChord(event, index);
	};

	const handleMathMoveOut = (event, index) => {
		const direction = event.detail?.direction;
		if (direction !== 'upward' && direction !== 'downward') return;
		const delta = direction === 'upward' ? -1 : 1;
		if (!focusAdjacentItem(index, delta)) return;
		event.preventDefault();
		event.stopPropagation();
	};

	return (
		<div ref={editorRef} className="space-y-1">
			{items.map((item, index) => (
				<Fragment key={item.clientKey || item.id || index}>
					{!disabled && items.length < SEQUENCE_ITEM_MAX && (
						<div className="group flex h-3 items-center gap-1.5">
							<span
								className="bg-line h-px flex-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
								aria-hidden
							/>
							<button
								type="button"
								onClick={() => insertAt(index)}
								aria-label={`Insert item above item ${index + 1}`}
								title={`Insert item above item ${index + 1}`}
								className="border-line bg-surface text-muted hover:border-primary hover:text-primary focus-visible:opacity-100 flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded-full border opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 max-sm:opacity-60"
							>
								<Plus size={9} />
							</button>
							<span
								className="bg-line h-px flex-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
								aria-hidden
							/>
						</div>
					)}
					<div
						className="flex items-start gap-1.5"
						data-sequence-item-key={itemKey(item, index)}
					>
						<span className="text-muted mt-2 w-5 shrink-0 text-center text-xs tabular-nums">
							{index + 1}
						</span>
						<div className="mt-0.5 flex shrink-0 gap-0.5">
							{ROLES.map(({ id, label, icon: Icon }) => {
								const blocked = mode === 'full' && id === 'given';
								const active = item.role === id;
								return (
									<button
										key={id}
										type="button"
										title={label}
										aria-label={label}
										disabled={disabled || blocked}
										onClick={() => setRole(index, id)}
										className={cn(
											'flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border transition',
											active
												? 'border-primary bg-primary text-primary-fg'
												: 'border-line bg-surface text-muted hover:bg-surface-2',
											(disabled || blocked) && 'cursor-not-allowed opacity-40'
										)}
									>
										<Icon size={13} />
									</button>
								);
							})}
						</div>
						{math ? (
							<MathFieldInput
								value={item.text || ''}
								onChange={(latex) => setText(index, latex)}
								placeholder={`Step ${index + 1}`}
								aria-label={`Sequence item ${index + 1}`}
								onKeyDown={(event) => handleMathKeyDown(event, index)}
								onMoveOut={(event) => handleMathMoveOut(event, index)}
								autoFocus={focusKey === item.clientKey}
								className="min-w-0 flex-1"
							/>
						) : (
							<WrappingTextInput
								value={item.text || ''}
								onChange={(e) => setText(index, e.target.value)}
								placeholder={`Item ${index + 1}`}
								plainIde
								required
								disabled={disabled}
								onKeyDown={(event) => handleTextKeyDown(event, index)}
								autoFocus={focusKey === item.clientKey}
								className="border-line bg-surface text-fg focus:border-primary min-w-0 flex-1 rounded-md border px-2.5 py-1.5 text-sm focus:outline-none"
							/>
						)}
						{!disabled && (
							<>
								<Button
									variant="ghost"
									size="icon"
									className="mt-0.5 h-7 w-7 shrink-0 cursor-pointer"
									aria-label={`Move item ${index + 1} up`}
									onClick={() => move(index, -1)}
									disabled={index === 0}
								>
									<ChevronUp size={13} />
								</Button>
								<Button
									variant="ghost"
									size="icon"
									className="mt-0.5 h-7 w-7 shrink-0 cursor-pointer"
									aria-label={`Move item ${index + 1} down`}
									onClick={() => move(index, 1)}
									disabled={index === items.length - 1}
								>
									<ChevronDown size={13} />
								</Button>
								<Button
									variant="ghost"
									size="icon"
									className="mt-0.5 h-7 w-7 shrink-0 cursor-pointer"
									aria-label={`Remove item ${index + 1}`}
									onClick={() => remove(index)}
									disabled={items.length <= SEQUENCE_ITEM_MIN}
								>
									<X size={13} className="text-danger" />
								</Button>
							</>
						)}
					</div>
				</Fragment>
			))}
			{!disabled && items.length < SEQUENCE_ITEM_MAX && (
				<Button variant="ghost" size="sm" className="w-full" onClick={add}>
					<Plus size={13} /> Add item
				</Button>
			)}
			<p className="text-muted text-[0.65rem]">
				Use {'{{n}}'} in the question text to reference item n. {SEQUENCE_ITEM_MIN}–
				{SEQUENCE_ITEM_MAX} items.
			</p>
		</div>
	);
}
