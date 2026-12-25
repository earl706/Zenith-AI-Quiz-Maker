import { useEffect, useId, useRef, useState } from 'react';
import {
	Check,
	ChevronDown,
	ChevronUp,
	ChevronsDown,
	ChevronsLeft,
	ChevronsRight,
	ChevronsUp,
	Code2,
	Image as ImageIcon,
	Link2,
	ListOrdered,
	Plus,
	Sigma,
	Swords,
	Timer,
	Workflow,
	Type,
	X
} from 'lucide-react';

import { cn } from '../../lib/format';
import { resolveQuizImageSrc } from '../../lib/quizImages';
import { Button, IconChoice, Input, Modal } from '../ui';
import { clampPerQuestionSeconds, getPerQuestionTimerError } from './quizHelpers';

export const QUIZ_TAG_COLORS = [
	{ name: 'Red', hex: '#EF4444' },
	{ name: 'Green', hex: '#10B981' },
	{ name: 'Blue', hex: '#3B82F6' },
	{ name: 'Yellow', hex: '#FACC15' },
	{ name: 'Purple', hex: '#A855F7' },
	{ name: 'Orange', hex: '#F97316' },
	{ name: 'Teal', hex: '#14B8A6' },
	{ name: 'Pink', hex: '#EC4899' },
	{ name: 'Indigo', hex: '#6366F1' },
	{ name: 'Lime', hex: '#84CC16' },
	{ name: 'Cyan', hex: '#06B6D4' },
	{ name: 'Amber', hex: '#F59E0B' },
	{ name: 'Rose', hex: '#F43F5E' },
	{ name: 'Sky', hex: '#0EA5E9' },
	{ name: 'Emerald', hex: '#50C878' }
];

export function ToggleChip({ active, onClick, children, className }) {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-pressed={active}
			className={cn(
				'inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-[0.7rem] font-medium whitespace-nowrap transition',
				'focus-visible:outline-primary focus-visible:outline-2 focus-visible:outline-offset-2',
				active
					? 'border-primary/40 bg-primary/12 text-primary shadow-primary/10 shadow-sm'
					: 'border-line bg-surface text-muted hover:border-primary/25 hover:bg-surface-2 hover:text-fg',
				className
			)}
		>
			<span
				aria-hidden
				className={cn(
					'flex h-3.5 w-3.5 items-center justify-center rounded-full border transition',
					active ? 'border-primary bg-primary text-primary-fg' : 'border-line bg-transparent'
				)}
			>
				{active && <Check size={9} strokeWidth={3} />}
			</span>
			{children}
		</button>
	);
}

const ICON_TOGGLE_CLASS =
	'inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border transition focus-visible:outline-primary focus-visible:outline-2 focus-visible:outline-offset-2';

export function IconToggleButton({ active, onClick, label, icon: Icon, disabled = false }) {
	return (
		<button
			type="button"
			title={label}
			aria-label={label}
			aria-pressed={active}
			disabled={disabled}
			onClick={onClick}
			className={cn(
				ICON_TOGGLE_CLASS,
				active
					? 'border-primary/40 bg-primary/12 text-primary shadow-primary/10 shadow-sm'
					: 'border-line bg-surface text-muted hover:border-primary/25 hover:bg-surface-2 hover:text-fg',
				disabled && 'cursor-not-allowed opacity-40'
			)}
		>
			<Icon size={14} />
		</button>
	);
}

