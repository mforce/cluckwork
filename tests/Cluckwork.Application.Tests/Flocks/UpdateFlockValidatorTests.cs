using Cluckwork.Application.Modules.FlockManagement.Contracts;
using Cluckwork.Application.Modules.FlockManagement.Flocks.UpdateFlock;
using Cluckwork.Application.Tests.Common;
using Cluckwork.Domain.Modules.FlockManagement.Flocks;

namespace Cluckwork.Application.Tests.Flocks;

public sealed class UpdateFlockValidatorTests
{
    private static readonly DateOnly FarmToday = FixedFarmClock.Today;
    private readonly UpdateFlockValidator _validator = new(FixedFarmClock.AtDefault());

    private static UpdateFlockCommand Valid() => new(
        FlockId: Guid.NewGuid(), Version: 0, Name: "House 1 layers", Breed: "ISA Brown",
        PlacementDate: FarmToday, InitialCount: 500);

    [Theory]
    [InlineData(0)]
    [InlineData(7)]
    public async Task ValidCommand_WithNonNegativeVersion_Passes(int version)
    {
        Assert.True((await _validator.ValidateAsync(Valid() with { Version = version })).IsValid);
    }

    [Fact]
    public async Task EmptyFlockId_Fails()
    {
        var result = await _validator.ValidateAsync(Valid() with { FlockId = Guid.Empty });
        Assert.Contains(result.Errors, e => e.ErrorCode == "Flock.FlockId.Required");
    }

    [Fact]
    public async Task NullVersion_FailsWithRequiredOnly()
    {
        var result = await _validator.ValidateAsync(Valid() with { Version = null });
        Assert.Contains(result.Errors, e => e.ErrorCode == "Flock.Version.Required");
        Assert.DoesNotContain(result.Errors, e => e.ErrorCode == "Flock.Version.NonNegative");
    }

    [Fact]
    public async Task NegativeVersion_FailsWithNonNegativeOnly()
    {
        var result = await _validator.ValidateAsync(Valid() with { Version = -1 });
        Assert.Contains(result.Errors, e => e.ErrorCode == "Flock.Version.NonNegative");
        Assert.DoesNotContain(result.Errors, e => e.ErrorCode == "Flock.Version.Required");
    }

    [Fact]
    public async Task BlankName_Fails()
    {
        var result = await _validator.ValidateAsync(Valid() with { Name = "   " });
        Assert.Contains(result.Errors, e => e.ErrorCode == "Flock.Name.Required");
    }

    [Fact]
    public async Task NameTooLong_Fails()
    {
        var result = await _validator.ValidateAsync(Valid() with { Name = new string('a', Flock.MaxNameLength + 1) });
        Assert.Contains(result.Errors, e => e.ErrorCode == "Flock.Name.MaxLength");
    }

    [Fact]
    public async Task BlankBreed_Fails()
    {
        var result = await _validator.ValidateAsync(Valid() with { Breed = "   " });
        Assert.Contains(result.Errors, e => e.ErrorCode == "Flock.Breed.Required");
    }

    [Fact]
    public async Task BreedTooLong_Fails()
    {
        var result = await _validator.ValidateAsync(Valid() with { Breed = new string('b', Flock.MaxBreedLength + 1) });
        Assert.Contains(result.Errors, e => e.ErrorCode == "Flock.Breed.MaxLength");
    }

    [Fact]
    public async Task NonPositiveInitialCount_Fails()
    {
        var result = await _validator.ValidateAsync(Valid() with { InitialCount = 0 });
        Assert.Contains(result.Errors, e => e.ErrorCode == "Flock.InitialCount.Positive");
    }

    [Fact]
    public async Task FuturePlacementDate_Fails()
    {
        var result = await _validator.ValidateAsync(Valid() with { PlacementDate = FarmToday.AddDays(1) });
        Assert.Contains(result.Errors, e => e.ErrorCode == "Flock.PlacementDate.NotFuture");
    }
}
