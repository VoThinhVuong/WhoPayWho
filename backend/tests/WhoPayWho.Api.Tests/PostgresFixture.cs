using Microsoft.EntityFrameworkCore;
using Testcontainers.PostgreSql;
using WhoPayWho.Api.Data;

namespace WhoPayWho.Api.Tests;

// A throwaway PostgreSQL server, built from the real migrations.
public class PostgresFixture : IAsyncLifetime
{
    // No clean-up helper container: it mounts the Docker socket, which Docker Desktop's Enhanced Container
    // Isolation blocks. Docker removes this container when it stops; only a killed test run leaves one running.
    private readonly PostgreSqlContainer _container =
        new PostgreSqlBuilder("postgres:18").WithCleanUp(false).WithAutoRemove(true).Build();

    public string ConnectionString => _container.GetConnectionString();

    public AppDbContext NewContext() =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(_container.GetConnectionString()).Options);

    public async Task InitializeAsync()
    {
        await _container.StartAsync();
        await using var db = NewContext();
        await db.Database.MigrateAsync();
    }

    public Task DisposeAsync() => _container.DisposeAsync().AsTask();
}