/** Math / Chess / Code / Seq / ID / Images flags on a question card header. */
export function QuestionTypeFlagToggles({ question, onToggle, onToggleImages }) {
	return (
		<div className="flex items-center gap-1">
			<IconToggleButton
				active={!!question.mathematical}
				label="Math"
				icon={Sigma}
				onClick={() => onToggle('mathematical', !question.mathematical)}
				disabled={!!question.codeQuiz || !!question.diagramQuiz}
			/>
			<IconToggleButton
				active={!!question.chessPuzzle}
				label="Chess puzzle"
				icon={Swords}
				onClick={() => onToggle('chessPuzzle', !question.chessPuzzle)}
			/>
			<IconToggleButton
				active={!!question.codeQuiz}
				label="Code"
				icon={Code2}
				onClick={() => onToggle('codeQuiz', !question.codeQuiz)}
			/>
			<IconToggleButton
				active={!!question.diagramQuiz}
				label="Diagram"
				icon={Workflow}
				onClick={() => onToggle('diagramQuiz', !question.diagramQuiz)}
			/>
			<IconToggleButton
				active={!!question.sequence}
				label="Sequence"
				icon={ListOrdered}
				onClick={() => onToggle('sequence', !question.sequence)}
			/>
			{!question.sequence && !question.chessPuzzle && !question.codeQuiz && !question.diagramQuiz && (
				<IconToggleButton
					active={!!question.identification}
					label="Identification"
					icon={Type}
					onClick={() => onToggle('identification', !question.identification)}
				/>
			)}
			{!question.identification &&
				!question.mathematical &&
				!question.sequence &&
				!question.chessPuzzle &&
				!question.codeQuiz &&
				!question.diagramQuiz && (
					<IconToggleButton
						active={!!question.showChoiceImages}
						label="Choice images"
						icon={ImageIcon}
						onClick={onToggleImages}
					/>
				)}
		</div>
	);
}

/** In-section up/down/top/bottom plus optional adjacent-section transfer. */
export function QuestionOrderControls({
	canMoveUp = false,
	canMoveDown = false,
	onMoveToStart,
	onMoveUp,
	onMoveDown,
	onMoveToEnd,
	canTransferPrev,
	canTransferNext,
	onTransferPrev,
	onTransferNext,
	showTransfer = true
}) {
	const btnClass =
		'border-line bg-surface text-muted hover:text-fg disabled:text-muted/40 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border disabled:cursor-not-allowed';
	return (
		<div className="flex flex-wrap items-center gap-1">
			<button
				type="button"
				disabled={!canMoveUp}
				onClick={onMoveToStart}
				aria-label="Move question to top of section"
				title="Move to top"
				className={btnClass}
			>
				<ChevronsUp size={14} />
			</button>
			<button
				type="button"
				disabled={!canMoveUp}
				onClick={onMoveUp}
				aria-label="Move question up"
				title="Move up"
				className={btnClass}
			>
				<ChevronUp size={14} />
			</button>
			<button
				type="button"
				disabled={!canMoveDown}
				onClick={onMoveDown}
				aria-label="Move question down"
				title="Move down"
				className={btnClass}
			>
				<ChevronDown size={14} />
			</button>
			<button
				type="button"
				disabled={!canMoveDown}
				onClick={onMoveToEnd}
				aria-label="Move question to bottom of section"
				title="Move to bottom"
				className={btnClass}
			>
				<ChevronsDown size={14} />
			</button>
			{showTransfer && (
				<>
					<button
						type="button"
						disabled={!canTransferPrev}
						onClick={onTransferPrev}
						aria-label="Move question to previous section"
						title="Previous section"
						className={btnClass}
					>
						<ChevronsLeft size={14} />
					</button>
					<button
						type="button"
						disabled={!canTransferNext}
						onClick={onTransferNext}
						aria-label="Move question to next section"
						title="Next section"
						className={btnClass}
					>
						<ChevronsRight size={14} />
					</button>
				</>
			)}
		</div>
	);
}

/**
 * Icon-only button that opens a paste-URL modal with a live preview
 * (question and choice image controls).
 */
function ImageUrlButton({ value = '', onSave, onClear, title = 'Image URL', className }) {
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState('');
	const [previewError, setPreviewError] = useState(false);

	const trimmed = draft.trim();
	const preview = trimmed ? resolveQuizImageSrc(trimmed) || trimmed : '';

	const openModal = () => {
		setDraft(value || '');
		setPreviewError(false);
		setOpen(true);
	};

	return (
		<>
			<button
				type="button"
				onClick={openModal}
				aria-label={title}
				title={title}
				className={cn(
					'border-line text-muted hover:border-primary/40 hover:text-primary flex cursor-pointer items-center justify-center rounded-md border border-dashed transition',
					className
				)}
			>
				<Link2 size={14} />
			</button>
			{open && (
				<Modal
					open={open}
					onClose={() => setOpen(false)}
					title={title}
					size="md"
					footer={
						<>
							{(value || trimmed) && (
								<Button
									variant="ghost"
									onClick={() => {
										setDraft('');
										onClear?.();
									}}
								>
									Clear
								</Button>
							)}
							<Button
								onClick={() => {
									onSave?.(trimmed);
									setOpen(false);
								}}
								disabled={!trimmed}
							>
								Save
							</Button>
						</>
					}
				>
					<div className="space-y-3">
						<Input
							label="Image URL"
							type="url"
							value={draft}
							onChange={(e) => {
								setDraft(e.target.value);
								setPreviewError(false);
							}}
							placeholder="https://example.com/image.png"
							autoFocus
						/>
						{preview && !previewError && (
							<div className="border-line bg-surface-2 flex min-h-24 items-center justify-center rounded-md border p-2">
								<img
									src={preview}
									alt="URL preview"
									className="max-h-40 rounded object-contain"
									onError={() => setPreviewError(true)}
								/>
							</div>
						)}
						{preview && previewError && (
							<p className="text-muted text-xs">Could not load an image from that URL.</p>
						)}
					</div>
				</Modal>
			)}
		</>
	);
}

