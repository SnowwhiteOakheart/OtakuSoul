/** When the navigation shows its labels: never (small), while the pointer is over it, or always. */
export const NAV_MODES = ['compact', 'hover', 'pinned'] as const;
export type NavMode = (typeof NAV_MODES)[number];

export const navModeOf = (pinned: boolean, hover: boolean): NavMode => (pinned ? 'pinned' : hover ? 'hover' : 'compact');
