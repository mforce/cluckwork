using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Application.Modules.Access.Contracts;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Api.IntegrationTests;

[Collection(SecondFactorCollection.Name)]
public sealed class FactorGrantRefusalTests(SecondFactorFactory factory) : SecondFactorTestScope(factory)
{
    public enum Route { ResetUserTwoFactor, RemoveUserPasskeys, RegisterPasskey, RemovePasskey }
    public enum Grant { Missing, Malformed, AnotherUser, Spent }

    public static TheoryData<Route, Grant> RefusedGrants()
    {
        var rows = new TheoryData<Route, Grant>();
        foreach (var route in Enum.GetValues<Route>())
            foreach (var grant in Enum.GetValues<Grant>())
                rows.Add(route, grant);
        return rows;
    }

    [Theory]
    [MemberData(nameof(RefusedGrants))]
    public async Task RefusedGrantLeavesFactorsPasskeysAndAuditUnchanged(Route route, Grant grant)
    {
        var (accountId, ownerId, owner) = await FarmWithOwnerAsync();
        var (email, factor) = await EnrolledManagerAsync(accountId);
        await Factory.SeedPasskeysAsync(accountId, factor.UserId, 1);
        using var manager = Factory.CreateAuthedClient((await Factory.LoginAsync(email)).AccessToken);
        var ownerRoute = route is Route.ResetUserTwoFactor or Route.RemoveUserPasskeys;

        var header = grant switch
        {
            Grant.Missing => null,
            Grant.Malformed => Guid.NewGuid().ToString("N"),
            Grant.AnotherUser => await IssueGrantAsync(toOwner: !ownerRoute),
            Grant.Spent => await IssueGrantAsync(toOwner: ownerRoute),
            _ => throw new ArgumentOutOfRangeException(nameof(grant)),
        };
        if (grant == Grant.Spent)
            Assert.True((await ValidateGrantAsync(accountId, ownerRoute ? ownerId : factor.UserId, header!)).IsSuccess);

        var ceremony = route == Route.RegisterPasskey ? await StartPasskeyAsync(manager) : null;
        var passkeys = await PasskeysOfAsync(accountId, factor.UserId);
        var passkeyId = Assert.Single(passkeys).Id;
        var before = await FactorStateAsync(accountId, factor.UserId);
        var tokens = await FactorRows();
        Assert.True(before.Enabled);
        Assert.NotEmpty(tokens);
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(accountId, factor.UserId));
        var audit = await AuditIds();

        using var response = route switch
        {
            Route.ResetUserTwoFactor => await SendWithGrantAsync(owner, HttpMethod.Delete, $"/api/v1/users/{factor.UserId}/two-factor", header),
            Route.RemoveUserPasskeys => await SendWithGrantAsync(owner, HttpMethod.Delete, $"/api/v1/users/{factor.UserId}/passkeys", header),
            Route.RegisterPasskey => await FinishPasskeyAsync(manager, header, ceremony!.Id, new SoftwareAuthenticator().Attest(ceremony.Options)),
            Route.RemovePasskey => await RemovePasskeyAsync(manager, passkeyId, header),
            _ => throw new ArgumentOutOfRangeException(nameof(route)),
        };

        Assert.Equal((HttpStatusCode.Forbidden, StepUpErrorCodes.Required), await TitleOf(response));
        Assert.Equal(before, await FactorStateAsync(accountId, factor.UserId));
        Assert.True(tokens.SequenceEqual(await FactorRows()), "The refused request changed the target's factor rows.");
        Assert.Equal(passkeys, await PasskeysOfAsync(accountId, factor.UserId));
        Assert.Equal((1, 1), await Factory.PasskeyStateAsync(accountId, factor.UserId));
        Assert.Equal(audit, await AuditIds());
        if (ceremony is not null)
            Assert.True(await CeremonyExistsAsync(ceremony.Id));
        if (grant == Grant.AnotherUser)
            Assert.True((await ValidateGrantAsync(accountId, ownerRoute ? factor.UserId : ownerId, header!)).IsSuccess);

        async Task<string> IssueGrantAsync(bool toOwner)
        {
            using var response = toOwner
                ? await StepUpAsync(owner, TestHarness.Password)
                : await StepUpAsync(manager, TestHarness.Password, factor.RecoveryCodes[0]);
            return Assert.IsType<string>(await GrantOf(response));
        }

        Task<List<Guid>> AuditIds() => Factory.WithTenantScopeAsync(accountId, db => db.AuditEvents
            .Where(e => e.AccountId == accountId).OrderBy(e => e.Id).Select(e => e.Id).ToListAsync());

        Task<List<(string Name, string? Value)>> FactorRows() => Factory.WithTenantScopeAsync(accountId, async db =>
            (await db.UserTokens.Where(t => t.UserId == factor.UserId && t.LoginProvider == "Cluckwork")
                .OrderBy(t => t.Name).Select(t => new { t.Name, t.Value }).ToListAsync())
                .Select(t => (t.Name, t.Value)).ToList());
    }
}
