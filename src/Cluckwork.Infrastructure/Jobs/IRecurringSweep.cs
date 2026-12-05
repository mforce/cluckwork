namespace Cluckwork.Infrastructure.Jobs;

public interface IRecurringSweep
{
    Task RunAsync(CancellationToken ct);
}
