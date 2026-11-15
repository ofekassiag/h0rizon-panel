/** Joins class names, skipping falsy ones (shadcn's `cn`, without tailwind-merge: we compose DS classes, not utilities). */
export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}
