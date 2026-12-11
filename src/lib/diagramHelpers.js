// DIA-FULL: text/code diagram questions with live Mermaid preview.
// Mermaid renders the preview; this module parses the supported subset
// (flowchart, architecture-beta, class, state, ER) into a canonical graph
// used for author validation and partial semantic grading.

export const DIA_FULL_TYPE = 'DIA-FULL';

export const DIAGRAM_FORMATS = [
	{ value: 'auto', label: 'Auto-detect from first line' },
	{ value: 'flowchart', label: 'Flowchart / system flow' },
	{ value: 'architecture', label: 'Architecture (services & groups)' },
	{ value: 'class', label: 'Class diagram' },
	{ value: 'state', label: 'State diagram' },
	{ value: 'er', label: 'Entity-relationship' }
];

const FORMAT_VALUES = new Set(DIAGRAM_FORMATS.map((f) => f.value));

export const DIAGRAM_TEMPLATES = {
	flowchart: `flowchart LR
    client[Client] --> lb[Load Balancer]
    lb --> api[API Server]
    api --> db[(Database)]
    api -->|cache| cache[(Redis)]`,
	architecture: `architecture-beta
    group backend(cloud)[Backend]
    service client(internet)[Client]
    service api(server)[API Server] in backend
    service db(database)[Database] in backend
    client:R --> L:api
    api:B --> T:db`,
	class: `classDiagram
    Customer "1" --> "*" Order : places
    Order "1" --> "1" Payment : paid by`,
	state: `stateDiagram-v2
    [*] --> Idle
    Idle --> Running : start
    Running --> Done : finish
    Done --> [*]`,
	er: `erDiagram
    CUSTOMER ||--o{ ORDERS : places
    ORDERS ||--o{ ORDER_ITEMS : contains`
};

export function isDiagramFullType(questionType) {
	return String(questionType || '').trim() === DIA_FULL_TYPE;
}

export function cleanDiagramLabel(raw) {
	let text = String(raw ?? '').trim();
	if (
		text.length >= 2 &&
		((text.startsWith('"') && text.endsWith('"')) ||
			(text.startsWith("'") && text.endsWith("'")))
	) {
		text = text.slice(1, -1).trim();
	}
	return text.replace(/\s+/g, ' ');
}

