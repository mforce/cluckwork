using Cluckwork.Api.Hosting;
using Cluckwork.Api.Modules.Access.Auth;
using Cluckwork.Application.Modules.Access.Contracts;
using System.Collections.Concurrent;
using System.Diagnostics;
using Cluckwork.Api.IntegrationTests.Infrastructure;
using FluentValidation;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Serilog;
using Serilog.AspNetCore;
using Serilog.Core;
using Serilog.Events;
using Serilog.Extensions.Hosting;

namespace Cluckwork.Api.IntegrationTests;

// #398 review (Codex) — a genuine unhandled fault for
// Unhandled_exception_logs_one_completion_for_the_real_path_only below. That
// test used to provoke malformed JSON at /api/v1/auth/login, but that request
// no longer reaches this middleware as an exception at all: BindingFailureResponse
// (Hosting/BindingFailureResponse.cs) catches it before Serilog ever sees it
// (see Binding_failure_logs_one_completion_at_information_with_status_400
// instead). This class needs its own genuine, non-binding fault to keep
// proving the Error/500 guarantee. Mirrors ExceptionHandlerReExecutionTests.cs's
// validator-replacement pattern: the throw originates INSIDE the endpoint —
// downstream of IdempotencyMiddleware, exactly where a real handler fault
// would — rather than from binding.
internal sealed class ThrowingChangeOwnPasswordValidatorForRequestLogging
    : AbstractValidator<ChangeOwnPasswordCommand>
{
    public ThrowingChangeOwnPasswordValidatorForRequestLogging() =>
        RuleFor(c => c.NewPassword).Custom((_, _) =>
            throw new InvalidOperationException("unhandled-exception probe"));
}

// A login validator that holds the request open until the client hangs up, so
// the server is provably still working when RequestAborted fires.
internal sealed class HangingLoginValidator : AbstractValidator<LoginRequest>
{
    public TaskCompletionSource Entered { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public HangingLoginValidator() =>
        RuleFor(r => r.Email).CustomAsync(async (_, _, ct) =>
        {
            Entered.TrySetResult();
            await Task.Delay(Timeout.Infinite, ct);
        });
}

// A login validator whose own timeout fires first; the client then hangs up
// before the timeout's exception escapes.
internal sealed class TimeoutThenHangUpLoginValidator : AbstractValidator<LoginRequest>
{
    public TaskCompletionSource Entered { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public TimeoutThenHangUpLoginValidator() =>
        RuleFor(r => r.Email).CustomAsync(async (_, _, ct) =>
        {
            using var timeout = new CancellationTokenSource();
            await timeout.CancelAsync();
            var timedOut = await Assert.ThrowsAnyAsync<OperationCanceledException>(
                () => Task.Delay(Timeout.Infinite, timeout.Token));
            Entered.TrySetResult();
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Task.Delay(Timeout.Infinite, ct));
            System.Runtime.ExceptionServices.ExceptionDispatchInfo.Throw(timedOut);
        });
}

// A login validator that throws an IOException after the client hangs up.
internal sealed class IoFaultAfterHangUpLoginValidator : AbstractValidator<LoginRequest>
{
    public TaskCompletionSource Entered { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public IoFaultAfterHangUpLoginValidator() =>
        RuleFor(r => r.Email).CustomAsync(async (_, _, ct) =>
        {
            Entered.TrySetResult();
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Task.Delay(Timeout.Infinite, ct));
            throw new IOException("server-io-fault probe");
        });
}

// A login validator whose own timeout fires while the client is still waiting.
internal sealed class TimingOutLoginValidator : AbstractValidator<LoginRequest>
{
    public TimingOutLoginValidator() =>
        RuleFor(r => r.Email).CustomAsync(async (_, _, _) =>
        {
            using var timeout = new CancellationTokenSource();
            await timeout.CancelAsync();
            await Task.Delay(Timeout.Infinite, timeout.Token);
        });
}

// #214 — every request emits one structured completion log (method, path,
// status, elapsed) carrying the request's TraceId, so a single id joins the
// request line, handler logs, and exported spans. Health probes are demoted
// below Information so liveness polling doesn't flood the log.
public sealed class RequestLoggingFactory : CluckworkWebApplicationFactory
{
    public CollectingSink Sink { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
        {
            // Program.cs pulls DI-registered sinks into the logger via
            // ReadFrom.Services; this hands the test a live tap on every event.
            services.AddSingleton<ILogEventSink>(Sink);
            // #398 — RouteHandlerOptions.ThrowOnBadRequest=true (so a binding
            // failure really throws, which the binding-failure test below
            // needs) is now Program.cs's own global registration, not a
            // per-factory override — every environment behaves the same way.
            services.AddScoped<IValidator<ChangeOwnPasswordCommand>, ThrowingChangeOwnPasswordValidatorForRequestLogging>();
        });
    }

