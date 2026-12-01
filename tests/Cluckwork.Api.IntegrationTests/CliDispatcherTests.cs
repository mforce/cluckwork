using Cluckwork.Api.Cli;

namespace Cluckwork.Api.IntegrationTests;

// #288 — the extracted CLI dispatcher. Each command is covered end-to-end by its
// own subprocess test (SeedCommandTests, MigrateCommandTests,
// RecoverAdminCommandTests); these cover the ROUTING itself. No Docker.
public sealed class CliDispatcherTests
{
    // clear-passkeys' strict read: every flag once, each value after its flag.
    [Fact]
    public void StrictFlags_ReadsEachFlagOnce_WithItsValue()
    {
        var (flags, refusal) = CliDispatcher.StrictFlags(
            ["clear-passkeys", "--farm", "home", "--reason", "drill", "--all"], switches: ["--all"], valued: ["--farm", "--reason"]);

        Assert.Null(refusal);
        Assert.Equal(new Dictionary<string, string?> { ["--farm"] = "home", ["--reason"] = "drill", ["--all"] = null }, flags);
    }

    // Each way a mistyped argument could widen a destructive run is refused.
    [Theory]
    [InlineData("RepeatedFlag", "--all", "--all")]
    [InlineData("FlagReadAsValue", "--farm", "--all")]
    [InlineData("UnknownFlag", "--farm=home")]
    [InlineData("MissingValue", "--all", "--reason")]
    public void StrictFlags_RefusesAMistypedArgument(string shape, params string[] arguments)
    {
        var (_, refusal) = CliDispatcher.StrictFlags(["clear-passkeys", .. arguments], switches: ["--all"], valued: ["--farm", "--reason"]);

        Assert.True(refusal is not null, $"{shape}: no refusal");
    }

    // A dropped/renamed registry entry would make that verb silently start the
    // web host instead of running the command — a regression otherwise caught
    // only by the slow subprocess tests (#288 review). Assert the registry holds
    // exactly the known verbs, with no duplicate Names.
    [Fact]
    public void Registry_ContainsEveryVerb_WithNoDuplicateNames()
    {
        var names = CliDispatcher.Commands.Select(c => c.Name).ToArray();
        Assert.Equal(
            ["bootstrap-admin", "clear-passkeys", "list-accounts", "migrate", "provision-account", "reactivate-account", "recover-admin", "rename-account", "rewrap-key-ring", "seed", "suspend-account"],
            names.OrderBy(n => n).ToArray());
        Assert.Equal(names.Length, names.Distinct().Count());
    }

    // No-arg and unknown-verb both return null (= "not a command; start the web
    // host"). Passing null! for the host is sound ONLY because both paths return
    // before any `app` access — TryRunAsync inspects args before touching the host.
    [Fact]
    public async Task TryRun_NoArgs_ReturnsNull_SoTheWebHostStarts()
    {
        Assert.Null(await CliDispatcher.TryRunAsync(null!, []));
    }

    [Fact]
    public async Task TryRun_UnknownVerb_ReturnsNull_SoTheWebHostStarts()
    {
        Assert.Null(await CliDispatcher.TryRunAsync(null!, ["not-a-command", "--flag", "v"]));
    }
}
