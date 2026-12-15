namespace Cluckwork.Application.Modules.Access.Contracts;

public sealed record UserProfile(
    Guid Id, string Email, string? DisplayName, string Role, string? Language,
    string? PreferredStepperUnit);
