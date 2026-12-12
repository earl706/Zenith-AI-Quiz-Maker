import { motion } from 'framer-motion';

import { cn } from '../../lib/format';
import { Card } from './Card';

const TREND_TONE = { up: 'text-success', down: 'text-danger', flat: 'text-muted' };

export function StatCard({
	icon: Icon,
	label,
	value,
	sublabel,
	tone = 'primary',
	trend,
	onClick,
	hint,
	compact = false
}) {
	return (
		<Card
			as={onClick ? motion.button : motion.div}
			onClick={onClick}
			whileHover={onClick ? { y: -2 } : undefined}
			className={cn(
				'group relative flex h-full w-full items-center text-left hover:z-30',
				compact ? 'gap-3 p-3' : 'gap-4 p-4',
				hint && 'cursor-help',
				onClick && 'hover:border-primary/40 cursor-pointer'
			)}
		>
			{Icon && (
				<div
					className={cn(
						'flex shrink-0 items-center justify-center rounded-sm',
						compact ? 'h-9 w-9' : 'h-11 w-11'
					)}
					style={{ background: `var(--${tone})`, opacity: 0.95 }}
				>
					<Icon size={compact ? 17 : 20} className="text-white" />
				</div>
			)}
			<div className="min-w-0">
				<p
					className={cn(
						'text-fg leading-tight font-semibold',
						compact ? 'text-xl' : 'text-2xl'
					)}
				>
					{value}
				</p>
				<div className={cn('text-muted', compact ? 'text-[11px]' : 'text-xs')}>
					<span
						className={cn(
							'relative inline-block max-w-full align-bottom',
							hint && 'focus-visible:ring-primary/50 rounded-sm focus-visible:ring-1 focus-visible:outline-none'
						)}
						tabIndex={hint ? 0 : undefined}
					>
						<span className="block truncate">{label}</span>
						{hint && (
							<span
								role="tooltip"
								className="border-line bg-surface text-fg pointer-events-none invisible absolute top-full left-0 z-50 mt-1.5 w-max max-w-[220px] rounded-md border px-2 py-1 text-left text-[10px] leading-snug font-normal opacity-0 shadow-md transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
							>
								{hint}
							</span>
						)}
					</span>
				</div>
				{sublabel && (
					<p
						className={cn(
							compact ? 'text-[11px]' : 'text-xs',
							trend ? TREND_TONE[trend] : 'text-muted'
						)}
					>
						{sublabel}
					</p>
				)}
			</div>
		</Card>
	);
}
