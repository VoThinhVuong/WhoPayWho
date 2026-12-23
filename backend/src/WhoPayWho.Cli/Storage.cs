using System.Text.Json;
using System.Text.Json.Serialization;
using WhoPayWho.Core;

namespace WhoPayWho.Cli;

public static class Storage
{
    private static readonly JsonSerializerOptions Options = new()
    {
        WriteIndented = true,
        Converters = { new JsonStringEnumConverter() },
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
