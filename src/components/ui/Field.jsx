import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { cn } from '../../lib/format';

const baseControl =
	'w-full min-w-0 max-w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-fg ' +
	'placeholder:text-muted focus:border-primary focus:outline-none ' +
	'focus-visible:ring-2 focus-visible:ring-[var(--ring)] transition-colors';

function FieldTooltip({ id, description, placement, anchorRef }) {
	const tooltipRef = useRef(null);
	const [position, setPosition] = useState(null);

	useLayoutEffect(() => {
		const update = () => {
			const anchor = anchorRef.current;
			const tooltip = tooltipRef.current;
			if (!anchor || !tooltip) return;
			const rect = anchor.getBoundingClientRect();
			const margin = 8;
			const gap = 8;
			const width = Math.min(252, window.innerWidth - margin * 2);
			tooltip.style.width = `${width}px`;
			const height = tooltip.offsetHeight;
			let left =
				placement === 'left' ? rect.left - width - gap : rect.right + gap;
			if (placement === 'left' && left < margin) {
				left = rect.right + gap;
			} else if (placement !== 'left' && left + width > window.innerWidth - margin) {
				left = rect.left - width - gap;
			}
			left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));
			let top = rect.top + rect.height / 2 - height / 2;
			top = Math.max(margin, Math.min(top, window.innerHeight - height - margin));
			setPosition({ top, left });
		};
		update();
		window.addEventListener('resize', update);
		window.addEventListener('scroll', update, true);
		return () => {
			window.removeEventListener('resize', update);
			window.removeEventListener('scroll', update, true);
		};
	}, [placement, anchorRef]);

	if (typeof document === 'undefined') return null;
	return createPortal(
		<span
			ref={tooltipRef}
			id={id}
			role="tooltip"
			style={{
				top: position?.top ?? -9999,
				left: position?.left ?? -9999,
				visibility: position ? 'visible' : 'hidden'
			}}
			className="border-line bg-surface text-fg pointer-events-none fixed z-[60] rounded-md border px-2 py-1 text-left text-[10px] leading-snug font-normal shadow-md"
		>
			{description}
		</span>,
		document.body
	);
}

export function Input({
	label,
	description,
	error,
	className,
	id,
	placement = 'right',
	...props
}) {
	const generated = useId();
	const fieldId = id || generated;
	const tooltipId = `${fieldId}-description`;
	const triggerRef = useRef(null);
	const [hovered, setHovered] = useState(false);
	const [focused, setFocused] = useState(false);
	const tooltipOpen = Boolean(description) && (hovered || focused);

	useEffect(() => {
		if (!tooltipOpen) return;
		const onKey = (e) => {
			if (e.key === 'Escape') {
				setHovered(false);
				setFocused(false);
			}
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	}, [tooltipOpen]);

	return (
		<div className="min-w-0 space-y-1.5">
			{label && (
				<label htmlFor={fieldId} className="text-fg block text-sm font-medium">
					{label}
					{description && (
						<span
							ref={triggerRef}
							tabIndex={0}
							role="button"
							aria-label="More information"
							aria-describedby={tooltipId}
							onMouseEnter={() => setHovered(true)}
							onMouseLeave={() => setHovered(false)}
							onFocus={() => setFocused(true)}
							onBlur={() => setFocused(false)}
							className="ml-1 inline-flex cursor-help select-none align-middle focus-visible:outline-none"
						>
							<span
								className={cn(
									'border-line flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold transition-opacity',
									tooltipOpen ? 'opacity-100' : 'opacity-60'
								)}
								aria-hidden="true"
							>
								?
							</span>
						</span>
					)}
					{description && tooltipOpen && (
						<FieldTooltip
							id={tooltipId}
							description={description}
							placement={placement}
							anchorRef={triggerRef}
						/>
					)}
				</label>
			)}
			<input
				id={fieldId}
				className={cn(baseControl, error && 'border-danger', className)}
				aria-invalid={error ? 'true' : undefined}
				{...props}
			/>
			{error && <p className="text-danger text-xxs">{error}</p>}
		</div>
	);
}

export function Textarea({ label, error, className, id, rows = 4, ...props }) {
	const generated = useId();
	const fieldId = id || generated;
	return (
		<div className="space-y-1.5">
			{label && (
				<label htmlFor={fieldId} className="text-fg block text-sm font-medium">
					{label}
				</label>
			)}
			<textarea
				id={fieldId}
				rows={rows}
				className={cn(
					baseControl,
					'resize-y break-words wrap-anywhere whitespace-pre-wrap',
					error && 'border-danger',
					className
				)}
				{...props}
			/>
			{error && <p className="text-danger text-xs">{error}</p>}
		</div>
	);
}

export function Select({ label, error, className, id, children, ...props }) {
	const generated = useId();
	const fieldId = id || generated;
	return (
		<div className="space-y-1.5">
			{label && (
				<label htmlFor={fieldId} className="text-fg block text-sm font-medium">
					{label}
				</label>
			)}
			<select id={fieldId} className={cn(baseControl, 'pr-8', className)} {...props}>
				{children}
			</select>
			{error && <p className="text-danger text-xs">{error}</p>}
		</div>
	);
}
