using Cluckwork.Domain.Common;
using Cluckwork.Domain.Modules.Farm.Accounts;
using Cluckwork.Domain.Modules.Farm.Contracts;

namespace Cluckwork.Domain.Tests.Accounts;

// #123 — the settings block and the two rules that guard it: §4.6's currency
// lock and the derivation that runs when the lock is open.
public sealed class AccountSettingsTests
{
    private static Account UsdFarm() =>
        Account.Create(Guid.NewGuid(), "Test Farm Co", "test-farm", "UTC", "USD");

    private static Result Update(
        Account account,
        string? name = null,
        string? timeZoneId = null,
        string? locale = null,
        string? currencyCode = null,
        UnitSystem unitSystem = UnitSystem.Metric,
        DayOfWeek? firstDayOfWeek = null,
        string? dateFormatOverride = null,
        string? timeFormatOverride = null,
        string defaultStepperUnit = Account.IndividualStepperUnit,
        WorkerSaleAllocationPolicy workerSaleAllocationPolicy = WorkerSaleAllocationPolicy.AssignedFlocksOnly,
        int? maxDiscountBasisPoints = null,
        bool financialRowsExist = false) =>
        account.UpdateSettings(
            name ?? account.Name,
            timeZoneId ?? account.TimeZoneId,
            locale ?? account.Locale,
            currencyCode ?? account.DefaultCurrencyCode,
            unitSystem, firstDayOfWeek, dateFormatOverride, timeFormatOverride,
            brand: FarmBrands.Default, defaultStepperUnit, workerSaleAllocationPolicy,
            maxDiscountBasisPoints, financialRowsExist);

    [Fact]
    public void UpdateSettings_AppliesTheBlock_AndBumpsVersion()
    {
        var account = UsdFarm();
        var before = account.Version;

        var result = Update(account,
            name: "  Sunrise Layers  ",
            timeZoneId: "America/Los_Angeles",
            locale: "es-MX",
            unitSystem: UnitSystem.Imperial,
            firstDayOfWeek: DayOfWeek.Monday,
            dateFormatOverride: "  dd/MM/yyyy  ");

        Assert.True(result.IsSuccess);
        Assert.Equal("Sunrise Layers", account.Name);          // trimmed
        Assert.Equal("America/Los_Angeles", account.TimeZoneId);
        Assert.Equal("es-MX", account.Locale);
        Assert.Equal(UnitSystem.Imperial, account.UnitSystem);
        Assert.Equal(DayOfWeek.Monday, account.FirstDayOfWeek);
        Assert.Equal("dd/MM/yyyy", account.DateFormatOverride);
        Assert.Null(account.TimeFormatOverride);
        Assert.Equal(before + 1, account.Version);
    }

    // #1146
    [Fact]
    public void ConnectedApps_StartOn_AndOnlyARealChangeBumpsVersion()
    {
        var account = UsdFarm();
        var version = account.Version;
        Assert.True(account.AllowConnectedApps, "a new farm starts with connected apps off");

        Assert.False(account.SetConnectedApps(true));
        Assert.Equal(version, account.Version);
        Assert.True(account.SetConnectedApps(false));
        Assert.False(account.AllowConnectedApps);
        Assert.Equal(version + 1, account.Version);
    }

    // #444
    [Fact]
    public void NewAccount_DefaultsToTheIndividualStepperUnit()
    {
        var account = UsdFarm();
        Assert.Equal("Individual", account.DefaultStepperUnit);
    }

    [Fact]
    public void UpdateSettings_StoresTheDefaultStepperUnit()
    {
        var account = UsdFarm();

        var result = Update(account, defaultStepperUnit: "  Tray  ");

        Assert.True(result.IsSuccess);
        Assert.Equal("Tray", account.DefaultStepperUnit);
    }

