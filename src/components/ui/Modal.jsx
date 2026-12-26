import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

import { cn } from '../../lib/format';
import { Button } from './Button';

export function Modal({ open, onClose, title, children, footer, size = 'md', bodyClassName }) {
	useEffect(() => {
		if (!open) return;
		const onKey = (e) => {
			if (e.key !== 'Escape') return;
			e.preventDefault();
			e.stopPropagation();
			onClose?.();
		};
		document.addEventListener('keydown', onKey);
		document.body.style.overflow = 'hidden';
		return () => {
			document.removeEventListener('keydown', onKey);
			document.body.style.overflow = '';
		};
	}, [open, onClose]);

	const widths = {
		sm: 'max-w-sm',
		md: 'max-w-lg',
		lg: 'max-w-2xl',
		xl: 'max-w-4xl',
		full: 'w-full max-w-[1600px] sm:w-[calc(100vw-2rem)]'
	};

	if (typeof document === 'undefined') return null;

	return createPortal(
		<AnimatePresence>
			{open && (
				<motion.div
					className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					exit={{ opacity: 0 }}
				>
					<div
						className="absolute inset-0 cursor-pointer bg-black/50 backdrop-blur-sm"
						onClick={onClose}
						aria-hidden="true"
					/>
					<motion.div
						role="dialog"
						aria-modal="true"
						aria-label={title}
						className={cn(
							'relative flex min-h-0 w-full flex-col overflow-hidden',
							'max-h-dvh sm:max-h-[calc(100dvh-2rem)]',
							widths[size],
							'border-line bg-surface rounded-t-lg border shadow-xl sm:rounded-lg'
						)}
						initial={{ y: 24, opacity: 0, scale: 0.98 }}
						animate={{ y: 0, opacity: 1, scale: 1 }}
						exit={{ y: 24, opacity: 0, scale: 0.98 }}
						transition={{ type: 'spring', stiffness: 320, damping: 30 }}
					>
						{title != null && title !== '' && (
							<div className="border-line flex shrink-0 items-center justify-between border-b p-4">
								<h2 className="text-fg font-semibold">{title}</h2>
								<Button
									variant="ghost"
									size="icon"
									className="cursor-pointer"
									onClick={onClose}
									aria-label="Close dialog"
								>
									<X size={18} />
								</Button>
							</div>
						)}
						{!title && (
							<div className="absolute top-2 right-2 z-10">
								<Button
									variant="ghost"
									size="icon"
									className="bg-surface/80 cursor-pointer backdrop-blur"
									onClick={onClose}
									aria-label="Close dialog"
								>
									<X size={18} />
								</Button>
							</div>
						)}
						<div
							className={cn(
								'min-h-0 flex-1 overflow-y-auto',
								!bodyClassName && 'p-5',
								bodyClassName
							)}
						>
							{children}
						</div>
						{footer && (
							<div className="border-line flex shrink-0 justify-end gap-2 border-t p-4">
								{footer}
							</div>
						)}
					</motion.div>
				</motion.div>
			)}
		</AnimatePresence>,
		document.body
	);
}
