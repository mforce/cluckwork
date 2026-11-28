using Cluckwork.Application.Modules.Access.Contracts;
using Cluckwork.Application.Modules.Farm.Contracts;

namespace Cluckwork.Api.Cli;

// #1284 (record 1282 decision 10): the operator removes every passkey of one
// farm, or of every farm, before turning passkeys off or moving the site to a
// new address. Each farm runs in its own scope and transaction. No scope, or
// both, refuses and changes nothing; an unknown farm code exits non-zero.
public sealed class ClearPasskeysCliCommand : ICliCommand
{
    public string Name => "clear-passkeys";

    public async Task<int> RunAsync(WebApplication app, string[] args)
    {
        try
        {
            var (flags, refusal) = CliDispatcher.StrictFlags(args, switches: ["--all"], valued: ["--farm", "--reason"]);
            if (refusal is not null)
                return await RefuseAsync(refusal);
            var all = flags.ContainsKey("--all");
            var farm = flags.GetValueOrDefault("--farm");
            var reason = flags.GetValueOrDefault("--reason");

            // Exactly one scope: --all with no --farm, or --farm with a farm
            // code (decision 10).
            var slug = AccountSlugLookup.Normalize(farm);
            if (all ? farm is not null : slug is null)
                return await RefuseAsync("clear-passkeys requires exactly one of --all or --farm <farm-code>.");

            List<(string Slug, Guid Id)> farms;
            using (var lookup = app.Services.CreateScope())
            {
                var directory = lookup.ServiceProvider.GetRequiredService<IFarmDirectory>();
                if (all)
                    farms = [.. (await directory.ListAsync()).Select(f => (f.Slug, f.AccountId))];
                else if (await directory.FindIdBySlugAsync(slug!) is { } id)
                    farms = [(slug!, id)];
                else
                    return await RefuseAsync($"No farm with code '{slug}'.");
            }

            foreach (var (code, id) in farms)
            {
                using var scope = app.Services.CreateScope();
                var cleared = await scope.ServiceProvider.GetRequiredService<IAccessOperations>()
                    .ClearPasskeysAsync(id, reason, CancellationToken.None);
                await Console.Out.WriteLineAsync(
                    $"Farm '{code}': removed the passkeys of {cleared} user(s); their sessions and connected apps ended.");
            }
            return 0;
        }
        catch (Exception ex)
        {
            await Console.Error.WriteLineAsync($"clear-passkeys failed: {ex.Message}");
            return 1;
        }
    }

    private static async Task<int> RefuseAsync(string message)
    {
        await Console.Error.WriteLineAsync(
            message + " Use --all or --farm <farm-code>, and --reason <text>. Nothing was changed.");
        return 1;
    }
}