    public sealed class CollectingSink : ILogEventSink
    {
        public ConcurrentQueue<LogEvent> Events { get; } = new();
        public void Emit(LogEvent logEvent) => Events.Enqueue(logEvent);
    }
}

[Collection(RequestLoggingCollection.Name)]
public sealed class RequestLoggingTests(RequestLoggingFactory factory)
{
    private const string RequestLoggerContext = "Serilog.AspNetCore.RequestLoggingMiddleware";

    private IReadOnlyList<LogEvent> CompletionEventsFor(string path) =>
        [.. factory.Sink.Events.Where(e =>
            ScalarOf(e, "SourceContext") == RequestLoggerContext
            && ScalarOf(e, "RequestPath") == path)];

    private static string? ScalarOf(LogEvent e, string name) =>
        e.Properties.TryGetValue(name, out var value) && value is ScalarValue scalar
            ? scalar.Value?.ToString()
            : null;

    // #398 review round 6 (Codex) — correlate a completion to THIS request,
    // not merely to its path and status.
    //
    // The sink is class-scoped and never reset, and several tests here POST to
    // /api/v1/auth/login and produce a 400. A path+status filter therefore
    // depends on execution order, which xUnit does not guarantee — so a
    // correct application could fail the suite purely because two tests ran in
    // the other order. Stamping a fresh traceparent and matching on TraceId
    // removes the coupling entirely rather than papering over it with a count.
    private static ActivityTraceId StampTrace(HttpRequestMessage request)
    {
        var traceId = ActivityTraceId.CreateRandom();
        request.Headers.Add("traceparent", $"00-{traceId}-{ActivitySpanId.CreateRandom()}-01");
        return traceId;
    }

    private LogEvent CompletionFor(string path, ActivityTraceId traceId) =>
        Assert.Single(CompletionEventsFor(path), e => e.TraceId == traceId);

    [Fact]
    public async Task Request_emits_one_completion_log_with_method_path_status_elapsed_and_traceid()
    {
        var client = factory.CreateClient();

        var response = await client.GetAsync("/api/v1/flocks");

        Assert.Equal(System.Net.HttpStatusCode.Unauthorized, response.StatusCode);
        var completion = Assert.Single(CompletionEventsFor("/api/v1/flocks"));
        Assert.Equal("GET", ScalarOf(completion, "RequestMethod"));
        Assert.Equal("401", ScalarOf(completion, "StatusCode"));
        Assert.True(completion.Properties.ContainsKey("Elapsed"), "completion log must carry Elapsed");
        Assert.NotNull(completion.TraceId);
        Assert.NotEqual(default, completion.TraceId!.Value);
    }

    [Fact]
    public async Task Incoming_traceparent_becomes_the_logged_traceid()
    {
        var client = factory.CreateClient();
        var traceId = ActivityTraceId.CreateRandom();
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/egg-grades");
        request.Headers.Add("traceparent", $"00-{traceId}-{ActivitySpanId.CreateRandom()}-01");

        await client.SendAsync(request);

        var completion = Assert.Single(CompletionEventsFor("/api/v1/egg-grades"));
        Assert.Equal(traceId, completion.TraceId);
    }

    [Fact]
    public async Task Health_probes_do_not_emit_information_level_request_logs()
    {
        var client = factory.CreateClient();

        var live = await client.GetAsync("/health/live");
        var ready = await client.GetAsync("/health/ready");

        live.EnsureSuccessStatusCode();
        ready.EnsureSuccessStatusCode();
        Assert.Empty(CompletionEventsFor("/health/live"));
        Assert.Empty(CompletionEventsFor("/health/ready"));
    }

