import { useCallback, useEffect, useState } from 'react';
import {
	Focus,
	List,
	LogOut,
	Minimize2,
	Pause,
	Play,
	SlidersHorizontal
} from 'lucide-react';

import { resolveQuizImageSrc } from '../../lib/quizImages';
import { Button, Card, Modal, ProgressRing } from '../ui';

export default function AttemptStatusPanel({
	answeredCount,
	totalQuestions,
	showResults,
	onSubmit,
	submitting = false,
	onPause,
	onRetake,
	onRetakeSame,
	onBackToList,
	onExit,
	quizImage = null,
	submitButtonRef = null,
	shortcutsEnabled = true,
	exitDiscardsDraft = false,
	focusMode = false,
	onToggleFocusMode = null,
	exitLabel = 'Exit quiz',
	practiceMode = false,
	onPracticeAgain = null,
	onDonePractice = null
}) {
	const [confirmOpen, setConfirmOpen] = useState(false);
	const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
	const progressPct = totalQuestions > 0 ? (answeredCount / totalQuestions) * 100 : 0;
	const unanswered = Math.max(0, totalQuestions - answeredCount);
	const imageSrc =
		resolveQuizImageSrc(quizImage) || (typeof quizImage === 'string' ? quizImage : null);

	const requestSubmit = useCallback(() => {
		if (totalQuestions === 0) return;
		if (unanswered > 0) {
			setConfirmOpen(true);
			return;
		}
		onSubmit?.();
	}, [onSubmit, totalQuestions, unanswered]);

	const confirmSubmit = useCallback(() => {
		setConfirmOpen(false);
		onSubmit?.();
	}, [onSubmit]);

	const requestExit = useCallback(() => {
		if (!onExit) return;
		if (answeredCount > 0 && !showResults) {
			setExitConfirmOpen(true);
			return;
		}
		onExit();
	}, [answeredCount, onExit, showResults]);

	const confirmExit = useCallback(() => {
		setExitConfirmOpen(false);
		onExit?.();
	}, [onExit]);

	const hasOpenModal = useCallback(
		() => typeof document !== 'undefined' && !!document.querySelector('[role="dialog"][aria-modal="true"]'),
		[]
	);

	const isEditableTarget = (target) =>
		!!target?.closest?.('input, textarea, select, [contenteditable="true"]');

	useEffect(() => {
		const onKey = (event) => {
			if (event.nativeEvent?.isComposing) return;

			if (confirmOpen) {
				if (event.key === 'Enter' && !event.shiftKey) {
					event.preventDefault();
					event.stopPropagation();
					confirmSubmit();
				}
				return;
			}

			if (exitConfirmOpen) return;

			if (!shortcutsEnabled) return;

			if (hasOpenModal()) return;

			if (showResults) {
				if (practiceMode) {
					if (
						event.key === 'Enter' &&
						!event.shiftKey &&
						!event.metaKey &&
						!event.ctrlKey &&
						!isEditableTarget(event.target) &&
						onPracticeAgain
					) {
						event.preventDefault();
						event.stopPropagation();
						onPracticeAgain();
					}
					return;
				}
				if (
					event.key === 'Enter' &&
					!event.shiftKey &&
					!event.metaKey &&
					!event.ctrlKey &&
					!isEditableTarget(event.target) &&
					onRetakeSame
				) {
					event.preventDefault();
					event.stopPropagation();
					onRetakeSame();
				}
				return;
			}

			if (
				(event.metaKey || event.ctrlKey) &&
				!event.shiftKey &&
				!event.altKey &&
				event.key === 'Enter'
			) {
				event.preventDefault();
				event.stopPropagation();
				requestSubmit();
			}
		};

		document.addEventListener('keydown', onKey, true);
		const onEscape = (event) => {
			if (event.key !== 'Escape' || event.nativeEvent?.isComposing) return;
			if (confirmOpen || exitConfirmOpen) return;
			if (event.defaultPrevented) return;
			if (!shortcutsEnabled) return;
			if (hasOpenModal()) return;
			if (showResults && practiceMode && onDonePractice) {
				event.preventDefault();
				onDonePractice();
				return;
			}
			if (focusMode && onToggleFocusMode) {
				event.preventDefault();
				onToggleFocusMode();
				return;
			}
			if (!onExit) return;
			event.preventDefault();
			requestExit();
		};
		document.addEventListener('keydown', onEscape);
		return () => {
			document.removeEventListener('keydown', onKey, true);
			document.removeEventListener('keydown', onEscape);
		};
	}, [
		confirmOpen,
		confirmSubmit,
		exitConfirmOpen,
		focusMode,
		hasOpenModal,
		onExit,
		onRetakeSame,
		onToggleFocusMode,
		requestExit,
		requestSubmit,
		shortcutsEnabled,
		showResults,
		practiceMode,
		onPracticeAgain,
		onDonePractice
	]);

	return (
		<aside className="bg-bg/95 sticky top-0 z-20 flex w-full shrink-0 flex-col gap-2 pt-1 pb-2 backdrop-blur">
			{showResults ? (
				<>
					{(imageSrc || onToggleFocusMode) && (
						<div className="flex flex-wrap items-center gap-3">
							{imageSrc && (
								<img
									src={imageSrc}
									alt=""
									className="hidden h-12 w-auto max-w-24 shrink-0 rounded-md object-contain sm:block"
								/>
							)}
							{onToggleFocusMode && (
								<Button
									type="button"
									variant={focusMode ? 'secondary' : 'ghost'}
									size="sm"
									className="cursor-pointer"
									aria-pressed={focusMode}
									title={focusMode ? 'Exit focus' : 'Enter focus'}
									onClick={onToggleFocusMode}
								>
									{focusMode ? <Minimize2 size={14} /> : <Focus size={14} />}
									{focusMode ? 'Exit focus' : 'Focus mode'}
								</Button>
							)}
						</div>
					)}
					{(onRetake || onRetakeSame || onBackToList || onExit) && (
						<Card className="flex w-full max-w-xs flex-col gap-2 p-4">
							{onRetakeSame && (
								<Button className="w-full cursor-pointer" onClick={onRetakeSame}>
									<Play size={14} /> Retake
								</Button>
							)}
							{onRetake && (
								<Button
									className="w-full cursor-pointer"
									variant="secondary"
									onClick={onRetake}
								>
									<SlidersHorizontal size={14} /> Adjust & retake
								</Button>
							)}
							{onBackToList && (
								<Button
									className="w-full cursor-pointer"
									variant="secondary"
									onClick={onBackToList}
								>
									<List size={14} /> Quiz list
								</Button>
							)}
							{onExit && (
								<Button
									className="w-full cursor-pointer"
									variant="ghost"
									onClick={onExit}
								>
									<LogOut size={14} /> {exitLabel}
								</Button>
							)}
						</Card>
					)}
				</>
			) : (
				<Card className="flex w-full flex-col overflow-hidden sm:flex-row sm:items-stretch">
					<div className="flex min-w-0 flex-1 items-center gap-3 p-4">
						{imageSrc && (
							<img
								src={imageSrc}
								alt=""
								className="hidden h-12 w-auto max-w-24 shrink-0 rounded-md object-contain sm:block"
							/>
						)}
						<ProgressRing value={progressPct} size={48} stroke={5} tone="primary" />
						<div className="min-w-0 flex-1">
							<p className="text-muted text-xs font-medium tracking-wide uppercase">
								Progress
							</p>
							<p className="text-fg text-sm font-medium">
								{answeredCount} of {totalQuestions} answered
							</p>
							{unanswered > 0 && (
								<p className="text-muted text-xs">{unanswered} unanswered</p>
							)}
						</div>
					</div>
					<div className="border-line grid shrink-0 grid-cols-2 gap-2 border-t p-3 sm:w-80 sm:border-t-0 sm:border-l">
						{onToggleFocusMode && (
							<Button
								type="button"
								variant={focusMode ? 'secondary' : 'ghost'}
								size="sm"
								className="w-full cursor-pointer justify-center"
								aria-pressed={focusMode}
								title={focusMode ? 'Exit focus' : 'Enter focus'}
								onClick={onToggleFocusMode}
							>
								{focusMode ? <Minimize2 size={14} /> : <Focus size={14} />}
								{focusMode ? 'Exit focus' : 'Focus mode'}
							</Button>
						)}
						{onPause && (
							<Button
								variant="secondary"
								size="sm"
								className="w-full cursor-pointer justify-center"
								onClick={onPause}
								disabled={submitting}
							>
								<Pause size={14} /> Pause
							</Button>
						)}
						{onSubmit && (
							<Button
								ref={submitButtonRef}
								size="sm"
								className="w-full cursor-pointer justify-center"
								loading={submitting}
								disabled={totalQuestions === 0}
								onClick={requestSubmit}
							>
								Submit quiz
							</Button>
						)}
						{onExit && (
							<Button
								variant="ghost"
								size="sm"
								className="w-full cursor-pointer justify-center"
								onClick={requestExit}
								disabled={submitting}
							>
								<LogOut size={14} /> {exitLabel}
							</Button>
						)}
					</div>
				</Card>
			)}

			<Modal
				open={confirmOpen}
				onClose={() => setConfirmOpen(false)}
				title="Submit incomplete quiz?"
				size="sm"
				footer={
					<>
						<Button variant="secondary" onClick={() => setConfirmOpen(false)}>
							Keep answering
						</Button>
						<Button loading={submitting} onClick={confirmSubmit}>
							Submit anyway
						</Button>
					</>
				}
			>
				<p className="text-muted text-sm">
					You have answered {answeredCount} of {totalQuestions}.{' '}
					{unanswered === 1
						? '1 question is still unanswered.'
						: `${unanswered} questions are still unanswered.`}{' '}
					Submit now?
				</p>
			</Modal>

			<Modal
				open={exitConfirmOpen}
				onClose={() => setExitConfirmOpen(false)}
				title="Leave this attempt?"
				size="sm"
				footer={
					<>
						<Button variant="secondary" onClick={() => setExitConfirmOpen(false)}>
							Keep answering
						</Button>
						<Button variant="danger" onClick={confirmExit}>
							Exit quiz
						</Button>
					</>
				}
			>
				<p className="text-muted text-sm">
					{exitDiscardsDraft
						? 'Your answers will not be submitted and your saved progress for this attempt will be discarded.'
						: 'Your answers will not be submitted. You can start a new attempt from the quiz page.'}
				</p>
			</Modal>
		</aside>
	);
}
