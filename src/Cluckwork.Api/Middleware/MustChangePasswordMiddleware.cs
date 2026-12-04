namespace Cluckwork.Api.Middleware;

public sealed class MustChangePasswordMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context)
    {
        var path = context.Request.Path;
        if (CredentialEpochMiddleware.ChecksRequest(context)
            && context.User.FindFirst("must_change_password")?.Value == "true"
            && path != "/api/v1/auth/change-password" && path != "/api/v1/auth/change-password/")
        {
            await ProblemJson.WriteAsync(context.Response, StatusCodes.Status403Forbidden, "Auth.MustChangePassword",
                "A password change is required before this action is available.");
            return;
        }

        await next(context);
    }
}
