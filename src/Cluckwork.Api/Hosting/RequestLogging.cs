using Microsoft.AspNetCore.Diagnostics;
using Serilog;
using Serilog.Events;

namespace Cluckwork.Api.Hosting;

// One structured completion line per request (#214): method, path, status, and
// elapsed, with the request's TraceId attached by Serilog. Mounted after static
// files so hashed-asset hits do not flood the log, and immediately outside
// UseCluckworkBindingFailureResponse (#398) so 400 binding failures are caught
// and answered before Serilog's exception filter sees them.
public static class RequestLogging
{
    public static IApplicationBuilder UseCluckworkRequestLogging(this IApplicationBuilder app)
    {
        // Pin both the logger and IDiagnosticContext to THIS host. The defaults
        // use the process-wide static Log.Logger, which co-hosted Serilog apps
        // in the integration suite reassign and dispose.
        var logger = app.ApplicationServices.GetRequiredService<Serilog.ILogger>();
        var diagnosticContext = app.ApplicationServices.GetRequiredService<IDiagnosticContext>();

        return app.UseSerilogRequestLogging(options =>
        {
            options.Logger = logger;
            options.GetLevel = (httpContext, _, exception) =>
            {
                // Health probes (including 503 during a DB outage) and the /error
                // exception-handler re-execution stay below Information so polling
                // never floods Error and failed requests never log twice.
                if (httpContext.Request.Path.StartsWithSegments("/health")
                    || httpContext.Features.Get<IExceptionHandlerFeature>() is not null)
                    return LogEventLevel.Verbose;

                // A client that hung up mid-request is not a server fault. Only a
                // cancellation of RequestAborted itself counts (or /mcp, where the
                // MCP SDK links RequestAborted with its transport-disposed token).
                if (exception is OperationCanceledException canceled
                    && httpContext.RequestAborted.IsCancellationRequested
                    && (canceled.CancellationToken == httpContext.RequestAborted
                        || CluckworkMcp.IsPath(httpContext.Request.Path)))
                    return LogEventLevel.Information;

                if (exception is not null)
                {
                    // Serilog.AspNetCore 11 suppresses OperationCanceledException and
                    // IOException whenever RequestAborted is set, falling back to the
                    // exception collected on IDiagnosticContext. Collect unconditionally
                    // here because Serilog re-reads RequestAborted after GetLevel,
                    // enrichment, and collector completion (#1435).
                    if (exception is OperationCanceledException or IOException)
                        diagnosticContext.SetException(exception);

                    return LogEventLevel.Error;
                }

                return httpContext.Response.StatusCode >= StatusCodes.Status500InternalServerError
                    ? LogEventLevel.Error
                    : LogEventLevel.Information;
            };
            // #493: records 2xx entity-scoped audit reads (/api/v1/audit?entityId=...),
            // including syntactically valid IDs that return an empty array.
            options.EnrichDiagnosticContext = static (context, httpContext) =>
            {
                var isEntityScopedAuditRead =
                    httpContext.Request.Path == "/api/v1/audit"
                    && httpContext.Request.Query.ContainsKey("entityId")
                    && httpContext.Response.StatusCode is >= 200 and < 300;

                if (isEntityScopedAuditRead)
                    context.Set("EntityScopedAuditRequest", true);
            };
        });
    }
}
