using System.Buffers.Binary;

namespace WhoPayWho.Core;

// Several members or items can be created in the same millisecond. Reserve the
// UUIDv7 rand_a field for a process-local counter to preserve batch order.
public static class OrderedId
{
    private static long last;

    public static Guid Next()
    {
        long previous, value;
        do
        {
            previous = Interlocked.Read(ref last);
            value = Math.Max(previous + 1, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() << 12);
        } while (Interlocked.CompareExchange(ref last, value, previous) != previous);

        Span<byte> bytes = stackalloc byte[16];
        Guid.NewGuid().TryWriteBytes(bytes, bigEndian: true, out _);
        BinaryPrimitives.WriteInt64BigEndian(bytes, ((value >> 12) << 16) | 0x7000 | (value & 0xfff));
        return new Guid(bytes, bigEndian: true);
    }
}