    // A FAILING probe must stay demoted too — during a DB outage orchestrators
    // poll /health/ready every few seconds; 503s must not flood Error (codex
    // review of PR #226).
    [Fact]
    public async Task Failing_readiness_probe_is_not_logged_at_error()
    {
        using var broken = factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("ConnectionStrings:Default",
                "Host=127.0.0.1;Port=1;Database=x;Username=x;Password=x;Timeout=1;Command Timeout=1");
            builder.UseSetting("Database:MigrateOnStartup", "false");
            builder.UseSetting("Database:Resilience:MaxRetryCount", "0");
        });

        var response = await broken.CreateClient().GetAsync("/health/ready");

        Assert.Equal(System.Net.HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Empty(CompletionEventsFor("/health/ready"));
    }

    // An unhandled exception re-executes the pipeline at /error; without
    // demotion that produced TWO completion lines per failed request (codex +
    // agent review of PR #226). Malformed JSON used to be the guaranteed
    // in-repo trigger (minimal-API binding throws BadHttpRequestException),
    // but #398 review (Codex) gave THAT specific exception its own middleware
    // (BindingFailureResponse) that catches it before Serilog ever sees it —
    // see Binding_failure_logs_one_completion_at_information_with_status_400
    // for that case. This test now needs a genuine, non-binding fault instead
    // (ThrowingChangeOwnPasswordValidatorForRequestLogging, registered above)
    // to keep proving the guarantee for a REAL unhandled exception.
    [Fact]
    public async Task Unhandled_exception_logs_one_completion_for_the_real_path_only()
    {
        var email = $"reqlog-fault-{Guid.NewGuid():N}@test.local";
        await factory.SeedAccountWithUserAsync(email);
        var client = factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(email));

        var response = await client.PostAsJsonAsync("/api/v1/auth/change-password", new
        {
            currentPassword = TestHarness.Password,
            newPassword = $"{Guid.NewGuid():N}aA1!"
        });

        Assert.Equal(System.Net.HttpStatusCode.InternalServerError, response.StatusCode);
        // The exception-pass completion (Serilog logs these with StatusCode 500
        // + the exception attached) — filtered by status so other tests'
        // traffic on this path can't interfere.
        var completion = Assert.Single(CompletionEventsFor("/api/v1/auth/change-password"),
            e => ScalarOf(e, "StatusCode") == "500");
        Assert.Equal(LogEventLevel.Error, completion.Level);
        Assert.Empty(CompletionEventsFor("/error"));
    }

    // A client that hangs up mid-request is not a server fault. Serilog 11
    // suppresses the client cancellation exception on the completion event,
    // which is demoted below Error.
    [Fact]
    public async Task Client_abort_is_not_logged_at_error()
    {
        var validator = new HangingLoginValidator();

        var completion = await HangUpDuringLoginAsync(validator, validator.Entered.Task);

        Assert.Equal(LogEventLevel.Information, completion.Level);
        Assert.Null(completion.Exception);
        Assert.DoesNotContain(factory.Sink.Events, e => e.TraceId == completion.TraceId && e.Level >= LogEventLevel.Error);
    }

    // The server's own timeout fired first; the client leaving afterwards does
    // not turn that server fault into a hang-up or drop its exception.
    [Fact]
    public async Task Server_cancellation_overlapping_a_client_abort_is_still_logged_at_error()
    {
        var validator = new TimeoutThenHangUpLoginValidator();

        var completion = await HangUpDuringLoginAsync(validator, validator.Entered.Task);

        Assert.Equal(LogEventLevel.Error, completion.Level);
        Assert.IsAssignableFrom<OperationCanceledException>(completion.Exception);
    }

    // A server IOException that escapes after the client has disconnected is
    // still a server fault and keeps its exception on Serilog 11.
    [Fact]
    public async Task Server_io_fault_overlapping_a_client_abort_is_still_logged_at_error()
    {
        var validator = new IoFaultAfterHangUpLoginValidator();

        var completion = await HangUpDuringLoginAsync(validator, validator.Entered.Task);

        Assert.Equal(LogEventLevel.Error, completion.Level);
        var io = Assert.IsType<IOException>(completion.Exception);
        Assert.Equal("server-io-fault probe", io.Message);
    }

    // Serilog 11 re-reads RequestAborted after GetLevel, enrichment, and
    // collector completion. If the client disconnects in that window, the
    // server fault must still keep its exception on the Error completion.
    [Theory]
    [InlineData(false, false)]
    [InlineData(true, false)]
    [InlineData(false, true)]
    [InlineData(true, true)]
    public async Task Server_fault_keeps_its_exception_when_abort_arrives_after_level_selection(
        bool cancellationFault, bool lateAbort)
    {
        using var aborted = new CancellationTokenSource();
        Exception fault = cancellationFault
            ? new OperationCanceledException("server-timeout probe", new CancellationToken(true))
            : new IOException("server-io probe");
        var sink = new RequestLoggingFactory.CollectingSink();
        using var logger = new LoggerConfiguration()
            .MinimumLevel.Verbose()
            .WriteTo.Sink(sink)
            .CreateLogger();
        var services = new ServiceCollection();
        services.AddSingleton<ILogger>(logger);
        services.AddSingleton(new DiagnosticContext(logger));
        services.AddSingleton<IDiagnosticContext>(sp => sp.GetRequiredService<DiagnosticContext>());
        services.AddOptions<RequestLoggingOptions>();
        using var provider = services.BuildServiceProvider();

        var app = new ApplicationBuilder(provider);
        app.UseCluckworkRequestLogging();
        var options = provider.GetRequiredService<IOptions<RequestLoggingOptions>>().Value;
        var enrich = options.EnrichDiagnosticContext;
        options.EnrichDiagnosticContext = (diagnostic, context) =>
        {
            if (lateAbort)
                aborted.Cancel();
            enrich?.Invoke(diagnostic, context);
        };
        app.Use(_ => _ => Task.FromException(fault));

        var context = new DefaultHttpContext
        {
            RequestAborted = aborted.Token
        };
        context.Request.Path = "/api/v1/auth/login";

        await Assert.ThrowsAnyAsync<Exception>(() => app.Build()(context));

        var completion = Assert.Single(sink.Events);
        Assert.Equal(LogEventLevel.Error, completion.Level);
        Assert.Same(fault, completion.Exception);
    }

    // Hangs up once the server has entered the validator; returns the request's
    // completion event.
    private async Task<LogEvent> HangUpDuringLoginAsync(IValidator<LoginRequest> validator, Task entered)
    {
        using var host = factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.AddSingleton(validator)));
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/login")
        {
            Content = JsonContent.Create(new { farmCode = "x", email = "x@test.local", password = "x" })
        };
        var traceId = StampTrace(request);
        using var hangUp = new CancellationTokenSource();

        var send = host.CreateClient().SendAsync(request, hangUp.Token);
        await entered.WaitAsync(TimeSpan.FromSeconds(30));
        await hangUp.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => send);

        // The completion is written as the server unwinds, after the client has
        // already seen its cancellation.
        var deadline = DateTime.UtcNow.AddSeconds(30);
        while (!CompletionEventsFor("/api/v1/auth/login").Any(e => e.TraceId == traceId) && DateTime.UtcNow < deadline)
            await Task.Delay(50);
        return CompletionFor("/api/v1/auth/login", traceId);
    }

    // The negative control: a cancellation the server raised itself, with the
    // client still connected, is a server fault and stays at Error.
    [Fact]
    public async Task Server_side_cancellation_is_still_logged_at_error()
    {
        using var host = factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.AddSingleton<IValidator<LoginRequest>>(new TimingOutLoginValidator())));
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/login")
        {
            Content = JsonContent.Create(new { farmCode = "x", email = "x@test.local", password = "x" })
        };
        var traceId = StampTrace(request);

        var response = await host.CreateClient().SendAsync(request);

        Assert.Equal(System.Net.HttpStatusCode.InternalServerError, response.StatusCode);
        var completion = CompletionFor("/api/v1/auth/login", traceId);
        Assert.IsAssignableFrom<OperationCanceledException>(completion.Exception);
        Assert.Equal(LogEventLevel.Error, completion.Level);
    }

    // #398 review (Codex) — the regression this branch fixes, and the
    // client-visible half of that same fix, pinned together from ONE request.
    // Filtered by StatusCode, like Unhandled_exception_logs_... above: other
    // tests' factory.LoginForAccessTokenAsync setup calls ALSO hit
    // /api/v1/auth/login on the same shared, never-reset factory.Sink — those
    // always succeed (200), so filtering this request's own 400 out keeps
    // this test's assertion independent of what else in the class ran first.
    //
    // The regression: a JSON-binding failure (RouteHandlerOptions.
    // ThrowOnBadRequest, forced true in every environment) is a
    // BadHttpRequestException that, unhandled, propagates through
    // UseSerilogRequestLogging on its way to being correctly mapped to a 400
    // at /error. Serilog.AspNetCore hardcodes StatusCode 500 at Error for ANY
    // exception that passes through it, so the client's correct 400 was
    // being mis-logged as a server fault — inflating 5xx/error telemetry and
    // risking false alerts. BindingFailureResponse
    // (Hosting/BindingFailureResponse.cs) now answers the request itself,
    // one layer inside Serilog, so Serilog only ever sees a normal 400
    // completion — and moving WHERE the response is written must not change
    // WHAT is written, so this also pins the exact ValidationProblem shape
    // ValidationResponse.BindingFailureProblem() produces (the single
    // factory both BindingFailureResponse and the /error backstop in
    // Program.cs call, so they cannot drift apart).
    [Fact]
    public async Task Binding_failure_logs_one_completion_at_information_with_status_400()
    {
        var client = factory.CreateClient();
        var malformed = new StringContent("{not json", System.Text.Encoding.UTF8, "application/json");
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/login") { Content = malformed };
        var traceId = StampTrace(request);

        var response = await client.SendAsync(request);

        Assert.Equal(System.Net.HttpStatusCode.BadRequest, response.StatusCode);

        // (1) Exactly one completion for THIS request, at Information,
        // StatusCode 400 — not 500, not Error — and no exception-handler
        // re-execution at /error (the failure never propagated that far up
        // the pipeline). Matched by TraceId, not path+status: another test in
        // this class also produces a 400 on this path (#398 review round 6).
        var completion = CompletionFor("/api/v1/auth/login", traceId);
        Assert.Equal("400", ScalarOf(completion, "StatusCode"));
        Assert.Equal(LogEventLevel.Information, completion.Level);
        Assert.Empty(CompletionEventsFor("/error"));

        // (3) The client-visible body is still the ValidationProblem shape
        // #398 introduced, not a bare 400 and not the framework's raw
        // binding-exception text.
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var body = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("Failed to read parameter", body, StringComparison.Ordinal);
        Assert.DoesNotContain("Utf8JsonReader", body, StringComparison.Ordinal);
        using var doc = System.Text.Json.JsonDocument.Parse(body);
        Assert.Equal(400, doc.RootElement.GetProperty("status").GetInt32());
        var bodyErrors = doc.RootElement.GetProperty("errors").GetProperty("body");
        Assert.Equal(System.Text.Json.JsonValueKind.Array, bodyErrors.ValueKind);
        Assert.Equal(
            "The request body has an invalid or incorrectly formatted value.",
            bodyErrors[0].GetString());
    }

    // Spec §10: account_id on every log scope. The tenant middleware feeds the
    // resolved account into the request completion via IDiagnosticContext.
    [Fact]
    public async Task Authenticated_request_completion_carries_the_account_id()
    {
        var email = $"reqlog-{Guid.NewGuid():N}@test.local";
        var accountId = await factory.SeedAccountWithUserAsync(email);
        var token = await factory.LoginForAccessTokenAsync(email);
        var client = factory.CreateAuthedClient(token);

        var response = await client.GetAsync("/api/v1/customers");

        response.EnsureSuccessStatusCode();
        var completion = Assert.Single(CompletionEventsFor("/api/v1/customers"));
        Assert.Equal(accountId.ToString(), ScalarOf(completion, "AccountId"));
    }

    // #398 review round 2 (Codex) — the STREAMED 413, which is a different path
    // from the 400 above and was not covered by anything.
    //
    // RequestBodyLimit's recovery for this case is a post-`next()` STATUS CHECK,
    // not a catch: it relies on minimal-API's generated binder catching
    // ByteCappedRequestStream's 413 itself, setting Response.StatusCode = 413,
    // and returning WITHOUT rethrowing. Forcing ThrowOnBadRequest=true globally
    // (#398) is exactly the kind of change that could invalidate that premise —
    // if the binder rethrew instead, `next()` would throw, the recovery would
    // never run, BindingFailureResponse would rethrow it (413 != 400), and
    // Serilog would log the hardcoded 500/Error this PR exists to eliminate.
    //
    // AuthBodyLimitTests pins the RESPONSE shape for this path and still passes,
    // but a response assertion cannot see a mis-logged completion — the original
    // #398 defect was invisible to every response-level test in the suite. So
    // assert the telemetry directly: one completion, Information, 413.
    [Fact]
    public async Task Streamed_413_logs_one_completion_at_information_with_status_413()
    {
        var client = factory.CreateClient();

        // Declares 10 bytes, actually sends ~8 KB: the cap is breached mid-read,
        // inside the generated binder, rather than by the declared-length
        // short-circuit that never reaches binding at all.
        //
        // NonSeekableStream, shared with AuthBodyLimitTests, NOT a MemoryStream
        // (#398 review round 2, Codex): both paths answer 413, so a test that
        // drifted onto the declared-length short-circuit would still pass while
        // proving nothing about the streamed one. Matching the transport shape
        // AuthBodyLimitTests already uses for this path keeps that honest by
        // construction rather than by argument.
        var payload = System.Text.Encoding.UTF8.GetBytes(
            $"{{\"email\":\"nobody@example.com\",\"password\":\"{new string('a', 8192)}\"}}");
        var content = new StreamContent(new NonSeekableStream(payload));
        content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("application/json");
        content.Headers.ContentLength = 10;

        var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/login") { Content = content };
        var traceId = StampTrace(request);

        var response = await client.SendAsync(request);

        Assert.Equal(System.Net.HttpStatusCode.RequestEntityTooLarge, response.StatusCode);

        // Filter by status rather than Assert.Single on the path: the sink is
        // class-scoped and never reset, and several other tests here reach
        // /api/v1/auth/login through the login helper, so a bare Single() fails
        // on their traffic rather than on this guarantee. Exactly one 413
        // completion is still the assertion — a re-executed /error would add a
        // second, and a mis-logged 500 would leave zero.
        var completion = CompletionFor("/api/v1/auth/login", traceId);
        Assert.Equal("413", ScalarOf(completion, "StatusCode"));
        Assert.Equal(LogEventLevel.Information, completion.Level);
        Assert.Null(completion.Exception);
    }

    // #398 review round 4 (Codex) — ThrowOnBadRequest is global, so it also makes
    // a failed TYPED QUERY PARAMETER throw a 400 BadHttpRequestException. That
    // reaches BindingFailureResponse exactly like a JSON-body failure does, and
    // the first version of this PR rendered every one of them as
    // ["body"] = ["The request body has an invalid or incorrectly formatted
    // value."] — telling the caller of a bodyless GET that its body was wrong.
    //
    // The fix keys off whether the request HAS a body at all, not off the
    // exception's message text: minimal-API's binding messages are framework
    // internals that differ per binding source and can change between versions,
    // so matching on them would be a silent trap on the next upgrade.
    [Fact]
    public async Task Query_binding_failure_does_not_blame_the_request_body()
    {
        var email = $"reqlog-query-{Guid.NewGuid():N}@test.local";
        await factory.SeedAccountWithUserAsync(email);
        var token = await factory.LoginForAccessTokenAsync(email);
        var client = factory.CreateAuthedClient(token);

        var request = new HttpRequestMessage(
            HttpMethod.Get, "/api/v1/reports/production?from=not-a-date");
        var traceId = StampTrace(request);

        var response = await client.SendAsync(request);

        Assert.Equal(System.Net.HttpStatusCode.BadRequest, response.StatusCode);
        var payload = await response.Content.ReadAsStringAsync();

        // A GET carries no body, so blaming one is simply false.
        Assert.DoesNotContain("\"body\"", payload);
        Assert.Contains("\"query\"", payload);

        // #398 review round 6 (Codex) — incidental payload bytes on a
        // query-only route must not flip the verdict. This endpoint accepts no
        // body, so its own contract decides; before the fix the byte checks
        // were OR-ed in and a non-empty body here reported `body`.
        var withBody = new HttpRequestMessage(
            HttpMethod.Get, "/api/v1/reports/production?from=not-a-date")
        {
            Content = new StringContent(
                "{}", System.Text.Encoding.UTF8, "application/json"),
        };
        var strayBody = await client.SendAsync(withBody);
        Assert.Equal(System.Net.HttpStatusCode.BadRequest, strayBody.StatusCode);
        var strayPayload = await strayBody.Content.ReadAsStringAsync();
        Assert.DoesNotContain("\"body\"", strayPayload);
        Assert.Contains("\"query\"", strayPayload);

        // And it must still be an ordinary client error in telemetry, not a 500.
        var completion = CompletionFor("/api/v1/reports/production", traceId);
        Assert.Equal("400", ScalarOf(completion, "StatusCode"));
        Assert.Equal(LogEventLevel.Information, completion.Level);
        Assert.Null(completion.Exception);
    }

    // #398 review round 5 (Codex) — the inverse of the round-4 case, and a
    // defect the round-4 fix introduced. A caller that omits a REQUIRED JSON
    // body entirely also fails binding, and carries no payload bytes — so a
    // "does the request have bytes?" test reports it as a query failure, which
    // is exactly as wrong as blaming the body was.
    //
    // The signal has to be the ENDPOINT's contract (does it accept a body?),
    // not the request's byte count.
    [Fact]
    public async Task Missing_required_body_is_reported_as_a_body_failure_not_a_query_one()
    {
        var client = factory.CreateClient();

        // Declares JSON but sends nothing. A POST with NO Content-Type at all
        // does not reach binding — the JSON-bound endpoint constrains content
        // type on the route, so it 404s exactly like the unsupported-type case
        // below. Declaring the type is what gets the request as far as the
        // binder, where the required body is then found to be absent.
        var content = new StringContent(
            string.Empty, System.Text.Encoding.UTF8, "application/json");
        var response = await client.SendAsync(
            new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/login") { Content = content });

        Assert.Equal(System.Net.HttpStatusCode.BadRequest, response.StatusCode);
        var payload = await response.Content.ReadAsStringAsync();

        Assert.Contains("\"body\"", payload);
        Assert.DoesNotContain("\"query\"", payload);
    }

    // #398 review round 3 (Codex) — the unsupported-Content-Type path, raised as
    // "binding-generated 415s inflate error telemetry". The reasoning was that
    // ThrowOnBadRequest governs the binder's OWN failures, an unsupported media
    // type is one of those, so it would throw, BindingFailureResponse would
    // rethrow it (not a 400), and Serilog would log its hardcoded 500/Error.
    //
    // Measured: no 415 is ever generated. A JSON-bound minimal-API endpoint
    // carries a content-type constraint on the ROUTE, so a form-encoded body
    // fails to match and is refused with 404 before any binder runs. There is no
    // exception, so there is nothing for the middleware to rethrow and nothing
    // for Serilog to mis-classify.
    //
    // Pinned anyway, because the guarantee is the one that matters and is easy
    // to lose: an ordinary client mistake must never reach Error level. If a
    // future change did start producing a real 415 through the binder, this goes
    // red rather than silently inflating 5xx alerts.
    [Fact]
    public async Task Unsupported_content_type_is_refused_without_error_telemetry()
    {
        var client = factory.CreateClient();

        var content = new StringContent(
            "email=nobody@example.com&password=whatever",
            System.Text.Encoding.UTF8,
            "application/x-www-form-urlencoded");

        var response = await client.SendAsync(
            new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/login") { Content = content });

        // Routing refuses it; the endpoint is never reached.
        Assert.Equal(System.Net.HttpStatusCode.NotFound, response.StatusCode);

        // The real assertion: whatever status this path produces, no completion
        // for it is logged at Error, and none carries an exception. Written
        // against the status rather than pinning 404 twice, so a future change
        // to 415 keeps proving the telemetry guarantee instead of just failing.
        var completions = CompletionEventsFor("/api/v1/auth/login")
            .Where(e => ScalarOf(e, "StatusCode") == ((int)response.StatusCode).ToString())
            .ToList();
        Assert.NotEmpty(completions);
        Assert.All(completions, e =>
        {
            Assert.Equal(LogEventLevel.Information, e.Level);
            Assert.Null(e.Exception);
        });
    }

    // #493 — the entity-scoped audit history feature's success metric: does
    // GET /api/v1/audit?entityId=... actually set EntityScopedAuditRequest on
    // the completion log (Program.cs's EnrichDiagnosticContext)? Pinned from
    // both sides — fires on a 2xx scoped read, does NOT fire on a malformed
    // entityId or an unscoped read — plus the documented, accepted
    // limitation: it also fires on a well-formed entityId that matches
    // nothing, because distinguishing that would need response-body
    // inspection this one-line enrichment deliberately doesn't do. Program.cs's
    // condition never inspects the response body, so no test here needs a
    // REAL matching entity — a fresh random Guid is enough for every case,
    // and deliberately avoids creating one through an endpoint (/flocks,
    // /egg-grades, /customers) another test in this class already asserts
    // Assert.Single(CompletionEventsFor(...)) on without a TraceId filter;
    // this class's Sink is never reset between tests.
    private async Task<HttpClient> SeedAuthedClientAsync()
    {
        var email = $"reqlog-audit-{Guid.NewGuid():N}@test.local";
        await factory.SeedAccountWithUserAsync(email);
        return factory.CreateAuthedClient(await factory.LoginForAccessTokenAsync(email));
    }

    [Fact]
    public async Task Entity_scoped_audit_read_sets_diagnostic_property()
    {
        var client = await SeedAuthedClientAsync();
        var request = new HttpRequestMessage(HttpMethod.Get, $"/api/v1/audit?entityId={Guid.NewGuid()}");
        var traceId = StampTrace(request);

        var response = await client.SendAsync(request);

        response.EnsureSuccessStatusCode();
        var completion = CompletionFor("/api/v1/audit", traceId);
        Assert.Equal("True", ScalarOf(completion, "EntityScopedAuditRequest"));
    }

    [Fact]
    public async Task Zero_match_entity_id_still_sets_diagnostic_property_KNOWN_LIMITATION()
    {
        var client = await SeedAuthedClientAsync();
        var request = new HttpRequestMessage(HttpMethod.Get, $"/api/v1/audit?entityId={Guid.NewGuid()}");
        var traceId = StampTrace(request);

        var response = await client.SendAsync(request);

        response.EnsureSuccessStatusCode();
        Assert.Equal("[]", await response.Content.ReadAsStringAsync());
        var completion = CompletionFor("/api/v1/audit", traceId);
        // The known, accepted limitation named in Program.cs's own comment —
        // pinned here so it reads as a documented wart to a future
        // maintainer, not a spec they can silently tighten or accidentally
        // widen.
        Assert.Equal("True", ScalarOf(completion, "EntityScopedAuditRequest"));
    }

    [Fact]
    public async Task Malformed_entity_id_does_not_set_diagnostic_property()
    {
        var client = await SeedAuthedClientAsync();
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/audit?entityId=not-a-guid");
        var traceId = StampTrace(request);

        var response = await client.SendAsync(request);

        // A completion event exists even for this 400: BindingFailureResponse
        // catches the Guid? binding failure and answers the request itself
        // without rethrowing, so UseSerilogRequestLogging still logs a normal
        // completion (see Binding_failure_logs_one_completion_... above) —
        // the property's absence here is a real assertion against a real
        // event, not a vacuous pass against a missing one.
        Assert.Equal(System.Net.HttpStatusCode.BadRequest, response.StatusCode);
        var completion = CompletionFor("/api/v1/audit", traceId);
        Assert.False(completion.Properties.ContainsKey("EntityScopedAuditRequest"));
    }

    // Review round 1 — the query key IS present here (`entityId=`), just with
    // an empty value, distinct from Malformed_... above (a present, non-empty,
    // unparseable value) and from Unscoped_... below (the key absent
    // entirely). An empty value fails Guid? binding the same as any other
    // unparseable string, so this is expected to behave identically to the
    // malformed case — pinned explicitly rather than left to inference.
    [Fact]
    public async Task Empty_entity_id_value_does_not_set_diagnostic_property()
    {
        var client = await SeedAuthedClientAsync();
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/audit?entityId=");
        var traceId = StampTrace(request);

        var response = await client.SendAsync(request);

        Assert.Equal(System.Net.HttpStatusCode.BadRequest, response.StatusCode);
        var completion = CompletionFor("/api/v1/audit", traceId);
        Assert.False(completion.Properties.ContainsKey("EntityScopedAuditRequest"));
    }

    [Fact]
    public async Task Unscoped_audit_read_does_not_set_diagnostic_property()
    {
        var client = await SeedAuthedClientAsync();
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/audit");
        var traceId = StampTrace(request);

        var response = await client.SendAsync(request);

        response.EnsureSuccessStatusCode();
        var completion = CompletionFor("/api/v1/audit", traceId);
        Assert.False(completion.Properties.ContainsKey("EntityScopedAuditRequest"));
    }
}

// Own collection (not "integration"): this class uses its own factory/database
// so its log tap only sees this class's traffic.
[CollectionDefinition(Name)]
public sealed class RequestLoggingCollection : ICollectionFixture<RequestLoggingFactory>
{
    public const string Name = "request-logging";
}