    [Fact]
    public void UpdateSettings_WithABlankOrOverlongStepperUnit_FailsAndLeavesBlockUnchanged()
    {
        foreach (var invalidUnit in new[] { "", "   ", "0123456789abcdefX" })
        {
            var account = UsdFarm();
            var versionBefore = account.Version;

            var result = account.UpdateSettings(
                "Renamed", "America/Los_Angeles", "es-MX", account.DefaultCurrencyCode,
                UnitSystem.Imperial, null, null, null, brand: FarmBrands.Default,
                defaultStepperUnit: invalidUnit,
                workerSaleAllocationPolicy: WorkerSaleAllocationPolicy.AllFarmFlocks,
                maxDiscountBasisPoints: 500, financialRowsExist: false);

            Assert.True(result.IsFailure);
            Assert.Equal("Account.DefaultStepperUnitInvalid", result.Error.Code);
            Assert.Equal("Test Farm Co", account.Name);
            Assert.Equal("Individual", account.DefaultStepperUnit);
            Assert.Equal(versionBefore, account.Version);
        }
    }

    [Fact]
    public void BlankOverrides_ClearBackToNull()
    {
        var account = UsdFarm();
        Update(account, dateFormatOverride: "dd/MM/yyyy", timeFormatOverride: "HH:mm");
        Assert.NotNull(account.DateFormatOverride);

        Update(account, dateFormatOverride: "   ", timeFormatOverride: null);

        Assert.Null(account.DateFormatOverride);
        Assert.Null(account.TimeFormatOverride);
    }

    // --- §4.6 currency lock -----------------------------------------------

    [Fact]
    public void CurrencyChange_WithFinancialRows_IsRefused_AndNothingElseIsApplied()
    {
        var account = UsdFarm();
        var version = account.Version;

        var result = Update(account,
            name: "Renamed", currencyCode: "JPY", financialRowsExist: true);

        Assert.True(result.IsFailure);
        Assert.Equal("Account.CurrencyLocked", result.Error.Code);
        // The whole save is refused, not just the currency field.
        Assert.Equal("Test Farm Co", account.Name);
        Assert.Equal("USD", account.DefaultCurrencyCode);
        Assert.Equal(version, account.Version);
    }

    [Fact]
    public void NonCurrencyEdit_WithFinancialRows_IsAllowed()
    {
        var account = UsdFarm();

        var result = Update(account, name: "Renamed", locale: "ja-JP", financialRowsExist: true);

        Assert.True(result.IsSuccess);
        Assert.Equal("Renamed", account.Name);
        Assert.Equal("USD", account.DefaultCurrencyCode);
    }

    [Fact]
    public void SameCurrencyInDifferentCase_IsNotAChange()
    {
        var account = UsdFarm();

        var result = Update(account, currencyCode: "usd", financialRowsExist: true);

        Assert.True(result.IsSuccess);
        Assert.Equal("USD", account.DefaultCurrencyCode);
    }

    // --- §4.6 derivation on an allowed change ------------------------------

    [Fact]
    public void AllowedCurrencyChange_RederivesSymbolAndMinorUnit()
    {
        var account = UsdFarm();
        Assert.Equal(2, account.DefaultCurrencyMinorUnit);

        var result = Update(account, currencyCode: "JPY", financialRowsExist: false);

        Assert.True(result.IsSuccess);
        Assert.Equal("JPY", account.DefaultCurrencyCode);
        Assert.Equal(0, account.DefaultCurrencyMinorUnit);   // yen has no minor unit
        Assert.Equal("¥", account.CurrencySymbol);
    }

    [Fact]
    public void UnknownButWellFormedCode_TakesTheFallback()
    {
        var account = UsdFarm();

        var result = Update(account, currencyCode: "zzz");

        Assert.True(result.IsSuccess);
        Assert.Equal("ZZZ", account.DefaultCurrencyCode);
        Assert.Equal("ZZZ", account.CurrencySymbol);          // symbol = code
        Assert.Equal(2, account.DefaultCurrencyMinorUnit);    // minor unit = 2
    }

