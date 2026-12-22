namespace CheAnota.Api.Domain.Enums;

public enum UserRole
{
    User,
    Admin
}

public enum ItemType
{
    Note,
    Task,
    Link
}

public enum ItemStatus
{
    Pending,
    Completed,
    Archived
}

public enum ClassificationStatus
{
    Pending,
    Classified,
    Fallback,
    Manual
}

public enum MatchField
{
    Content,
    UrlDomain
}