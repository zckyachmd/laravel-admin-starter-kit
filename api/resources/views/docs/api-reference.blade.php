<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex,nofollow">
    <link rel="icon" href="data:,">
    <title>API Reference</title>
</head>
<body>
    <noscript>JavaScript is required to browse the API reference. <a href="/api/docs/openapi.yaml">OpenAPI YAML</a></noscript>
    <div id="reference"></div>
    <script nonce="{{ $nonce }}" src="/api/docs/scalar.js"></script>
    <script nonce="{{ $nonce }}">
        Scalar.createApiReference('#reference', {
            content: {{ Illuminate\Support\Js::from($contract) }},
            agent: { disabled: true },
            telemetry: false,
            withDefaultFonts: false,
            hideClientButton: true,
            hideTestRequestButton: true,
            persistAuth: false,
            showDeveloperTools: 'never',
        });
    </script>
</body>
</html>
