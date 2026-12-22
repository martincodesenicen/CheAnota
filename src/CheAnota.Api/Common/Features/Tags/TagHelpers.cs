using CheAnota.Api.Data;
using CheAnota.Api.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace CheAnota.Api.Features.Tags;

public static class TagHelpers
{
    public static string NormalizeName(string rawName) =>
        rawName.Trim().TrimStart('#').Trim().ToLowerInvariant();

    public static List<string> NormalizeMany(IEnumerable<string>? rawNames)
    {
        if (rawNames is null)
        {
            return [];
        }

        return rawNames
            .Select(NormalizeName)
            .Where(name => !string.IsNullOrEmpty(name))
            .Distinct(StringComparer.Ordinal)
            .ToList();
    }

    /// <summary>
    /// Busca los tags existentes del usuario en una sola query y prepara solo los faltantes.
    /// No llama a SaveChangesAsync: queda dentro de la misma transacción del handler.
    /// </summary>
    public static async Task<List<Tag>> ResolveTagsAsync(
        AppDbContext db,
        Guid userId,
        IReadOnlyCollection<string> normalizedNames,
        CancellationToken ct)
    {
        if (normalizedNames.Count == 0)
        {
            return [];
        }

        var existingTags = await db.Tags
            .Where(t => t.UserId == userId && normalizedNames.Contains(t.Name))
            .ToListAsync(ct);

        var existingByName = existingTags.ToDictionary(t => t.Name, StringComparer.Ordinal);
        var result = new List<Tag>(normalizedNames.Count);

        foreach (var name in normalizedNames)
        {
            if (existingByName.TryGetValue(name, out var existing))
            {
                result.Add(existing);
                continue;
            }

            var newTag = new Tag
            {
                Id = Guid.NewGuid(),
                UserId = userId,
                Name = name
            };

            db.Tags.Add(newTag);
            result.Add(newTag);
        }

        return result;
    }
}