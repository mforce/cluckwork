namespace Cluckwork.Application.Modules.Access.Contracts;

// #1444 (record 1282 G10.1): one-time passkey suggestion state after a
// password sign-in. Separate contract beside IAccessModule (#849 amendment).
public interface IPasskeySuggestion
{
    // True when passkeys are on at requestHost, the user has not seen the
    // suggestion yet, has no passkey, and is not an Owner seeing the
    // Owner-requirement notice.
    Task<bool> ShouldSuggestAsync(
        Guid accountId, Guid userId, string requestHost, bool ownerRequirementApplies, CancellationToken ct = default);

    // Records PasskeySuggestedAt once (idempotent on repeats, never cleared or
    // overwritten), or answers Passkeys.Off when Passkeys:Origins does not name
    // requestHost.
    Task<Result> MarkSuggestedAsync(
        Guid accountId, Guid userId, string requestHost, CancellationToken ct = default);
}
