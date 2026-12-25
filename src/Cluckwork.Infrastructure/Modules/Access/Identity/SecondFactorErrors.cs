using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Domain.Common;

namespace Cluckwork.Infrastructure.Modules.Access.Identity;

// #1274 "What a caller sees": the answers the code step, step-up and
// change-password share.
internal static class SecondFactorErrors
{
    internal static readonly Error Required = Error.Validation(
        SecondFactorErrorCodes.Required, "Enter the code from your authenticator app.");

    // One body for a wrong, reused or malformed code and a locked account, so
    // the answer never confirms that a guessed code was valid (G3.12).
    internal static readonly Error Incorrect = Error.Validation(
        SecondFactorErrorCodes.Incorrect, "That code did not work. If you just used it, wait for the next one.");

    internal static readonly Error KeyUnavailable = Error.Validation(
        SecondFactorErrorCodes.KeyUnavailable, "Your authenticator key cannot be read. Use a recovery code.");

    internal static readonly Error ChallengeExpired = Error.Validation(
        SecondFactorErrorCodes.ChallengeExpired, "Your sign-in expired. Sign in again.");

    internal static readonly Error FarmSuspended = Error.Validation(
        SecondFactorErrorCodes.FarmSuspended, "This farm is suspended. Contact your administrator.");

    // #1282 decision 5: the routes that run a ceremony answer Passkeys.Off
    // while Passkeys:Origins does not name this host, the finish before its
    // step-up grant is read, so the grant stays unspent.
    internal static readonly Error PasskeysOff =
        new(PasskeyErrorCodes.Off, "Passkeys are not available at this address.");

    // #1282 decision 12: one body for every refused passkey.
    internal static readonly Error PasskeyRefused = new(PasskeyErrorCodes.Refused, "That passkey did not work. Try again.");

    // #1281, #1443: an Owner keeps at least one second factor while RequireForOwners is on.
    internal static readonly Error OwnerCannotTurnOff = new(
        EnrolmentErrorCodes.OwnerCannotTurnOff,
        "An Owner cannot turn off two-factor authentication. Replace your authenticator instead.");

    internal static readonly Error LastFactor = new(
        PasskeyErrorCodes.LastFactor,
        "An Owner must keep at least one passkey or an authenticator app.");

    // Step-up and change-password (decision 12): every refusal is 400 or 429,
    // never 401, and a superseded proof reads as a wrong current password.
    internal static Error ForPrivilegedAction(FactorOutcome refused) => refused switch
    {
        FactorOutcome.Superseded => PasswordVerificationService.Incorrect,
        FactorOutcome.Rejected => Incorrect,
        FactorOutcome.Unavailable => KeyUnavailable,
        FactorOutcome.Throttled throttled => new RetryLaterError(throttled.RetryAfter),
        _ => throw new ArgumentOutOfRangeException(nameof(refused), "An accepted code is not a refusal."),
    };
}
