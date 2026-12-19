import { create } from 'zustand';

const COLLAPSE_KEY = 'app-sidebar-collapsed';

function readCollapsed() {
	try {
		return localStorage.getItem(COLLAPSE_KEY) === '1';
	} catch {
		return false;
	}
}

function writeCollapsed(collapsed) {
	try {
		localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
	} catch {
		/* ignore quota / private mode */
	}
}

/** Ephemeral UI state: sidebar (mobile + desktop collapse), palette, shortcuts. */
export const useUIStore = create((set) => ({
	sidebarOpen: false,
	sidebarCollapsed: typeof window !== 'undefined' ? readCollapsed() : false,
	paletteOpen: false,
	shortcutsOpen: false,
	attemptFocusMode: false,

	toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
	closeSidebar: () => set({ sidebarOpen: false }),
	toggleSidebarCollapsed: () =>
		set((s) => {
			const sidebarCollapsed = !s.sidebarCollapsed;
			writeCollapsed(sidebarCollapsed);
			return { sidebarCollapsed };
		}),
	setSidebarCollapsed: (sidebarCollapsed) => {
		writeCollapsed(sidebarCollapsed);
		set({ sidebarCollapsed });
	},
	openPalette: () => set({ paletteOpen: true, shortcutsOpen: false }),
	closePalette: () => set({ paletteOpen: false }),
	togglePalette: () =>
		set((s) => ({
			paletteOpen: !s.paletteOpen,
			shortcutsOpen: s.paletteOpen ? s.shortcutsOpen : false
		})),
	openShortcuts: () => set({ shortcutsOpen: true, paletteOpen: false }),
	closeShortcuts: () => set({ shortcutsOpen: false }),
	toggleShortcuts: () =>
		set((s) => ({
			shortcutsOpen: !s.shortcutsOpen,
			paletteOpen: s.shortcutsOpen ? s.paletteOpen : false
		})),
	setAttemptFocusMode: (attemptFocusMode) =>
		set({ attemptFocusMode: Boolean(attemptFocusMode) }),
	toggleAttemptFocusMode: () => set((s) => ({ attemptFocusMode: !s.attemptFocusMode }))
}));
