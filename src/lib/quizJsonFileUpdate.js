import { get, post } from './api';
import { invokeDesktop } from './desktopReminders';

const LOCAL_UPDATE_URL = '/quizzes/quiz/json-file-update/';

/** True when the browser File System Access picker or the desktop bridge can overwrite a JSON file. */
export function canUpdateJsonFileInPlace() {
	if (typeof window === 'undefined') return false;
	if (typeof window.showOpenFilePicker === 'function') return true;
	return typeof window.__TAURI_INTERNALS__?.invoke === 'function';
}

/**
 * Check whether the local Django server can open the host macOS file picker.
 * Used as a fallback for Brave, where showOpenFilePicker is behind a flag.
 */
export async function canUpdateJsonFileViaLocalServer() {
	if (typeof window === 'undefined') return false;
	try {
		const result = await get(LOCAL_UPDATE_URL);
		return Boolean(result?.available);
	} catch {
		return false;
	}
}

/**
 * Pick an existing .json file and overwrite it with `text`.
 * Uses the browser File System Access API when available; inside the desktop app
 * falls back to the native Tauri command `update_existing_json_file`; otherwise
 * uses the local macOS Django picker (e.g. Brave with the API flag disabled).
 * @returns {Promise<string | null>} Updated file name, or null when cancelled.
 */
export async function overwriteExistingJsonFile(text) {
	if (typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function') {
		let handle;
		try {
			const handles = await window.showOpenFilePicker({
				multiple: false,
				types: [
					{
						description: 'Quiz JSON',
						accept: { 'application/json': ['.json'] }
					}
				]
			});
			[handle] = handles;
		} catch (error) {
			if (error?.name === 'AbortError') return null;
			throw error;
		}
		if (!handle) return null;
		const writable = await handle.createWritable();
		try {
			await writable.write(text);
			await writable.close();
		} catch (error) {
			try {
				await writable.abort?.();
			} catch {
				/* ignore abort failure */
			}
			throw error;
		}
		return handle.name;
	}

	if (typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__?.invoke === 'function') {
		try {
			return await invokeDesktop('update_existing_json_file', { contents: text });
		} catch (error) {
			const message = error?.message || (typeof error === 'string' ? error : '');
			throw new Error(message || 'Could not update the JSON file.', { cause: error });
		}
	}

	try {
		const result = await post(LOCAL_UPDATE_URL, { contents: text });
		return result?.filename || null;
	} catch (error) {
		const message =
			error?.response?.data?.error ||
			error?.message ||
			(typeof error === 'string' ? error : '');
		throw new Error(message || 'Could not update the JSON file.', { cause: error });
	}
}
