using System.Text.RegularExpressions;

namespace Cluckwork.Application.Tests.Documentation;

// #417 / #1654 — repository-wide container image pin guards moved from
// SchemaDocsTests into Application.Tests so they run on every pull request
// without requiring a database container, even when integration-tests skips.
public sealed class ContainerImagePinTests
{
    private static readonly string RepoRoot = TenancyDocsFreshnessTests.RepoRoot();

    // Composed wherever this file needs the bare word as a VALUE without
    // carrying it as a literal: this file sits inside its own literal sweep,
    // and identifier composition is the documented opaque-indirection
    // boundary the sweep deliberately does not evaluate.
    private const string PgWord = "post";
    private const string GresWord = "gres";
    private const string RedWord = "red";
    private const string IsWord = "is";
    private const string RedisEndpoint = RedWord + IsWord + ":6379";
    private const string RedisMalformedEndpoint = RedisEndpoint + ",tunnel=::::";

    private const string PostgresImage =
        "postgres:18.4-trixie@sha256:3a82e1f56c8f0f5616a11103ac3d47e632c3938698946a7ad26da0df1334744a";

    private const string RedisImage =
        "redis:7.4-alpine@sha256:e7723ff73d963f5cc6d9c4643ea3d989527a402a319239054e9472a7fb9219a2";

    // Marks lines that are the BODY of a YAML block scalar (|/> values, e.g.
    // run: steps' shell/jq text): a body line is indented deeper than the
    // scalar's key and is embedded text, not YAML structure. Blank lines
    // inside the body stay masked; the first non-blank line at or above the
    // key's indent ends the scalar.
    private static bool[] BlockScalarBodyMask(string[] lines)
    {
        var mask = new bool[lines.Length];
        var scalarKeyIndent = -1;
        // The scalar boundary is the KEY's column, not the line's leading
        // whitespace: for a sequence item (`- run: |`), sibling keys of the
        // same item sit past the dash, so measuring from the dash would
        // swallow them into the body. The prefix group spans indentation
        // plus any dash markers.
        var opener = new Regex(@"^(?<prefix>[ \t]*(?:-[ \t]+)*)[^#\s][^\r\n]*:[ \t]*[|>][+-]?[0-9]*[ \t]*(?:#[^\r\n]*)?\r?$");
        for (var i = 0; i < lines.Length; i++)
        {
            var line = lines[i];
            var trimmed = line.TrimStart(' ', '\t');
            var indent = line.Length - trimmed.Length;
            if (scalarKeyIndent >= 0)
            {
                if (trimmed.TrimEnd('\r').Length == 0) { mask[i] = true; continue; }
                if (indent > scalarKeyIndent) { mask[i] = true; continue; }
                scalarKeyIndent = -1;
            }
            var m = opener.Match(line);
            if (m.Success) scalarKeyIndent = m.Groups["prefix"].Length;
        }
        return mask;
    }

    // Every copy of the postgres image pin — test factories, CI, compose
    // stacks, and the schema-docs generator — must be the SAME digest-pinned
    // string. Before #417 this was enforced by code comments only; a drifted
    // copy means docs generated (or tests run) against a different Postgres
    // than production-like stacks use.
    [Fact]
    public void PostgresImagePin_IsOneIdenticalStringAcrossEveryTrackedFile()
    {
        var barePostgresLiteralAllowList = new Dictionary<string, (string Value, int Count)[]>
        {
            // URI scheme names accepted by the connection-string normalizer —
            // a scheme, not an image reference.
            ["src/Cluckwork.Infrastructure/Providers/Postgres/PostgresConnectionString.cs"] = [(PgWord + GresWord, 1)],
            // #318 test asserting the retired predictable-credentials fallback
            // is NAMED in the failure message — error-text fixture, not an
            // image reference.
            ["tests/Cluckwork.Api.IntegrationTests/AppDbContextDesignTimeFactoryTests.cs"] = [(PgWord + GresWord + "/" + PgWord + GresWord, 1)],
            // Aspire names the resource separately from the immutable full
            // reference so its version-aware PostgreSQL volume helper can
            // consume the reviewed tag before the later SHA assignment clears it.
            ["src/Cluckwork.AppHost/Program.cs"] = [(PgWord + GresWord, 1)],
            // The AppHost model asserts Aspire's normalized image component
            // independently of the production full-reference constant. Two of
            // the seven are the resource name passed to GetResource by the
            // LocalPorts tests (#590), not image references.
            ["tests/Cluckwork.AppHost.Tests/AppHostModelTests.cs"] =
                [(PgWord + GresWord, 7), ("library/" + PgWord + GresWord, 1),
                    // The AppHost test composes the pin from ContainerImages' own tag and
                    // digest constants to assert they agree with the full reference.
                    (PgWord + GresWord + ":{ContainerImages.PostgresTag}@sha256:{ContainerImages.PostgresSha256}", 1)],
        };

        AssertImagePinIsOneIdenticalStringAcrossEveryTrackedFile(
            repository: PgWord + GresWord,
            canonicalReference: PostgresImage,
            bareLiteralAllowList: barePostgresLiteralAllowList,
            runtimeEndpointAllowList: new Dictionary<string, (string Value, int Count)[]>(),
            imageVariableAliases: ["pg"]);
    }

    [Fact]
    public void RedisImagePin_IsOneIdenticalStringAcrossEveryTrackedFile()
    {
        var bareRedisLiteralAllowList = new Dictionary<string, (string Value, int Count)[]>
        {
            ["src/Cluckwork.AppHost/Program.cs"] = [(RedWord + IsWord, 1)],
            // Two of the nine come from the LocalPorts tests (#590): the
            // resource name passed to GetResource, and the endpoint's UriScheme
            // in an expectation record. Neither is an image reference.
            ["tests/Cluckwork.AppHost.Tests/AppHostModelTests.cs"] =
                [(RedWord + IsWord, 9), ("library/" + RedWord + IsWord, 1),
                    (RedWord + IsWord + ":{ContainerImages.RedisTag}@sha256:{ContainerImages.RedisSha256}", 1)],
        };

        var runtimeRedisEndpointAllowList = new Dictionary<string, (string Value, int Count)[]>
        {
            ["deploy/docker-compose.yml"] = [(RedisEndpoint, 1)],
            ["tests/Cluckwork.Api.IntegrationTests/SharedState/SharedStateRegistrationTests.cs"] =
                [(RedisEndpoint, 2), (RedisMalformedEndpoint, 2)],
            ["tools/simulation/bootstrap.sh"] = [(RedisEndpoint, 1)],
            ["tools/simulation/verify-harness.sh"] = [(RedisEndpoint, 1)],
        };

        AssertImagePinIsOneIdenticalStringAcrossEveryTrackedFile(
            repository: RedWord + IsWord,
            canonicalReference: RedisImage,
            bareLiteralAllowList: bareRedisLiteralAllowList,
            runtimeEndpointAllowList: runtimeRedisEndpointAllowList,
            imageVariableAliases: []);
    }

