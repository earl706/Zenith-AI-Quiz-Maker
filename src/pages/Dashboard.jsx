import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { CalendarCheck, Clock, Flame, Gauge, LayoutDashboard, Map } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { get } from '../lib/api';
import { buildDueReviewAttemptPath } from '../lib/fsrsReview';
import { formatDate } from '../lib/format';
import { toast } from '../stores/toastStore';
import { useAuthStore } from '../stores/authStore';
import { PageHeader } from '../components/layout/PageHeader';
import {
	Badge,
	Button,
	Card,
	CardBody,
	CardHeader,
	EmptyState,
	Pagination,
	ProgressRing,
	StatCard
} from '../components/ui';
import ActivityHeatmap from '../components/dashboard/ActivityHeatmap';
import { useAttemptLauncher } from '../components/quiz/useAttemptLauncher';
import DueReviewRow from '../components/roadmap/DueReviewRow';
import RoadmapActivityStrip from '../components/roadmap/RoadmapActivityStrip';
import RoadmapNodeCard, {
	launchNodeSectionAttempt,
	resolveNodeQuizUuid
} from '../components/roadmap/RoadmapNodeCard';
import { paginateClient } from '../hooks/useListControls';

const DUE_TODAY_PAGE_SIZE = 6;
const DUE_REVIEWS_PAGE_SIZE = 6;
const CONSISTENCY_WINDOW_DAYS = 90;
const PACING_WINDOW_DAYS = 7;
const PACING_BASELINE_DAYS = 28;

function greeting() {
	const hour = new Date().getHours();
	if (hour < 12) return 'Good morning';
	if (hour < 18) return 'Good afternoon';
	return 'Good evening';
}

function pluralize(count, singular, plural = `${singular}s`) {
	return `${count} ${count === 1 ? singular : plural}`;
}

function activityCount(day) {
	return Number(day?.intensity) || 0;
}

function lastActiveValue(days) {
	if (days == null) return '—';
	if (days === 0) return 'Today';
	return `${pluralize(days, 'day')} ago`;
}

/**
 * Derive study metrics from the contiguous quiz-activity timeline.
 * Every count is a finished quiz attempt (an attempt with time on the clock),
 * bucketed by the same local calendar day the heatmap uses.
 */
function computeDashboardMetrics(activity) {
	const timeline = (Array.isArray(activity?.timeline) ? activity.timeline : [])
		.filter((day) => day?.date)
		.slice()
		.sort((a, b) => a.date.localeCompare(b.date));

	if (!timeline.length) {
		return {
			consistencyDays: 0,
			consistencyScore: 0,
			daysSinceActive: null,
			pacingScore: 0,
			streak: 0
		};
	}

	// The server builds this window ending today; reuse its last day as the
	// reference so streaks do not drift across client/server time zones.
	const today = parseISO(timeline[timeline.length - 1].date);

	let lastActiveIndex = -1;
	for (let i = timeline.length - 1; i >= 0; i -= 1) {
		if (activityCount(timeline[i]) > 0) {
			lastActiveIndex = i;
			break;
		}
	}

	const daysSinceActive =
		lastActiveIndex === -1
			? null
			: differenceInCalendarDays(today, parseISO(timeline[lastActiveIndex].date));

	// Strict daily streak: consecutive active days ending today. If today is
	// still inactive, the streak is already zero.
	let streak = 0;
	for (let i = timeline.length - 1; i >= 0; i -= 1) {
		if (activityCount(timeline[i]) <= 0) break;
		streak += 1;
	}

	const consistencyDays = Math.min(CONSISTENCY_WINDOW_DAYS, timeline.length);
	const consistencySlice = timeline.slice(-consistencyDays);
	const consistencyActive = consistencySlice.filter((day) => activityCount(day) > 0).length;
	const consistencyScore = consistencyDays
		? Math.round((consistencyActive / consistencyDays) * 100)
		: 0;

	// Pacing compares the last 7 days of quiz volume with a separate 28-day
	// baseline; a score of 100 means you are matching or beating your usual
	// cadence.
	const recentSlice = timeline.slice(-PACING_WINDOW_DAYS);
	const baselineSlice = timeline.slice(-PACING_BASELINE_DAYS);
	const recentTotal = recentSlice.reduce((sum, day) => sum + activityCount(day), 0);
	const baselineTotal = baselineSlice.reduce((sum, day) => sum + activityCount(day), 0);
	const recentDaily = recentSlice.length ? recentTotal / recentSlice.length : 0;
	const baselineDaily = baselineSlice.length ? baselineTotal / baselineSlice.length : 0;
	const paceRatio =
		baselineDaily > 0 ? (recentDaily / baselineDaily) * 100 : recentTotal > 0 ? 100 : 0;

	return {
		consistencyDays,
		consistencyScore,
		daysSinceActive,
		pacingScore: Math.round(Math.min(100, paceRatio)),
		streak
	};
}

