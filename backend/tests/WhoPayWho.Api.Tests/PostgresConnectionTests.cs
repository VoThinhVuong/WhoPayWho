using Microsoft.Extensions.Configuration;
using Npgsql;
using WhoPayWho.Api.Data;

namespace WhoPayWho.Api.Tests;

public class PostgresConnectionTests
{
    [Fact]
    public void Uses_local_defaults_or_separate_verified_Neon_endpoints()
    {
        var config = new ConfigurationManager();
        config["ConnectionStrings:Default"] = "Host=localhost";
        Assert.Equal("Host=localhost", PostgresConnection.Resolve(config, false));
        config["DATABASE_URL"] = "postgresql://test:a%3Bb%40c@pool.example/test";
        Assert.Throws<InvalidOperationException>(() => PostgresConnection.Resolve(config, true));
        config["DATABASE_URL_UNPOOLED"] = "postgresql://test:x@direct.example/test";
        var pooled = new NpgsqlConnectionStringBuilder(PostgresConnection.Resolve(config, false));
        Assert.Equal("pool.example", pooled.Host);
        Assert.Equal("a;b@c", pooled.Password);
        Assert.Equal(SslMode.VerifyFull, pooled.SslMode);
        Assert.Equal(ChannelBinding.Require, pooled.ChannelBinding);
        Assert.Equal("direct.example", new NpgsqlConnectionStringBuilder(PostgresConnection.Resolve(config, true)).Host);
    }
}