export function diagramLabelKey(raw) {
	return cleanDiagramLabel(raw)
		.toLowerCase()
		.replace(/[_-]+/g, ' ')
		.replace(/[^a-z0-9 ]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

function cleanNode(raw) {
	if (!raw || typeof raw !== 'object') return null;
	const id = String(raw.id ?? '').trim();
	if (!id) return null;
	const node = {
		id,
		label: cleanDiagramLabel(raw.label || id),
		kind: String(raw.kind || '').trim()
	};
	const parent = String(raw.parent || '').trim();
	if (parent) node.parent = parent;
	const shape = String(raw.shape || '').trim();
	if (shape) node.shape = shape;
	return node;
}

function cleanEdge(raw) {
	if (!raw || typeof raw !== 'object') return null;
	const source = String(raw.source ?? raw.from ?? '').trim();
	const target = String(raw.target ?? raw.to ?? '').trim();
	if (!source || !target) return null;
	return {
		source,
		target,
		label: cleanDiagramLabel(raw.label || ''),
		kind: String(raw.kind || 'directed').trim() || 'directed'
	};
}

export function normalizeDiagramGraph(raw) {
	if (!raw || typeof raw !== 'object') return { format: 'unknown', nodes: [], edges: [] };
	const nodes = (Array.isArray(raw.nodes) ? raw.nodes : [])
		.map(cleanNode)
		.filter(Boolean)
		.slice(0, 200);
	const seen = new Set();
	const edges = (Array.isArray(raw.edges) ? raw.edges : [])
		.map(cleanEdge)
		.filter(Boolean)
		.filter((edge) => {
			const key = `${edge.source}->${edge.target}|${edge.label}|${edge.kind}`;
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		})
		.slice(0, 400);
	return {
		format: FORMAT_VALUES.has(raw.format) ? raw.format : 'unknown',
		nodes,
		edges
	};
}

export function emptyDiagramSpec() {
	return {
		format: 'auto',
		starter_code: '',
		expected_code: '',
		expected_graph: { format: 'unknown', nodes: [], edges: [] }
	};
}

export function normalizeDiagramSpec(raw) {
	let value = raw;
	if (typeof value === 'string') {
		try {
			value = JSON.parse(value);
		} catch {
			return null;
		}
	}
	if (!value || typeof value !== 'object') return null;
	const formatRaw = String(value.format || 'auto').trim();
	return {
		format: FORMAT_VALUES.has(formatRaw) ? formatRaw : 'auto',
		starter_code: String(value.starter_code ?? value.starterCode ?? ''),
		expected_code: String(value.expected_code ?? value.expectedCode ?? ''),
		expected_graph: normalizeDiagramGraph(
			value.expected_graph || value.expectedGraph || value.graph || null
		)
	};
}

export function diagramSpecForQuestion(question) {
	if (!question || typeof question !== 'object') return null;
	return normalizeDiagramSpec(question.diagram_spec || question.diagramSpec || null);
}

export function isDiagramQuestion(questionOrType) {
	if (typeof questionOrType === 'string') return isDiagramFullType(questionOrType);
	if (!questionOrType || typeof questionOrType !== 'object') return false;
	if (isDiagramFullType(questionOrType.question_type)) return true;
	const spec = diagramSpecForQuestion(questionOrType);
	return Boolean(
		spec && (spec.expected_code.trim() || spec.expected_graph.nodes.length > 0)
	);
}

export function detectDiagramFormat(code) {
	const lines = String(code || '').split(/\r?\n/);
	let inFrontMatter = false;
	for (const rawLine of lines) {
		const line = rawLine.trim();
		if (!line) continue;
		if (line === '---') {
			inFrontMatter = !inFrontMatter;
			continue;
		}
		if (inFrontMatter) continue;
		if (line.startsWith('%%')) continue;
		if (/^(flowchart|graph)\b/.test(line)) return 'flowchart';
		if (/^architecture(-beta)?\b/.test(line)) return 'architecture';
		if (/^classDiagram\b/.test(line)) return 'class';
		if (/^stateDiagram/.test(line)) return 'state';
		if (/^erDiagram\b/.test(line)) return 'er';
		return 'unknown';
	}
	return 'unknown';
}

function makeGraphBuilder() {
	const nodes = [];
	const byId = new Map();
	const edges = [];
	const edgeKeys = new Set();
	return {
		nodes,
		edges,
		addNode(id, label, kind = '', parent = '', shape = '') {
			const cleanId = String(id || '').trim();
			if (!cleanId) return null;
			const cleanLabel = cleanDiagramLabel(label || cleanId) || cleanId;
			const existing = byId.get(cleanId);
			if (existing) {
				// Upgrade a bare-id node when a real label shows up later.
				if (cleanLabel !== cleanId && existing.label === cleanId) {
					existing.label = cleanLabel;
				}
				if (!existing.kind && kind) existing.kind = kind;
				if (!existing.parent && parent) existing.parent = parent;
				if (!existing.shape && shape) existing.shape = shape;
				return existing;
			}
			const node = { id: cleanId, label: cleanLabel, kind };
			if (parent) node.parent = parent;
			if (shape) node.shape = shape;
			byId.set(cleanId, node);
			nodes.push(node);
			return node;
		},
		setLabel(id, label) {
			const node = byId.get(String(id || '').trim());
			if (node && label) node.label = cleanDiagramLabel(label);
		},
		addEdge(source, target, label = '', kind = 'directed') {
			const s = String(source || '').trim();
			const t = String(target || '').trim();
			if (!s || !t) return;
			const clean = cleanDiagramLabel(label);
			const key = `${s}->${t}|${clean}|${kind}`;
			if (edgeKeys.has(key)) return;
			edgeKeys.add(key);
			edges.push({ source: s, target: t, label: clean, kind });
		}
	};
}

function parseFlowNode(chunk) {
	const text = String(chunk || '').trim();
	const match = text.match(/^([A-Za-z0-9_][\w-]*)([\s\S]*)$/);
	if (!match) return null;
	const id = match[1];
	let rest = match[2].trim();
	if (!rest) return { id, label: id, shape: '' };
	const shapes = [
		['[[', ']]', 'subroutine'],
		['[(', ')]', 'database'],
		['{{', '}}', 'hexagon'],
		['((', '))', 'circle'],
		['{', '}', 'decision'],
		['(', ')', 'stadium'],
		['>', ']', 'flag'],
		['[', ']', 'rect']
	];
	for (const [open, close, shape] of shapes) {
		if (rest.startsWith(open)) {
			const end = rest.indexOf(close, open.length);
			if (end < 0) return null;
			return { id, label: cleanDiagramLabel(rest.slice(open.length, end)), shape };
		}
	}
	return null;
}

// Mermaid flowchart reserved words cannot be used as node ids (e.g. the
// subgraph terminator `end`); our parser accepts them, Mermaid rejects them.
const RESERVED_FLOWCHART_IDS = new Set([
	'end',
	'subgraph',
	'class',
	'style',
	'click',
	'direction',
	'linkstyle'
]);

function parseFlowchartLine(line, graph, errors, lineNo) {
	// Normalize infix edge labels: A -- text --> B  =>  A -->|text| B
	let text = line
		.replace(/--\s*([^-<>]+?)\s*-->/g, ' -->|$1|')
		.replace(/-\.\s*([^-<>]+?)\s*\.->/g, ' -.->|$1|')
		.replace(/==\s*([^=<>]+?)\s*==>/g, ' ==>|$1|')
		.replace(/--\s*([^-<>]+?)\s*---/g, ' ---|$1|');
	const opRe = /(-->|-\.->|==>|---)(?:\|([^|]*)\|)?/g;
	const chunks = [];
	const ops = [];
	let last = 0;
	let match;
	while ((match = opRe.exec(text)) !== null) {
		chunks.push(text.slice(last, match.index));
		ops.push({ op: match[1], label: cleanDiagramLabel(match[2] || '') });
		last = match.index + match[0].length;
	}
	chunks.push(text.slice(last));
	const parsed = chunks.map((chunk) => parseFlowNode(chunk));
	if (parsed.some((node) => !node)) {
		errors.push({ line: lineNo, message: `Could not parse flowchart line: ${line}` });
		return;
	}
	for (const node of parsed) {
		if (RESERVED_FLOWCHART_IDS.has(String(node.id).toLowerCase())) {
			errors.push({
				line: lineNo,
				message: `Node id "${node.id}" is reserved in Mermaid flowcharts; rename it.`
			});
		}
		graph.addNode(node.id, node.label, '', '', node.shape);
	}
	for (let i = 0; i < ops.length; i += 1) {
		const kind = ops[i].op === '---' ? 'undirected' : 'directed';
		graph.addEdge(parsed[i].id, parsed[i + 1].id, ops[i].label, kind);
	}
}

function parseArchitectureLine(line, graph, errors, lineNo) {
	const decl = line.match(
		/^(group|service|junction)\s+([A-Za-z0-9_-]+)(?:\s*\(([^)]*)\))?\s*(?:\[(.*?)\])?(?:\s+in\s+([A-Za-z0-9_-]+))?\s*$/
	);
	if (decl) {
		const parent = decl[5] || '';
		graph.addNode(decl[2], cleanDiagramLabel(decl[4] || decl[2]), decl[1], parent, decl[3] || '');
		return;
	}
	const edge = line.match(
		/^([A-Za-z0-9_-]+)(?::[LTBR])?(?:\{group\})?\s*(<)?--(>)?\s*(?:[LTBR]:)?([A-Za-z0-9_-]+)(?::[LTBR])?(?:\{group\})?$/
	);
	if (edge) {
		const directed = Boolean(edge[2] || edge[3]);
		const forward = !edge[2] || Boolean(edge[3]);
		graph.addNode(edge[1], edge[1]);
		graph.addNode(edge[4], edge[4]);
		if (forward) graph.addEdge(edge[1], edge[4], '', directed ? 'directed' : 'undirected');
		else graph.addEdge(edge[4], edge[1], '', directed ? 'directed' : 'undirected');
		return;
	}
	errors.push({ line: lineNo, message: `Could not parse architecture line: ${line}` });
}

function parseClassEndpoint(raw) {
	const text = String(raw || '').trim();
	// Mermaid allows both: Customer "1"  and  "1" Customer
	const after = text.match(/^(.+?)\s+"([^"]*)"$/);
	if (after) return { multiplicity: after[2] || '', name: cleanDiagramLabel(after[1]) };
	const before = text.match(/^(?:"([^"]*)"\s*)?(.+)$/);
	if (!before) return { multiplicity: '', name: text };
	return { multiplicity: before[1] || '', name: cleanDiagramLabel(before[2]) };
}

