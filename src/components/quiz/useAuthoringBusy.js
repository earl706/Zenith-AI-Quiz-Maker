import { useCallback, useEffect, useRef, useState } from 'react';

/** Resolve only after the browser has had a chance to paint the current frame. */
export function waitForNextPaint() {
	return new Promise((resolve) => {
		if (
			typeof requestAnimationFrame !== 'function' ||
			typeof document === 'undefined' ||
			document.hidden
		) {
			setTimeout(resolve, 0);
			return;
		}
		requestAnimationFrame(() => {
			requestAnimationFrame(() => resolve());
		});
	});
}

/**
 * Run a heavy view update behind a painted busy state.
 * Returns [busyLabel, runBusyAction]; pass busyLabel to AuthoringBusyOverlay.
 */
export function useAuthoringBusy() {
	const [busyLabel, setBusyLabel] = useState('');
	const runIdRef = useRef(0);

	useEffect(
		() => () => {
			runIdRef.current += 1;
		},
		[]
	);

	const runBusyAction = useCallback((label, action) => {
		const runId = ++runIdRef.current;
		setBusyLabel(label);
		waitForNextPaint().then(() => {
			if (runId !== runIdRef.current) return;
			try {
				action();
			} finally {
				if (runId === runIdRef.current) setBusyLabel('');
			}
		});
	}, []);

	return [busyLabel, runBusyAction];
}
