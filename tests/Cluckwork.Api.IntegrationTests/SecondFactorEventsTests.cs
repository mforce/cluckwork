using System.Net;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.Access.Contracts;
using Microsoft.EntityFrameworkCore;

namespace Cluckwork.Api.IntegrationTests;

// #1278: the code step's identity-free events and the epoch check from below.
[Collection(SecondFactorCollection.Name)]
public sealed class SecondFactorEventsTests(SecondFactorFactory factory) : SecondFactorTestScope(factory)
{
    [Fact]
    public async Task AWrongCode_LogsSecondFactorFailed_WithTheClientAddressOnly()
    {
        var (email, factor) = await SeedEnrolledAsync();
        var pending = await Factory.PasswordStepAsync(email);
        var code = WrongCode(factor);
        var before = Factory.Sink.Events.Count;
        var passkeyEvents = Factory.EventsFor(SecurityEvents.PasskeyFailed).Count;

        var response = await PostCodeAsync(pending.Challenge, code);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        AssertIdentityFree(SecurityEvents.SecondFactorFailed, before, email, factor, pending.Challenge, code);
        // #1285: a code is not a passkey, so it logs no Auth.PasskeyFailed.
        Assert.Equal(passkeyEvents, Factory.EventsFor(SecurityEvents.PasskeyFailed).Count);
    }

    [Fact]
    public async Task AnExpiredChallenge_LogsSecondFactorChallengeExpired_WithTheClientAddressOnly()
    {
        var (email, factor) = await SeedEnrolledAsync();
        var pending = await Factory.PasswordStepAsync(email);
        Factory.Clock.Advance(TimeSpan.FromMinutes(5) + TimeSpan.FromSeconds(1));
        var code = CodeAt(factor, 0);
        var before = Factory.Sink.Events.Count;

        var response = await PostCodeAsync(pending.Challenge, code);

        var problem = await ProblemOf(response);
        Assert.Equal((HttpStatusCode.Unauthorized, SecondFactorErrorCodes.ChallengeExpired), (problem.Status, problem.Title));
        AssertIdentityFree(SecurityEvents.SecondFactorChallengeExpired, before, email, factor, pending.Challenge, code);
    }

    // G3.4 from below: an epoch that fell under the challenge's sf_epoch, as a
    // restored backup could leave it, refuses the challenge and charges nothing.
    [Fact]
    public async Task ACodeStep_WhoseEpochFellBelowTheChallenge_IsRefused_AndChargesNothing()
    {
        var (email, factor) = await SeedEnrolledAsync();
        await SetEpochAsync(factor, by: 1);
        var pending = await Factory.PasswordStepAsync(email);
        var counters = await ChargeOnceAsync(factor, pending.Challenge);
        Assert.True(await SetEpochAsync(factor, by: -1) >= 1, "the lowered epoch must stay at or above 1, or the floor refuses it instead");

        await AssertRefusedUnchargedAsync(factor, pending.Challenge, counters);
    }

    // One wrong code first, so a refusal that reset the counters would show.
    private async Task<UserCounters> ChargeOnceAsync(EnrolledFactor factor, string challenge)
    {
        Assert.Equal(HttpStatusCode.BadRequest, (await PostCodeAsync(challenge, WrongCode(factor))).StatusCode);
        var counters = await CountersAsync(factor);
        Assert.Equal((1, 1), (counters.AccessFailed, counters.DailyFailures));
        return counters;
    }

    private async Task AssertRefusedUnchargedAsync(EnrolledFactor factor, string challenge, UserCounters counters)
    {
        var problem = await ProblemOf(await PostCodeAsync(challenge, CodeAt(factor, 0)));
        Assert.Equal((HttpStatusCode.Unauthorized, SecondFactorErrorCodes.ChallengeExpired), (problem.Status, problem.Title));
        Assert.Equal(counters, await CountersAsync(factor));
        Assert.Equal(0, await RefreshRowsAsync(factor));
    }

    private async Task<int> SetEpochAsync(EnrolledFactor factor, int by)
    {
        await Factory.WithTenantScopeAsync(factor.AccountId, db => db.Users.Where(u => u.Id == factor.UserId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.CredentialEpoch, u => u.CredentialEpoch + by)));
        return await Factory.WithTenantScopeAsync(factor.AccountId, db => db.Users.AsNoTracking()
            .Where(u => u.Id == factor.UserId).Select(u => u.CredentialEpoch).SingleAsync());
    }
}
