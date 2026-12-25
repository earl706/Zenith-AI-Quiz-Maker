import { Loader2 } from 'lucide-react';

export default function AuthoringBusyOverlay({ label }) {
	if (!label) return null;
	return (
		<div
			className="bg-bg/70 fixed inset-0 z-40 flex items-center justify-center p-4 backdrop-blur-sm"
			role="status"
			aria-live="polite"
			aria-busy="true"
		>
			<div className="border-line bg-surface text-fg flex items-center gap-3 rounded-lg border px-5 py-4 shadow-xl">
				<Loader2 size={20} className="text-primary animate-spin" aria-hidden />
				<span className="text-sm font-medium">{label}</span>
			</div>
		</div>
	);
}
