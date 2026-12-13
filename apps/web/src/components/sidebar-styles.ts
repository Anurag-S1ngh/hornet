/** Shared by every sidebar row so heights, padding, and states stay identical. */
export const sidebarItem =
  "flex h-9 items-center gap-2.5 rounded-sm px-2.5 text-[0.875rem] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring";
export const sidebarIdle =
  "text-sidebar-foreground/70 hover:bg-sidebar-accent/70 hover:text-sidebar-foreground";
export const sidebarActive = "bg-sidebar-accent font-medium text-sidebar-foreground";
