import { useEffect, useMemo, useRef, useState } from 'react';
import CodeMirror, { EditorView } from '@uiw/react-codemirror';
import { json } from '@codemirror/lang-json';
import { AlertTriangle, Check, Copy, Download, FolderOpen } from 'lucide-react';

import {
	buildTemplateStyleQuizJson,
	downloadQuizAsJson,
	quizExportFilename
} from '../../lib/exportQuizJson';
import {
	canUpdateJsonFileInPlace,
	canUpdateJsonFileViaLocalServer,
	overwriteExistingJsonFile
} from '../../lib/quizJsonFileUpdate';
import { useThemeStore } from '../../stores/themeStore';
import { toast } from '../../stores/toastStore';
import { Button, Modal } from '../ui';

function editorThemeExtension(dark) {
	return EditorView.theme(
		{
			'&': {
				backgroundColor: 'var(--surface)',
				color: 'var(--fg)',
				fontSize: '13px'
			},
			'.cm-content': {
				fontFamily:
					'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'
			},
			'.cm-gutters': {
				backgroundColor: 'var(--surface-2)',
				color: 'var(--muted)',
				borderRight: '1px solid var(--line)'
			},
			'.cm-activeLine': { backgroundColor: 'transparent' },
			'.cm-activeLineGutter': { backgroundColor: 'transparent' },
			'.cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': {
				backgroundColor: 'color-mix(in oklab, var(--primary) 28%, transparent) !important'
			}
		},
		{ dark }
	);
}

/**
 * Confirmation modal for exporting a quiz. Shows the pretty-printed,
 * syntax-highlighted export payload before anything is downloaded.
 */
export default function ExportQuizJsonModal({ open, onClose, quiz, questions }) {
	const theme = useThemeStore((s) => s.theme);
	const [copied, setCopied] = useState(false);
	const copiedTimerRef = useRef(null);
	const canUpdateFileDirectly = canUpdateJsonFileInPlace();
	const [canUpdateViaLocalServer, setCanUpdateViaLocalServer] = useState(false);
	const canUpdateFile = canUpdateFileDirectly || canUpdateViaLocalServer;
	const extensions = useMemo(
		() => [json(), editorThemeExtension(theme === 'dark'), EditorView.lineWrapping],
		[theme]
	);

	useEffect(() => {
		if (!open || canUpdateFileDirectly) return undefined;
		let active = true;
		canUpdateJsonFileViaLocalServer().then((available) => {
			if (active) setCanUpdateViaLocalServer(available);
		});
		return () => {
			active = false;
		};
	}, [open, canUpdateFileDirectly]);

	useEffect(
		() => () => {
			if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
		},
		[]
	);

	const preview = useMemo(() => {
		if (!open) {
			return { payload: null, text: '', filename: '', questionCount: 0, error: '' };
		}
		try {
			const payload = buildTemplateStyleQuizJson(quiz, questions);
			return {
				payload,
				text: `${JSON.stringify(payload, null, 2)}\n`,
				filename: quizExportFilename(payload.title),
				questionCount: Array.isArray(payload.questions) ? payload.questions.length : 0,
				error: ''
			};
		} catch (error) {
			return {
				payload: null,
				text: '',
				filename: '',
				questionCount: 0,
				error: error?.message || 'Could not build quiz JSON.'
			};
		}
	}, [open, quiz, questions]);

	const handleCopy = async () => {
		if (!preview.text) return;
		try {
			await navigator.clipboard.writeText(preview.text);
			setCopied(true);
			toast.success('Quiz JSON copied.');
			if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
			copiedTimerRef.current = setTimeout(() => setCopied(false), 1600);
		} catch {
			toast.error('Could not copy quiz JSON.');
		}
	};

	const handleConfirm = () => {
		try {
			const { filename } = downloadQuizAsJson(quiz, questions);
			toast.success(`Exported ${filename}`);
			onClose?.();
		} catch (error) {
			toast.error(error?.message || 'Could not export quiz JSON.');
		}
	};

	const handleUpdateExisting = async () => {
		if (!preview.payload || !canUpdateFile) return;
		try {
			const filename = await overwriteExistingJsonFile(preview.text);
			if (!filename) return;
			toast.success(`Updated ${filename}`);
			onClose?.();
		} catch (error) {
			toast.error(error?.message || 'Could not update the JSON file.');
		}
	};

	return (
		<Modal
			open={open}
			onClose={onClose}
			title="Confirm JSON export"
			size="full"
			footer={
				<>
					{canUpdateFile && preview.payload && (
						<Button
							type="button"
							variant="secondary"
							className="cursor-pointer"
							onClick={handleUpdateExisting}
						>
							<FolderOpen size={14} /> Update existing JSON
						</Button>
					)}
					<Button
						type="button"
						variant="secondary"
						className="cursor-pointer"
						onClick={onClose}
					>
						Cancel
					</Button>
					<Button
						type="button"
						className="cursor-pointer"
						onClick={handleConfirm}
						disabled={!preview.payload}
					>
						<Download size={14} /> Confirm & Download
					</Button>
				</>
			}
		>
			{preview.error ? (
				<div
					role="alert"
					className="border-danger/40 bg-danger/10 text-danger flex items-start gap-2 rounded-md border p-4 text-sm"
				>
					<AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
					<div>
						<p className="font-medium">Could not build quiz JSON</p>
						<p className="mt-1">{preview.error}</p>
					</div>
				</div>
			) : (
				<div className="space-y-3">
					<div className="text-muted flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
						<span>Nothing has been exported yet.</span>
						<span aria-hidden>·</span>
						<span className="text-fg font-medium">
							{preview.questionCount} question{preview.questionCount === 1 ? '' : 's'}
						</span>
						<span aria-hidden>·</span>
						<span className="text-fg font-mono break-all">{preview.filename}</span>
					</div>
					<div className="border-line relative overflow-hidden rounded-md border">
						<Button
							type="button"
							variant="secondary"
							size="icon"
							className="bg-surface/85 absolute top-2 right-2 z-10 cursor-pointer shadow-sm backdrop-blur"
							aria-label={copied ? 'JSON copied' : 'Copy JSON'}
							title={copied ? 'Copied' : 'Copy JSON'}
							onClick={handleCopy}
						>
							{copied ? <Check size={16} /> : <Copy size={16} />}
						</Button>
						<CodeMirror
							value={preview.text}
							height="60vh"
							theme="none"
							editable={false}
							readOnly
							basicSetup={{
								lineNumbers: true,
								foldGutter: true,
								highlightActiveLine: false,
								autocompletion: false
							}}
							extensions={extensions}
						/>
					</div>
					<p className="text-muted text-xs">
						Confirm to download this exact JSON as <span className="text-fg">{preview.filename}</span>.
					</p>
				</div>
			)}
		</Modal>
	);
}
