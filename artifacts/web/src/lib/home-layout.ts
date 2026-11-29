/**
 * Patient home sections that always render at the top, in this order, so the
 * home screen fits on one phone screen. Everything else follows the UI config order.
 */
export const PINNED_HOME_SECTIONS = ["schedule", "quick_actions", "pulse_line"] as const;

export const isPinnedHomeSection = (type: string) => (PINNED_HOME_SECTIONS as readonly string[]).includes(type);
