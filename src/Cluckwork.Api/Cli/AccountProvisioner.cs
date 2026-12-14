using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Commerce.Contracts;
using Cluckwork.Application.Modules.EggOperations.Contracts;
using Cluckwork.Application.Modules.Farm.Contracts;
using Cluckwork.Domain.Common;
using Cluckwork.Domain.Modules.Farm.Contracts;
using Cluckwork.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Api.Cli;

internal sealed class AccountProvisioner(
    AppDbContext db,
    TenantContext tenant,
    CurrentUserContext currentUser,
    IFarmDirectory directory,
    IFarmProvisioning farms,
    IInitialOwnerProvisioning owners,
    IEggGradeProvisioning eggGrades,
    IEggUnitConversionProvisioning eggUnitConversions)
{
    public async Task<Result<AccountProvisionOutcome>> ProvisionAsync(
        string? name,
        string? slug,
        string? ownerEmail,
        string? locale = null,
        string? currencyCode = null,
        string? timeZoneId = null,
        CancellationToken ct = default)
    {
        var validated = Validate(name, slug, ownerEmail, locale, currencyCode, timeZoneId);
        if (validated.IsFailure)
            return Result.Failure<AccountProvisionOutcome>(validated.Error);

        var input = validated.Value;
        var existing = await directory.FindListingBySlugAsync(input.Slug, ct);
        if (existing is not null)
            return await ExistingSlugFailureAsync(existing, input.OwnerEmail, ct);

        return await ProvisionValidatedAsync(Guid.NewGuid(), input, ct);
    }

    internal async Task<Result<AccountProvisionOutcome>> ProvisionSkippingSlugPrecheckForTestAsync(
        Guid accountId,
        string? name,
        string? slug,
        string? ownerEmail,
        string? locale = null,
        string? currencyCode = null,
        string? timeZoneId = null,
        CancellationToken ct = default)
    {
        var validated = Validate(name, slug, ownerEmail, locale, currencyCode, timeZoneId);
        return validated.IsFailure
            ? Result.Failure<AccountProvisionOutcome>(validated.Error)
            : await ProvisionValidatedAsync(accountId, validated.Value, ct);
    }

    private async Task<Result<AccountProvisionOutcome>> ExistingSlugFailureAsync(
        FarmListing account, string ownerEmail, CancellationToken ct)
    {
        currentUser.ResolveSystemActor(SystemActors.ProvisionAccount);
        var match = await owners.MatchAsync(account.AccountId, ownerEmail, ct);
        if (match == InitialOwnerMatch.None)
            return SlugTaken(account.Slug);

        if (!account.IsActive)
            return Result.Failure<AccountProvisionOutcome>(Error.Conflict(
                "Provision.SlugTakenSuspended",
                $"Farm code '{account.Slug}' is already committed but the farm is suspended. " +
                $"Run reactivate-account --slug {account.Slug} before recovering its Owner."));

        if (match == InitialOwnerMatch.Disabled)
            return Result.Failure<AccountProvisionOutcome>(Error.Conflict(
                "Provision.SlugTakenOwnerDisabled",
                $"Farm code '{account.Slug}' is already committed, but its matching Owner is disabled."));

        return Result.Failure<AccountProvisionOutcome>(Error.Conflict(
            "Provision.SlugTakenRecoverable",
            $"Farm code '{account.Slug}' is already committed with this Owner. The one-time password may " +
            $"have been lost after commit; run recover-admin --email {ownerEmail} --account {account.AccountId} " +
            "--reason <reason>."));
    }

    private async Task<Result<AccountProvisionOutcome>> ProvisionValidatedAsync(
        Guid accountId, ProvisionInput input, CancellationToken ct)
    {
        tenant.Resolve(accountId);
        currentUser.ResolveSystemActor(SystemActors.ProvisionAccount);

        try
        {
            return await AmbientTransaction.RunAsync(db.Database, async (transaction, token) =>
            {
                farms.StageAccount(input.Name, input.Slug, input.TimeZoneId, input.CurrencyCode, input.Locale);
                await db.SaveChangesAsync(token);

                eggGrades.StageDefaults();
                eggUnitConversions.StageDefaults();

                var created = await owners.CreateAsync(input.Slug, input.OwnerEmail, token);
                if (created.IsFailure)
                {
                    await transaction.RollbackAsync(token);
                    return created;
                }

                await db.SaveChangesAsync(token);
                await transaction.CommitAsync(token);
                return created;
            }, ct);
        }
        catch (DbUpdateException ex) when (UniqueViolation.IsSlugConflict(ex))
        {
            return SlugTaken(input.Slug);
        }
    }

    private static Result<ProvisionInput> Validate(
        string? name,
        string? slug,
        string? ownerEmail,
        string? locale,
        string? currencyCode,
        string? timeZoneId)
    {
        var normalizedName = name?.Trim() ?? string.Empty;
        if (normalizedName.Length == 0)
            return Result.Failure<ProvisionInput>(Error.Validation(
                "Provision.NameRequired", "A farm name is required."));
        if (normalizedName.Length > FarmSettingsRules.MaxNameLength)
            return Result.Failure<ProvisionInput>(Error.Validation(
                "Provision.NameTooLong", $"Farm name cannot exceed {FarmSettingsRules.MaxNameLength} characters."));

        var normalizedEmail = ownerEmail?.Trim() ?? string.Empty;
        if (normalizedEmail.Length == 0)
            return Result.Failure<ProvisionInput>(Error.Validation(
                "Provision.EmailRequired", "An --owner-email is required."));

        var normalizedSlug = FarmCode.TryValidate(slug);
        if (normalizedSlug.IsFailure)
            return Result.Failure<ProvisionInput>(normalizedSlug.Error);

        var normalizedLocale = (locale ?? FarmSettingsRules.DefaultLocale).Trim();
        if (!FarmSettingsRules.IsSpecificCulture(normalizedLocale))
            return Result.Failure<ProvisionInput>(Error.Validation(
                "Provision.LocaleInvalid", $"'{locale}' is not a specific locale such as en-US."));

        var normalizedCurrency = (currencyCode ?? "USD").Trim().ToUpperInvariant();
        if (!CurrencyCatalog.IsWellFormedCode(normalizedCurrency))
            return Result.Failure<ProvisionInput>(Error.Validation(
                "Provision.CurrencyInvalid", "Currency must be a three-letter ISO 4217 code."));

        var normalizedTimeZone = (timeZoneId ?? FarmSettingsRules.DefaultTimeZoneId).Trim();
        if (!FarmSettingsRules.IsKnownTimeZone(normalizedTimeZone))
            return Result.Failure<ProvisionInput>(Error.Validation(
                "Provision.TimeZoneInvalid",
                $"'{timeZoneId}' is not a known IANA timezone such as Asia/Manila."));

        return Result.Success(new ProvisionInput(
            normalizedName, normalizedSlug.Value, normalizedEmail,
            normalizedLocale, normalizedCurrency, normalizedTimeZone));
    }

    private static Result<AccountProvisionOutcome> SlugTaken(string slug) =>
        Result.Failure<AccountProvisionOutcome>(Error.Conflict(
            "Provision.SlugTaken", $"Farm code '{slug}' is already taken."));

    private sealed record ProvisionInput(
        string Name,
        string Slug,
        string OwnerEmail,
        string Locale,
        string CurrencyCode,
        string TimeZoneId);
}
