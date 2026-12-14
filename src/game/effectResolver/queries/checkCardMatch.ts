/**
 * Core card matching logic that does NOT include targeting protection checks.
 * This is used by matchesRestrictions and isTargetProtected to avoid circular dependencies.
 */
export { checkCardMatch, type CardMatchContext } from './cardMatch';
