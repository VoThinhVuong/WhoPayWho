namespace WhoPayWho.Api;

public sealed class ConflictException(string message) : Exception(message);
