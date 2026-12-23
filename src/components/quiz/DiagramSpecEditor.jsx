import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';

import {
	DIAGRAM_FORMATS,
	DIAGRAM_TEMPLATES,
	detectDiagramFormat,
	diagramGraphFromCode,
	emptyDiagramSpec,
	normalizeDiagramSpec,
	parseDiagramCode
} from '../../lib/diagramHelpers';
import DiagramCodePane from './DiagramCodePane';

export default function DiagramSpecEditor({ value, onChange, hideErrors = false }) {
	const spec = useMemo(
		() => normalizeDiagramSpec(value) || emptyDiagramSpec(),
		[value]
	);
	const parsed = useMemo(
		() => parseDiagramCode(spec.expected_code, spec.format),
		[spec.expected_code, spec.format]
	);
	// Starter section stays hidden until one exists or the author adds it.
	const [starterOpen, setStarterOpen] = useState(false);
	const hasStarter = Boolean(spec.starter_code?.trim());
	const showStarter = starterOpen || hasStarter;

	const setField = (patch) => onChange?.({ ...spec, ...patch });

	const handleExpectedChange = (code) => {
		onChange?.({
			...spec,
			expected_code: code,
			expected_graph: diagramGraphFromCode(code, spec.format)
		});
	};

	const starterHeader = () => {
		const resolved =
			spec.format && spec.format !== 'auto'
				? spec.format
				: detectDiagramFormat(spec.expected_code);
		switch (resolved) {
			case 'architecture':
				return 'architecture-beta\n';
			case 'class':
				return 'classDiagram\n';
			case 'state':
				return 'stateDiagram-v2\n';
			case 'er':
				return 'erDiagram\n';
			default:
				return 'flowchart LR\n';
		}
	};

	const addStarter = () => {
		setStarterOpen(true);
		if (!hasStarter) setField({ starter_code: starterHeader() });
	};

	const removeStarter = () => {
		setField({ starter_code: '' });
		setStarterOpen(false);
	};

	const loadTemplate = (format) => {
		const code = DIAGRAM_TEMPLATES[format] || '';
		onChange?.({
			...spec,
			format,
			expected_code: code,
			expected_graph: diagramGraphFromCode(code, format)
		});
	};

	return (
		<div className="border-line bg-surface-2 flex flex-col gap-4 rounded-md border p-4">
			<div className="flex flex-wrap items-end gap-3">
				<label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-sm">
					<span className="text-muted">Diagram format</span>
					<select
						value={spec.format}
						onChange={(e) => {
							const format = e.target.value;
							setField({
								format,
								expected_graph: diagramGraphFromCode(spec.expected_code, format)
							});
						}}
						className="border-line bg-surface text-fg rounded-md border px-3 py-2 text-sm"
					>
						{DIAGRAM_FORMATS.map((row) => (
							<option key={row.value} value={row.value}>
								{row.label}
							</option>
						))}
					</select>
				</label>
				<div className="flex flex-wrap gap-1.5">
					{Object.keys(DIAGRAM_TEMPLATES).map((format) => (
						<button
							key={format}
							type="button"
							onClick={() => loadTemplate(format)}
							className="border-line bg-surface text-muted hover:text-fg hover:bg-surface-2 cursor-pointer rounded-md border px-2 py-1 text-xs"
						>
							{format} template
						</button>
					))}
				</div>
			</div>

			<div className="flex flex-col gap-1.5">
				<p className="text-sm font-medium">Expected solution (graded)</p>
				<DiagramCodePane
					value={spec.expected_code}
					format={spec.format}
					placeholder="Write the expected diagram code — preview updates live…"
					onChange={handleExpectedChange}
				/>
				asdasd
				{!hideErrors && parsed.errors.length > 0 && (
					<ul className="text-danger list-inside list-disc text-xs">
						{parsed.errors.slice(0, 3).map((err) => (
							<li key={`${err.line}-${err.message}`}>
								Line {err.line}: {err.message}
							</li>
						))}
					</ul>
				)}
			</div>

			{showStarter ? (
				<div className="flex flex-col gap-1.5">
					<div className="flex items-center justify-between gap-2">
						<p className="text-sm font-medium">
							Starter code{' '}
							<span className="text-muted font-normal">
								(shown to students; remove for from-scratch)
							</span>
						</p>
						<button
							type="button"
							onClick={removeStarter}
							className="text-danger hover:bg-danger/10 shrink-0 cursor-pointer rounded-md px-2 py-1 text-xs font-medium"
						>
							Remove starter code
						</button>
					</div>
					<DiagramCodePane
						value={spec.starter_code}
						format={spec.format}
						placeholder="Optional skeleton students start from, e.g. nodes declared with TODO arrows…"
						onChange={(code) => setField({ starter_code: code })}
					/>
				</div>
			) : (
				<button
					type="button"
					onClick={addStarter}
					className="border-line text-muted hover:text-fg hover:border-primary/40 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed px-3 py-2 text-sm"
				>
					<Plus size={14} aria-hidden /> Add starter code
				</button>
			)}

			<p className="text-muted text-xs">
				Grading is semantic partial credit over parsed nodes, directed
				connections, and edge labels — not exact text. Supported subset:
				node declarations, edges, and edge labels for flowchart,
				architecture-beta, class, state, and ER diagrams. Styling-only
				lines render in the preview but are not graded.
			</p>
		</div>
	);
}
