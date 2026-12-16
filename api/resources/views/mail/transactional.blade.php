<!doctype html>
<html lang="{{ $locale }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="referrer" content="no-referrer">
    <title>{{ $copy['subject'] }}</title>
</head>
<body style="margin:0;background:#f3f5f8;color:#182235;font-family:Arial,Helvetica,sans-serif">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f5f8">
        <tr>
            <td align="center" style="padding:28px 12px">
                <!--[if mso]><table role="presentation" cellspacing="0" cellpadding="0" width="580"><tr><td><![endif]-->
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px">
                    <tr>
                        <td style="padding:0 8px 16px;color:#24344d;font-size:15px;line-height:22px;font-weight:700">
                            {{ $brand }}
                        </td>
                    </tr>
                    <tr>
                        <td style="overflow-wrap:anywhere;background:#ffffff;border:1px solid #dce3eb;border-top:4px solid #2456a6;border-radius:10px;padding:28px 24px">
                            <h1 style="margin:0 0 12px;font-size:28px;line-height:34px;font-weight:700">{{ $copy['title'] }}</h1>
                            <p style="margin:0 0 24px;color:#364761;font-size:16px;line-height:25px">{{ $copy['body'] }}</p>
                            <table role="presentation" cellspacing="0" cellpadding="0">
                                <tr>
                                    <td bgcolor="#2456a6" style="border-radius:6px">
                                        <a href="{{ $url }}" rel="noreferrer" referrerpolicy="no-referrer" style="display:inline-block;padding:13px 20px;border:1px solid #2456a6;border-radius:6px;color:#ffffff;text-decoration:none;font-size:15px;line-height:20px;font-weight:700">{{ $copy['action'] }}</a>
                                    </td>
                                </tr>
                            </table>
                            <p style="margin:20px 0 0;color:#53647c;font-size:14px;line-height:22px">{{ $copy['expiry'] }}</p>
                            <div style="margin-top:24px;padding-top:17px;border-top:1px solid #e3e9f0">
                                <p style="margin:0 0 6px;color:#53647c;font-size:13px;line-height:20px">{{ $fallback }}</p>
                                <p dir="ltr" style="margin:0;color:#364761;word-break:break-all;overflow-wrap:anywhere;font-size:13px;line-height:20px">{{ $url }}</p>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding:16px 8px 0;color:#53647c;font-size:13px;line-height:20px">{{ $copy['security'] }}</td>
                    </tr>
                </table>
                <!--[if mso]></td></tr></table><![endif]-->
            </td>
        </tr>
    </table>
</body>
</html>