function DashboardMetrics({ activity, loading }) {
	const metrics = useMemo(() => computeDashboardMetrics(activity), [activity]);
	const pending = loading && !metrics.daysSinceActive && !metrics.consistencyDays;

	return (
		<section aria-label="Study metrics">
			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
				<StatCard
					icon={Clock}
					label="Last active"
					value={pending ? '…' : lastActiveValue(metrics.daysSinceActive)}
					compact
					hint="Days since your most recent finished quiz attempt. “Today” means you have already practised."
				/>
				<StatCard
					icon={Flame}
					label="Streak"
					value={pending ? '…' : pluralize(metrics.streak, 'day')}
					compact
					hint="Consecutive days with at least one finished quiz attempt, ending today. Miss today and the streak resets."
				/>
				<StatCard
					icon={CalendarCheck}
					label="Consistency score"
					value={pending ? '…' : `${metrics.consistencyScore}%`}
					compact
					hint="Share of the last 90 days with at least one finished quiz attempt. Higher means fewer gaps in your practice."
				/>
				<StatCard
					icon={Gauge}
					label="Pacing score"
					value={pending ? '…' : `${metrics.pacingScore}/100`}
					compact
					hint="Your last 7 days of quiz volume versus your 28-day average, scored out of 100. 100 means you are on or ahead of your usual pace."
				/>
			</div>
		</section>
	);
}

function DashboardRoadmapCard({ roadmap, onOpen }) {
	const percent = roadmap.progress?.percent || 0;

	return (
		<Card
			className="flex h-full cursor-pointer flex-col transition-colors hover:border-[color-mix(in_srgb,var(--primary)_40%,var(--line))]"
			onClick={onOpen}
		>
			<div className="flex flex-1 flex-col gap-2.5 p-3.5">
				<div className="flex items-center gap-2.5">
					<ProgressRing
						value={percent}
						size={40}
						stroke={4}
						tone="primary"
						label={`${Math.round(percent)}`}
					/>
					<div className="min-w-0 flex-1">
						<div className="flex items-start justify-between gap-1.5">
							<div className="min-w-0">
								<h3 className="text-fg truncate text-sm font-semibold">{roadmap.title}</h3>
								<p className="text-muted mt-0.5 text-[11px]">
									{roadmap.progress?.mastered}/{roadmap.progress?.total} mastered
								</p>
							</div>
							{roadmap.deadline ? (
								<Badge tone="warning" className="shrink-0 text-[10px]">
									{formatDate(roadmap.deadline, 'dd/MM/yyyy')}
								</Badge>
							) : null}
						</div>
					</div>
				</div>

				{roadmap.activity?.days?.length ? (
					<div onClick={(e) => e.stopPropagation()} className="min-w-0">
						<RoadmapActivityStrip activity={roadmap.activity} compact />
					</div>
				) : null}
			</div>
		</Card>
	);
}

