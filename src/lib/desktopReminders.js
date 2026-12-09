import { isDesktopApp } from './desktop';

/** Default local wall-clock time when a section only has a calendar due date. */
export const DEFAULT_REMINDER_TIME = '09:00';

/** EventKit priorities: 0 none, 1 high, 5 medium, 9 low. */
export const REMINDER_PRIORITIES = [
	{ value: 0, label: 'None' },
	{ value: 1, label: 'High' },
	{ value: 5, label: 'Medium' },
	{ value: 9, label: 'Low' }
];

/** Stable id embedded in Reminder notes for upsert matching. */
export function roadmapReminderExternalId(roadmapId, nodeId) {
	return `${roadmapId}:${nodeId}`;
}

export function normalizeReminderPriority(value) {
	const n = Number(value);
	if (n === 1 || n === 5 || n === 9) return n;
	return 0;
}

/** Normalize <input type="time"> values to HH:MM (drop seconds). */
export function normalizeReminderTime(value) {
	const raw = String(value || '')
		.trim()
		.slice(0, 8);
	const match = raw.match(/^(\d{1,2}):(\d{2})/);
	if (!match) return DEFAULT_REMINDER_TIME;
	const hour = Math.min(23, Math.max(0, Number(match[1])));
	const minute = Math.min(59, Math.max(0, Number(match[2])));
	return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * Build editable draft rows from roadmap nodes that have due dates.
 */
export function buildReminderDrafts(roadmapId, nodes, defaults = {}) {
	const dueTime = defaults.dueTime || DEFAULT_REMINDER_TIME;
	const priority = normalizeReminderPriority(defaults.priority ?? 0);
	const urgent = Boolean(defaults.urgent);
	return (nodes || [])
		.filter((n) => n?.due_date)
		.map((n) => ({
			externalId: roadmapReminderExternalId(roadmapId, n.id),
			nodeId: n.id,
			title: String(n.title || n.template_section_title || 'Section').trim(),
			dueDate: String(n.due_date).slice(0, 10),
			dueTime,
			priority,
			urgent,
			included: true
		}));
}

/**
 * Invoke a Tauri command when running inside the desktop shell.
 * Uses injected internals (SPA is served from Django on 127.0.0.1).
 */
export async function invokeDesktop(cmd, args = {}) {
	const invoke = window.__TAURI_INTERNALS__?.invoke;
	if (typeof invoke !== 'function') {
		throw new Error('Desktop bridge unavailable.');
	}
	return invoke(cmd, args);
}

/**
 * Upsert macOS Reminders from reviewed draft items.
 * Each item: { externalId, title, dueDate, dueTime?, priority?, urgent? }
 */
export async function upsertRoadmapReminders({ roadmapTitle, items }) {
	if (!isDesktopApp()) {
		throw new Error('Reminders sync is only available in the desktop app.');
	}
	const payload = (items || [])
		.filter((item) => item?.dueDate)
		.map((item) => ({
			externalId: String(item.externalId),
			title: String(item.title || 'Section').trim(),
			dueDate: String(item.dueDate).slice(0, 10),
			dueTime: normalizeReminderTime(item.dueTime || DEFAULT_REMINDER_TIME),
			priority: normalizeReminderPriority(item.priority),
			urgent: Boolean(item.urgent)
		}));

	return invokeDesktop('upsert_roadmap_reminders', {
		roadmapTitle: roadmapTitle || 'Roadmap',
		items: payload
	});
}
