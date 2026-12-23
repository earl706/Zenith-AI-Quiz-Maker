import { useId } from 'react';

import { cn } from '../../lib/format';

const baseControl =
	'w-full min-w-0 max-w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-fg ' +
	'placeholder:text-muted focus:border-primary focus:outline-none ' +
	'focus-visible:ring-2 focus-visible:ring-[var(--ring)] transition-colors';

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
	const isLeft = placement === 'left';
	return (
		<div className="space-y-1.5">
			{label && (
				<label htmlFor={fieldId} className="text-fg block text-sm font-medium">
					{label}
					{description && (
						<span
							tabIndex={0}
							className="relative inline-block ml-1 cursor-help select-none group focus-visible:outline-none"
						>
							<span
								className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-line text-[10px] font-bold opacity-60 group-hover:opacity-100"
								aria-hidden="true"
							>
								?
							</span>
							<span
								role="tooltip"
								className={cn(
									'border-line bg-surface text-fg pointer-events-none invisible absolute top-full z-50 mt-1 w-max max-w-[252px] rounded-md border px-2 py-1 text-left text-[10px] leading-snug font-normal opacity-0 shadow-md transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100',
									isLeft ? 'right-0 translate-x-full' : 'left-0'
								)}
							>
								{description}
							</span>
						</span>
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