    [Fact]
    public void UnchangedCurrency_DoesNotTouchTheStoredMinorUnit()
    {
        // Guards the reason the derivation is conditional: re-deriving on every
        // save would let a catalog change silently reinterpret stored money.
        var account = Account.Create(Guid.NewGuid(), "Yen Farm", "yen-farm", "Asia/Tokyo", "JPY");
        Assert.Equal(0, account.DefaultCurrencyMinorUnit);

        Update(account, name: "Yen Farm 2");

        Assert.Equal(0, account.DefaultCurrencyMinorUnit);
    }

    // --- required fields (§4.5: an active farm needs all three) ------------

    [Theory]
    [InlineData("", "UTC", "en-US", "USD", "Account.NameRequired")]
    [InlineData("   ", "UTC", "en-US", "USD", "Account.NameRequired")]
    [InlineData("Farm", "", "en-US", "USD", "Account.TimeZoneRequired")]
    [InlineData("Farm", "UTC", "  ", "USD", "Account.LocaleRequired")]
    [InlineData("Farm", "UTC", "en-US", "US", "Account.CurrencyCodeInvalid")]
    [InlineData("Farm", "UTC", "en-US", "US1", "Account.CurrencyCodeInvalid")]
    [InlineData("Farm", "UTC", "en-US", "", "Account.CurrencyCodeInvalid")]
    public void MissingRequiredField_Fails(
        string name, string timeZoneId, string locale, string currencyCode, string expectedCode)
    {
        var account = UsdFarm();

        var result = account.UpdateSettings(
            name, timeZoneId, locale, currencyCode,
            UnitSystem.Metric, null, null, null,
            brand: FarmBrands.Default, defaultStepperUnit: Account.IndividualStepperUnit,
            workerSaleAllocationPolicy: WorkerSaleAllocationPolicy.AssignedFlocksOnly,
            maxDiscountBasisPoints: null, financialRowsExist: false);

        Assert.True(result.IsFailure);
        Assert.Equal(expectedCode, result.Error.Code);
    }

    [Fact]
    public void OverlongName_Fails()
    {
        var account = UsdFarm();

        var result = Update(account, name: new string('x', Account.MaxNameLength + 1));

        Assert.True(result.IsFailure);
        Assert.Equal("Account.NameTooLong", result.Error.Code);
    }

    [Fact]
    public void NewAccount_StartsOnTheDefaultPalette()
    {
        var account = Account.Create(
            Guid.NewGuid(), "Test Farm", "test-farm", "UTC", "USD");

        Assert.Equal(FarmBrands.Default, account.Brand);
    }

    [Fact]
    public void UpdateSettings_WithACuratedBrand_StoresIt()
    {
        var account = Account.Create(Guid.NewGuid(), "Test Farm", "test-farm", "UTC", "USD");

        var result = account.UpdateSettings(
            "Test Farm", "UTC", "en-US", "USD", UnitSystem.Metric,
            firstDayOfWeek: null, dateFormatOverride: null, timeFormatOverride: null,
            brand: "forest", defaultStepperUnit: Account.IndividualStepperUnit,
            workerSaleAllocationPolicy: WorkerSaleAllocationPolicy.AssignedFlocksOnly,
            maxDiscountBasisPoints: null, financialRowsExist: false);

        Assert.True(result.IsSuccess);
        Assert.Equal("forest", account.Brand);
    }

    [Theory]
    [InlineData("Forest")]
    [InlineData("  forest  ")]
    [InlineData("FOREST")]
    public void UpdateSettings_CanonicalizesBrandCasingAndWhitespace(string submitted)
    {
        // CSS matches data-brand="forest" exactly, so storing "Forest" would
        // silently render the default forever.
        var account = Account.Create(Guid.NewGuid(), "Test Farm", "test-farm", "UTC", "USD");

        var result = account.UpdateSettings(
            "Test Farm", "UTC", "en-US", "USD", UnitSystem.Metric,
            null, null, null, brand: submitted, defaultStepperUnit: Account.IndividualStepperUnit,
            workerSaleAllocationPolicy: WorkerSaleAllocationPolicy.AssignedFlocksOnly,
            maxDiscountBasisPoints: null, financialRowsExist: false);

        Assert.True(result.IsSuccess);
        Assert.Equal("forest", account.Brand);
    }

