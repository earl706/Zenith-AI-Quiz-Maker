import { Clock, RotateCcw } from 'lucide-react';

import { Badge, Button, Card, CardBody } from '../ui';
import { formatDate } from '../../lib/format';

/** One due-review group from GET /roadmaps/due-reviews/. */
export default function DueReviewRow({ item, onReview, compact = false }) {
	const overdue = Number(item.overdue_count) || 0;
	const due = Number(item.due_count) || 0;
	return (
		<Card className={compact ? 'border-line' : undefined}>
			<CardBody className="flex items-center justify-between gap-2 py-2">
				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-center gap-1.5">
						<p className="text-fg truncate text-xs font-medium">
							{item.roadmap_title} · {item.node_title}
						</p>
						{overdue > 0 ? (
							<Badge tone="danger">{overdue} overdue</Badge>
						) : (
							<Badge tone="accent">Due today</Badge>
						)}
					</div>
					<p className="text-muted mt-0.5 text-[11px]">
						{due} question{due === 1 ? '' : 's'}
						{item.estimated_minutes ? ` · ~${item.estimated_minutes} min` : ''}
						{item.oldest_due_at
							? ` · oldest ${formatDate(item.oldest_due_at, 'MMM d')}`
							: ''}
					</p>
				</div>
				<Button
					size="sm"
					variant={compact ? 'secondary' : 'primary'}
					className="h-7 shrink-0 text-xs"
					onClick={() => onReview?.(item)}
				>
					{overdue > 0 ? <Clock size={13} className="mr-1" /> : <RotateCcw size={13} className="mr-1" />}
					Review
				</Button>
			</CardBody>
		</Card>
	);
}