function parseClassLine(line, graph, errors, lineNo, state) {
	if (state.depth > 0) {
		if (line.includes('{')) state.depth += 1;
		if (line.includes('}')) state.depth -= 1;
		return;
	}
	const decl = line.match(/^class\s+([\w<>][\w<> ]*?)\s*(\{)?\s*$/);
	if (decl) {
		graph.addNode(decl[1].trim(), decl[1].trim(), 'class');
		if (decl[2]) state.depth = 1;
		return;
	}
	const rel = line.match(
		/^(.+?)\s+(<\|--|--\|>|\*--|--\*|--|<-->|-->|<--|\.\.>|<\.\.)\s+(.+?)(?:\s*:\s*(.+))?$/
	);
	if (rel) {
		const left = parseClassEndpoint(rel[1]);
		const right = parseClassEndpoint(rel[3]);
		graph.addNode(left.name, left.name, 'class');
		graph.addNode(right.name, right.name, 'class');
		const label = [left.multiplicity, right.multiplicity, rel[4] || '']
			.map((part) => cleanDiagramLabel(part))
			.filter(Boolean)
			.join(' ');
		graph.addEdge(left.name, right.name, label, 'directed');
		return;
	}
	if (/^[A-Za-z_][\w<> ]*$/.test(line) && !line.includes(' ')) {
		graph.addNode(line, line, 'class');
		return;
	}
	if (/^(direction|<<|>>|note|--|%%)/.test(line)) return;
	errors.push({ line: lineNo, message: `Could not parse class line: ${line}` });
}

function parseStateLine(line, graph, errors, lineNo) {
	if (/^(direction|%%)/.test(line)) return;
	const described = line.match(/^state\s+"([^"]+)"\s+as\s+([A-Za-z0-9_-]+)\s*$/);
	if (described) {
		graph.addNode(described[2], described[1], 'state');
		return;
	}
	if (/^state\s+[A-Za-z0-9_-]+\s*$/.test(line)) {
		const id = line.replace(/^state\s+/, '');
		graph.addNode(id, id, 'state');
		return;
	}
	const edge = line.match(/^(\[\*\]|[A-Za-z0-9_-]+)\s*-->\s*(\[\*\]|[A-Za-z0-9_-]+)(?:\s*:\s*(.+))?$/);
	if (edge) {
		graph.addNode(edge[1], edge[1], 'state');
		graph.addNode(edge[2], edge[2], 'state');
		graph.addEdge(edge[1], edge[2], cleanDiagramLabel(edge[3] || ''), 'directed');
		return;
	}
	const desc = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.+)$/);
	if (desc) {
		graph.addNode(desc[1], cleanDiagramLabel(desc[2]), 'state');
		return;
	}
	errors.push({ line: lineNo, message: `Could not parse state line: ${line}` });
}

