namespace Cluckwork.Application.Modules.Access.Contracts;

// #165 — self-service: any signed-in user changes their OWN password by proving
// the current one. On success every session is revoked and the caller is handed
// a fresh pair, so other devices are signed out but this one stays in. A user
// with the app or a passkey also proves a code or a passkey (#1274 decision 11,
// #1443 record 1282 decision 9). Every member is a credential, so the record
// never prints them.
public sealed record ChangeOwnPasswordCommand(
    string CurrentPassword, string NewPassword, string? Code = null, SecondFactorInput.Passkey? Passkey = null)
{
    public override string ToString() => "[redacted]";
}
