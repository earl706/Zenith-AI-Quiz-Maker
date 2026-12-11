import { useEffect, useId, useRef, useState } from 'react';

import { useThemeStore } from '../../stores/themeStore';

let mermaidInitializedForTheme = null;
let renderCounter = 0;

async function loadMermaid(dark) {
	const mod = await import('mermaid');
	const mermaid = mod.default || mod;
	const themeKey = dark ? 'dark' : 'default';
	if (mermaidInitializedForTheme !== themeKey) {
		mermaid.initialize({
			startOnLoad: false,
			securityLevel: 'strict',
			theme: themeKey,
			flowchart: { htmlLabels: false }
		});
		mermaidInitializedForTheme = themeKey;
	}
	return mermaid;
}

/** Live Mermaid preview: debounced render, keeps last-good SVG on errors. */
export default function DiagramPreview({ code = '', className = '' }) {
	const dark = useThemeStore((s) => s.theme === 'dark');
	const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
	const seqRef = useRef(0);
	const [svg, setSvg] = useState('');
	const [error, setError] = useState('');

	useEffect(() => {
		const text = String(code || '');
		if (!text.trim()) {
			// Render branch below shows the placeholder; stale svg is ignored.
			return undefined;
		}
		const seq = ++seqRef.current;
		const timer = setTimeout(async () => {
			try {
				const mermaid = await loadMermaid(dark);
				renderCounter += 1;
				const result = await mermaid.render(
					`dia-${reactId}-${renderCounter}`,
					text
				);
				if (seqRef.current !== seq) return;
				setSvg(result?.svg || '');
				setError('');
			} catch (err) {
				if (seqRef.current !== seq) return;
				const message = String(err?.message || err || 'Diagram preview error.')
					.split('\n')
					.find((line) => line.trim())
					?.trim();
				setError(message || 'Diagram preview error.');
			}
		}, 300);
		return () => {
			clearTimeout(timer);
			seqRef.current += 1;
		};
	}, [code, dark, reactId]);

	if (!String(code || '').trim()) {
		return (
			<div
				className={`border-line bg-surface-2 text-muted flex min-h-[10rem] items-center justify-center rounded-md border border-dashed p-4 text-center text-sm ${className}`}
			>
				Diagram preview will appear here while you type.
			</div>
		);
	}

	return (
		<div className={`flex flex-col gap-2 ${className}`}>
			<div
				className="border-line bg-surface flex min-h-[10rem] items-start justify-center overflow-auto rounded-md border p-3 [&>svg]:h-auto [&>svg]:max-w-full"
				// Mermaid output under securityLevel:'strict' (no HTML labels/clicks).
				dangerouslySetInnerHTML={{ __html: svg }}
			/>
			{error && (
				<p className="text-danger text-xs break-words">{error}</p>
			)}
		</div>
	);
}
