namespace WhoPayWho.Api;

public sealed class ConflictException(string message, string code = "conflict", int[]? indices = null) : Exception(message)
{
    public string Code => code;
    public int[]? Indices => indices;
}
