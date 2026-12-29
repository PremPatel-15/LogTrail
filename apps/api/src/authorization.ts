export function hasAnyPermission(
    granted: ReadonlySet<string>,
    required: readonly string[],
): boolean {
    return required.length === 0 || required.some((permission) => granted.has(permission));
}

export function canUpdateTrip(
    granted: ReadonlySet<string>,
    userId: string,
    enteredBy: string,
): boolean {
    return granted.has("trips.update_any") ||
        (granted.has("trips.update_own") && enteredBy === userId);
}

export function canDeleteTrip(
    granted: ReadonlySet<string>,
    userId: string,
    enteredBy: string,
): boolean {
    return granted.has("trips.delete") ||
        (granted.has("trips.delete_own") && enteredBy === userId);
}
