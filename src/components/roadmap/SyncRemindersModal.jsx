import { useEffect, useMemo, useState } from 'react';

import {
	DEFAULT_REMINDER_TIME,
	REMINDER_PRIORITIES,
	buildReminderDrafts,
	normalizeReminderPriority,
	normalizeReminderTime,
	upsertRoadmapReminders
} from '../../lib/desktopReminders';
import { Button, Input, Modal, Select } from '../ui';

function applyDefaults(rows, patch) {
	return rows.map((row) => (row.included ? { ...row, ...patch } : row));
}

/**
 * Review/edit roadmap due-date reminders before writing to macOS Reminders.
 */
export default function SyncRemindersModal({
	open,
	onClose,
	roadmapId,
	roadmapTitle,
	nodes,
	onSuccess,
	onError
}) {
	const [rows, setRows] = useState([]);
	const [bulkTime, setBulkTime] = useState(DEFAULT_REMINDER_TIME);
	const [bulkPriority, setBulkPriority] = useState('0');
	const [bulkUrgent, setBulkUrgent] = useState(false);
	const [pending, setPending] = useState(false);

	useEffect(() => {
		if (!open) return;
		setRows(buildReminderDrafts(roadmapId, nodes));
		setBulkTime(DEFAULT_REMINDER_TIME);
		setBulkPriority('0');
		setBulkUrgent(false);
		setPending(false);
	}, [open, roadmapId, nodes]);

	const selectedCount = useMemo(() => rows.filter((r) => r.included).length, [rows]);

	const updateRow = (externalId, patch) => {
		setRows((prev) =>
			prev.map((row) => (row.externalId === externalId ? { ...row, ...patch } : row))
		);
	};

	const close = () => {
		if (!pending) onClose?.();
	};

	const submit = async () => {
		const items = rows
			.filter((r) => r.included)
			.map((r) => ({
				externalId: r.externalId,
				title: r.title,
				dueDate: r.dueDate,
				dueTime: normalizeReminderTime(r.dueTime || DEFAULT_REMINDER_TIME),
				priority: normalizeReminderPriority(r.priority),
				urgent: Boolean(r.urgent)
			}));
		if (!items.length) {
			onError?.('Select at least one reminder to sync.');
			return;
		}
		setPending(true);
		try {
			const result = await upsertRoadmapReminders({
				roadmapTitle: roadmapTitle || 'Roadmap',
				items
			});
			onSuccess?.(result);
			onClose?.();
		} catch (err) {
			const message =
				typeof err === 'string'
					? err
					: err?.message || 'Could not sync Reminders. Check Privacy settings.';
			onError?.(message);
		} finally {
			setPending(false);
		}
	};

	return (
		<Modal
			open={open}
			onClose={close}
			title="Sync Reminders"
			size="xl"
			bodyClassName="space-y-3"
			footer={
				<>
					<Button variant="secondary" onClick={close} disabled={pending}>
						Cancel
					</Button>
					<Button loading={pending} disabled={!selectedCount} onClick={submit}>
						Write {selectedCount || ''} to Reminders
					</Button>
				</>
			}
		>
			<p className="text-muted text-xs leading-relaxed">
				Due dates come from roadmap sections. Time defaults to local {DEFAULT_REMINDER_TIME}. Urgent
				turns on Reminders → Details → Urgent (due-time alarm). Priority is separate.
			</p>

			<div className="border-line bg-surface-2 space-y-2 rounded-md border p-3">
				<p className="text-fg text-xs font-medium">Apply to all selected</p>
				<div className="grid gap-2 lg:grid-cols-3">
					<div className="flex items-end gap-2">
						<div className="min-w-0 flex-1">
							<Input
								label="Time"
								type="time"
								value={bulkTime}
								onChange={(e) => setBulkTime(e.target.value)}
							/>
						</div>
						<Button
							size="sm"
							variant="secondary"
							className="mb-0.5 h-9 shrink-0"
							onClick={() =>
								setRows((prev) =>
									applyDefaults(prev, {
										dueTime: normalizeReminderTime(bulkTime || DEFAULT_REMINDER_TIME)
									})
								)
							}
						>
							Apply
						</Button>
					</div>
					<div className="flex items-end gap-2">
						<div className="min-w-0 flex-1">
							<Select
								label="Priority"
								value={bulkPriority}
								onChange={(e) => setBulkPriority(e.target.value)}
							>
								{REMINDER_PRIORITIES.map((p) => (
									<option key={p.value} value={String(p.value)}>
										{p.label}
									</option>
								))}
							</Select>
						</div>
						<Button
							size="sm"
							variant="secondary"
							className="mb-0.5 h-9 shrink-0"
							onClick={() => {
								const priority = normalizeReminderPriority(bulkPriority);
								setRows((prev) => applyDefaults(prev, { priority }));
							}}
						>
							Apply
						</Button>
					</div>
					<div className="flex items-end gap-2">
						<label className="text-fg flex h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
							<input
								type="checkbox"
								className="h-4 w-4 cursor-pointer accent-[var(--primary)]"
								checked={bulkUrgent}
								onChange={(e) => setBulkUrgent(e.target.checked)}
							/>
							Urgent (Reminders Urgent)
						</label>
						<Button
							size="sm"
							variant="secondary"
							className="mb-0.5 h-9 shrink-0"
							onClick={() => setRows((prev) => applyDefaults(prev, { urgent: bulkUrgent }))}
						>
							Apply
						</Button>
					</div>
				</div>
				<div className="flex flex-wrap gap-2 pt-1">
					<Button
						size="sm"
						variant="ghost"
						className="h-7 text-xs"
						onClick={() => setRows((prev) => prev.map((r) => ({ ...r, included: true })))}
					>
						Select all
					</Button>
					<Button
						size="sm"
						variant="ghost"
						className="h-7 text-xs"
						onClick={() => setRows((prev) => prev.map((r) => ({ ...r, included: false })))}
					>
						Select none
					</Button>
				</div>
			</div>

			<div className="max-h-[min(50dvh,28rem)] space-y-2 overflow-y-auto pr-0.5">
				{!rows.length ? (
					<p className="text-muted text-sm">No sections with due dates.</p>
				) : (
					rows.map((row) => (
						<div
							key={row.externalId}
							className="border-line grid gap-2 rounded-md border p-2.5 sm:grid-cols-[auto_1fr_auto]"
						>
							<label className="flex cursor-pointer items-start gap-2 pt-1">
								<input
									type="checkbox"
									className="mt-0.5 h-4 w-4 cursor-pointer accent-[var(--primary)]"
									checked={row.included}
									onChange={(e) => updateRow(row.externalId, { included: e.target.checked })}
								/>
								<span className="text-fg text-sm leading-snug font-medium">{row.title}</span>
							</label>
							<div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
								<Input
									label="Date"
									type="date"
									value={row.dueDate}
									disabled={!row.included}
									onChange={(e) => updateRow(row.externalId, { dueDate: e.target.value })}
								/>
								<Input
									label="Time"
									type="time"
									value={row.dueTime}
									disabled={!row.included}
									onChange={(e) =>
										updateRow(row.externalId, {
											dueTime: normalizeReminderTime(e.target.value)
										})
									}
								/>
								<Select
									label="Priority"
									value={String(row.priority)}
									disabled={!row.included}
									onChange={(e) =>
										updateRow(row.externalId, {
											priority: normalizeReminderPriority(e.target.value)
										})
									}
								>
									{REMINDER_PRIORITIES.map((p) => (
										<option key={p.value} value={String(p.value)}>
											{p.label}
										</option>
									))}
								</Select>
								<label
									className={`text-fg flex flex-col justify-end gap-1 pb-1 text-sm ${
										row.included ? 'cursor-pointer' : 'opacity-50'
									}`}
									title="Turns on Urgent in Reminders (alarm at due time)"
								>
									<span className="flex items-center gap-2">
										<input
											type="checkbox"
											className="h-4 w-4 accent-[var(--primary)]"
											disabled={!row.included}
											checked={row.urgent}
											onChange={(e) => updateRow(row.externalId, { urgent: e.target.checked })}
										/>
										Urgent
									</span>
									<span className="text-muted text-[10px] leading-snug">Alarm at due time</span>
								</label>
							</div>
						</div>
					))
				)}
			</div>
		</Modal>
	);
}