export function ImageDropzone({
	preview,
	onClear,
	onChange,
	onPreview,
	label,
	compact = false,
	/** CSS aspect-ratio, e.g. "3/2" for landscape question images. */
	aspectRatio = null,
	urlValue = '',
	onUrlChange
}) {
	const src = resolveQuizImageSrc(preview) || preview;
	const isLandscape32 = aspectRatio === '3/2';
	const frameClass = isLandscape32 ? 'aspect-[3/2] w-full max-w-[30rem]' : null;

	if (src) {
		return (
			<div className={cn('grid items-stretch gap-1.5', onUrlChange && 'grid-cols-2')}>
				<div className="relative min-w-0">
					<button
						type="button"
						onClick={() => onPreview?.(src, label || 'Image preview')}
						className="border-line block h-full w-full cursor-pointer overflow-hidden rounded-md border-[0.1px] text-left"
						aria-label={`Preview ${label || 'image'}`}
					>
						<img
							src={src}
							alt=""
							className={cn(
								'w-full object-cover transition hover:opacity-90',
								frameClass || (compact ? 'h-16' : 'h-24')
							)}
						/>
					</button>
					<button
						type="button"
						onClick={(e) => {
							e.stopPropagation();
							onClear?.();
						}}
						aria-label="Remove image"
						className="bg-danger absolute top-1 right-1 z-10 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-white"
					>
						<X size={11} />
					</button>
				</div>
				{onUrlChange && (
					<ImageUrlButton
						value={urlValue}
						onSave={onUrlChange}
						onClear={() => onUrlChange('')}
						className="min-h-16 h-full w-full"
					/>
				)}
			</div>
		);
	}

	// Empty 3:2 dropzone: ~10% of filled height (30rem × 2/3 → 20rem → 2rem).
	const emptyFrameClass = isLandscape32
		? 'h-8 w-full flex-row gap-1.5'
		: cn('w-full', compact ? 'h-12' : 'h-16', compact ? 'gap-0.5' : 'gap-1');

	return (
		<div className={cn('grid items-stretch gap-1.5', onUrlChange && 'grid-cols-2')}>
			<label
				className={cn(
					'border-line hover:border-primary/40 text-muted flex cursor-pointer items-center justify-center rounded-md border border-dashed text-xs transition',
					emptyFrameClass
				)}
			>
				<input type="file" accept="image/*" onChange={onChange} className="hidden" />
				<Plus size={isLandscape32 || compact ? 14 : 16} />
				<span>{label}</span>
			</label>
			{onUrlChange && (
				<ImageUrlButton
					value={urlValue}
					onSave={onUrlChange}
					onClear={() => onUrlChange('')}
					className="h-full min-h-8 w-full"
				/>
			)}
		</div>
	);
}