    [Theory]
    [InlineData("chartreuse")]
    [InlineData("")]
    [InlineData("   ")]
    public void UpdateSettings_WithAnUncuratedBrand_FailsWithAStableCode(string submitted)
    {
        var account = Account.Create(Guid.NewGuid(), "Test Farm", "test-farm", "UTC", "USD");

        var result = account.UpdateSettings(
            "Test Farm", "UTC", "en-US", "USD", UnitSystem.Metric,
            null, null, null, brand: submitted, defaultStepperUnit: Account.IndividualStepperUnit,
            workerSaleAllocationPolicy: WorkerSaleAllocationPolicy.AssignedFlocksOnly,
            maxDiscountBasisPoints: null, financialRowsExist: false);

        Assert.True(result.IsFailure);
        Assert.Equal("Account.UnknownBrand", result.Error.Code);
    }

    [Fact]
    public void UpdateSettings_WithAnUncuratedBrand_LeavesTheWholeBlockUnchanged()
    {
        // The settings block is replaced as a unit under the Version token, so a
        // rejected brand must not leave a half-applied rename behind.
        var account = Account.Create(Guid.NewGuid(), "Original", "test-farm", "UTC", "USD");
        var versionBefore = account.Version;

        var result = account.UpdateSettings(
            "Renamed", "America/Los_Angeles", "es-MX", "USD", UnitSystem.Imperial,
            null, null, null, brand: "chartreuse", defaultStepperUnit: Account.IndividualStepperUnit,
            workerSaleAllocationPolicy: WorkerSaleAllocationPolicy.AssignedFlocksOnly,
            maxDiscountBasisPoints: null, financialRowsExist: false);

        Assert.True(result.IsFailure);
        Assert.Equal("Original", account.Name);
        Assert.Equal("UTC", account.TimeZoneId);
        Assert.Equal(versionBefore, account.Version);
    }

    // --- worker sale-allocation policy (#612) ------------------------------

    [Fact]
    public void NewAccount_DefaultsToAssignedFlocksOnly()
    {
        var account = UsdFarm();
        Assert.Equal(WorkerSaleAllocationPolicy.AssignedFlocksOnly, account.WorkerSaleAllocationPolicy);
    }

    [Fact]
    public void UpdateSettings_StoresTheWorkerSaleAllocationPolicy_AndBumpsVersion()
    {
        var account = UsdFarm();
        var before = account.Version;

        var result = Update(account, workerSaleAllocationPolicy: WorkerSaleAllocationPolicy.AllFarmFlocks);

        Assert.True(result.IsSuccess);
        Assert.Equal(WorkerSaleAllocationPolicy.AllFarmFlocks, account.WorkerSaleAllocationPolicy);
        Assert.Equal(before + 1, account.Version);
    }

    [Fact]
    public void UpdateSettings_WithAnUncuratedBrand_LeavesThePolicyUnchanged()
    {
        // Same whole-block-under-one-token guard as the brand/currency cases:
        // a rejected save must not leave a half-applied policy change behind.
        var account = UsdFarm();
        Assert.Equal(WorkerSaleAllocationPolicy.AssignedFlocksOnly, account.WorkerSaleAllocationPolicy);

        var result = account.UpdateSettings(
            account.Name, account.TimeZoneId, account.Locale, account.DefaultCurrencyCode,
            UnitSystem.Metric, null, null, null, brand: "chartreuse",
            defaultStepperUnit: Account.IndividualStepperUnit,
            workerSaleAllocationPolicy: WorkerSaleAllocationPolicy.AllFarmFlocks,
            maxDiscountBasisPoints: null, financialRowsExist: false);

        Assert.True(result.IsFailure);
        Assert.Equal(WorkerSaleAllocationPolicy.AssignedFlocksOnly, account.WorkerSaleAllocationPolicy);
    }

    // --- discount ceiling (#727) -------------------------------------------

