import { useMemo, useState } from 'react';

import { emptyDiagramSpec, normalizeDiagramSpec } from '../../lib/diagramHelpers';
import DiagramCodePane from './DiagramCodePane';

export default function DiagramAnswerInput({
	question,
	answer,
	onDiagramCodeChange,
	disabled = false,
	revealed = false,
	autoFocus = false
}) {
	const spec = useMemo(
		() =>
			normalizeDiagramSpec(question?.diagram_spec || question?.diagramSpec) ||
			emptyDiagramSpec(),
		[question?.diagram_spec, question?.diagramSpec]
	);
	const starterCode = spec.starter_code || '';
	const answerCode = typeof answer?.userDiagramCode === 'string' ? answer.userDiagramCode : '';
	// Local override wins once the student types (including clearing the
	// starter); before that, a restored draft answer beats the starter.
	const [draftOverride, setDraftOverride] = useState(null);
	const draft = draftOverride ?? (answerCode || starterCode);

	const readOnly = disabled || revealed;

	const handleChange = (next) => {
		if (readOnly) return;
		setDraftOverride(next);
		onDiagramCodeChange?.(question.id, next);
	};

	return (
		<div className="flex flex-col gap-2" data-diagram-answer-input>
			<DiagramCodePane
				value={draft}
				format={spec.format}
				readOnly={readOnly}
				autoFocus={autoFocus}
				placeholder={
					'Write the diagram code here — the preview updates as you type.\n' +
					'Example:\nflowchart LR\n    client[Client] --> api[API Server]'
				}
				onChange={handleChange}
			/>
			{!readOnly && (
				<p className="text-muted text-xs">
					Only the supported subset is graded: nodes, arrows/connections, and
					edge labels. Layout, order, and formatting don&apos;t matter.
				</p>
			)}
		</div>
	);
}