/** Compact choice image control: icon button empty, tiny thumb when set. */
export function ChoiceImageControl({
	preview,
	onChange,
	onClear,
	onPreview,
	urlValue,
	onUrlChange
}) {
	const src = resolveQuizImageSrc(preview) || preview;

	if (src) {
		return (
			<div className="flex shrink-0 items-center gap-1">
				<div className="relative">
					<button
						type="button"
						onClick={() => onPreview?.(src, 'Choice image')}
						className="block cursor-pointer overflow-hidden rounded"
						aria-label="Preview choice image"
					>
						<img src={src} alt="" className="h-7 w-7 object-cover transition hover:opacity-90" />
					</button>
					<button
						type="button"
						aria-label="Remove choice image"
						onClick={(e) => {
							e.stopPropagation();
							onClear?.();
						}}
						className="bg-danger absolute -top-1 -right-1 z-10 flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded-full text-white"
					>
						<X size={7} />
					</button>
				</div>
				{onUrlChange && (
					<ImageUrlButton
						value={urlValue || ''}
						onSave={onUrlChange}
						onClear={() => onUrlChange('')}
						title="Choice image URL"
						className="h-7 w-7"
					/>
				)}
			</div>
		);
	}

	return (
		<div className="flex shrink-0 items-center gap-1">
			<label
				className="text-muted hover:bg-surface-2 hover:text-fg flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md transition"
				title="Add image"
			>
				<input type="file" accept="image/*" onChange={onChange} className="hidden" />
				<ImageIcon size={14} />
			</label>
			{onUrlChange && (
				<input
					type="url"
					value={urlValue || ''}
					onChange={(e) => onUrlChange(e.target.value)}
					placeholder="URL"
					className="border-line bg-surface text-fg focus:border-primary hidden w-24 rounded border px-1 py-0.5 text-[0.65rem] focus:outline-none sm:block"
					title="Paste choice image URL"
				/>
			)}
		</div>
	);
}

/** Quiz-level per-question timer toggle + time field (joins the settings row). */
export function PerQuestionTimerToggle({
	enabled,
	onEnabledChange,
	seconds,
	onSecondsChange,
	disabled = false
}) {
	return (
		<div className={cn('min-w-0', enabled && 'w-full max-w-60')}>
			<p className="text-fg mb-1.5 text-xs font-medium">Timer</p>
			<div
				className={cn(
					enabled
						? 'grid grid-cols-[minmax(7rem,1fr)_minmax(0,4fr)] items-start gap-1.5'
						: 'flex'
				)}
			>
				<div className="grid min-w-0 grid-cols-1">
					<IconChoice
						selected={enabled}
						disabled={disabled}
						icon={Timer}
						label="Per-question timer"
						ariaLabel="Per-question timer"
						onClick={() => onEnabledChange(!enabled)}
					/>
				</div>
				{enabled && (
					<div className="min-w-0 max-w-30">
						<TimerValueField
							ariaLabel="Time per question"
							value={seconds}
							onChange={onSecondsChange}
							disabled={disabled}
						/>
					</div>
				)}
			</div>
		</div>
	);
}

const TIMER_UNIT_FACTOR = { sec: 1, min: 60 };

function defaultTimerUnit(value) {
	const n = Number(value);
	if (Number.isFinite(n) && n >= 60 && n % 60 === 0) return 'min';
	return 'sec';
}

function formatTimerNumber(value) {
	if (!Number.isFinite(value)) return '';
	return String(Math.round(value * 10000) / 10000);
}

function formatTimerValueForUnit(value, unit) {
	if (value == null || value === '') return '';
	const n = Number(value);
	if (!Number.isFinite(n)) return '';
	return formatTimerNumber(n / TIMER_UNIT_FACTOR[unit]);
}

function timerRawToSeconds(raw, unit) {
	const text = String(raw ?? '').trim();
	if (text === '') return null;
	const n = Number(text);
	if (!Number.isFinite(n)) return NaN;
	return n * TIMER_UNIT_FACTOR[unit];
}