    [Fact]
    public void NewAccount_HasNoDiscountCeiling()
    {
        var account = UsdFarm();
        Assert.Null(account.MaxDiscountBasisPoints);
        Assert.Null(account.MaxDiscount);
    }

    // NULL and 0 are different settings, and the whole slice rests on that:
    // NULL is "no ceiling at all", 0 is "give nothing away".
    [Theory]
    [InlineData(0, 0)]
    [InlineData(1_000, 1_000)]
    [InlineData(DiscountCeiling.MaxBasisPoints, DiscountCeiling.MaxBasisPoints)]
    public void UpdateSettings_StoresTheDiscountCeiling_AndBumpsVersion(
        int submitted, int expected)
    {
        var account = UsdFarm();
        var before = account.Version;

        var result = Update(account, maxDiscountBasisPoints: submitted);

        Assert.True(result.IsSuccess);
        Assert.Equal(expected, account.MaxDiscountBasisPoints);
        Assert.Equal(expected, account.MaxDiscount!.Value.BasisPoints);
        Assert.Equal(before + 1, account.Version);
    }

    [Fact]
    public void UpdateSettings_ClearsTheDiscountCeiling_WhenGivenNull()
    {
        var account = UsdFarm();
        Assert.True(Update(account, maxDiscountBasisPoints: 1_000).IsSuccess);

        Assert.True(Update(account, maxDiscountBasisPoints: null).IsSuccess);

        Assert.Null(account.MaxDiscountBasisPoints);
        Assert.Null(account.MaxDiscount);
    }

    // The #394 backstop: the seeders and every other direct caller never see
    // UpdateFarmSettingsValidator, so the range rule lives here too.
    [Theory]
    [InlineData(-1)]
    [InlineData(DiscountCeiling.MaxBasisPoints + 1)]
    public void UpdateSettings_WithABasisPointValueOutOfRange_FailsWithAStableCode(int submitted)
    {
        var account = UsdFarm();

        var result = Update(account, maxDiscountBasisPoints: submitted);

        Assert.True(result.IsFailure);
        Assert.Equal("Account.MaxDiscountInvalid", result.Error.Code);
    }

    [Fact]
    public void UpdateSettings_WithABasisPointValueOutOfRange_LeavesTheWholeBlockUnchanged()
    {
        // Same whole-block-under-one-token guard as the brand and policy cases.
        var account = UsdFarm();
        var versionBefore = account.Version;

        var result = account.UpdateSettings(
            "Renamed", "America/Los_Angeles", "es-MX", account.DefaultCurrencyCode,
            UnitSystem.Imperial, null, null, null, brand: FarmBrands.Default,
            defaultStepperUnit: Account.IndividualStepperUnit,
            workerSaleAllocationPolicy: WorkerSaleAllocationPolicy.AllFarmFlocks,
            maxDiscountBasisPoints: DiscountCeiling.MaxBasisPoints + 1, financialRowsExist: false);

        Assert.True(result.IsFailure);
        Assert.Equal("Test Farm Co", account.Name);
        Assert.Equal(WorkerSaleAllocationPolicy.AssignedFlocksOnly, account.WorkerSaleAllocationPolicy);
        Assert.Null(account.MaxDiscountBasisPoints);
        Assert.Equal(versionBefore, account.Version);
    }

    [Fact]
    public void FarmBrands_ExposesTheCuratedSetWithAubergineDefault()
    {
        // Mirrored by web/src/lib/brand.ts BRANDS — the two lists are the same
        // curated set in two languages and must be changed together.
        Assert.Equal(
            new[] { "aubergine", "forest", "slate", "terracotta" }, FarmBrands.All);
        Assert.Equal("aubergine", FarmBrands.Default);
        Assert.Contains(FarmBrands.Default, FarmBrands.All);
        Assert.True(FarmBrands.IsCurated("slate"));
        Assert.False(FarmBrands.IsCurated("Slate"));
        Assert.False(FarmBrands.IsCurated("chartreuse"));
    }
}
