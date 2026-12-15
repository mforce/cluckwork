using Cluckwork.Application.Common;
using Cluckwork.Application.Modules.FlockManagement.Contracts;
using Cluckwork.Application.Modules.FlockManagement.Flocks;
using Cluckwork.Application.Modules.FlockManagement.Flocks.UpdateFlock;
using Cluckwork.Domain.Modules.FlockManagement.Flocks;

namespace Cluckwork.Application.Tests.Flocks;

public sealed class UpdateFlockHandlerTests
{
    private sealed class FakeFlockRepository : IFlockRepository
    {
        private readonly Dictionary<Guid, Flock> _store = new();

        public int UpdateCallCount { get; private set; }

        public void Seed(Flock flock) => _store[flock.Id] = flock;

        public Task<Flock?> GetByIdAsync(Guid id, CancellationToken ct = default) =>
            Task.FromResult(_store.TryGetValue(id, out var f) ? f : null);

        public Task<Flock?> GetByIdForFlockScopedWriteAsync(Guid id, Guid accountId, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<Flock?> GetReadOnlyAsync(Guid id, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<Flock?> GetReadOnlyForFlockScopedWriteAsync(Guid id, Guid accountId, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<IReadOnlyList<Flock>> ListAsync(int limit, int offset, bool includeArchived = false, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<IReadOnlyList<Flock>> SearchAsync(
            string? search, FlockEligibility eligibility, int limit, int offset, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<IReadOnlyDictionary<Guid, FlockReference>> GetDisplayNamesAsync(
            IReadOnlyCollection<Guid> flockIds, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<IReadOnlyList<FlockReference>> ListByNameAsync(string name, int limit, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task AddAsync(Flock entity, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public void Update(Flock entity)
        {
            UpdateCallCount++;
            _store[entity.Id] = entity;
        }
    }

    private sealed class FakeUnitOfWork : IUnitOfWork
    {
        public int SaveChangesCallCount { get; private set; }

        public Task<int> SaveChangesAsync(CancellationToken ct = default)
        {
            SaveChangesCallCount++;
            return Task.FromResult(1);
        }

        public async Task<bool> ExecuteInTransactionAsync(
            Func<CancellationToken, Task<bool>> operation, CancellationToken ct = default) =>
            await operation(ct);
    }

    private sealed record AuditCall(string Action, string EntityType, Guid EntityId);

    private sealed class FakeAuditWriter : IAuditWriter
    {
        public List<AuditCall> Calls { get; } = new();

        public Task WriteAsync(
            string action, string entityType, Guid entityId,
            string? reason = null, object? details = null, CancellationToken ct = default)
        {
            Calls.Add(new AuditCall(action, entityType, entityId));
            return Task.CompletedTask;
        }
    }

    private static Flock MakeFlock() => Flock.Create(
        Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
        "Original Flock", "Leghorn", new DateOnly(2026, 1, 1), 100);

    private static UpdateFlockCommand CommandFor(Flock f) => new(
        f.Id, f.Version, "Updated Flock", "Rhode Island Red", new DateOnly(2026, 2, 1), 101);

    private static UpdateFlockCommand CommandFor(Flock f, int? version) => new(
        f.Id, version, "Updated Flock", "Rhode Island Red", new DateOnly(2026, 2, 1), 101);

    [Fact]
    public async Task UnknownFlock_ReturnsNotFound()
    {
        var repo = new FakeFlockRepository();
        var uow = new FakeUnitOfWork();
        var audit = new FakeAuditWriter();
        var handler = new UpdateFlockHandler(repo, uow, audit);

        var command = new UpdateFlockCommand(
            Guid.NewGuid(), 0, "Updated Flock", "Rhode Island Red", new DateOnly(2026, 2, 1), 101);
        var result = await handler.HandleAsync(command, CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Equal("Flock.NotFound", result.Error.Code);
        Assert.Equal(0, repo.UpdateCallCount);
        Assert.Equal(0, uow.SaveChangesCallCount);
        Assert.Empty(audit.Calls);
    }

    [Fact]
    public async Task VersionMismatch_ReturnsConflict_LeavesStateAndAuditUnchanged()
    {
        var repo = new FakeFlockRepository();
        var uow = new FakeUnitOfWork();
        var audit = new FakeAuditWriter();
        var flock = MakeFlock();
        repo.Seed(flock);
        var handler = new UpdateFlockHandler(repo, uow, audit);

        var result = await handler.HandleAsync(CommandFor(flock, version: flock.Version + 1), CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Equal("Flock.VersionMismatch", result.Error.Code);
        Assert.Equal("Original Flock", flock.Name);
        Assert.Equal("Leghorn", flock.Breed);
        Assert.Equal(100, flock.InitialCount);
        Assert.Equal(0, flock.Version);
        Assert.Equal(0, repo.UpdateCallCount);
        Assert.Equal(0, uow.SaveChangesCallCount);
        Assert.Empty(audit.Calls);
    }

    [Fact]
    public async Task LowerSubmittedVersion_ReturnsConflict_LeavesCommittedStateAndAuditUnchanged()
    {
        var repo = new FakeFlockRepository();
        var uow = new FakeUnitOfWork();
        var audit = new FakeAuditWriter();
        var flock = MakeFlock();
        Assert.True(flock.Update("Committed Flock", "Rhode Island Red", new DateOnly(2026, 1, 15), 100).IsSuccess);
        Assert.Equal(1, flock.Version);
        repo.Seed(flock);
        var handler = new UpdateFlockHandler(repo, uow, audit);

        var result = await handler.HandleAsync(CommandFor(flock, version: 0), CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Equal("Flock.VersionMismatch", result.Error.Code);
        Assert.Equal("Committed Flock", flock.Name);
        Assert.Equal("Rhode Island Red", flock.Breed);
        Assert.Equal(new DateOnly(2026, 1, 15), flock.PlacementDate);
        Assert.Equal(100, flock.InitialCount);
        Assert.Equal(1, flock.Version);
        Assert.Equal(0, repo.UpdateCallCount);
        Assert.Equal(0, uow.SaveChangesCallCount);
        Assert.Empty(audit.Calls);
    }

    [Fact]
    public async Task NullVersion_ReturnsConflict_LeavesStateAndAuditUnchanged()
    {
        var repo = new FakeFlockRepository();
        var uow = new FakeUnitOfWork();
        var audit = new FakeAuditWriter();
        var flock = MakeFlock();
        repo.Seed(flock);
        var handler = new UpdateFlockHandler(repo, uow, audit);

        var result = await handler.HandleAsync(CommandFor(flock, version: null), CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Equal("Flock.VersionMismatch", result.Error.Code);
        Assert.Equal("Original Flock", flock.Name);
        Assert.Equal("Leghorn", flock.Breed);
        Assert.Equal(0, flock.Version);
        Assert.Equal(0, repo.UpdateCallCount);
        Assert.Equal(0, uow.SaveChangesCallCount);
        Assert.Empty(audit.Calls);
    }

    [Fact]
    public async Task ValidUpdate_Saves_BumpsVersion_EmitsFlockUpdateAudit()
    {
        var repo = new FakeFlockRepository();
        var uow = new FakeUnitOfWork();
        var audit = new FakeAuditWriter();
        var flock = MakeFlock();
        repo.Seed(flock);
        var handler = new UpdateFlockHandler(repo, uow, audit);

        var result = await handler.HandleAsync(CommandFor(flock), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal("Updated Flock", flock.Name);
        Assert.Equal("Rhode Island Red", flock.Breed);
        Assert.Equal(new DateOnly(2026, 2, 1), flock.PlacementDate);
        Assert.Equal(101, flock.InitialCount);
        Assert.Equal(1, flock.Version);
        Assert.Equal(1, repo.UpdateCallCount);
        Assert.Equal(1, uow.SaveChangesCallCount);
        var call = Assert.Single(audit.Calls);
        Assert.Equal(AuditActions.FlockUpdate, call.Action);
        Assert.Equal("Flock", call.EntityType);
        Assert.Equal(flock.Id, call.EntityId);
    }
}