function parseErLine(line, graph, errors, lineNo, state) {
	if (state.depth > 0) {
		if (line.includes('{')) state.depth += 1;
		if (line.includes('}')) state.depth -= 1;
		return;
	}
	const rel = line.match(/^([A-Za-z0-9_-]+)\s+(\S*--\S*)\s+([A-Za-z0-9_-]+)(?:\s*:\s*(.+))?$/);
	if (rel) {
		graph.addNode(rel[1], rel[1], 'entity');
		graph.addNode(rel[3], rel[3], 'entity');
		graph.addEdge(rel[1], rel[3], cleanDiagramLabel(rel[4] || ''), 'directed');
		return;
	}
	if (/^[A-Za-z0-9_-]+\s*\{\s*$/.test(line)) {
		const id = line.split(/\s+/)[0];
		graph.addNode(id, id, 'entity');
		state.depth = 1;
		return;
	}
	if (/^[A-Za-z0-9_-]+$/.test(line)) {
		graph.addNode(line, line, 'entity');
		return;
	}
	errors.push({ line: lineNo, message: `Could not parse ER line: ${line}` });
}

export function parseDiagramCode(code, formatOverride = 'auto') {
	const text = String(code || '');
	const format =
		formatOverride && FORMAT_VALUES.has(formatOverride) && formatOverride !== 'auto'
			? formatOverride
			: detectDiagramFormat(text);
	const graph = makeGraphBuilder();
	const errors = [];
	const warnings = [];
	if (format === 'unknown') {
		errors.push({
			line: 1,
			message:
				'Unrecognized diagram type. Start with flowchart, architecture-beta, classDiagram, stateDiagram-v2, or erDiagram.'
		});
		return { format, nodes: graph.nodes, edges: graph.edges, errors, warnings };
	}
	const state = { depth: 0 };
	const lines = text.split(/\r?\n/);
	lines.forEach((rawLine, idx) => {
		const lineNo = idx + 1;
		let line = rawLine.trim();
		if (!line) return;
		// Mermaid %% comments are valid in every diagram type (starter TODOs).
		const commentAt = line.indexOf('%%');
		if (commentAt === 0) return;
		if (commentAt > 0) line = line.slice(0, commentAt).trim();
		if (!line) return;
		if (idx === 0 || /^(flowchart|graph|architecture-beta|architecture|classDiagram|stateDiagram|erDiagram)\b/.test(line)) {
			// Header line (direction/layout tokens are not graded).
			if (
				/^(flowchart|graph|architecture-beta|architecture|classDiagram|stateDiagram|erDiagram)\b/.test(
					line
				)
			) {
				return;
			}
		}
		try {
			if (format === 'flowchart') {
				if (/^(classDef|class|style|linkStyle|direction)\b/.test(line)) {
					warnings.push({ line: lineNo, message: 'Styling lines are preview-only and are not graded.' });
					return;
				}
				if (line === 'end') return;
				for (const statement of line.split(';')) {
					const trimmed = statement.trim();
					if (trimmed) parseFlowchartLine(trimmed, graph, errors, lineNo);
				}
			} else if (format === 'architecture') {
				parseArchitectureLine(line, graph, errors, lineNo);
			} else if (format === 'class') {
				parseClassLine(line, graph, errors, lineNo, state);
			} else if (format === 'state') {
				parseStateLine(line, graph, errors, lineNo);
			} else if (format === 'er') {
				parseErLine(line, graph, errors, lineNo, state);
			}
		} catch {
			errors.push({ line: lineNo, message: `Could not parse line: ${line}` });
		}
	});
	// Duplicate labels make graph matching ambiguous — warn the author.
	const labelCounts = new Map();
	for (const node of graph.nodes) {
		const key = diagramLabelKey(node.label);
		labelCounts.set(key, (labelCounts.get(key) || 0) + 1);
	}
	for (const [key, count] of labelCounts) {
		if (count > 1 && key) {
			warnings.push({
				line: 0,
				message: `Duplicate node label "${key}" — grading matches by label, so labels should be unique.`
			});
		}
	}
	return { format, nodes: graph.nodes, edges: graph.edges, errors, warnings };
}

export function diagramGraphFromCode(code, formatOverride = 'auto') {
	const parsed = parseDiagramCode(code, formatOverride);
	return normalizeDiagramGraph({ format: parsed.format, nodes: parsed.nodes, edges: parsed.edges });
}

export function expectedDiagramGraph(questionOrSpec) {
	const spec =
		questionOrSpec && typeof questionOrSpec === 'object' && 'expected_graph' in questionOrSpec
			? normalizeDiagramSpec(questionOrSpec)
			: diagramSpecForQuestion(questionOrSpec);
	if (!spec) return { format: 'unknown', nodes: [], edges: [] };
	if (spec.expected_graph.nodes.length > 0) return spec.expected_graph;
	if (spec.expected_code.trim()) return diagramGraphFromCode(spec.expected_code, spec.format);
	return spec.expected_graph;
}

function graphLabelMaps(graph) {
	const byId = new Map();
	for (const node of graph.nodes || []) byId.set(node.id, node);
	const keyOf = (nodeOrId) => {
		const node =
			nodeOrId && typeof nodeOrId === 'object' ? nodeOrId : byId.get(String(nodeOrId || ''));
		return diagramLabelKey(node?.label || node?.id || String(nodeOrId || ''));
	};
	return { byId, keyOf };
}

function submittedDiagramCode(answer) {
	if (!answer || typeof answer !== 'object') return '';
	if (typeof answer.userDiagramCode === 'string') return answer.userDiagramCode;
	if (typeof answer.user_diagram_code === 'string') return answer.user_diagram_code;
	return '';
}

export function parseSubmittedDiagram(question, answer) {
	const spec = diagramSpecForQuestion(question) || emptyDiagramSpec();
	const code = submittedDiagramCode(answer);
	if (!code.trim()) {
		const graph =
			answer?.userDiagramGraph && typeof answer.userDiagramGraph === 'object'
				? normalizeDiagramGraph(answer.userDiagramGraph)
				: null;
		if (graph && graph.nodes.length > 0) {
			return { code, graph, errors: [], warnings: [] };
		}
		return { code, graph: { format: spec.format, nodes: [], edges: [] }, errors: [], warnings: [] };
	}
	const parsed = parseDiagramCode(code, spec.format);
	return {
		code,
		graph: normalizeDiagramGraph({
			format: parsed.format,
			nodes: parsed.nodes,
			edges: parsed.edges
		}),
		errors: parsed.errors,
		warnings: parsed.warnings
	};
}

function edgeKey(sourceKey, targetKey, kind) {
	if (kind === 'undirected') {
		return [sourceKey, targetKey].sort().join('|') + '|u';
	}
	return `${sourceKey}->${targetKey}|d`;
}

export function diagramGraphDiff(expectedGraph, submittedGraph) {
	const expected = normalizeDiagramGraph(expectedGraph);
	const submitted = normalizeDiagramGraph(submittedGraph);
	const expMaps = graphLabelMaps(expected);
	const subMaps = graphLabelMaps(submitted);
	const submittedKeys = new Set(submitted.nodes.map((node) => subMaps.keyOf(node)));
	const missingNodes = expected.nodes
		.map((node) => node.label || node.id)
		.filter((label, idx) => !submittedKeys.has(diagramLabelKey(expected.nodes[idx].label)));
	const subEdgeExact = new Map();
	const subEdgeReverse = new Map();
	for (const edge of submitted.edges) {
		const sk = subMaps.keyOf(edge.source);
		const tk = subMaps.keyOf(edge.target);
		const key = edgeKey(sk, tk, edge.kind);
		if (!subEdgeExact.has(key)) subEdgeExact.set(key, []);
		subEdgeExact.get(key).push(edge.label);
		if (edge.kind !== 'undirected') {
			const reverseKey = edgeKey(tk, sk, edge.kind);
			if (!subEdgeReverse.has(reverseKey)) subEdgeReverse.set(reverseKey, []);
			subEdgeReverse.get(reverseKey).push(edge.label);
		}
	}
	const seenExpectedEdges = new Set();
	const missingEdges = [];
	const extraEdges = [];
	const matchedSubKeys = new Set();
	for (const edge of expected.edges) {
		const sk = expMaps.keyOf(edge.source);
		const tk = expMaps.keyOf(edge.target);
		const key = edgeKey(sk, tk, edge.kind);
		if (seenExpectedEdges.has(key)) continue;
		seenExpectedEdges.add(key);
		const pretty = `${expMaps.byId.get(edge.source)?.label || edge.source} -> ${expMaps.byId.get(edge.target)?.label || edge.target}`;
		if (subEdgeExact.has(key)) matchedSubKeys.add(key);
		else if (subEdgeReverse.has(key)) matchedSubKeys.add(edgeKey(tk, sk, edge.kind));
		else missingEdges.push(pretty);
	}
	for (const edge of submitted.edges) {
		const sk = subMaps.keyOf(edge.source);
		const tk = subMaps.keyOf(edge.target);
		if (!matchedSubKeys.has(edgeKey(sk, tk, edge.kind))) {
			extraEdges.push(
				`${subMaps.byId.get(edge.source)?.label || edge.source} -> ${subMaps.byId.get(edge.target)?.label || edge.target}`
			);
		}
	}
	return { missingNodes, missingEdges, extraEdges };
}

export function diagramAnswered(question, answer) {
	const expected = expectedDiagramGraph(question);
	if (!expected.nodes.length) return Boolean(submittedDiagramCode(answer).trim());
	const { graph } = parseSubmittedDiagram(question, answer);
	const submittedKeys = new Set(
		graph.nodes.map((node) => diagramLabelKey(node.label || node.id))
	);
	return expected.nodes.every((node) =>
		submittedKeys.has(diagramLabelKey(node.label || node.id))
	);
}

export function diagramCredit(question, answer) {
	const expected = expectedDiagramGraph(question);
	if (!expected.nodes.length) return 0;
	const { graph: submitted } = parseSubmittedDiagram(question, answer);
	const expMaps = graphLabelMaps(expected);
	const subMaps = graphLabelMaps(submitted);
	const submittedKeys = new Set(submitted.nodes.map((node) => subMaps.keyOf(node)));
	const nodeHits = expected.nodes.filter((node) =>
		submittedKeys.has(expMaps.keyOf(node))
	).length;
	const nodeScore = nodeHits / expected.nodes.length;

	const subEdgeExact = new Map();
	const subEdgeReverse = new Map();
	for (const edge of submitted.edges) {
		const sk = subMaps.keyOf(edge.source);
		const tk = subMaps.keyOf(edge.target);
		const key = edgeKey(sk, tk, edge.kind);
		if (!subEdgeExact.has(key)) subEdgeExact.set(key, []);
		subEdgeExact.get(key).push(edge.label);
		if (edge.kind !== 'undirected') {
			const reverseKey = edgeKey(tk, sk, edge.kind);
			if (!subEdgeReverse.has(reverseKey)) subEdgeReverse.set(reverseKey, []);
			subEdgeReverse.get(reverseKey).push(edge.label);
		}
	}

	const seenEdges = new Set();
	let edgeScoreTotal = 0;
	let edgeCount = 0;
	let labelScoreTotal = 0;
	let labelCount = 0;
	for (const edge of expected.edges) {
		const sk = expMaps.keyOf(edge.source);
		const tk = expMaps.keyOf(edge.target);
		const key = edgeKey(sk, tk, edge.kind);
		if (seenEdges.has(key)) continue;
		seenEdges.add(key);
		edgeCount += 1;
		const labels = subEdgeExact.get(key) || subEdgeReverse.get(key) || null;
		if (subEdgeExact.has(key)) edgeScoreTotal += 1;
		else if (subEdgeReverse.has(key)) edgeScoreTotal += 0.5;
		const expectedLabelKey = diagramLabelKey(edge.label);
		if (expectedLabelKey) {
			labelCount += 1;
			const hit = (labels || []).some((label) => {
				const submittedKey = diagramLabelKey(label);
				return (
					submittedKey &&
					(submittedKey === expectedLabelKey ||
						submittedKey.includes(expectedLabelKey) ||
						expectedLabelKey.includes(submittedKey))
				);
			});
			if (hit) labelScoreTotal += 1;
		}
	}
	const edgeScore = edgeCount ? edgeScoreTotal / edgeCount : nodeScore;
	const labelScore = labelCount ? labelScoreTotal / labelCount : edgeScore;
	const credit = labelCount
		? 0.35 * nodeScore + 0.5 * edgeScore + 0.15 * labelScore
		: 0.35 * nodeScore + 0.65 * edgeScore;
	return Math.round(Math.min(1, Math.max(0, credit)) * 100) / 100;
}

export function diagramDiffForAnswer(question, answer) {
	const expected = expectedDiagramGraph(question);
	const { graph } = parseSubmittedDiagram(question, answer);
	return diagramGraphDiff(expected, graph);
}

export function diagramGraphSummary(graphOrQuestion) {
	const graph =
		graphOrQuestion && Array.isArray(graphOrQuestion.nodes)
			? graphOrQuestion
			: expectedDiagramGraph(graphOrQuestion);
	const nodeCount = graph?.nodes?.length || 0;
	const edgeCount = graph?.edges?.length || 0;
	return `${nodeCount} node${nodeCount === 1 ? '' : 's'} · ${edgeCount} connection${edgeCount === 1 ? '' : 's'}`;
}
