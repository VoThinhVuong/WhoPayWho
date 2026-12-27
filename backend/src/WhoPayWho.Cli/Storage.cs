using System.Text.Json;
using System.Text.Json.Serialization;
using WhoPayWho.Core;

namespace WhoPayWho.Cli;

public static class Storage
{
    // Old books used positive integer keys scoped to their group.
    private sealed class BookIdConverter : JsonConverter<Guid>
    {
        public override Guid Read(ref Utf8JsonReader reader, Type type, JsonSerializerOptions options) =>
            reader.TokenType == JsonTokenType.Number
                ? Guid.Parse($"00000000-0000-8000-8000-{reader.GetInt32():x12}")
                : reader.GetGuid();

        public override void Write(Utf8JsonWriter writer, Guid value, JsonSerializerOptions options) =>
            writer.WriteStringValue(value);
    }

    private static readonly JsonSerializerOptions Options = new()
    {
        WriteIndented = true,
        Converters = { new BookIdConverter(), new JsonStringEnumConverter() },
    };

    public static Book Load(string path) =>
        File.Exists(path) ? JsonSerializer.Deserialize<Book>(File.ReadAllText(path), Options) ?? Book.Empty : Book.Empty;

    // Write to a temp file first so a crash never leaves a half-written data file.
    public static void Save(string path, Book book)
    {
        var temp = path + ".tmp";
        File.WriteAllText(temp, JsonSerializer.Serialize(book, Options));
        File.Move(temp, path, overwrite: true);
    }
}