/** Single composite free-entry timer field: input + sec/min toggle in one box. */
function TimerValueField({
	label = null,
	hint = null,
	ariaLabel,
	value,
	onChange,
	disabled = false,
	allowEmpty = false,
	placeholder,
	className
}) {
	const id = useId();
	const errorId = `${id}-error`;
	const [unit, setUnit] = useState(() => defaultTimerUnit(value));
	const [raw, setRaw] = useState(() => formatTimerValueForUnit(value, defaultTimerUnit(value)));
	const [touched, setTouched] = useState(false);
	const lastEmittedRef = useRef(value);

	useEffect(() => {
		if (Object.is(value, lastEmittedRef.current)) return;
		lastEmittedRef.current = value;
		setRaw(formatTimerValueForUnit(value, unit));
	}, [value, unit]);

	const converted = timerRawToSeconds(raw, unit);
	const error =
		raw.trim() === '' && !touched
			? ''
			: getPerQuestionTimerError(converted, { allowEmpty });

	const handleRawChange = (nextRaw) => {
		setRaw(nextRaw);
		const nextConverted = timerRawToSeconds(nextRaw, unit);
		let emitted = nextConverted;
		if (Number.isNaN(nextConverted)) {
			emitted = null;
		} else if (
			nextConverted != null &&
			!getPerQuestionTimerError(nextConverted)
		) {
			emitted = Math.round(nextConverted);
		}
		lastEmittedRef.current = emitted;
		onChange?.(emitted);
	};

	const handleUnitChange = (nextUnit) => {
		if (nextUnit === unit) return;
		const fromRaw = timerRawToSeconds(raw, unit);
		const propNumeric = typeof value === 'number' ? value : Number(value);
		let base = fromRaw;
		if (
			fromRaw != null &&
			Number.isFinite(fromRaw) &&
			Number.isFinite(propNumeric) &&
			Math.abs(fromRaw - propNumeric) < 0.51
		) {
			base = propNumeric;
		}
		setUnit(nextUnit);
		if (base == null || !Number.isFinite(base)) {
			setRaw('');
			return;
		}
		setRaw(formatTimerValueForUnit(base, nextUnit));
	};

	return (
		<div className={cn('min-w-0', className)}>
			{label && (
				<label htmlFor={id} className="text-fg mb-1.5 block text-xs font-medium">
					{label}
					{hint && (
						<span className="text-muted mt-0.5 block text-xxs font-normal">{hint}</span>
					)}
				</label>
			)}
			<div
				className={cn(
					'border-line bg-surface focus-within:border-primary focus-within:ring-primary/30 flex h-[42px] items-stretch overflow-hidden rounded-md border transition-colors focus-within:ring-2',
					error && 'border-danger focus-within:border-danger focus-within:ring-danger/30',
					disabled && 'opacity-60'
				)}
			>
				<input
					id={id}
					type="number"
					step="any"
					inputMode="decimal"
					value={raw}
					disabled={disabled}
					placeholder={placeholder}
					aria-label={label ? undefined : ariaLabel}
					aria-invalid={error ? 'true' : undefined}
					aria-describedby={error ? errorId : undefined}
					onChange={(e) => handleRawChange(e.target.value)}
					onBlur={() => setTouched(true)}
					className="text-fg placeholder:text-muted min-w-0 flex-1 bg-transparent px-2.5 text-xs outline-none disabled:cursor-not-allowed [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
				/>
				<div
					role="group"
					aria-label="Timer unit"
					className="border-line flex shrink-0 items-center gap-0.5 border-l px-0.5"
				>
					{[
						{ value: 'sec', label: 'sec', aria: 'Seconds' },
						{ value: 'min', label: 'min', aria: 'Minutes' }
					].map((option) => (
						<button
							key={option.value}
							type="button"
							disabled={disabled}
							aria-label={option.aria}
							aria-pressed={unit === option.value}
							onClick={() => handleUnitChange(option.value)}
							className={cn(
								'text-xxs cursor-pointer rounded px-1.5 py-1 leading-3.5 font-medium transition disabled:cursor-not-allowed disabled:opacity-50',
								unit === option.value
									? 'bg-primary/12 text-primary'
									: 'text-muted hover:text-fg'
							)}
						>
							{option.label}
						</button>
					))}
				</div>
			</div>
			{error && (
				<p id={errorId} className="text-danger mt-1 text-xs">
					{error}
				</p>
			)}
		</div>
	);
}

/** Optional per-question timer override when quiz timer is on. */
export function QuestionTimerOverrideField({
	value,
	onChange,
	quizDefaultSeconds,
	disabled = false
}) {
	const defaultSeconds = clampPerQuestionSeconds(quizDefaultSeconds);
	return (
		<TimerValueField
			label="Timer override"
			hint={`Optional · default ${defaultSeconds}s`}
			ariaLabel="Timer override"
			value={value}
			onChange={onChange}
			disabled={disabled}
			allowEmpty
			placeholder="Use quiz default"
			className="max-w-64"
		/>
	);
}
