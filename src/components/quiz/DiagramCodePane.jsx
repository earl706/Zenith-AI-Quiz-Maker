import { useMemo } from 'react';

import { detectDiagramFormat, parseDiagramCode } from '../../lib/diagramHelpers';
import CodeQuizEditor from './CodeQuizEditor';
import DiagramPreview from './DiagramPreview';

const SNIPPETS_BY_FORMAT = {
	flowchart: [
		{ label: 'Box', insert: '\nnewNode[New Component]' },
		{ label: 'Decision', insert: '\nnewNode{Decision?}' },
		{ label: 'Database', insert: '\nnewDb[(Database)]' },
		{ label: 'Arrow', insert: ' --> ' },
		{ label: 'Labeled arrow', insert: ' -->|label| ' }
	],
	architecture: [
		{ label: 'Service', insert: '\nservice newid(server)[New Service]' },
		{ label: 'Group', insert: '\ngroup newgroup(cloud)[New Group]' },
		{ label: 'Edge', insert: '\na:R --> L:b' }
	],
	class: [
		{ label: 'Class', insert: '\nclass NewClass' },
		{ label: 'Relation', insert: '\nA "1" --> "*" B : relates' }
	],
	state: [
		{ label: 'Start edge', insert: '\n[*] --> NewState' },
		{ label: 'Transition', insert: '\nA --> B : label' }
	],
	er: [{ label: 'Relation', insert: '\nA ||--o{ B : relates' }],
	unknown: [{ label: '-->', insert: ' --> ' }]
};

/** Code editor + live preview + subset parse status, shared by author/attempt. */
export default function DiagramCodePane({
	value = '',
	onChange,
	readOnly = false,
	placeholder = '',
	format = 'auto',
	showSnippets = true,
	autoFocus = false
}) {
	const parsed = useMemo(
		() => parseDiagramCode(value, format),
		[value, format]
	);
	const detected = parsed.format !== 'unknown' ? parsed.format : detectDiagramFormat(value);
	const snippets = SNIPPETS_BY_FORMAT[detected] || SNIPPETS_BY_FORMAT.unknown;

	const appendSnippet = (insert) => {
		if (readOnly) return;
		const current = String(value || '');
		const next = current && !current.endsWith('\n') && insert.startsWith('\n')
			? `${current}\n${insert}`
			: `${current}${insert}`;
		onChange?.(next);
	};

	const firstError = parsed.errors[0];
	const firstWarning = parsed.warnings[0];

	return (
		<div className="flex min-w-0 flex-col gap-2">
			{showSnippets && !readOnly && (
				<div className="flex flex-wrap gap-1.5">
					{snippets.map((snippet) => (
						<button
							key={snippet.label}
							type="button"
							onClick={() => appendSnippet(snippet.insert)}
							className="border-line bg-surface text-muted hover:text-fg hover:bg-surface-2 cursor-pointer rounded-md border px-2 py-1 font-mono text-xs"
						>
							+ {snippet.label}
						</button>
					))}
				</div>
			)}
			<div className="grid min-h-0 min-w-0 gap-3 lg:grid-cols-2 items-stretch">
				<CodeQuizEditor
					value={value}
					language="plaintext"
					readOnly={readOnly}
					showFormatButton={false}
					disableAutocompletion
					autoFocus={autoFocus && !readOnly}
					onChange={onChange}
					placeholder={placeholder}
					fillHeight={true}
					className="min-h-0"
				/>
				<DiagramPreview code={value} className="min-h-0" />
			</div>
			{String(value || '').trim() && (
				<div className="text-xs">
					{firstError ? (
						<p className="text-danger">
							Line {firstError.line}: {firstError.message}
						</p>
					) : (
						<p className="text-muted">
							{parsed.nodes.length} node{parsed.nodes.length === 1 ? '' : 's'} ·{' '}
							{parsed.edges.length} connection{parsed.edges.length === 1 ? '' : 's'}
							{firstWarning ? ` · ${firstWarning.message}` : ''}
						</p>
					)}
				</div>
			)}
		</div>
	);
}
