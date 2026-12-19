import { cn } from '../../lib/format';

/**
 * Compact icon-above-label selectable control.
 * Shared by study timer technique/alarm pickers, authoring mix pickers, and
 * quiz settings fields (type, toggles, per-question timer).
 */
export function IconChoice({
	selected,
	disabled = false,
	icon: Icon,
	label,
	onClick,
	ariaLabel,
	className,
	type = 'button',
	...props
}) {
	return (
		<button
			type={type}
			disabled={disabled}
			onClick={onClick}
			aria-label={ariaLabel || label}
			aria-pressed={selected}
			title={label}
			className={cn(
				'inline-flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-md px-1 py-1 transition-colors duration-150',
				'focus-visible:outline-primary focus-visible:outline-2 focus-visible:outline-offset-2',
				'disabled:pointer-events-none disabled:opacity-50',
				selected ? 'text-primary' : 'text-muted hover:text-fg',
				className
			)}
			{...props}
		>
			<Icon size={16} aria-hidden />
			<span className="text-xxs max-w-full truncate font-medium tracking-wide">{label}</span>
		</button>
	);
}