    private static void AssertImagePinIsOneIdenticalStringAcrossEveryTrackedFile(
        string repository,
        string canonicalReference,
        IReadOnlyDictionary<string, (string Value, int Count)[]> bareLiteralAllowList,
        IReadOnlyDictionary<string, (string Value, int Count)[]> runtimeEndpointAllowList,
        IReadOnlyList<string> imageVariableAliases)
    {
        // Discover, THEN validate: a pattern that only matched digest-pinned
        // strings would let a new latest-tagged (or otherwise unpinned) image
        // reference escape the sweep entirely. This candidate pattern matches
        // any repository image reference — pinned or not — and every match
        // must equal the canonical pin. `(?!//)` keeps connection URIs out of
        // scope.
        // (Written to avoid containing a matching literal itself — this file
        // is inside its own sweep.)
        var escapedRepository = Regex.Escape(repository);
        var candidatePattern = new Regex(escapedRepository + @":(?!//)[A-Za-z0-9][A-Za-z0-9._-]*(?:@sha256:[0-9a-f]{64})?");
        // A reference with NO tag at all is valid and floats to latest — it has
        // no colon for the pattern above to see, so it needs its own
        // detector, scoped to the two syntaxes where a bare name is a live
        // image reference rather than prose.
        // Namespaced/registry-qualified forms float to latest exactly the
        // same way, so the optional prefix segments are part of the detector.
        // YAML allows the image key itself to be quoted or to carry space
        // before the colon — every image-key pattern shares this spelling.
        const string ImageKey = @"[""']?image[""']?[ \t]*:";
        // COPY --from= consumes an external image when the name isn't a
        // build stage — a third syntax where a bare name is a live reference.
        var untaggedPattern = new Regex(@"(?im)^\s*(?:" + ImageKey + @"\s*|FROM\s+)[""']?(?:[a-z0-9.-]+(?::\d+)?/)*" + escapedRepository + @"[""']?(?=\s|$)");
        // COPY --from= UNANCHORED (like the mount rules): a continued COPY
        // puts --from= on a line that no longer starts with COPY, and the
        // token is unambiguous wherever it appears.
        var copyFromPattern = new Regex(@"(?im)--from=[""']?(?:[a-z0-9.-]+(?::\d+)?/)*" + escapedRepository + @"[""']?(?=\s|$)");
        // Compose additional_contexts may back a build context with an image
        // via the docker-image:// scheme — a bare name there floats to
        // latest like any untagged reference.
        var dockerImageContextPattern = new Regex(
            @"(?im)docker-image://[""']?(?:[a-z0-9.-]+(?::\d+)?/)*" + escapedRepository + @"[""']?(?=[,\s""'}\]]|$)");
        // An interpolated docker-image:// reference is never a reviewable
        // pin, whatever the variable's name — same name-blind refusal as a
        // variable FROM image (a scheme-prefixed value is always an image).
        var dockerImageVarPattern = new Regex(@"(?im)docker-image://[^\s""',}\]]*\$");
        // A repository-reference-shaped C# string literal (a Testcontainers
        // image constant, e.g.) must BE the canonical pin — a bare literal
        // floats to latest with no colon for the global
        // candidate to see.
        // Scoped to IMAGE-CONSUMING expressions — an *Image* assignment, a
        // *Builder("...") construction, or WithImage("...") — because the
        // bare word is ALSO a legitimate scheme name, username, and database
        // name in C# sources (connection-string scheme handling and
        // design-time DSN fixtures surfaced as baseline false
        // positives when the sweep ran anchor-free). An image reference fed
        // through any other expression is opaque indirection, same boundary
        // as variable names.
        // Ordinary, verbatim (@\"...\"), raw, and interpolated literal
        // syntaxes all count. Raw strings permit ANY delimiter of three or
        // more quotes, and interpolation stacks any number of $ signs
        // ($$\"\"\"...\"\"\"), so the prefix is an unbounded [$@] run and
        // the opening quote run is captured unbounded and matched at the
        // close — never a hand-capped length. A multiline raw literal strips
        // the closing delimiter's indentation, so a value written across
        // lines still evaluates to the bare reference — whitespace (incl.
        // newlines) around the reference is skipped on both sides, and the
        // tag class excludes whitespace so trailing indentation never folds
        // into the captured value.
        var csharpImageLiteralPattern = new Regex(
            @"(?:Image\w*\s*=\s*|Builder\s*\(\s*(?:\w+\s*:\s*)?|WithImage\s*\(\s*(?:\w+\s*:\s*)?)[$@]*(?<q>""+)\s*(?<img>(?:[a-z0-9.-]+(?::\d+)?/)*" + escapedRepository + @"(?::[^""@\s]+)?(?:@sha256:[0-9a-f]{64})?)\s*\k<q>");
        // The expression-anchored patterns above can be defeated by syntactic
        // wrappers — extra parentheses, casts, named-argument trivia — and
        // the wrapper vocabulary is unbounded. So image-shaped literals get a
        // CONTEXT-FREE rule: EVERY C# string literal, wherever it sits, has
        // its evaluated value checked (ordinary literals are escape-decoded
        // first), and a value shaped as this repository but not the canonical
        // pin is refused unless that exact (file, value) pair is in the
        // reviewed allow-list below. Walk everything, exclude deliberately —
        // never enumerate consuming expressions. The expression-anchored
        // sweeps stay as defense in depth (they catch multiline raw forms
        // this single-line scan cannot).
        var csharpAnyOrdinaryLiteralPattern = new Regex(
            @"(?<pfx>[$@]*)(?<q>""+)(?<body>(?:[^""\\\r\n]|\\.)*)\k<q>");
        var csharpRawMultilinePattern = new Regex(
            @"(?<q>""{3,})(?<body>[\s\S]*?)\k<q>");
        var decodedImageShapePattern = new Regex(
            @"^(?:[a-z0-9.-]+(?::\d+)?/)*" + escapedRepository + @"(?::[^@\s""]+)?(?:@sha256:[0-9a-f]{64})?$");
        // An interpolation hole after the repository (or after its tag) supplies the rest of
        // the reference at runtime, so no static text ever reads as an image and the
        // value-based sweep below cannot see it; the SHAPE is refused instead. Earlier holes
        // are stood in by a registry-shaped placeholder so `{registry}/postgres:{tag}` counts.
        var interpolationHolePattern = new Regex(@"(?<!\{)\{(?!\{)[^{}]*\}");
        var interpolatedTagPattern = new Regex(
            @"(?:^|[^A-Za-z0-9._/-])(?:[a-z0-9.-]+(?::\d+)?/)*" + escapedRepository + @"(?::(?!//)[^\s""{}]*)?$");
        // A bare repository word can ALSO be a legitimate scheme name,
        // database name, or username. Each entry in the supplied allow-list
        // is a reviewed non-image use of a repository-shaped literal, pinned
        // to an EXACT occurrence count —
        // an allowance for one reviewed occurrence must not silently extend
        // to a second one added later, and a stale entry (count drops) must
        // fail too. Keyed by repo-relative path + exact evaluated value.
        var allowSeen = new Dictionary<(string File, string Value), int>();
        // BuildKit RUN mounts pull an external image when from= names no
        // build stage or context — a fourth bare-reference syntax.
        // NOT anchored to RUN: a continued instruction puts later mount
        // options on lines that no longer start with RUN, and a --mount=
        // token is unambiguous wherever it appears.
        // from may be the FIRST option (type defaults to bind), so the
        // preceding-option prefix is optional.
        var runMountFromPattern = new Regex(
            @"(?im)--mount=(?:[^\s]*[,=])?from=[""']?(?:[a-z0-9.-]+(?::\d+)?/)*" + escapedRepository + @"[""']?(?=[,\s""']|$)");
        // A mount option token cut by a line continuation defers its option
        // text (including a possible from=) past the line — refused as a
        // shape. A COMPLETE option followed by space-then-continuation is
        // ordinary multi-line RUN formatting and stays legitimate: the
        // refusal fires only when the continuation char ABUTS the token.
        // Terminal form (rounds 60/63/64 each found a narrower splice): in a
        // Dockerfile, a continuation character ABUTTING any token splices
        // the next physical line into that token — option names as much as
        // option values — so token-abutting continuations are refused
        // wholesale. Ordinary formatting puts a space before the
        // continuation and stays legitimate. Scoped to Dockerfile-named
        // files: backslash-abutting line ends are legit syntax in shell and
        // C# sources.
        var runMountContinuedPattern = new Regex(
            @"(?im)[^\s\\`][\\`][ \t]*\r?$");
        // Digest-only pull grammar (NAME@DIGEST, no tag): immutable but not
        // the canonical reference — and tagless, so neither pattern above
        // sees it (no colon for the first, an @ failing the second's
        // end-of-token lookahead).
        var digestOnlyPattern = new Regex(escapedRepository + @"@sha256:[0-9a-f]{64}");
        // A compose-interpolated tag (a dollar-brace variable where the tag
        // belongs) resolves at runtime to whatever the operator's env says —
        // by definition not a reviewable pin, and invisible to all three
        // detectors above (the candidate pattern requires an alphanumeric
        // after the colon). Comment deliberately avoids spelling the literal
        // — this file is inside its own sweep. The pattern source is composed
        // from the class consts for the same reason: the context-free scan
        // below reads every literal AND folds literal + literal chains in
        // this file too, and a folded source text that is repository-shaped
        // would self-match. (The remaining literal sub-chain folds to a
        // colon-led fragment, which is not image-shaped.)
        var interpolatedPattern = new Regex(escapedRepository + ":" + @"\$\{?[A-Za-z_][A-Za-z0-9_:-]*\}?");
        // ALLOW-LIST, not marker enumeration: rounds 10-16 of review each
        // produced one more YAML syntax that defers or indirects an image
        // value (block scalars, comments, anchors, explicit tags...). The
        // rule is now inverted — an image key's value must BE a plain
        // same-line literal in image-reference shape; any other value is
        // refused sight unseen, whatever mechanism it uses. A bare/comment-
        // only value needs one lookahead, because `image:` is also how a
        // MAPPING named image opens (ci.yml's job id): a mapping's next
        // line is another key, a deferred value's next line is a scalar.
        // FROM lines get the same treatment: a backslash continuation or a
        // repository-naming interpolated value is refused. The remaining
        // boundary is unchanged: a variable whose name does not identify
        // the repository is opaque indirection no text scan can close.
        // Node properties (a tag or anchor) and sequence dashes may precede
        // the key itself — a tagged plain key still resolves to `image`.
        var imageKeyLinePattern = new Regex(@"^[ \t]*(?:-[ \t]+)*(?:[&!][^\s]+[ \t]+)*" + ImageKey + @"[ \t]*(?<value>[^\r\n]*?)[ \t]*\r?$",
            RegexOptions.IgnoreCase);
        var literalImageValuePattern = new Regex(@"^[""']?[A-Za-z0-9][A-Za-z0-9._:@/-]*[""']?(?:[ \t]+#[^\r\n]*)?$");
        // Deliberate exception: a GitHub Actions expression carrying a PRIOR
        // JOB'S output (steps./needs.) is workflow-internal dataflow — the
        // #351 promotion flow requires exactly this shape (the digest comes
        // from CI's own run artifact, never a declared pin). Operator-
        // settable expression roots (env., vars., inputs.) are NOT excepted.
        // Exactly ONE direct output reference, no operators: an expression
        // like `steps.x.outputs.image || vars.Y` must not ride in on the
        // steps. prefix — a fallback is an operator-settable escape hatch.
        var workflowOutputPattern = new Regex(@"^\$\{\{\s*(?:steps|needs)\.[A-Za-z0-9_-]+\.outputs\.[A-Za-z0-9_-]+\s*\}\}$");
        // Flow-style mappings put the image key mid-line where the
        // line-anchored rule can't see it — refused wholesale in YAML files
        // (declare the image as a block mapping key). The brace must be a
        // YAML VALUE (preceded by `key:` or a sequence dash on the line):
        // that keeps shell-embedded brace text inside run: blocks — e.g.
        // release-please.yml's jq program building the #351 image.json —
        // out of scope, since it opens behind a quote, not a YAML key.
        // Scoped by extension: brace objects in JSON/JS are not compose.
        // The image key may sit past NESTED braces inside the flow mapping,
        // so everything on the line after the value-position brace is in
        // scope — not just up to the first closing brace.
        // YAML node properties (an &anchor or !tag) may sit between the
        // value-position colon and the opening brace — they are part of the
        // same flow-mapping shape.
        // Value-position flow mappings are refused ENTIRELY, except the
        // empty `{}` idiom (permissions: {}, batch: {}) — an empty mapping
        // can hide nothing. Rounds 17-21 each defeated a narrower flow rule
        // (nesting, anchors, continuations, quoted braces); total refusal
        // ends the analysis: no brace counting, no quote awareness, no
        // multi-line joining, nothing left to hide an image key in. The
        // value-position anchor keeps shell-embedded brace text — the
        // release-please.yml jq program — out of scope, as before.
        // Node properties may precede the OUTER key as well as the brace
        // (&anchor key: { ... }).
        // The outer key may be a QUOTED scalar containing whitespace — the
        // quoted alternatives consume it with escape awareness.
        var flowMappingPattern = new Regex(
            @"^[ \t]*(?:-[ \t]+)*(?:[&!][^\s]+[ \t]+)*(?:-[ \t]+|(?:[A-Za-z0-9_.""'-]+|""(?:[^""\\]|\\.)*""|'(?:[^']|'')*')[ \t]*:[ \t]*)(?:[&!][^\s{]+[ \t]+)*\{(?!\}[ \t]*(?:#[^\r\n]*)?\r?$)");
        // A document that is ITSELF a flow mapping — optionally indented,
        // optionally behind a --- document marker. Distinguishing this from
        // the shell/jq JSON embedded in run: block scalars is NOT a text-
        // shape question (both are indented brace lines), so every YAML line
        // rule runs behind a block-scalar mask: lines inside a |/> body are
        // embedded text and skipped; everything else is YAML structure.
        var rootFlowPattern = new Regex(
            @"^[ \t]*(?:---[ \t]+)?(?:[&!][^\s{]+[ \t]+)*\{(?!\}[ \t]*(?:#[^\r\n]*)?\r?$)");
        // A double-quoted mapping key carrying escape sequences can resolve
        // to ANY key ("image" is image) — refusing to decode is the
        // point: a key that needs escapes is not reviewable as text, so the
        // shape itself is rejected, whatever it decodes to.
        var escapedKeyPattern = new Regex(@"^[ \t]*(?:-[ \t]+)*(?:[&!][^\s""]+[ \t]+)*""[^""\r\n]*\\[^""\r\n]*""[ \t]*:");
        var fromLinePattern = new Regex(@"(?im)^[ \t]*FROM[ \t][^\r\n]*");
        // A bare (untagged) repository reference hiding in an ARG default
        // floats to latest when the ARG parameterizes FROM.
        var argRepositoryDefaultPattern = new Regex(
            @"(?im)^[ \t]*ARG[ \t]+[A-Za-z_][A-Za-z0-9_]*=[""']?(?:[a-z0-9.-]+(?::\d+)?/)*" + escapedRepository + @"[""']?(?=\s|$)");
        // A FROM whose image is entirely a variable is never reviewable —
        // whatever the variable's name, its value comes from ARG/build args.
        // (FROM context is narrow enough that this needs no name heuristic,
        // unlike compose values.)
        // FROM options (--platform=...) may precede the image token, and a
        // variable may expand ANYWHERE within it (registry/${VAR} as much as
        // ${VAR} alone) — any dollar in the image token refuses the line.
        var fromVariablePattern = new Regex(@"(?im)^[ \t]*FROM[ \t]+(?:--[A-Za-z0-9-]+=[^\s]+[ \t]+)*[^\s]*\$");
        // A repository can have a reviewed short form in a Docker ARG name
        // (for example, `pg_`); make those aliases an explicit fact argument
        // rather than smuggling one repository's convention into the generic
        // walker. Only the two original variable-name boundaries are allowed.
        var repositoryNamePattern = new Regex(
            string.Join("|", new[] { escapedRepository }
                .Concat(imageVariableAliases.Select(alias =>
                    "(?:_" + Regex.Escape(alias) + "_?|" + Regex.Escape(alias) + "_)"))),
            RegexOptions.IgnoreCase);
        var mappingKeyPattern = new Regex(@"^[ \t]*[A-Za-z0-9_.-]+:([ \t]|\r?$)");
        var hits = new Dictionary<string, List<string>>();
        var runtimeEndpointSeen = new Dictionary<(string File, string Value), int>();

        foreach (var relative in TenancyDocsFreshnessTests.TrackedFiles(RepoRoot))
        {
            var path = Path.Combine(RepoRoot, relative);
            if (!File.Exists(path)) continue;
            var info = new FileInfo(path);
            if (info.Length > 5_000_000) continue; // binary-ish blobs are not config
            string text;
            try { text = File.ReadAllText(path); }
            catch (IOException) { continue; }
            foreach (Match m in candidatePattern.Matches(text))
            {
                if (runtimeEndpointAllowList.TryGetValue(relative, out var allowedEndpoints)
                    && allowedEndpoints.Any(a => a.Value == m.Value))
                {
                    runtimeEndpointSeen[(relative, m.Value)] =
                        runtimeEndpointSeen.GetValueOrDefault((relative, m.Value)) + 1;
                    continue;
                }
                if (!hits.TryGetValue(m.Value, out var files))
                    hits[m.Value] = files = [];
                files.Add(relative);
            }
            foreach (Match m in untaggedPattern.Matches(text))
            {
                var key = $"{repository} (untagged — floats to latest)";
                if (!hits.TryGetValue(key, out var files))
                    hits[key] = files = [];
                files.Add(relative);
            }
            foreach (Match m in copyFromPattern.Matches(text))
            {
                var key = $"{repository} (untagged, in a --from= — floats to latest)";
                if (!hits.TryGetValue(key, out var files))
                    hits[key] = files = [];
                files.Add(relative);
            }
            foreach (Match m in dockerImageContextPattern.Matches(text))
            {
                var key = $"{repository} (untagged, in a docker-image:// context — floats to latest)";
                if (!hits.TryGetValue(key, out var files))
                    hits[key] = files = [];
                files.Add(relative);
            }
            foreach (Match m in dockerImageVarPattern.Matches(text))
            {
                if (!hits.TryGetValue("docker-image:// context via variable — not a reviewable pin", out var files))
                    hits["docker-image:// context via variable — not a reviewable pin"] = files = [];
                files.Add(relative);
            }
            foreach (Match m in runMountFromPattern.Matches(text))
            {
                var key = $"{repository} (untagged, in a RUN mount from= — floats to latest)";
                if (!hits.TryGetValue(key, out var files))
                    hits[key] = files = [];
                files.Add(relative);
            }
            if (relative.EndsWith(".cs", StringComparison.OrdinalIgnoreCase))
            {
                // Comments are lexed away BEFORE any literal detection
                // (round 81): a quoted decoy inside comment trivia would
                // otherwise become a phantom token that splits a folded
                // chain. Blanking preserves offsets, so gap slicing below
                // stays valid; every C#-specific detector runs on the
                // blanked text.
                var codeText = BlankCSharpComments(text);
                foreach (Match m in csharpImageLiteralPattern.Matches(codeText))
                {
                    var val = m.Groups["img"].Value;
                    if (val == canonicalReference) continue;
                    var key = $"\"{val}\" ({repository}-shaped C# string literal — not the canonical pin)";
                    if (!hits.TryGetValue(key, out var files))
                        hits[key] = files = [];
                    files.Add(relative);
                }
                // Every literal in the file becomes a positioned token, then
                // CONSECUTIVE tokens separated only by `+` fold into one
                // compile-time value — two adjacent word-fragment literals
                // joined by plus ARE the bare image name at runtime and must
                // be judged as the folded whole, not as innocuous fragments.
                // Identifier composition (a const ref in the chain) breaks
                // the fold: a regex scan cannot resolve names, so that stays
                // the documented opaque-indirection boundary.
                var tokens = new List<(int Start, int End, string Value, bool HadEscape)>();
                foreach (Match m in csharpAnyOrdinaryLiteralPattern.Matches(codeText))
                {
                    var escapesApply = !m.Groups["pfx"].Value.Contains('@') && m.Groups["q"].Value.Length == 1;
                    var body = m.Groups["body"].Value;
                    var value = escapesApply ? DecodeCSharpEscapes(body) : body;
                    tokens.Add((m.Index, m.Index + m.Length, value, escapesApply && body.Contains('\\')));
                    if (!m.Groups["pfx"].Value.Contains('$')) continue;
                    foreach (Match hole in interpolationHolePattern.Matches(value))
                    {
                        var staticPrefix = interpolationHolePattern.Replace(value[..hole.Index], "x");
                        if (!interpolatedTagPattern.IsMatch(staticPrefix)) continue;
                        if (bareLiteralAllowList.TryGetValue(relative, out var allowedInterpolations)
                            && allowedInterpolations.Any(a => a.Value == body))
                        {
                            allowSeen[(relative, body)] = allowSeen.GetValueOrDefault((relative, body)) + 1;
                            break;
                        }
                        var interpolatedMsg = $"\"{body}\" (interpolated {repository} reference whose tag is supplied at runtime — write the reference as one contiguous pinned literal)";
                        if (!hits.TryGetValue(interpolatedMsg, out var interpolatedFiles))
                            hits[interpolatedMsg] = interpolatedFiles = [];
                        interpolatedFiles.Add(relative);
                        break;
                    }
                }
                foreach (Match m in csharpRawMultilinePattern.Matches(codeText))
                {
                    // Single-line raw literals are already captured above
                    // (the backreferenced quote-run pattern handles any
                    // delimiter length); only multiline bodies are new.
                    if (tokens.Any(t => t.Start <= m.Index && m.Index < t.End)) continue;
                    tokens.Add((m.Index, m.Index + m.Length, m.Groups["body"].Value.Trim(), false));
                }
                tokens.Sort((a, b) => a.Start.CompareTo(b.Start));
                // The gap between chained tokens is `+` surrounded by
                // value-preserving wrappers: trivia (comments were blanked
                // to spaces above, but trivia is skipped regardless),
                // closing parens of a wrapped previous fragment before the
                // plus, and — after the plus — grouping parens, unary
                // operators, and CAST-shaped parens (the same structural
                // recognizer the interpolation scanner uses), so
                // `+ (string)` before the next fragment still folds. This
                // stays DELIBERATELY conservative: some non-constant
                // expressions match the same gap shape (a call result
                // concatenated with a literal), and folding those can only
                // ADD a refusal, never open a hole; a bare identifier in
                // the gap still breaks the fold.
                static bool IsPlusGap(string t, int start, int end, ref bool staticConditional)
                {
                    // The connector between fragments may be `+` or the
                    // null-coalescing `??` — a LITERAL left operand is never
                    // null, so `lit ?? x` is the left literal and the folded
                    // concat stays exact whenever the right side is the
                    // empty string (the evasion shape); a non-empty right
                    // side folds inexactly and can only add a refusal.
                    // A single `?` (ternary, conditional access) never
                    // matches the two-char check.
                    static bool TryConnector(string t, ref int p, int end)
                    {
                        if (p < end && t[p] == '+') { p = SkipTrivia(t, p + 1); return true; }
                        if (p + 1 < end && t[p] == '?' && t[p + 1] == '?') { p = SkipTrivia(t, p + 2); return true; }
                        return false;
                    }
                    var p = SkipTrivia(t, start);
                    // Before the connector: closing parens of a wrapped
                    // previous fragment, and the postfix null-forgiving
                    // operator — both value-preserving. Consuming `!` cannot
                    // mistake an inequality for a chain: after it the very
                    // next token must still be a connector, and `!=` fails
                    // that.
                    while (p < end && (t[p] == ')' || t[p] == '!')) p = SkipTrivia(t, p + 1);
                    if (!TryConnector(t, ref p, end)) return false;
                    while (p < end)
                    {
                        if (t[p] == '(')
                        {
                            var castEnd = TryConsumeTypeParen(t, p);
                            if (castEnd > 0 && castEnd <= end) { p = SkipTrivia(t, castEnd); continue; }
                            p = SkipTrivia(t, p + 1);
                            continue;
                        }
                        if (t[p] is '-' or '+' or '~' or '!') { p = SkipTrivia(t, p + 1); continue; }
                        // A CONSTANT conditional — a literal true/false
                        // followed by ternary `?` — selects a branch at
                        // compile time, which the fold cannot represent (it
                        // would concatenate BOTH branch literals). Flagged
                        // for outright refusal rather than folded. A bare
                        // true/false operand without `?` stays the round-103
                        // non-consumed case (fold breaks, no refusal), and a
                        // runtime condition is identifier-led and never
                        // reaches here.
                        if (p + 4 <= end && t.Substring(p, 4) == "true"
                            && (p + 4 == end || !(char.IsLetterOrDigit(t[p + 4]) || t[p + 4] == '_')))
                        {
                            var q = SkipTrivia(t, p + 4);
                            if (q < end && t[q] == '?' && (q + 1 >= end || t[q + 1] != '?')) staticConditional = true;
                            return false;
                        }
                        if (p + 5 <= end && t.Substring(p, 5) == "false"
                            && (p + 5 == end || !(char.IsLetterOrDigit(t[p + 5]) || t[p + 5] == '_')))
                        {
                            var q = SkipTrivia(t, p + 5);
                            if (q < end && t[q] == '?' && (q + 1 >= end || t[q + 1] != '?')) staticConditional = true;
                            return false;
                        }
                        // A bare null OPERAND between pluses contributes an
                        // empty string, so consuming it keeps the fold
                        // exact. Word-bounded: an identifier merely starting
                        // with these letters breaks the fold as usual. It
                        // must be followed (past postfix wrappers) by
                        // another plus — null cannot abut the next literal.
                        // true/false are deliberately NOT consumed: they ADD
                        // text, so folding across them would misstate the
                        // value.
                        if (p + 4 <= end && t.Substring(p, 4) == "null"
                            && (p + 4 == end || !(char.IsLetterOrDigit(t[p + 4]) || t[p + 4] == '_')))
                        {
                            p = SkipTrivia(t, p + 4);
                            while (p < end && (t[p] == ')' || t[p] == '!')) p = SkipTrivia(t, p + 1);
                            if (TryConnector(t, ref p, end)) continue;
                            return false;
                        }
                        // default(T) likewise: for any reference type it IS
                        // null and contributes nothing, which is the actual
                        // evasion — and a text scan cannot tell reference
                        // from value types, so ALL default(T) operands are
                        // consumed as empty. Deliberately conservative: a
                        // value-type default in a fragment chain folds
                        // inexactly and may refuse absurd-but-harmless code
                        // (same fail-closed stance as the cast/subtraction
                        // ambiguity). Untyped `default` cannot compile in a
                        // concatenation, so the paren form is required.
                        if (p + 7 <= end && t.Substring(p, 7) == "default"
                            && (p + 7 == end || !(char.IsLetterOrDigit(t[p + 7]) || t[p + 7] == '_')))
                        {
                            var d = SkipTrivia(t, p + 7);
                            if (d < end && t[d] == '(')
                            {
                                var de = TryConsumeTypeParen(t, d);
                                if (de > 0 && de <= end)
                                {
                                    p = SkipTrivia(t, de);
                                    while (p < end && (t[p] == ')' || t[p] == '!')) p = SkipTrivia(t, p + 1);
                                    if (TryConnector(t, ref p, end)) continue;
                                }
                            }
                            return false;
                        }
                        return false;
                    }
                    return true;
                }
                var sawStaticConditional = false;
                for (var i = 0; i < tokens.Count;)
                {
                    var j = i;
                    while (j + 1 < tokens.Count && IsPlusGap(codeText, tokens[j].End, tokens[j + 1].Start, ref sawStaticConditional))
                        j++;
                    var folded = string.Concat(tokens.Skip(i).Take(j - i + 1).Select(t => t.Value));
                    var isChain = j > i;
                    var hadEscape = tokens.Skip(i).Take(j - i + 1).Any(t => t.HadEscape);
                    i = j + 1;
                    if (runtimeEndpointAllowList.TryGetValue(relative, out var allowedEndpoints)
                        && allowedEndpoints.Any(a => a.Value == folded))
                    {
                        runtimeEndpointSeen[(relative, folded)] =
                            runtimeEndpointSeen.GetValueOrDefault((relative, folded)) + 1;
                        continue;
                    }
                    if (!decodedImageShapePattern.IsMatch(folded)) continue;
                    if (!isChain && folded == canonicalReference) continue;
                    string msg;
                    if (isChain)
                    {
                        // A chain folding to the CANONICAL pin is refused
                        // too: the pin must be one contiguous reviewable
                        // string everywhere.
                        msg = $"\"{folded}\" (composed C# literal chain evaluating to a {repository}-shaped value — write the reference as one contiguous literal)";
                    }
                    else if (hadEscape)
                    {
                        msg = $"escape-disguised {repository} reference (an ordinary C# literal whose DECODED value is image-shaped) — write the reference unescaped";
                    }
                    else
                    {
                        if (bareLiteralAllowList.TryGetValue(relative, out var allowed)
                            && allowed.Any(a => a.Value == folded))
                        {
                            allowSeen[(relative, folded)] = allowSeen.GetValueOrDefault((relative, folded)) + 1;
                            continue;
                        }
                        msg = $"\"{folded}\" ({repository}-shaped C# literal outside the canonical pin — pin it, or add a reviewed allow-list entry if it is not an image reference)";
                    }
                    if (!hits.TryGetValue(msg, out var files))
                        hits[msg] = files = [];
                    files.Add(relative);
                }
                if (sawStaticConditional)
                {
                    const string condMsg = "constant-conditional fragment selection in a literal chain (a literal true/false condition picks a branch at compile time) — evaluate it by hand and write the value contiguously";
                    if (!hits.TryGetValue(condMsg, out var files))
                        hits[condMsg] = files = [];
                    files.Add(relative);
                }
                if (HasStaticallyComposedInterpolation(codeText))
                {
                    const string interpMsg = "interpolated string composing a static atom in a hole (a nested string, char, or numeric literal, or a constant keyword) — the evaluated value never appears contiguously in the source; write it as one literal or compose via named constants";
                    if (!hits.TryGetValue(interpMsg, out var files))
                        hits[interpMsg] = files = [];
                    files.Add(relative);
                }
            }
            if (relative.Contains("Dockerfile", StringComparison.OrdinalIgnoreCase))
            {
                foreach (Match m in runMountContinuedPattern.Matches(text))
                {
                    if (!hits.TryGetValue("token-abutting continuation — not reviewable", out var files))
                        hits["token-abutting continuation — not reviewable"] = files = [];
                    files.Add(relative);
                }
            }
            foreach (Match m in digestOnlyPattern.Matches(text))
            {
                if (!hits.TryGetValue(m.Value, out var files))
                    hits[m.Value] = files = [];
                files.Add(relative);
            }
            foreach (Match m in interpolatedPattern.Matches(text))
            {
                if (!hits.TryGetValue($"{m.Value} (interpolated — not a reviewable pin)", out var files))
                    hits[$"{m.Value} (interpolated — not a reviewable pin)"] = files = [];
                files.Add(relative);
            }
            void AddHit(string key)
            {
                if (!hits.TryGetValue(key, out var files)) hits[key] = files = [];
                files.Add(relative);
            }

            foreach (Match m in fromLinePattern.Matches(text))
            {
                var line = m.Value;
                // Either continuation character: backslash by default, or
                // backtick under the `escape` directive. No legitimate FROM
                // ends with either, so both are refused without parsing the
                // directive itself.
                if (line.TrimEnd().EndsWith('\\') || line.TrimEnd().EndsWith('`'))
                    AddHit($"{line.Trim()} (FROM continued past the line — not a reviewable pin)");
                else if (line.Contains('$') && repositoryNamePattern.IsMatch(line))
                    AddHit($"{line.Trim()} (interpolated image line — not a reviewable pin)");
            }
            foreach (Match m in argRepositoryDefaultPattern.Matches(text))
                AddHit($"{m.Value.Trim()} (untagged {repository} in an ARG default — floats to latest)");
            foreach (Match m in fromVariablePattern.Matches(text))
                AddHit($"{m.Value.Trim()}... (FROM via variable — not a reviewable pin)");

            var textLines = text.Split('\n');
            var isYaml = relative.EndsWith(".yml", StringComparison.OrdinalIgnoreCase)
                || relative.EndsWith(".yaml", StringComparison.OrdinalIgnoreCase);
            var embedded = isYaml ? BlockScalarBodyMask(textLines) : new bool[textLines.Length];
            for (var i = 0; i < textLines.Length; i++)
            {
                if (embedded[i]) continue; // block-scalar body: embedded text, not YAML structure
                if (isYaml)
                {
                    // Explicit-key syntax (a line-leading `?` indicator)
                    // splits the key/value pairing across physical lines by
                    // design — refused as a class, like flow continuations,
                    // whatever key it spells.
                    if (textLines[i].TrimEnd().Length > 0
                        && Regex.IsMatch(textLines[i], @"^[ \t]*(?:-[ \t]+)*\?([ \t]|\r?$)"))
                    {
                        AddHit($"{textLines[i].Trim()} (explicit mapping key — use plain keys)");
                        continue;
                    }
                    // An alias in key position (*name: value) resolves to
                    // whatever scalar its anchor holds — key indirection,
                    // refused like escaped and explicit keys.
                    if (Regex.IsMatch(textLines[i], @"^[ \t]*(?:-[ \t]+)*\*[^\s:]+[ \t]*:([ \t]|\r?$)"))
                    {
                        AddHit($"{textLines[i].Trim()} (alias mapping key — not reviewable as text)");
                        continue;
                    }
                    if (escapedKeyPattern.IsMatch(textLines[i]))
                    {
                        AddHit($"{textLines[i].Trim()} (escaped mapping key — not reviewable as text)");
                        continue;
                    }
                    // A flow SEQUENCE in value position may carry inline
                    // mappings (a merge key's bracketed list, e.g.) or defer
                    // past its line; either hides keys from line rules.
                    // Refused when the sequence contains a MAPPING brace or
                    // never closes on its line. An interpolation brace
                    // (dollar-prefixed) is not a mapping opener — compose
                    // healthcheck arrays legitimately interpolate env vars
                    // inside their strings, which the first version of this
                    // rule flagged as a baseline false positive. The key
                    // charset includes < for merge keys.
                    // Compact mappings need no braces at all inside a flow
                    // sequence ([ image: value ]) — an ENTRY-POSITION key is
                    // an unquoted token-colon at the start of an entry, or a
                    // closing quote immediately followed by a colon; a colon
                    // INSIDE a quoted scalar is adjacent to neither, so
                    // string arrays stay clean.
                    // POSITION-FREE: the ': ' before the opener is the
                    // value-position marker, so the owner key's spelling
                    // (plain, quoted, whitespace-bearing — rounds 54-55 each
                    // defeated a key charset) no longer matters at all. The
                    // colon must not be part of an interpolation (': ${').
                    // Colon-value OR block-sequence-item position: a dash
                    // opens a sequence entry just as a mapping colon opens a
                    // value, and either may carry the flow opener.
                    var seq = Regex.Match(textLines[i],
                        @"(?::|^[ \t]*(?:-[ \t]+)*-)[ \t]*(?:[&!][^\s\[]+[ \t]+)*\[(?<rest>[^\r\n]*)");
                    var flowVal = Regex.Match(textLines[i],
                        @":[ \t]*(?:[&!][^\s{]+[ \t]+)*(?<!\$)\{(?!\}[ \t]*(?:#[^\r\n]*)?\r?$)");
                    if (flowVal.Success)
                    {
                        AddHit($"{textLines[i].Trim()} (flow-style mapping — use block mappings; only the empty {{}} idiom is allowed)");
                        continue;
                    }
                    // The CLOSE check must not be satisfied by a bracket
                    // living inside a quoted scalar or a trailing comment —
                    // evaluate it on a scope with quoted spans blanked and
                    // the comment tail cut.
                    // Escape-aware quote blanking: a double-quoted scalar may
                    // contain backslash-escaped quotes, a single-quoted one
                    // doubled quotes — a naive [^"]* reducer stops at the
                    // escape and leaves the scalar's tail (with any fake
                    // closer it carries) in scope.
                    // Closed pairs blank to NOTHING so that any quote left
                    // standing means an unterminated (multiline) scalar —
                    // whose tail could carry a fake closer on this line and
                    // real content on the next, so the opener is refused.
                    var closeScope = seq.Success
                        ? Regex.Replace(seq.Groups["rest"].Value, @"""(?:[^""\\]|\\.)*""|'(?:[^']|'')*'", "")
                        : "";
                    var hashIdx = closeScope.IndexOf('#');
                    if (hashIdx >= 0) closeScope = closeScope[..hashIdx];
                    if (seq.Success && (Regex.IsMatch(seq.Groups["rest"].Value, @"(?<!\$)\{")
                        || closeScope.Contains('"') || closeScope.Contains('\'')
                        || !closeScope.Contains(']')
                        || Regex.IsMatch(seq.Groups["rest"].Value, @"(?:^|,)[ \t]*(?:[&!][^\s\]]+[ \t]+)*[A-Za-z0-9_.-]+[ \t]*:[ \t]")
                        || Regex.IsMatch(seq.Groups["rest"].Value, @"[""'][ \t]*:")
                        // Explicit compact pairs (an entry-position ? key
                        // indicator, node props allowed before it).
                        || Regex.IsMatch(seq.Groups["rest"].Value, @"(?:^|,)[ \t]*(?:[&!][^\s\]]+[ \t]+)*\?([ \t]|\]|$)")
                        // Alias compact keys (an entry-position *name:).
                        || Regex.IsMatch(seq.Groups["rest"].Value, @"(?:^|,)[ \t]*\*[^\s:\]]+[ \t]*:([ \t]|\]|$)")))
                    {
                        AddHit($"{textLines[i].Trim()} (flow sequence carrying mappings or deferring past the line — not reviewable)");
                        continue;
                    }
                    if (flowMappingPattern.IsMatch(textLines[i]))
                    {
                        AddHit($"{textLines[i].Trim()} (flow-style mapping — use block mappings; only the empty {{}} idiom is allowed)");
                        continue;
                    }
                    if (rootFlowPattern.IsMatch(textLines[i]))
                    {
                        AddHit($"{textLines[i].Trim()} (root-level flow document — use a block mapping document)");
                        continue;
                    }
                }
                var m = imageKeyLinePattern.Match(textLines[i]);
                if (!m.Success) continue;
                var value = m.Groups["value"].Value.Trim();
                if (value.Length == 0 || value.StartsWith('#'))
                {
                    var next = textLines.Skip(i + 1).FirstOrDefault(l => l.Trim().Length > 0) ?? "";
                    if (mappingKeyPattern.IsMatch(next)) continue; // a mapping named "image", not an image key
                    AddHit("image: (value deferred to the next line — not a reviewable pin)");
                }
                else if (!literalImageValuePattern.IsMatch(value) && !workflowOutputPattern.IsMatch(value))
                {
                    AddHit($"{textLines[i].Trim()} (image value is not a plain same-line literal — not a reviewable pin)");
                }
            }
        }

        // Each allow-list entry must match its reviewed occurrence count
        // EXACTLY — one more means an unreviewed occurrence is hiding behind
        // an existing allowance; one fewer means the entry is stale.
        foreach (var (file, entries) in bareLiteralAllowList)
        {
            foreach (var (value, expected) in entries)
            {
                var seen = allowSeen.GetValueOrDefault((file, value));
                if (seen == expected) continue;
                var msg = $"allow-list count drift for \"{value}\" in {file}: expected {expected}, found {seen} — a new occurrence needs its own review; a vanished one means the entry is stale";
                if (!hits.TryGetValue(msg, out var files))
                    hits[msg] = files = [];
                files.Add(file);
            }
        }

        // Runtime endpoints share the repository word but are not container
        // images. They are reviewed individually, with the same exact-count
        // discipline as bare literals: a new occurrence cannot hide behind a
        // path-level or context-based exemption.
        foreach (var (file, entries) in runtimeEndpointAllowList)
        {
            foreach (var (value, expected) in entries)
            {
                var seen = runtimeEndpointSeen.GetValueOrDefault((file, value));
                if (seen == expected) continue;
                var msg = $"runtime-endpoint allow-list count drift for \"{value}\" in {file}: expected {expected}, found {seen} — a new occurrence needs its own review; a vanished one means the entry is stale";
                if (!hits.TryGetValue(msg, out var files))
                    hits[msg] = files = [];
                files.Add(file);
            }
        }

        Assert.True(hits.Count > 0, $"No {repository} image reference found anywhere — the sweep itself is broken.");
        Assert.True(hits.Count == 1 && hits.ContainsKey(canonicalReference),
            $"{char.ToUpperInvariant(repository[0])}{repository[1..]} image references that are not the canonical digest-pinned string:\n" + string.Join("\n",
                hits.Where(kv => kv.Key != canonicalReference)
                    .Select(kv => $"  {kv.Key}\n    in: {string.Join(", ", kv.Value.Distinct())}")));
    }

    // Blanks C# comments to spaces (offsets preserved) WITHOUT touching
    // string literals. Comments and literals are mutually exclusive lexical
    // modes, which no per-pattern regex can track: a quote inside a comment
    // must not become a phantom literal token (round 81: a quoted decoy in
    // comment trivia SPLIT a folded chain — it opens a gap, it does not add
    // a refusal), and a comment marker inside a literal must not end a
    // comment. So the file is lexed once, forward: line/block comments are
    // blanked; ordinary (escape-aware), verbatim (""-doubling), raw
    // (matching-length quote run), and char literals are skipped intact.
    private static string BlankCSharpComments(string text)
    {
        var chars = text.ToCharArray();
        var i = 0;
        while (i < chars.Length)
        {
            var c = chars[i];
            if (c == '/' && i + 1 < chars.Length && chars[i + 1] == '/')
            {
                while (i < chars.Length && chars[i] != '\n' && chars[i] != '\r') chars[i++] = ' ';
            }
            else if (c == '/' && i + 1 < chars.Length && chars[i + 1] == '*')
            {
                chars[i++] = ' ';
                chars[i++] = ' ';
                while (i + 1 < chars.Length && !(chars[i] == '*' && chars[i + 1] == '/'))
                {
                    if (!char.IsWhiteSpace(chars[i])) chars[i] = ' ';
                    i++;
                }
                if (i + 1 < chars.Length) { chars[i++] = ' '; chars[i++] = ' '; }
                else if (i < chars.Length) { chars[i++] = ' '; }
            }
            else if (c == '\'')
            {
                i++;
                if (i < chars.Length && chars[i] == '\\') i++;
                i++;
                while (i < chars.Length && chars[i] != '\'' && chars[i] != '\n') i++;
                i++;
            }
            else if (c == '"')
            {
                var runStart = i;
                while (i < chars.Length && chars[i] == '"') i++;
                var run = i - runStart;
                if (run >= 3)
                {
                    var closed = false;
                    while (i < chars.Length && !closed)
                    {
                        if (chars[i] == '"')
                        {
                            var cs = i;
                            while (i < chars.Length && chars[i] == '"') i++;
                            if (i - cs >= run) closed = true;
                        }
                        else i++;
                    }
                }
                else if (run == 1)
                {
                    var verbatim = false;
                    for (var b = runStart - 1; b >= 0 && (chars[b] == '@' || chars[b] == '$'); b--)
                        if (chars[b] == '@') { verbatim = true; break; }
                    if (verbatim)
                    {
                        while (i < chars.Length)
                        {
                            if (chars[i] != '"') { i++; continue; }
                            if (i + 1 < chars.Length && chars[i + 1] == '"') { i += 2; continue; }
                            i++;
                            break;
                        }
                    }
                    else
                    {
                        while (i < chars.Length && chars[i] != '"' && chars[i] != '\n')
                        {
                            if (chars[i] == '\\') i++;
                            i++;
                        }
                        i++;
                    }
                }
                // run == 2: empty string, already consumed
            }
            else i++;
        }
        return new string(chars);
    }

    // Detects an interpolated string that COMPOSES a nested string literal
    // inside a hole — a constant expression whose evaluated value never
    // appears contiguously in the source, so the literal scans cannot judge
    // it. The rule keys on the hole's LEADING token (after whitespace and
    // open-parens): a quote (or a prefixed quote) means static composition
    // and is refused; an identifier-led hole is runtime assembly, which
    // stays the documented opaque boundary — so holes like a string.Join
    // call or a ternary are untouched even though literals appear deeper
    // inside them (their leading identifier already makes the value
    // non-textual). Runs on comment-blanked text.
    // Skips whitespace AND comment trivia from pos. Needed inside
    // interpolation-hole analysis specifically: BlankCSharpComments lexes
    // holes as string body (it does not parse interpolation), so a comment
    // INSIDE a hole survives blanking verbatim and must be skipped here.
    private static int SkipTrivia(string t, int p)
    {
        while (p < t.Length)
        {
            if (char.IsWhiteSpace(t[p])) { p++; continue; }
            if (p + 1 < t.Length && t[p] == '/' && t[p + 1] == '*')
            {
                p += 2;
                while (p + 1 < t.Length && !(t[p] == '*' && t[p + 1] == '/')) p++;
                p = Math.Min(p + 2, t.Length);
                continue;
            }
            if (p + 1 < t.Length && t[p] == '/' && t[p + 1] == '/')
            {
                while (p < t.Length && t[p] != '\n') p++;
                continue;
            }
            break;
        }
        return p;
    }

    // From an opening paren, consumes a balanced run whose interior is pure
    // TYPE syntax — identifiers (verbatim-@ allowed), qualification, commas,
    // nullable/array marks, pointers, nested angles and parens (generics,
    // tuples — at any nesting), trivia. Returns the index just past the
    // matching close paren, or -1 when the interior carries anything else
    // (an operator, a quote): that is an expression, not a type. A `)` or
    // `>` that closes what is not open is malformed and also -1.
    // C# identifier characters, per the language's identifier-part
    // categories — IsLetterOrDigit alone misses letter numbers, connector
    // punctuation, combining marks, and format characters, all of which are
    // legal in identifiers (and therefore in type names and tuple element
    // names) as LITERAL characters, not only as \u escapes.
    private static bool IsCSharpIdentifierChar(char c) =>
        char.IsLetterOrDigit(c)
        || c == '_'
        || char.GetUnicodeCategory(c) is System.Globalization.UnicodeCategory.LetterNumber
            or System.Globalization.UnicodeCategory.ConnectorPunctuation
            or System.Globalization.UnicodeCategory.NonSpacingMark
            or System.Globalization.UnicodeCategory.SpacingCombiningMark
            or System.Globalization.UnicodeCategory.Format;

    private static int TryConsumeTypeParen(string t, int p)
    {
        var parenDepth = 1;
        var angleDepth = 0;
        p++;
        while (p < t.Length && parenDepth > 0)
        {
            var t2 = SkipTrivia(t, p);
            if (t2 != p) { p = t2; continue; }
            var c = t[p];
            if (c == '(') parenDepth++;
            else if (c == ')')
            {
                if (parenDepth == 1 && angleDepth > 0) return -1;
                parenDepth--;
            }
            else if (c == '<') angleDepth++;
            else if (c == '>')
            {
                if (angleDepth == 0) return -1;
                angleDepth--;
            }
            else if (c == '\\')
            {
                // C# permits Unicode escapes WITHIN identifiers — an
                // escape-spelled type name resolves to the same type as
                // its plain spelling — so a well-formed \uXXXX /
                // \UXXXXXXXX counts as identifier characters. No decoding
                // is needed: recognition is structural since round 97,
                // the type's NAME is never compared. A malformed escape
                // is not type syntax.
                static bool Hex(string s, int start, int count)
                {
                    if (start + count > s.Length) return false;
                    for (var k = 0; k < count; k++)
                        if (!Uri.IsHexDigit(s[start + k])) return false;
                    return true;
                }
                if (p + 1 < t.Length && t[p + 1] == 'u' && Hex(t, p + 2, 4)) { p += 6; continue; }
                if (p + 1 < t.Length && t[p + 1] == 'U' && Hex(t, p + 2, 8)) { p += 10; continue; }
                return -1;
            }
            else if (!(IsCSharpIdentifierChar(c) || c is '.' or ':' or ',' or '?' or '[' or ']' or '*' or '@'))
                return -1;
            p++;
        }
        return parenDepth == 0 ? p : -1;
    }

    private static bool HasStaticallyComposedInterpolation(string text)
    {
        var i = 0;
        while (i < text.Length)
        {
            if (text[i] != '"') { i++; continue; }
            var dollarCount = 0;
            var verbatim = false;
            for (var b = i - 1; b >= 0 && (text[b] == '@' || text[b] == '$'); b--)
            {
                if (text[b] == '$') dollarCount++;
                else verbatim = true;
            }
            var runStart = i;
            while (i < text.Length && text[i] == '"') i++;
            var run = i - runStart;
            if (run == 2) continue;
            var isRaw = run >= 3;
            // In a raw interpolated string a hole opens only on a brace run
            // matching the dollar count — shorter runs are LITERAL braces
            // (that is the whole point of $$: JSON-bearing bodies). In a
            // non-raw interpolated string the dollar count is 1 and {{ is
            // an escaped literal brace.
            var holeBraces = isRaw ? dollarCount : 1;
            while (i < text.Length)
            {
                var c = text[i];
                if (c == '"')
                {
                    if (isRaw)
                    {
                        var cs = i;
                        while (i < text.Length && text[i] == '"') i++;
                        if (i - cs >= run) break;
                        continue;
                    }
                    if (verbatim && i + 1 < text.Length && text[i + 1] == '"') { i += 2; continue; }
                    i++;
                    break;
                }
                if (!isRaw && !verbatim && c == '\\') { i += 2; continue; }
                if (!isRaw && c == '\n') { i++; break; }
                if (dollarCount > 0 && c == '{')
                {
                    var bs = i;
                    while (i < text.Length && text[i] == '{') i++;
                    var braceRun = i - bs;
                    if (!isRaw && braceRun >= 2) continue; // {{ escape: literal braces
                    if (isRaw && braceRun < holeBraces) continue; // literal braces
                    var h = i;
                    // ONE fixpoint loop strips every value-preserving
                    // wrapper a constant expression can nest in any order —
                    // whitespace/comment trivia, grouping parens, unary
                    // operators (~ ! + -), and CASTS — until the underlying
                    // leading token is reached; the atom checks below judge
                    // THAT. A cast is recognized structurally: a balanced
                    // paren whose interior is pure type syntax (chains,
                    // generics, tuples, nullable/array marks — see
                    // TryConsumeTypeParen), and it strips only when an
                    // OPERAND token follows the close paren. When nothing
                    // operand-shaped follows, the paren was a value grouping
                    // and the loop descends INTO it instead, so a
                    // parenthesized constant ({(103)}) still reaches the
                    // digit refusal. Every consumed character cannot start
                    // an identifier, so the loop never turns an
                    // identifier-led (runtime) hole into a static one; it
                    // only ever exposes the operand behind wrappers.
                    while (h < text.Length)
                    {
                        var trivia = SkipTrivia(text, h);
                        if (trivia != h) { h = trivia; continue; }
                        if (text[h] is '-' or '+' or '~' or '!') { h++; continue; }
                        if (text[h] == '(')
                        {
                            var castEnd = TryConsumeTypeParen(text, h);
                            if (castEnd > 0)
                            {
                                var nx = SkipTrivia(text, castEnd);
                                if (nx < text.Length && (char.IsLetterOrDigit(text[nx])
                                    || text[nx] is '_' or '@' or '$' or '"' or '\'' or '(' or '-' or '+' or '~' or '!'))
                                {
                                    h = castEnd;
                                    continue;
                                }
                            }
                            h++;
                            continue;
                        }
                        break;
                    }
                    while (h < text.Length && (text[h] == '$' || text[h] == '@')) h++;
                    // A hole led by ANY static atom is composition: string
                    // or char literal, numeric literal (optionally signed),
                    // or a reserved keyword that denotes a constant
                    // (null/true/false/default fold to text or empty;
                    // sizeof/checked/unchecked wrap constants). These
                    // keywords are reserved, so no variable can collide.
                    // nameof is deliberately NOT in the set: it yields an
                    // identifier's own name, so composing the image name
                    // through it would require declaring a symbol literally
                    // named after the image — itself visible, reviewable
                    // source text — and nameof-led holes are idiomatic
                    // throughout this codebase (EF filters, error codes,
                    // options messages). Identifier-led holes remain the
                    // runtime boundary.
                    if (h < text.Length && (text[h] == '"' || text[h] == '\'')) return true;
                    if (h < text.Length && (char.IsDigit(text[h])
                        || (text[h] == '.' && h + 1 < text.Length && char.IsDigit(text[h + 1]))))
                        return true;
                    var we = h;
                    while (we < text.Length && (char.IsLetterOrDigit(text[we]) || text[we] == '_')) we++;
                    if (text[h..we] is "null" or "true" or "false" or "default" or "sizeof" or "checked" or "unchecked")
                        return true;
                    // Skip to the hole's closing brace run, stepping over
                    // any nested ordinary string so a brace inside it does
                    // not end the hole early.
                    var depth = 1;
                    while (i < text.Length && depth > 0)
                    {
                        var hc = text[i];
                        if (hc == '"')
                        {
                            i++;
                            while (i < text.Length && text[i] != '"' && text[i] != '\n')
                            {
                                if (text[i] == '\\') i++;
                                i++;
                            }
                            i++;
                            continue;
                        }
                        if (hc == '{') depth++;
                        else if (hc == '}')
                        {
                            if (isRaw && holeBraces > 1)
                            {
                                var es = i;
                                while (i < text.Length && text[i] == '}') i++;
                                if (i - es >= holeBraces) depth--;
                                continue;
                            }
                            depth--;
                        }
                        i++;
                    }
                    continue;
                }
                i++;
            }
        }
        return false;
    }

    // Decodes the escape sequences an ordinary C# literal processes, so the
    // pin sweep can compare a literal's EVALUATED value against the image
    // shape. An undecodable sequence is kept as-is — it would not compile
    // anyway, so it can never disguise a value.
    private static string DecodeCSharpEscapes(string body)
    {
        var sb = new System.Text.StringBuilder(body.Length);
        for (var i = 0; i < body.Length; i++)
        {
            if (body[i] != '\\' || i + 1 == body.Length)
            {
                sb.Append(body[i]);
                continue;
            }
            var c = body[++i];
            switch (c)
            {
                case 'u' when i + 4 < body.Length
                    && int.TryParse(body.AsSpan(i + 1, 4), System.Globalization.NumberStyles.HexNumber, null, out var u16):
                    sb.Append((char)u16);
                    i += 4;
                    break;
                case 'U' when i + 8 < body.Length
                    && int.TryParse(body.AsSpan(i + 1, 8), System.Globalization.NumberStyles.HexNumber, null, out var u32)
                    && u32 <= 0x10FFFF:
                    sb.Append(char.ConvertFromUtf32(u32));
                    i += 8;
                    break;
                case 'x':
                {
                    var len = 0;
                    while (len < 4 && i + 1 + len < body.Length && Uri.IsHexDigit(body[i + 1 + len])) len++;
                    if (len == 0) goto default;
                    sb.Append((char)int.Parse(body.AsSpan(i + 1, len), System.Globalization.NumberStyles.HexNumber));
                    i += len;
                    break;
                }
                case '0': sb.Append('\0'); break;
                case 'a': sb.Append('\a'); break;
                case 'b': sb.Append('\b'); break;
                case 'e': sb.Append('\u001b'); break;
                case 'f': sb.Append('\f'); break;
                case 'n': sb.Append('\n'); break;
                case 'r': sb.Append('\r'); break;
                case 't': sb.Append('\t'); break;
                case 'v': sb.Append('\v'); break;
                case '\\': sb.Append('\\'); break;
                case '"': sb.Append('"'); break;
                case '\'': sb.Append('\''); break;
                default:
                    sb.Append('\\').Append(c);
                    break;
            }
        }
        return sb.ToString();
    }
}
