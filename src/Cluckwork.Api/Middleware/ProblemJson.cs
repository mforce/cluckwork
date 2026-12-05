using Microsoft.AspNetCore.Mvc;

namespace Cluckwork.Api.Middleware;

internal static class ProblemJson
{
    internal static Task WriteAsync(HttpResponse response, int status, string title, string detail)
    {
        response.StatusCode = status;
        return response.WriteAsJsonAsync(new ProblemDetails { Status = status, Title = title, Detail = detail },
            options: null, contentType: "application/problem+json");
    }
}