export default function DashboardPage() {
	const user = useAuthStore((s) => s.user);
	const name = user?.full_name?.split(' ')[0] || 'there';
	const navigate = useNavigate();
	const { launchAttempt, attemptModal } = useAttemptLauncher();
	const [dueTodayPage, setDueTodayPage] = useState(1);
	const [dueReviewsPage, setDueReviewsPage] = useState(1);

	const { data: activityData, isLoading: activityLoading } = useQuery({
		queryKey: ['dashboard', 'quiz-activity'],
		queryFn: () => get('/quizzes/quiz/activity/'),
		staleTime: 60_000,
		refetchOnMount: true
	});

	const { data: dueTodayData, isLoading: dueTodayLoading } = useQuery({
		queryKey: ['dashboard', 'roadmaps-due-today'],
		queryFn: () => get('/roadmaps/due-today/'),
		staleTime: 60_000,
		refetchOnMount: true
	});

	const { data: dueReviewsData, isLoading: dueReviewsLoading } = useQuery({
		queryKey: ['dashboard', 'fsrs-due-reviews'],
		queryFn: () => get('/roadmaps/due-reviews/'),
		staleTime: 60_000,
		refetchOnMount: true
	});

	const { data: dashboardRoadmaps, isLoading: roadmapsLoading } = useQuery({
		queryKey: ['dashboard', 'roadmaps'],
		queryFn: () => get('/roadmaps/dashboard/'),
		staleTime: 60_000,
		refetchOnMount: true
	});

	const dueTodayItems = useMemo(() => {
		const items = Array.isArray(dueTodayData?.items) ? dueTodayData.items : [];
		return items.filter((item) => item.status === 'available');
	}, [dueTodayData]);
	const pagedDueToday = useMemo(
		() => paginateClient(dueTodayItems, dueTodayPage, DUE_TODAY_PAGE_SIZE),
		[dueTodayItems, dueTodayPage]
	);

	const dueReviewItems = Array.isArray(dueReviewsData?.items) ? dueReviewsData.items : [];
	const pagedDueReviews = useMemo(
		() => paginateClient(dueReviewItems, dueReviewsPage, DUE_REVIEWS_PAGE_SIZE),
		[dueReviewItems, dueReviewsPage]
	);
	const hasFsrsRoadmaps = (dueReviewsData?.eligible_roadmap_count || 0) > 0;

	const roadmapList = useMemo(() => {
		if (Array.isArray(dashboardRoadmaps?.results)) return dashboardRoadmaps.results;
		if (Array.isArray(dashboardRoadmaps)) return dashboardRoadmaps;
		return [];
	}, [dashboardRoadmaps]);

	useEffect(() => {
		if (pagedDueToday.page !== dueTodayPage) setDueTodayPage(pagedDueToday.page);
	}, [pagedDueToday.page, dueTodayPage]);

	useEffect(() => {
		if (pagedDueReviews.page !== dueReviewsPage) setDueReviewsPage(pagedDueReviews.page);
	}, [pagedDueReviews.page, dueReviewsPage]);

	const openQuiz = (item, sourceQuizUuid) => {
		const quizUuid = resolveNodeQuizUuid(item, sourceQuizUuid ?? item.source_quiz_uuid);
		if (!quizUuid) {
			toast.error('This section is not linked to a quiz yet.');
			return;
		}
		navigate(`/quizzes/${quizUuid}`);
	};

	const attemptSection = (item, sourceQuizUuid) => {
		launchNodeSectionAttempt({
			node: item,
			sourceQuizUuid: sourceQuizUuid ?? item.source_quiz_uuid,
			launchAttempt,
			onUnlinked: () => toast.error('This section is not linked to a quiz yet.')
		});
	};

	const openRoadmap = (id) => {
		navigate('/roadmap', { state: { roadmapId: id } });
	};

	const startDueReview = (item) => {
		const path = buildDueReviewAttemptPath(item);
		if (!path) {
			toast.error('This review group has no linked questions.');
			return;
		}
		navigate(path, { state: { attemptLaunchAt: Date.now() } });
	};

	return (
		<div>
			{attemptModal}
			<PageHeader
				title={`${greeting()}, ${name}`}
				icon={LayoutDashboard}
				description="Activity, due today, and your roadmaps at a glance."
			/>

			<div className="mt-6 space-y-3">
				<DashboardMetrics activity={activityData} loading={activityLoading} />

				<Card>
					<CardBody className="py-3.5">
						<ActivityHeatmap activity={activityData} loading={activityLoading} />
					</CardBody>
				</Card>

				{(dueReviewsLoading || hasFsrsRoadmaps || dueReviewItems.length > 0) && (
					<Card>
						<CardHeader
							title="Due reviews"
							subtitle="FSRS question reviews, prioritized before new questions"
							action={
								<Button variant="ghost" size="sm" onClick={() => navigate('/roadmap')}>
									Open FSRS roadmaps
								</Button>
							}
						/>
						<CardBody className="py-3">
							{dueReviewsLoading ? (
								<p className="text-muted text-sm">Loading…</p>
							) : dueReviewItems.length === 0 ? (
								<p className="text-muted text-xs">No FSRS reviews due right now.</p>
							) : (
								<>
									<div className="grid grid-cols-1 gap-2 md:grid-cols-2">
										{pagedDueReviews.results.map((item) => (
											<DueReviewRow key={item.id} item={item} onReview={startDueReview} />
										))}
									</div>
									<Pagination
										page={pagedDueReviews.page}
										totalPages={pagedDueReviews.total_pages}
										count={pagedDueReviews.count}
										pageSize={DUE_REVIEWS_PAGE_SIZE}
										onPageChange={setDueReviewsPage}
									/>
								</>
							)}
						</CardBody>
					</Card>
				)}

				<Card>
					<CardHeader
						title="Due Today"
						action={
							<Button variant="ghost" size="sm" onClick={() => navigate('/roadmap')}>
								View roadmaps
							</Button>
						}
					/>
					<CardBody className="py-3">
						{dueTodayLoading ? (
							<p className="text-muted text-sm">Loading…</p>
						) : dueTodayItems.length === 0 ? (
							<p className="text-muted text-xs">
								Nothing due today.{' '}
								<button
									type="button"
									className="text-primary cursor-pointer underline-offset-2 hover:underline"
									onClick={() => navigate('/roadmap')}
								>
									Open Roadmap
								</button>
							</p>
						) : (
							<>
								<div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
									{pagedDueToday.results.map((item) => (
										<RoadmapNodeCard
											key={`${item.roadmap_id}-${item.id}`}
											node={item}
											compact
											sourceQuizUuid={item.source_quiz_uuid}
											showEdit={false}
											onViewQuiz={openQuiz}
											onAttemptSection={attemptSection}
										/>
									))}
								</div>
								<Pagination
									page={pagedDueToday.page}
									totalPages={pagedDueToday.total_pages}
									count={pagedDueToday.count}
									pageSize={DUE_TODAY_PAGE_SIZE}
									onPageChange={setDueTodayPage}
								/>
							</>
						)}
					</CardBody>
				</Card>

				<section>
					{roadmapsLoading ? (
						<p className="text-muted text-sm">Loading roadmaps…</p>
					) : roadmapList.length === 0 ? (
						<EmptyState
							icon={Map}
							title="No roadmaps yet"
							description="Fork a quiz template or one of your sectioned quizzes to get a mastery path."
							action={
								<div className="flex flex-wrap justify-center gap-2">
									<Button size="sm" variant="secondary" onClick={() => navigate('/roadmap')}>
										Open Roadmap
									</Button>
									<Button
										size="sm"
										onClick={() => navigate('/roadmap', { state: { openCreate: true } })}
									>
										Create roadmap
									</Button>
								</div>
							}
						/>
					) : (
						<div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
							{roadmapList.map((roadmap) => (
								<DashboardRoadmapCard
									key={roadmap.id}
									roadmap={roadmap}
									onOpen={() => openRoadmap(roadmap.id)}
								/>
							))}
						</div>
					)}
				</section>
			</div>
		</div>
	);
}
