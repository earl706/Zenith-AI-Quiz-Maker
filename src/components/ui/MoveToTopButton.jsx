import { ArrowUp } from 'lucide-react';

import { cn } from '../../lib/format';
import { Button } from './Button';

/**
 * Fixed icon button for long question-list pages.
 * Scrolls the AppLayout main scroller back to the top.
 */
export function MoveToTopButton({ className, ...props }) {
	const handleClick = () => {
		if (typeof document === 'undefined') return;
		const behavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
			? 'auto'
			: 'smooth';
		const scroller = document.getElementById('main-content');
		if (scroller?.scrollTo) {
			scroller.scrollTo({ top: 0, behavior });
			return;
		}
		window.scrollTo?.({ top: 0, behavior });
	};

	return (
		<Button
			type="button"
			variant="secondary"
			size="icon"
			aria-label="Move to top"
			title="Move to top"
			className={cn('fixed right-3 bottom-3 z-20 shadow-md', className)}
			onClick={handleClick}
			{...props}
		>
			<ArrowUp size={16} aria-hidden />
		</Button>
	);
}
