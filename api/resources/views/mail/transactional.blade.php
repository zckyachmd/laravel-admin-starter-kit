<!doctype html>
<html lang="{{ $locale }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="referrer" content="no-referrer">
    <meta name="color-scheme" content="light dark">
    <meta name="supported-color-schemes" content="light dark">
    <title>{{ $copy['subject'] }}</title>
    <style>
        /* Semantic light/dark palette mirrors web/src/styles/theme.css. */
        @media (prefers-color-scheme: dark) {
            .mail-canvas { background-color:#141518 !important; }
            .mail-panel { background-color:#1c1d21 !important; border-color:#36383f !important; }
            .mail-text { color:#f4f4f5 !important; }
            .mail-muted { color:#b7b8c0 !important; }
            .mail-rule { border-color:#36383f !important; }
            .mail-action { background-color:#f4f4f5 !important; border-color:#f4f4f5 !important; color:#202024 !important; }
        }
        @media (max-width:360px) {
            .mail-panel { padding:18px !important; }
        }
    </style>
</head>
<body class="mail-canvas" style="margin:0;background-color:#f6f7f9;font-family:Arial,Helvetica,sans-serif">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="mail-canvas" style="background-color:#f6f7f9">
        <tr>
            <td align="center" style="padding:22px 12px 17px">
                <!--[if mso]><table role="presentation" cellspacing="0" cellpadding="0" width="580"><tr><td><![endif]-->
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px">
                    <tr>
                        <td style="padding:0 0 15px">
                            <table role="presentation" cellspacing="0" cellpadding="0">
                                <tr>
                                    @if ($logo !== null)
                                        <td valign="middle" style="padding:0 8px 0 0">
                                            <img src="{{ $message->embedData($logo, 'brand.png', 'image/png') }}" width="26" height="26" alt="" style="display:block;border:0;border-radius:6px">
                                        </td>
                                    @endif
                                    <td valign="middle" class="mail-text" style="color:#18181b;font-size:15px;line-height:22px;font-weight:700;overflow-wrap:anywhere">{{ $brand }}</td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                    <tr>
                        <td class="mail-panel" style="background-color:#fff;border:1px solid #e1e4eb;border-radius:11px;padding:22px 21px 18px">
                            <h1 class="mail-text" style="margin:0 0 10px;color:#18181b;font-size:23px;line-height:28px;letter-spacing:-.4px;font-weight:700">{{ $copy['title'] }}</h1>
                            <p class="mail-text" style="margin:0 0 12px;color:#18181b;font-size:14px;line-height:21px">{{ $copy['body'] }}</p>
                            <table role="presentation" cellspacing="0" cellpadding="0">
                                <tr>
                                    <td class="mail-action" bgcolor="#202024" style="border-radius:7px;background-color:#202024">
                                        <a href="{{ $url }}" rel="noreferrer" referrerpolicy="no-referrer" class="mail-action" style="display:inline-block;padding:12px 17px;border:1px solid #202024;border-radius:7px;background-color:#202024;color:#fff;text-decoration:none;font-size:13px;line-height:18px;font-weight:700">{{ $copy['action'] }}</a>
                                    </td>
                                </tr>
                            </table>
                            <div class="mail-rule" style="margin-top:16px;padding-top:12px;border-top:1px solid #e1e4eb">
                                <p class="mail-muted" style="margin:0 0 4px;color:#5b606a;font-size:12px;line-height:18px">{{ $fallback }}</p>
                                <p class="mail-muted" dir="ltr" style="margin:0;color:#5b606a;word-break:break-all;overflow-wrap:anywhere;font-size:12px;line-height:18px">{{ $url }}</p>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td class="mail-muted" style="padding:13px 0 0;color:#5b606a;font-size:12px;line-height:18px">{{ $copy['security'] }}</td>
                    </tr>
                </table>
                <!--[if mso]></td></tr></table><![endif]-->
            </td>
        </tr>
    </table>
</body>
</html>
