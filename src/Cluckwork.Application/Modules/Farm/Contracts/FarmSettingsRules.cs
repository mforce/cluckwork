using System.Globalization;
using Cluckwork.Domain.Modules.Farm.Accounts;

namespace Cluckwork.Application.Modules.Farm.Contracts;

public static class FarmSettingsRules
{
    public const int MaxNameLength = Account.MaxNameLength;
    public const string DefaultLocale = Account.DefaultLocale;
    public const string DefaultTimeZoneId = Account.DefaultTimeZoneId;

    public static bool IsKnownTimeZone(string? timeZoneId)
    {
        if (string.IsNullOrWhiteSpace(timeZoneId)) return false;
        try
        {
            var normalized = timeZoneId.Trim();
            _ = TimeZoneInfo.FindSystemTimeZoneById(normalized);
            return normalized.Equals("UTC", StringComparison.Ordinal)
                || TimeZoneInfo.TryConvertIanaIdToWindowsId(normalized, out _);
        }
        catch (Exception ex) when (ex is TimeZoneNotFoundException
                                      or InvalidTimeZoneException
                                      or ArgumentException)
        {
            return false;
        }
    }

    public static bool IsSpecificCulture(string? locale)
    {
        if (string.IsNullOrWhiteSpace(locale)) return false;
        try
        {
            var culture = CultureInfo.GetCultureInfo(locale.Trim(), predefinedOnly: true);
            return !culture.IsNeutralCulture && culture.LCID != CultureInfo.InvariantCulture.LCID;
        }
        catch (CultureNotFoundException)
        {
            return false;
        }
    }
}
