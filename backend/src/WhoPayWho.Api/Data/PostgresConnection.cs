using Npgsql;

namespace WhoPayWho.Api.Data;

public static class PostgresConnection
{
    // Keep ordinary Npgsql settings for local development and tests.
    public static string? Resolve(IConfiguration config, bool migrating)
    {
        var url = config[migrating ? "DATABASE_URL_UNPOOLED" : "DATABASE_URL"];
        if (string.IsNullOrWhiteSpace(url))
        {
            if (migrating && !string.IsNullOrWhiteSpace(config["DATABASE_URL"]))
                throw new InvalidOperationException("Set DATABASE_URL_UNPOOLED for Neon migrations.");
            return config.GetConnectionString("Default");
        }
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
            uri.Scheme is not ("postgres" or "postgresql") || string.IsNullOrEmpty(uri.Host) ||
            uri.UserInfo.Split(':', 2) is not [var user, var password] ||
            user.Length == 0 || password.Length == 0 || uri.AbsolutePath.Length < 2)
            throw new InvalidOperationException("Invalid PostgreSQL database URL.");

        return new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.IsDefaultPort ? 5432 : uri.Port,
            Database = Uri.UnescapeDataString(uri.AbsolutePath[1..]),
            Username = Uri.UnescapeDataString(user),
            Password = Uri.UnescapeDataString(password),
            SslMode = SslMode.VerifyFull,
            ChannelBinding = ChannelBinding.Require
        }.ConnectionString;
    }
}
